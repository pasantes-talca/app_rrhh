"""Circuito completo con origen simulado y SQLite: nunca usa las BD corporativas."""
from unittest.mock import patch

from django.db import transaction
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from usuarios.models import Usuario
from .accounts import ensure_accounts
from .services import apply_snapshot
from .trilay_source import _normalize


class AutomaticOnboardingTests(OfflineTestCase):
    def source(self, **changes):
        return _normalize({'idUsuario':9001,'codUsuario':'pnueva','nombre':'Persona','apellido':'Nueva',
            'numeroDoc':'39.876.543','nroLegajo':'NEW-AUTO','fechaingreso':'22/12/2026',**changes})

    @staticmethod
    def upsert_fixture(row):
        fields={field.attname for field in Empleado._meta.concrete_fields}-{ 'id', 'id_usuario' }
        Empleado.objects.update_or_create(id_usuario=row['id_usuario'],defaults={
            **{key:value for key,value in row.items() if key in fields},'presente_en_origen':True})

    def test_snapshot_creates_master_linked_account_login_and_hr_unassigned_listing_idempotently(self):
        row=self.source()
        with patch('integraciones.services.upsert',side_effect=self.upsert_fixture):
            result=apply_snapshot([row],'Synthetic!NEW')
        self.assertEqual(result['fichas_creadas'],1)
        self.assertEqual(result['cuentas_creadas'],1)
        master=EmpleadoLegacy.objects.get(dni='39876543')
        user=Usuario.objects.get(usuario='pnueva')
        self.assertEqual(user.empleado_id,master.pk)
        self.assertEqual(user.empleado2_id,Empleado.objects.get(id_usuario=9001).pk)
        self.assertEqual(user.rol.nombre,'empleado')
        self.assertTrue(user.activo)
        self.assertTrue(user.debe_cambiar_password)
        self.assertIsNone(master.empresa_id)
        self.assertIsNone(master.plaza)
        self.assertIsNone(master.supervisor_id)
        self.assertEqual(master.usuario_trilay,'pnueva')
        self.login(self.hr)
        self.assertNotIn(master.pk,[item['id'] for item in self.client.get('/api/v1/employees?filter_context=roster').json()['items']])
        rows=self.client.get('/api/v1/employees?filter_context=roster&company=unassigned&q=Nueva').json()['items']
        self.assertIn(master.pk,[item['id'] for item in rows])

        anonymous=APIClient(enforce_csrf_checks=True)
        token=anonymous.get('/api/v1/auth/csrf').json()['csrf_token']
        login=anonymous.post('/api/v1/auth/login',{'username':'pnueva','password':'Synthetic!NEW'},format='json',
            HTTP_X_CSRF_TOKEN=token,HTTP_ORIGIN='http://localhost:5173')
        self.assertEqual(login.status_code,200,login.data)
        self.assertEqual(login.json()['user']['employee_id'],master.pk)
        self.assertTrue(login.json()['user']['must_change_password'])
        original=user.password
        master.nombre_apellido='Dato corregido por RRHH'
        master.save()
        with patch('integraciones.services.upsert',side_effect=self.upsert_fixture):
            repeated=apply_snapshot([row],'Another!SECRET')
        user.refresh_from_db()
        master.refresh_from_db()
        self.assertEqual(repeated['fichas_creadas'],0)
        self.assertEqual(repeated['cuentas_creadas'],0)
        self.assertEqual(user.password,original)
        self.assertEqual(master.nombre_apellido,'Dato corregido por RRHH')
        self.assertEqual(EmpleadoLegacy.objects.filter(dni='39876543').count(),1)

    def test_new_origin_reuses_verified_existing_master_without_duplicating_or_overwriting(self):
        master=EmpleadoLegacy.objects.create(nombre_apellido='Ficha manual de RRHH',dni='39.876.543',estado='Activo')
        with patch('integraciones.services.upsert',side_effect=self.upsert_fixture):
            result=apply_snapshot([self.source()],'Synthetic!NEW')
        self.assertEqual(result['fichas_creadas'],0)
        self.assertEqual(result['fichas_ya_existentes'],1)
        self.assertEqual(Usuario.objects.get(usuario='pnueva').empleado_id,master.pk)
        master.refresh_from_db()
        self.assertEqual(master.nombre_apellido,'Ficha manual de RRHH')

    def test_source_only_account_acquires_verified_master_without_resetting_password_or_role(self):
        master=EmpleadoLegacy.objects.create(nombre_apellido='Persona',dni='39.876.543',estado='Activo')
        origin=Empleado.objects.create(id_usuario=9001,cod_usuario='pnueva',numero_documento='39876543',presente_en_origen=True)
        user=self.make_user('pnueva','empleado')
        user.empleado2_id=origin.pk
        user.save()
        password=user.password
        with transaction.atomic():
            result=ensure_accounts(None)
        user.refresh_from_db()
        self.assertEqual(result['fichas_vinculadas'],1)
        self.assertEqual(user.empleado_id,master.pk)
        self.assertEqual(user.password,password)
        self.assertEqual(user.rol.nombre,'empleado')

    def test_ambiguous_or_missing_master_never_creates_an_orphan_or_takes_over_a_user(self):
        self.employee.dni='39876543'
        self.employee.save()
        Empleado.objects.create(id_usuario=9001,cod_usuario='pnueva',numero_documento='39.876.543',
            numero_legajo=self.other_employee.legajo,presente_en_origen=True)
        Empleado.objects.create(id_usuario=9002,cod_usuario='sin-ficha',presente_en_origen=True)
        with transaction.atomic():
            result=ensure_accounts('Synthetic!NEW')
        self.assertEqual(result['identidades_para_revision'],1)
        self.assertEqual(result['sin_ficha_verificada'],1)
        self.assertEqual(Usuario.objects.count(),3)
        self.owner.refresh_from_db()
        self.assertIsNone(self.owner.empleado2_id)

    def test_new_inactive_employee_does_not_get_access(self):
        with patch('integraciones.services.upsert',side_effect=self.upsert_fixture):
            result=apply_snapshot([self.source(fechaegreso='01/01/2020')],None)
        self.assertEqual(result['fichas_creadas'],1)
        self.assertEqual(result['inactivos_sin_cuenta'],1)
        self.assertEqual(EmpleadoLegacy.objects.get(dni='39876543').estado,'Baja')
        self.assertFalse(Usuario.objects.filter(usuario='pnueva').exists())

    def test_conflicting_dni_never_uses_another_persons_unique_legajo(self):
        origin=Empleado.objects.create(id_usuario=9001,cod_usuario='pnueva',numero_documento='39876543',
            numero_legajo=self.employee.legajo,presente_en_origen=True)
        with transaction.atomic():
            result=ensure_accounts('Synthetic!NEW')
        self.assertEqual(result['identidades_para_revision'],1)
        self.assertFalse(Usuario.objects.filter(usuario='pnueva').exists())
        self.owner.refresh_from_db()
        self.assertNotEqual(self.owner.empleado2_id,origin.pk)

    def test_literal_inactive_source_state_is_respected_without_guessing_numeric_codes(self):
        with patch('integraciones.services.upsert',side_effect=self.upsert_fixture):
            result=apply_snapshot([self.source(estado='Inactivo')],None)
        self.assertEqual(result['inactivos_sin_cuenta'],1)
        self.assertEqual(EmpleadoLegacy.objects.get(dni='39876543').estado,'Inactivo')
        self.assertFalse(Usuario.objects.filter(usuario='pnueva').exists())

    def test_configuration_failure_rolls_back_source_master_and_account_together(self):
        with patch('integraciones.services.upsert',side_effect=self.upsert_fixture),self.assertRaises(ValueError):
            apply_snapshot([self.source()],None)
        self.assertFalse(Empleado.objects.filter(id_usuario=9001).exists())
        self.assertFalse(EmpleadoLegacy.objects.filter(dni='39876543').exists())
        self.assertFalse(Usuario.objects.filter(usuario='pnueva').exists())

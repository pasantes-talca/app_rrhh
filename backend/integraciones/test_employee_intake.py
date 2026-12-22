from datetime import date
from unittest.mock import patch

from django.db import transaction
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from usuarios.models import Usuario
from .accounts import ensure_accounts
from .employee_intake import intake_new_employees
from .services import apply_snapshot


class EmployeeIntakeTests(OfflineTestCase):
    def record(self, **changes):
        return {'id_usuario': 8001, 'numero_documento': '31.234.567', 'numero_legajo': 'NEW-8',
                'nombre': 'Persona', 'apellido': 'Nueva', 'cuil': '20-31234567-1',
                'fecha_nacimiento': date(1990, 5, 12), 'fecha_ingreso': date(2026, 12, 3),
                'telefono': '1234567', 'correo': 'synthetic@example.invalid', 'sexo': 'F',
                'calle': 'Calle Sintetica', 'numero_casa': '12', **changes}

    def test_creates_one_operational_employee_without_guessing_company_or_roles(self):
        result, links = intake_new_employees([self.record()])
        employee = EmpleadoLegacy.objects.get(pk=links[8001])
        self.assertEqual(result['fichas_creadas'], 1)
        self.assertEqual(employee.dni, '31234567')
        self.assertEqual(employee.nombre_apellido, 'Nueva Persona')
        self.assertEqual(employee.fecha_ingreso, date(2026, 12, 3))
        self.assertEqual(employee.genero, 'Femenino')
        self.assertEqual(employee.nombre, 'Persona')
        self.assertEqual(employee.apellido, 'Nueva')
        self.assertIsNone(employee.empresa_id)
        self.assertIsNone(employee.supervisor_id)
        self.assertEqual(Usuario.objects.count(), 3)

    def test_existing_dni_is_never_overwritten_and_repeated_run_is_idempotent(self):
        row = self.record()
        intake_new_employees([row])
        employee = EmpleadoLegacy.objects.get(dni='31234567')
        employee.nombre_apellido = 'Dato corregido por RRHH'
        employee.estado = 'Baja'
        employee.save()
        result, links = intake_new_employees([self.record(nombre='No reemplazar')])
        employee.refresh_from_db()
        self.assertEqual(result['fichas_ya_existentes'], 1)
        self.assertEqual(links, {8001: employee.pk})
        self.assertEqual(employee.nombre_apellido, 'Dato corregido por RRHH')
        self.assertEqual(employee.estado, 'Baja')

    def test_missing_identity_and_unique_conflicts_are_flagged_not_guessed(self):
        for changes in ({'numero_documento': None}, {'nombre': None, 'apellido': None},
                        {'numero_legajo': self.employee.legajo}, {'cuil': 'a' * 31}):
            with self.subTest(changes=changes):
                result, links = intake_new_employees([self.record(**changes)])
                self.assertEqual(result['fichas_para_revision'], 1)
                self.assertEqual(links, {})
        self.assertEqual(EmpleadoLegacy.objects.count(), 2)

    def test_missing_old_source_employee_is_not_reimported(self):
        Empleado.objects.create(id_usuario=8001, presente_en_origen=True, huella_origen='old')
        row = {**self.record(), 'huella_origen': 'changed'}
        with patch('integraciones.services.upsert'), patch('integraciones.services.ensure_accounts', return_value={}):
            result = apply_snapshot([row], None)
        self.assertEqual(result['fichas_creadas'], 0)
        self.assertEqual(EmpleadoLegacy.objects.count(), 2)

    def test_snapshot_creates_only_truly_new_source_ids(self):
        Empleado.objects.create(id_usuario=8001, presente_en_origen=True, huella_origen='same')
        old = {**self.record(), 'huella_origen': 'same'}
        new = {**self.record(id_usuario=8002, numero_documento='31234568'), 'huella_origen': 'new'}
        with patch('integraciones.services.upsert'), patch('integraciones.services.ensure_accounts', return_value={}) as accounts:
            result = apply_snapshot([old, new], None)
        self.assertEqual(result['fichas_creadas'], 1)
        links = accounts.call_args.kwargs['operational_links']
        self.assertEqual(set(links), {8002})
        self.assertEqual(EmpleadoLegacy.objects.get(pk=links[8002]).dni, '31234568')

    def test_new_account_is_linked_to_the_new_operational_employee(self):
        result, links = intake_new_employees([self.record()])
        Empleado.objects.create(id_usuario=8001, cod_usuario='nueva', numero_documento='31234567',
                                presente_en_origen=True, huella_origen='new')
        with transaction.atomic():
            ensure_accounts('Synthetic!2026', operational_links=links)
        user = Usuario.objects.get(usuario='nueva')
        self.assertEqual(user.empleado_id, links[8001])
        self.assertEqual(user.rol.nombre, 'empleado')
        self.assertTrue(user.debe_cambiar_password)

    def test_invalid_new_account_configuration_rolls_back_operational_intake(self):
        Empleado.objects.create(id_usuario=8001, cod_usuario='nueva', numero_documento='31234567',
                                presente_en_origen=True, huella_origen='new')
        with self.assertRaises(ValueError), transaction.atomic():
            _, links = intake_new_employees([self.record()])
            ensure_accounts(None, operational_links=links)
        self.assertFalse(EmpleadoLegacy.objects.filter(dni='31234567').exists())

    def test_end_date_marks_employee_baja_without_activating_them(self):
        _, links = intake_new_employees([self.record(fecha_egreso=date(2020, 1, 1))])
        self.assertEqual(EmpleadoLegacy.objects.get(pk=links[8001]).estado, 'Baja')

    def test_existing_document_with_another_persons_legajo_is_not_linked(self):
        self.employee.dni='31234567'
        self.employee.save()
        result,links=intake_new_employees([self.record(numero_legajo=self.other_employee.legajo)])
        self.assertEqual(result['fichas_para_revision'],1)
        self.assertEqual(links,{})
        self.assertEqual(EmpleadoLegacy.objects.count(),2)

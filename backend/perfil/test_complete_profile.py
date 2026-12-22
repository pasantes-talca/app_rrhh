from unittest.mock import patch
from django.utils import timezone
from licencias.models import EmpleadoLegacy
from notificaciones.models import Notificacion
from usuarios.models import UsuarioRol, PermisoUsuario
from .columns import EXTRA_FIELDS, EDITABLE_EXTRA
from .services import FIELDS, WORK_FIELDS
from .models import Empresa, Sector
from core.testing import OfflineTestCase
from . import tests as profile_tests


class CompleteProfileTests(OfflineTestCase):
    profile = profile_tests.ProfileTests.profile
    update = profile_tests.ProfileTests.update

    def test_every_real_employee_column_is_represented_once(self):
        columns = ['nombre_apellido', 'correo', *[f[0] for f in FIELDS.values()],
                   *WORK_FIELDS.values(), *[f['column'] for f in EXTRA_FIELDS]]
        self.assertEqual(len(columns), 86)
        self.assertEqual(len(columns), len(set(columns)))
        self.assertEqual(set(columns), {f.column for f in EmpleadoLegacy._meta.fields})
        self.assertEqual(len(self.profile()['employee_data']), len(EXTRA_FIELDS))

    def test_removed_card_number_is_not_queried_exposed_or_writable(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        self.assertNotIn('numero_tarjeta', {field.column for field in EmpleadoLegacy._meta.fields})
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(EmpleadoLegacy.objects.get(pk=self.employee.pk).pk, self.employee.pk)
        self.assertTrue(queries.captured_queries)
        self.assertTrue(all('numero_tarjeta' not in query['sql'] for query in queries.captured_queries))
        self.assertNotIn('numero_tarjeta', self.profile()['employee_data'])
        fields=self.client.get('/api/v1/profile/catalogs').json()['employee_fields']
        self.assertNotIn('numero_tarjeta', {field['column'] for field in fields})
        self.assertEqual(self.update(employee_data={'numero_tarjeta': 'No guardar'}).status_code, 400)
        response=self.post('/api/v1/profile/change-request', {'field':'employee_data.numero_tarjeta',
            'value':'No guardar', 'reason':'Campo retirado de la base'})
        self.assertEqual(response.status_code, 400)

    def test_all_extra_editable_columns_persist_and_notify_hr(self):
        values = {key: '2000-01-02' if field['type'] == 'date' else 'Dato sintético ' + key
                  for key, field in EDITABLE_EXTRA.items()}
        response = self.update(employee_data=values)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.profile()['employee_data'] | values, self.profile()['employee_data'])
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.banco, values['banco'])
        self.assertEqual(self.employee.plaza, values['plaza'])
        self.assertIsNotNone(self.employee.actualizado_en)
        self.other_employee.refresh_from_db()
        self.assertIsNone(self.other_employee.banco)
        notice = Notificacion.objects.get(tipo='cambio_perfil_rrhh')
        self.assertEqual(notice.usuario_id, self.hr.pk)
        for field in EDITABLE_EXTRA.values():
            self.assertIn(field['label'], notice.mensaje)
        self.assertIn('«Sin informar» → «Dato sintético banco»', notice.mensaje)

    def test_notice_has_employee_and_actual_before_after_only_for_changes(self):
        self.assertEqual(self.update(phone='Nuevo').status_code, 200)
        item = Notificacion.objects.get(tipo='cambio_perfil_rrhh')
        self.assertIn('Persona Sintética (@persona, ficha', item.mensaje)
        self.assertIn('Teléfono: «Sin informar» → «Nuevo»', item.mensaje)
        self.assertNotIn('DNI:', item.mensaje)
        self.assertNotIn('TEST-1', item.mensaje)
        self.assertNotIn('Synthetic!', item.mensaje)
        self.login(self.hr)
        item = self.client.get('/api/v1/notifications').json()[0]
        self.assertEqual(item['target_url'], f'/empleados/{self.employee.pk}')

    def test_no_notice_for_no_changes_and_each_real_save_is_a_distinct_notice(self):
        self.assertEqual(self.update().status_code, 200)
        self.assertFalse(Notificacion.objects.exists())
        self.assertEqual(self.update(phone='Uno').status_code, 200)
        self.assertEqual(self.update(phone='Dos').status_code, 403)
        self.assertEqual(self.update(address='Nuevo domicilio').status_code, 200)
        self.assertEqual(Notificacion.objects.count(), 2)

    def test_notification_failure_rolls_back_employee_and_user(self):
        with patch('perfil.notifications.Notificacion.objects.create', side_effect=ValueError('synthetic failure')):
            with self.assertRaises(ValueError):
                self.update(phone='Rollback', employee_data={'banco': 'No guardar'})
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.telefono)
        self.assertIsNone(self.employee.banco)

    def test_read_only_and_unknown_columns_are_rejected(self):
        for key in ('id', 'id_empleado', 'usuario_trilay', 'creado_en', 'actualizado_en', 'password_hash', 'rol_id', 'estado'):
            response = self.update(employee_data={key: '123'})
            self.assertEqual(response.status_code, 400, key)
        self.assertEqual(self.update(employee_state='Baja').status_code, 400)
        self.assertFalse(Notificacion.objects.exists())

    def test_nullable_legajo_can_be_filled_but_not_cleared_without_approval(self):
        self.employee.legajo = None
        self.employee.save(update_fields=['legajo'])
        self.assertEqual(self.update(phone='123').status_code, 200)
        self.assertEqual(self.update(employee_number='NEW').status_code, 200)
        self.assertEqual(self.update(employee_number=None).status_code, 403)

    def test_invalid_extra_date_and_foreign_profile_id_do_not_save(self):
        self.assertEqual(self.update(employee_data={'fecha_egreso': 'invalid'}).status_code, 400)
        self.assertEqual(self.update(employee_id=self.other_employee.pk, employee_data={'banco': 'No guardar'}).status_code, 400)
        self.assertFalse(Notificacion.objects.exists())

    def test_additional_hr_role_receives_once_not_gerencia_or_inactive_account(self):
        manager = self.make_user('manager', 'gerencia')
        additional = self.make_user('combined', 'gerencia')
        UsuarioRol.objects.create(usuario=additional, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        disabled = self.make_user('disabled', 'recursos_humanos')
        disabled.activo = False
        disabled.save(update_fields=['activo'])
        denied = self.make_user('denied', 'recursos_humanos')
        PermisoUsuario.objects.create(usuario=denied, modulo='empleados', accion='consultar', permitido=False, actualizado_en=timezone.now())
        self.assertEqual(self.update(phone='Avisar').status_code, 200)
        self.assertEqual(set(Notificacion.objects.values_list('usuario_id', flat=True)), {self.hr.pk, additional.pk})
        self.assertFalse(Notificacion.objects.filter(usuario_id=manager.pk).exists())

    def test_revoked_hr_role_cannot_read_old_confidential_notices(self):
        self.update(employee_data={'cbu': 'Valor privado'})
        item = Notificacion.objects.get(usuario_id=self.hr.pk)
        self.hr.rol = self.roles['empleado']
        self.hr.save(update_fields=['rol'])
        self.login(self.hr)
        self.assertEqual(self.client.get('/api/v1/notifications').json(), [])
        self.assertEqual(self.post(f'/api/v1/notifications/{item.pk}/read', {}).status_code, 404)

    def test_source_only_extra_data_stays_private_and_does_not_create_master(self):
        self.owner.empleado_id = None
        self.owner.save(update_fields=['empleado_id'])
        self.assertEqual(self.update(employee_data={'banco': 'Personal'}).status_code, 200)
        self.assertEqual(self.profile()['employee_data']['banco'], 'Personal')
        self.assertEqual(EmpleadoLegacy.objects.count(), 2)

    def test_original_whitespace_and_multiline_values_are_preserved_on_no_op(self):
        self.employee.salud_reporte = '  Primera línea\nSegunda línea  '
        self.employee.save(update_fields=['salud_reporte'])
        self.assertEqual(self.update().status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.salud_reporte, '  Primera línea\nSegunda línea  ')
        self.assertFalse(Notificacion.objects.exists())

    def test_current_inactive_catalog_value_can_be_displayed_and_preserved(self):
        sector = Sector.objects.create(nombre='Sector histórico', activo=False)
        self.employee.sector_id = sector.pk
        self.employee.save(update_fields=['sector_id'])
        self.assertIn({'id': sector.pk, 'name': sector.nombre}, self.client.get('/api/v1/profile/catalogs').json()['sectors'])
        self.assertEqual(self.update(phone='Otro dato').status_code, 200)

    def test_nominal_scope_applies_to_receiving_and_reading_private_changes(self):
        limited = self.make_user('salonso', 'recursos_humanos')
        west = Empresa.objects.create(nombre='Oeste', activo=True)
        elsewhere = Empresa.objects.create(nombre='PCM', activo=True)
        self.employee.empresa_id = west.pk
        self.employee.save(update_fields=['empresa_id'])
        self.update(phone='Dentro del alcance')
        self.assertTrue(Notificacion.objects.filter(usuario_id=limited.pk).exists())
        self.employee.empresa_id = elsewhere.pk
        self.employee.save(update_fields=['empresa_id'])
        self.update(phone='Fuera del alcance')
        self.assertEqual(Notificacion.objects.filter(usuario_id=limited.pk).count(), 1)
        self.login(limited)
        self.assertEqual(self.client.get('/api/v1/notifications').json(), [])

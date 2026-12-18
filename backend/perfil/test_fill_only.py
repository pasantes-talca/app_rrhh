from unittest.mock import patch
from decimal import Decimal

from core.testing import OfflineTestCase
from empleados.models import Empleado
from notificaciones.models import Notificacion
from tramites.models import Tramite
from . import tests as profile_tests


class FillOnlyTests(OfflineTestCase):
    profile = profile_tests.ProfileTests.profile
    update = profile_tests.ProfileTests.update

    def correct(self, field='document_number', value='NEW-ID', reason='Corrección verificada por empleado', **extra):
        return self.post('/api/v1/profile/change-request', {'field': field, 'value': value, 'reason': reason, **extra})

    def review(self, pk, state='Aprobada'):
        self.login(self.hr)
        return self.post(f'/api/v1/workflows/requests/{pk}/review', {'estado': state, 'observacion': 'Revisado por RRHH'})

    def test_filled_columns_cannot_be_modified_or_cleared_in_either_mode(self):
        self.employee.telefono = '123'
        self.employee.banco = 'Vigente'
        self.employee.jornada_horas = Decimal('0.00')
        self.employee.save()
        for required in [False, True]:
            with self.settings(PROFILE_REVIEW_REQUIRED=required):
                for changes in [dict(phone='456'), dict(phone=None), dict(document_number='OTHER'),
                                dict(display_name='Otro nombre'), dict(workday_hours=8),
                                dict(employee_data={'banco': None}), dict(employee_data={'banco': 'Nuevo'})]:
                    response = self.update(**changes)
                    self.assertEqual(response.status_code, 403, response.data)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.telefono, '123')
        self.assertEqual(self.employee.banco, 'Vigente')
        self.assertEqual(self.employee.jornada_horas, 0)
        self.assertFalse(Tramite.objects.exists())
        self.assertFalse(Notificacion.objects.exists())

    def test_cannot_mix_a_locked_edit_with_completion_of_empty_fields(self):
        self.assertEqual(self.update(document_number='Changed', phone='Do not save').status_code, 403)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.telefono)

    def test_blank_fill_then_lock_and_noop_preserves_existing_fields(self):
        self.employee.telefono = '   '
        self.employee.save()
        self.assertEqual(self.update(phone='123', employee_data={'banco': 'Nuevo'}).status_code, 200)
        self.assertEqual(self.update().status_code, 200)
        self.assertEqual(self.update(phone='456').status_code, 403)
        self.assertEqual(self.update(employee_data={'banco': ''}).status_code, 403)

    def test_hr_own_profile_is_not_exempt_from_lock(self):
        self.hr.empleado_id = self.employee.pk
        self.hr.save()
        self.login(self.hr)
        self.assertEqual(self.update(display_name='Sin revisión').status_code, 403)

    def test_source_only_values_also_lock_without_writing_trilay(self):
        source = Empleado.objects.create(nombre='Origen', apellido='Fuente', telefono='Original')
        self.owner.empleado_id = None
        self.owner.empleado2_id = source.pk
        self.owner.save()
        self.assertEqual(self.update(phone='Changed').status_code, 403)
        pk = self.correct('phone', 'Corrected').data['id']
        self.assertEqual(self.review(pk).status_code, 200)
        self.login(self.owner)
        self.assertEqual(self.profile()['phone'], 'Corrected')
        source.refresh_from_db()
        self.assertEqual(source.telefono, 'Original')

    def test_correction_notifies_hr_and_applies_only_after_approval(self):
        response = self.correct()
        self.assertEqual(response.status_code, 201, response.data)
        item = Tramite.objects.get(pk=response.data['id'])
        self.assertEqual(item.datos['reason'], 'Corrección verificada por empleado')
        self.assertEqual(item.cambios[0]['before'], 'TEST-1')
        self.assertEqual(item.cambios[0]['after'], 'NEW-ID')
        notice = Notificacion.objects.get(tipo='tramite_rrhh')
        self.assertEqual(notice.usuario_id, self.hr.pk)
        self.assertEqual(notice.referencia_id, item.pk)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.dni, 'TEST-1')
        self.assertEqual(self.update(document_number='NEW-ID').status_code, 403)
        self.employee.banco = 'Cambio ajeno a la solicitud'
        self.employee.save()
        self.assertEqual(self.review(item.pk).status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.dni, 'NEW-ID')
        self.assertEqual(self.employee.banco, 'Cambio ajeno a la solicitud')
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.owner.pk, tipo='tramite_personal').exists())
        self.owner.refresh_from_db()
        self.assertEqual(self.owner.usuario, 'persona')
        self.login(self.owner)
        self.assertEqual(self.update(document_number='Another').status_code, 403)

    def test_rejection_and_cancellation_preserve_current_data(self):
        pk = self.correct().data['id']
        self.assertEqual(self.review(pk, 'Rechazada').status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.dni, 'TEST-1')
        self.login(self.owner)
        pk = self.correct().data['id']
        self.assertEqual(self.post(f'/api/v1/workflows/requests/{pk}/cancel', {}).status_code, 200)
        self.assertEqual(self.review(pk).status_code, 409)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.dni, 'TEST-1')

    def test_new_endpoint_is_targeted_and_does_not_allow_hierarchy_or_identity_injection(self):
        for field in ['supervisor_id', 'employee_state', 'employee_id', 'role', 'unknown',
                      'employee_data.supervisor', 'employee_data.id', 'employee_data.password_hash']:
            self.assertEqual(self.correct(field, '1').status_code, 400, field)
        self.assertEqual(self.correct(employee_id=self.other_employee.pk).status_code, 400)
        self.assertEqual(self.correct(reason='').status_code, 400)
        self.assertEqual(self.correct('phone', '123').status_code, 400)  # vacío: usar formulario
        self.assertEqual(self.correct(value='TEST-1').status_code, 400)  # sin cambio
        self.assertEqual(self.correct(value=self.other_employee.dni).status_code, 409)
        self.assertFalse(Tramite.objects.exists())

    def test_extra_multiline_and_date_corrections(self):
        from datetime import date
        self.employee.salud_reporte = 'Anterior\nsegunda línea'
        self.employee.fecha_egreso = date(2026, 1, 1)
        self.employee.save()
        for field, value in [('employee_data.salud_reporte', 'Nuevo\nreporte'), ('employee_data.fecha_egreso', '2026-02-01')]:
            self.login(self.owner)
            response = self.correct(field, value)
            self.assertEqual(response.status_code, 201, response.data)
            self.assertEqual(self.review(response.data['id']).status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.salud_reporte, 'Nuevo\nreporte')
        self.assertEqual(self.employee.fecha_egreso, date(2026, 2, 1))

    def test_pending_duplicate_and_stale_value_conflicts_fail_closed(self):
        pk = self.correct().data['id']
        self.assertEqual(self.correct(value='Different').status_code, 409)
        self.employee.dni = 'RRHH changed it'
        self.employee.save()
        self.assertEqual(self.review(pk).status_code, 409)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.dni, 'RRHH changed it')

    def test_correction_of_zero_is_not_a_noop_and_stale_null_is_detected(self):
        self.employee.jornada_horas = Decimal('0.00')
        self.employee.save()
        response = self.correct('workday_hours', 8)
        self.assertEqual(response.status_code, 201, response.data)
        self.employee.jornada_horas = None
        self.employee.save()
        self.assertEqual(self.review(response.data['id']).status_code, 409)

    def test_correction_requires_installed_workflow_and_transactional_audit(self):
        from tramites.services import NeedsMigration
        with patch('tramites.services.ensure_ready', side_effect=NeedsMigration()):
            self.assertEqual(self.correct().status_code, 503)
        with patch('core.audit.Auditoria.objects.create', side_effect=ValueError('synthetic')):
            with self.assertRaises(ValueError):
                self.correct()
        self.assertFalse(Tramite.objects.exists())
        self.assertFalse(Notificacion.objects.exists())

    def test_other_users_cannot_read_or_approve_and_self_approval_is_denied(self):
        pk = self.correct().data['id']
        for user in [self.owner, self.other, self.make_user('manager-correction', 'gerencia')]:
            self.login(user)
            self.assertEqual(self.post(f'/api/v1/workflows/requests/{pk}/review', {'estado': 'Aprobada'}).status_code, 403)
            if user != self.owner:
                self.assertEqual(self.client.get(f'/api/v1/workflows/requests/{pk}').status_code, 403)
        self.hr.empleado_id = self.employee.pk
        self.hr.save()
        self.assertEqual(self.review(pk).status_code, 403)

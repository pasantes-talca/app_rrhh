from core.testing import OfflineTestCase
from notificaciones.models import Notificacion
from tramites.models import Tramite
from usuarios.models import Rol
from .tests import ProfileTests


class SupervisorProtectionTests(OfflineTestCase):
    profile = ProfileTests.profile
    update = ProfileTests.update

    def test_profile_cannot_assign_replace_or_clear_supervisor_in_either_mode(self):
        for review in (False, True):
            for original, proposed in ((None, self.other_employee.pk), (self.other_employee.pk, None),
                                       (self.other_employee.pk, self.employee.pk)):
                self.employee.supervisor_id = original
                self.employee.save(update_fields=['supervisor_id'])
                with self.subTest(review=review, original=original, proposed=proposed), self.settings(PROFILE_REVIEW_REQUIRED=review):
                    response = self.update(supervisor_id=proposed, phone='No guardar')
                    self.assertEqual(response.status_code, 400)
                    self.employee.refresh_from_db()
                    self.assertEqual(self.employee.supervisor_id, original)
                    self.assertIsNone(self.employee.telefono)
        self.assertFalse(Tramite.objects.exists())
        self.assertFalse(Notificacion.objects.exists())

    def test_source_supervisor_text_is_read_only_and_forged_payload_rejected(self):
        field = next(row for row in self.client.get('/api/v1/profile/catalogs').json()['employee_fields'] if row['column'] == 'supervisor')
        self.assertTrue(field['read_only'])
        for review in (False, True):
            with self.settings(PROFILE_REVIEW_REQUIRED=review):
                self.assertEqual(self.update(employee_data={'supervisor': 'Otra persona'}).status_code, 400)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.supervisor)

    def test_current_supervisor_can_be_preserved_while_other_data_changes(self):
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save(update_fields=['supervisor_id'])
        self.assertEqual(self.update(phone='Nuevo contacto').status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.supervisor_id, self.other_employee.pk)
        self.assertEqual(self.employee.telefono, 'Nuevo contacto')

    def test_source_only_account_cannot_propose_supervisor(self):
        self.owner.empleado_id = None
        self.owner.save(update_fields=['empleado_id'])
        with self.settings(PROFILE_REVIEW_REQUIRED=True):
            self.assertEqual(self.update(supervisor_id=self.other_employee.pk).status_code, 400)
        self.assertFalse(Tramite.objects.exists())

    def test_only_hr_management_can_assign_supervisor_and_cycles_remain_forbidden(self):
        self.roles['supervisor'] = Rol.objects.create(nombre='supervisor')
        path = f'/api/v1/workflows/employees/{self.employee.pk}/supervisor'
        for user in (self.owner, self.make_user('jefe', 'supervisor'), self.make_user('manager', 'gerencia')):
            self.login(user)
            self.assertEqual(self.post(path, {'supervisor_id': self.other_employee.pk}).status_code, 403)
        self.login(self.hr)
        self.assertEqual(self.post(path, {'supervisor_id': self.other_employee.pk}).status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.supervisor_id, self.other_employee.pk)
        self.assertEqual(self.post(f'/api/v1/workflows/employees/{self.other_employee.pk}/supervisor',
                                  {'supervisor_id': self.employee.pk}).status_code, 400)

    def test_old_pending_profile_request_cannot_apply_supervisor_change(self):
        for payload in ({'supervisor_id': self.other_employee.pk}, {'employee_data': {'supervisor': 'Otro'}}):
            item = Tramite.objects.create(clase='perfil', titulo='Solicitud anterior', usuario_id=self.owner.pk,
                empleado_id=self.employee.pk, datos={'payload': payload}, cambios=[])
            self.login(self.hr)
            self.assertEqual(self.post(f'/api/v1/workflows/requests/{item.pk}/review', {'estado': 'Aprobada'}).status_code, 400)
            item.refresh_from_db()
            self.assertEqual(item.estado, 'Pendiente')
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.supervisor_id)
        self.assertIsNone(self.employee.supervisor)

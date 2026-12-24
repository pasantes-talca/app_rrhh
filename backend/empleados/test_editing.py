from unittest.mock import patch
from django.db import IntegrityError
from django.utils import timezone
from core.testing import OfflineTestCase
from administracion.models import Auditoria
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy, EmpleadoSupervisor
from licencias.supervision import supervised_employee_ids, supervisor_users
from perfil.models import Empresa, Sector
from usuarios.models import PermisoUsuario, Usuario


class EmployeeEditingTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.company = Empresa.objects.create(nombre='Oeste')
        self.sector = Sector.objects.create(nombre='Administración')
        EmpleadoLegacy.objects.update(empresa_id=self.company.pk)
        self.employee.refresh_from_db()
        self.employee.telefono = 'Anterior'
        self.employee.banco = 'Banco anterior'
        self.employee.save(update_fields=['telefono', 'banco'])
        self.login(self.hr)
        self.path = f'/api/v1/employees/{self.employee.pk}/edit'
        self.supervisor_path = f'/api/v1/employees/{self.employee.pk}/supervisor'

    def editor(self):
        response = self.client.get(self.path)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def update(self, data, version=None, headers=None):
        return self.client.patch(self.path, {'version': version or self.editor()['version'], 'data': data}, format='json', **(self.headers if headers is None else headers))

    def assign(self, employee_id, supervisor_id):
        return self.client.patch(f'/api/v1/employees/{employee_id}/supervisor', {'supervisor_id': supervisor_id}, format='json', **self.headers)

    def test_hr_edits_existing_and_empty_columns_in_master_not_trilay_or_accounts(self):
        source = Empleado.objects.create(id_usuario=405, nombre='Nombre réplica', cod_usuario='synthetic-edit-source')
        original_users = list(Usuario.objects.order_by('pk').values('pk', 'usuario', 'password', 'nombre_mostrar', 'correo'))
        view = self.editor()
        self.assertTrue(view['can_edit'])
        self.assertEqual(view['values']['telefono'], 'Anterior')
        self.assertEqual(view['values']['employee_data']['banco'], 'Banco anterior')
        response = self.update({'telefono': 'Nuevo teléfono', 'sector_id': self.sector.pk, 'correo': 'nuevo@example.invalid',
                                'employee_data': {'banco': 'Banco nuevo', 'plaza': 'Salta', 'fecha_egreso': '2027-06-01'}})
        self.assertEqual(response.status_code, 200, response.content)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.telefono, 'Nuevo teléfono')
        self.assertEqual(self.employee.banco, 'Banco nuevo')
        self.assertEqual(self.employee.plaza, 'Salta')
        self.assertEqual(self.employee.fecha_egreso.isoformat(), '2027-06-01')
        self.assertEqual(self.employee.sector_id, self.sector.pk)
        self.assertIsNotNone(self.employee.actualizado_en)
        self.assertNotEqual(response.json()['version'], view['version'])
        self.assertEqual(Auditoria.objects.filter(modulo='empleados', accion='datos_actualizados').count(), 1)
        source.refresh_from_db()
        self.assertEqual(source.nombre, 'Nombre réplica')
        self.assertEqual(list(Usuario.objects.order_by('pk').values('pk', 'usuario', 'password', 'nombre_mostrar', 'correo')), original_users)

    def test_can_clear_nullable_values_without_changing_unsent_fields_or_logging_values(self):
        self.assertEqual(self.update({'telefono': None, 'employee_data': {'banco': None}}).status_code, 200)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.telefono)
        self.assertIsNone(self.employee.banco)
        self.assertEqual(self.employee.dni, 'TEST-1')
        self.assertNotIn('Anterior', Auditoria.objects.filter(accion='datos_actualizados').get().detalle)

    def test_roles_individual_permissions_and_csrf_are_enforced_for_private_edit_data(self):
        for user in [self.owner, self.make_user('gerencia-edit', 'gerencia')]:
            self.login(user)
            self.assertEqual(self.client.get(self.path).status_code, 403)
            self.assertEqual(self.client.patch(self.path, {'version': '0'*64, 'data': {'telefono': 'No'}}, format='json', **self.headers).status_code, 403)
            self.assertEqual(self.assign(self.employee.pk, self.other_employee.pk).status_code, 403)
        self.login(self.hr)
        snapshot = self.editor()
        self.assertEqual(self.update({'telefono': 'No'}, snapshot['version'], headers={}).status_code, 403)
        self.assertEqual(self.client.patch(self.supervisor_path, {'supervisor_id': self.other_employee.pk}, format='json').status_code, 403)
        PermisoUsuario.objects.create(usuario=self.hr, modulo='empleados', accion='consultar', permitido=True, actualizado_en=timezone.now())
        self.login(self.hr)
        self.assertFalse(self.editor()['can_edit'])
        self.assertEqual(self.update({'telefono': 'No'}, snapshot['version']).status_code, 403)
        self.assertEqual(self.assign(self.employee.pk, self.other_employee.pk).status_code, 403)
        admin = self.make_user('admin-edit', 'administrador')
        self.login(admin)
        self.assertEqual(self.update({'telefono': 'Administrador'}).status_code, 200)

    def test_identity_duplicates_invalid_catalogs_bad_dates_and_unknown_fields_do_not_save(self):
        self.other_employee.cuil = 'CUIL-OTRA'
        self.other_employee.save(update_fields=['cuil'])
        cases = [({'dni': self.other_employee.dni}), ({'legajo': self.other_employee.legajo}), ({'cuil': 'CUIL-OTRA'}),
                 {'empresa_id': 999999}, {'sector_id': 999999}, {'puesto_id': 999999}, {'jornada_id': 999999},
                 {'fecha_nacimiento': 'mal'}, {'correo': 'mal'}, {'dni': ''}, {'nombre_apellido': '  '},
                 {'jornada_horas': -1}, {'jornada_horas': 25}, {'id': 999}, {'estado': 'Baja'},
                 {'supervisor_id': self.other_employee.pk}, {'password': 'No'}, {'usuario_trilay': 'No'},
                 {'employee_data': {'id': '999'}}, {'employee_data': {'supervisor': 'No'}},
                 {'employee_data': {'numero_tarjeta': 'No'}}, {'employee_data': {'fecha_egreso': 'mal'}}, ['invalid']]
        for data in cases:
            with self.subTest(data=data):
                self.assertEqual(self.update(data).status_code, 400)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.telefono, 'Anterior')
        self.assertIsNone(self.employee.supervisor_id)
        self.assertFalse(Auditoria.objects.filter(accion='datos_actualizados').exists())

    def test_stale_version_preserves_newer_data_and_empty_patch_is_a_noop(self):
        snapshot = self.editor()
        self.assertEqual(self.update({}).status_code, 200)
        self.assertFalse(Auditoria.objects.filter(accion='datos_actualizados').exists())
        self.employee.telefono = 'Cambio concurrente'
        self.employee.save(update_fields=['telefono'])
        response = self.update({'telefono': 'No sobrescribir'}, snapshot['version'])
        self.assertEqual(response.status_code, 409)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.telefono, 'Cambio concurrente')

    def test_unique_database_conflict_rolls_back_changes_and_audit(self):
        with patch('empleados.editing.record', side_effect=IntegrityError('synthetic conflict')):
            self.assertEqual(self.update({'telefono': 'No guardar'}).status_code, 409)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.telefono, 'Anterior')

    def test_scope_limits_reads_writes_supervisor_and_destination_company(self):
        outside = Empresa.objects.create(nombre='PCM')
        self.other_employee.empresa_id = outside.pk
        self.other_employee.save(update_fields=['empresa_id'])
        with self.settings(LIMITED_MANAGEMENT_USERS=(self.hr.usuario,)):
            self.assertEqual(self.client.get(f'/api/v1/employees/{self.other_employee.pk}/edit').status_code, 404)
            self.assertEqual(self.update({'empresa_id': outside.pk}).status_code, 403)
            self.assertEqual(self.update({'empresa_id': None}).status_code, 403)
            self.assertEqual(self.assign(self.employee.pk, self.other_employee.pk).status_code, 404)
            self.assertNotIn(outside.pk, [row['id'] for row in self.editor()['catalogs']['companies']])

    def test_supervisor_assignment_is_explicit_changes_workflows_and_does_not_modify_accounts(self):
        self.assertEqual(self.assign(self.employee.pk, self.other_employee.pk).status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.supervisor_id, self.other_employee.pk)
        self.assertEqual(set(supervisor_users(self.employee.pk).values_list('pk', flat=True)), {self.other.pk})
        self.assertIn(self.employee.pk, supervised_employee_ids(self.other))
        self.assertEqual(self.editor()['supervisor_name'], self.other_employee.nombre_apellido)
        self.assertTrue(self.editor()['supervisor_has_account'])
        self.assertEqual(self.assign(self.employee.pk, None).status_code, 200)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.supervisor_id)

    def test_supervisor_rejects_self_cycles_inactive_external_and_unknown_targets(self):
        self.assertEqual(self.assign(self.employee.pk, self.employee.pk).status_code, 400)
        self.assertEqual(self.assign(self.employee.pk, 999999).status_code, 404)
        self.assertEqual(self.assign(self.employee.pk, self.other_employee.pk).status_code, 200)
        self.assertEqual(self.assign(self.other_employee.pk, self.employee.pk).status_code, 400)
        self.other_employee.estado = 'Inactivo'
        self.other_employee.save(update_fields=['estado'])
        self.assign(self.employee.pk, None)
        self.assertEqual(self.assign(self.employee.pk, self.other_employee.pk).status_code, 404)
        self.other_employee.estado = 'Activo'
        self.other_employee.empresa_id = Empresa.objects.create(nombre='Consultora Bakim').pk
        self.other_employee.save(update_fields=['estado', 'empresa_id'])
        self.assertEqual(self.assign(self.employee.pk, self.other_employee.pk).status_code, 404)

    def test_editor_is_independent_from_workflow_tables_and_keeps_inactive_current_catalog(self):
        self.company.activo = False
        self.company.save(update_fields=['activo'])
        self.assertIn(self.company.pk, [item['id'] for item in self.editor()['catalogs']['companies']])
        self.assertEqual(self.update({'empresa_id': self.company.pk, 'telefono': 'Cambio válido'}).status_code, 200)

    def test_editor_reports_shared_supervision_without_picking_a_primary(self):
        self.owner.empleado2_id=1001
        self.owner.save(update_fields=['empleado2_id'])
        self.other.empleado2_id=1002
        self.other.save(update_fields=['empleado2_id'])
        extra=EmpleadoLegacy.objects.create(nombre_apellido='Supervisora compartida',dni='SHARED-SYNTHETIC',empresa_id=self.company.pk,estado='Activo')
        account=self.make_user('supervisora-compartida','empleado',extra.pk)
        account.empleado2_id=1003
        account.save(update_fields=['empleado2_id'])
        for source in [1002,1003]:
            EmpleadoSupervisor.objects.create(empleado2_id=1001,supervisor_empleado2_id=source,activo=True)
        result=self.editor()
        self.assertIsNone(result['supervisor_id'])
        self.assertEqual({row['id'] for row in result['shared_supervisors']},{self.other_employee.pk,extra.pk})
        self.assertTrue(result['supervisor_has_account'])
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.supervisor_id)
        self.assertEqual(self.assign(self.employee.pk,self.other_employee.pk).status_code,200)
        self.assertEqual(self.editor()['shared_supervisors'],[])
        self.assertEqual(EmpleadoSupervisor.objects.filter(activo=True).count(),2)

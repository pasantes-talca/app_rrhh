from datetime import date, time
from unittest.mock import patch

from django.utils import timezone
from core.testing import OfflineTestCase
from horas_extra.models import HoraExtra
from licencias.models import EmpleadoLegacy, SolicitudLicencia, TipoLicencia
from perfil.models import Empresa
from usuarios.models import PermisoUsuario, UsuarioRol
from .models import Tramite


class ApprovalInboxTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        west = Empresa.objects.create(nombre='Oeste')
        self.employee.empresa_id = west.pk
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save()
        self.kind = TipoLicencia.objects.create(nombre='Enfermedad confidencial', activo=True)
        self.vacation = TipoLicencia.objects.create(nombre='Vacaciones', activo=True)

    def leave(self, **overrides):
        data = dict(empleado=self.employee, tipo_licencia=self.kind, estado='Pendiente', estado_supervisor='Pendiente',
                    fecha_desde=date(2027, 1, 1), fecha_hasta=date(2027, 1, 2), creado_en=timezone.now(), motivo='Diagnóstico privado')
        return SolicitudLicencia.objects.create(**{**data, **overrides})

    def inbox(self, user, params=''):
        self.login(user)
        response = self.client.get('/api/v1/workflows/inbox'+params)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        return response.json()

    def test_supervisor_sees_only_direct_team_in_its_stage_no_private_details(self):
        mine = self.leave()
        vacation = self.leave(tipo_licencia=self.vacation)
        self.leave(empleado=self.other_employee)
        self.leave(estado_supervisor='Aprobada')
        self.leave(estado='Rechazada')
        data = self.inbox(self.other)
        self.assertTrue(data['can_review'])
        self.assertEqual({row['key'] for row in data['items']}, {f'licencia-{mine.pk}', f'licencia-{vacation.pk}'})
        self.assertTrue(all(row['stage']=='Revisión del supervisor' for row in data['items']))
        self.assertNotIn('Diagnóstico privado', str(data))
        self.assertNotIn(self.kind.nombre, str(data))
        self.assertNotIn('tramite-', str(data))
        self.assertEqual(self.inbox(self.owner)['items'], [])

    def test_approval_moves_from_supervisor_to_hr_and_disappears_after_final_resolution(self):
        item = self.leave()
        self.assertEqual(self.inbox(self.hr)['total'], 0)
        self.login(self.other)
        response = self.post(f'/api/v1/licenses/{item.pk}/supervisor-resolution', {'decision':'Aprobada'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.inbox(self.other)['total'], 0)
        data = self.inbox(self.hr)
        self.assertEqual(data['total'], 1)
        self.assertEqual(data['items'][0]['stage'], 'Revisión de RRHH')
        self.assertIn('vista=gestion', data['items'][0]['url'])
        response = self.post(f'/api/v1/licenses/{item.pk}/hr-resolution', {'decision':'Aprobada'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.inbox(self.hr)['total'], 0)

    def test_hr_can_also_be_supervisor_but_never_sees_own_requests_for_approval(self):
        UsuarioRol.objects.create(usuario=self.other, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        self.leave()
        self.leave(empleado=self.other_employee, estado_supervisor='Aprobada')
        Tramite.objects.create(clase='perfil', titulo='Propia por otra cuenta', usuario_id=self.owner.pk, empleado_id=self.other_employee.pk)
        data = self.inbox(self.other)
        self.assertEqual(data['total'], 1)
        self.assertEqual(data['items'][0]['stage'], 'Revisión del supervisor')

    def test_hr_inbox_unifies_profile_documents_and_overtime_not_self_or_resolved(self):
        for kind in ['perfil','documento','legajo']:
            Tramite.objects.create(clase=kind, titulo=kind, usuario_id=self.owner.pk, empleado_id=self.employee.pk,
                                  datos={'payload': {'secret':'privado'}}, cambios=[{'before':'privado'}])
        Tramite.objects.create(clase='perfil', titulo='Falta respaldo', usuario_id=self.owner.pk, estado='Falta documentación')
        Tramite.objects.create(clase='perfil', titulo='Resuelta', usuario_id=self.owner.pk, estado='Aprobada')
        Tramite.objects.create(clase='perfil', titulo='Propia', usuario_id=self.hr.pk)
        HoraExtra.objects.create(empleado=self.employee, cargador=self.owner, fecha=date(2027,1,1), estado='Pendiente RRHH', creado_en=timezone.now())
        manager = self.make_user('gerente-solicitante', 'gerencia', self.employee.pk)
        HoraExtra.objects.create(empleado=self.employee, cargador=manager, fecha=date(2027,1,2), estado='Pendiente RRHH', creado_en=timezone.now())
        HoraExtra.objects.create(empleado=self.employee, cargador=self.hr, fecha=date(2027,1,3), hora_desde=time(8), estado='Importado', creado_en=timezone.now())
        data = self.inbox(self.hr)
        self.assertEqual(data['total'], 5)
        self.assertNotIn('privado', str(data))
        self.assertEqual(self.inbox(self.other)['total'], 0)
        self.assertFalse(self.inbox(self.owner)['can_review'])

    def test_individual_permissions_and_nominal_company_scope_are_not_bypassed(self):
        self.leave(estado_supervisor='Aprobada')
        user = self.make_user('salonso', 'recursos_humanos')
        pcm = Empresa.objects.create(nombre='PCM')
        excluded = EmpleadoLegacy.objects.create(nombre_apellido='Fuera de alcance', dni='TEST-PCM', empresa_id=pcm.pk)
        self.leave(empleado=excluded, estado_supervisor='Aprobada')
        data = self.inbox(user)
        self.assertEqual(data['total'], 1)
        self.assertNotIn('Fuera de alcance', str(data))
        PermisoUsuario.objects.create(usuario=user, modulo='licencias', accion='consultar', permitido=True, actualizado_en=timezone.now())
        self.assertEqual(self.inbox(user)['total'], 0)

    def test_inbox_is_paginated_and_does_not_require_workflow_tables_for_leave_approvals(self):
        for i in range(8):
            self.leave()
        first = self.inbox(self.other)
        second = self.inbox(self.other, '?page=2')
        self.assertEqual((first['total'],len(first['items']),len(second['items'])), (8,6,2))
        self.assertFalse({row['key'] for row in first['items']} & {row['key'] for row in second['items']})
        with patch('tramites.inbox.tables_ready', return_value=False):
            data = self.inbox(self.other)
        self.assertEqual(data['total'], 8)
        self.assertTrue(data['notice'])

from django.utils import timezone
from core.testing import OfflineTestCase
from .models import SolicitudLicencia, TipoLicencia
from notificaciones.models import Notificacion
from usuarios.models import UsuarioRol


class LeaveApprovalWorkflowTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.kind=TipoLicencia.objects.create(nombre='Enfermedad',activo=True,requiere_adjunto=False)
        self.employee.supervisor_id=self.other_employee.pk
        self.employee.save()

    def create_leave(self):
        self.login(self.owner)
        response=self.post('/api/v1/licenses/upload',dict(type_id=self.kind.pk,date_from='2027-01-10',date_to='2027-01-11',days=2))
        self.assertEqual(response.status_code,201,response.data)
        return SolicitudLicencia.objects.get(pk=response.data['id'])

    def decide(self,item,user,stage='supervisor',decision='Aprobada'):
        self.login(user)
        return self.post(f'/api/v1/licenses/{item.pk}/{stage}-resolution',{'decision':decision,'observation':'Observación sintética'})

    def test_master_supervisor_receives_review_and_hr_receives_initial_notice(self):
        item=self.create_leave()
        self.assertEqual(item.estado_supervisor,'Pendiente')
        self.assertEqual(set(Notificacion.objects.filter(referencia_tipo='license_supervisor').values_list('usuario_id',flat=True)),{self.other.pk})
        self.assertEqual(set(Notificacion.objects.filter(referencia_tipo='license_received').values_list('usuario_id',flat=True)),{self.hr.pk})
        self.login(self.hr)
        notice=self.client.get('/api/v1/notifications').json()[0]
        self.assertIn('pendiente de supervisión',notice['title'])
        self.assertIn('referencia='+str(item.pk),notice['target_url'])
        self.assertIn('vista=gestion',notice['target_url'])
        self.login(self.other)
        row=self.client.get('/api/v1/licenses').json()[0]
        self.assertTrue(row['can_supervisor_resolve'])
        self.assertFalse(row['can_hr_resolve'])

    def test_initial_notice_includes_additional_hr_roles_but_not_inactive_or_requester(self):
        additional=self.make_user('rrhh-adicional','empleado')
        UsuarioRol.objects.create(usuario=additional,rol=self.roles['recursos_humanos'],creado_en=timezone.now())
        inactive=self.make_user('rrhh-inactivo','recursos_humanos')
        inactive.activo=False
        inactive.save()
        UsuarioRol.objects.create(usuario=self.owner,rol=self.roles['recursos_humanos'],creado_en=timezone.now())
        item=self.create_leave()
        self.assertEqual(set(Notificacion.objects.filter(referencia_id=item.pk,referencia_tipo='license_received').values_list('usuario_id',flat=True)),{self.hr.pk,additional.pk})

    def test_attachment_is_optional_even_when_historical_catalog_requires_it(self):
        self.kind.requiere_adjunto=True
        self.kind.save()
        item=self.create_leave()
        self.assertFalse(item.archivo_adjunto)
        row=self.client.get('/api/v1/licenses/types').json()[0]
        self.assertFalse(row['attachment_required'])

    def test_optional_attachment_is_still_saved_and_invalid_file_is_rejected(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from pathlib import Path
        payload=dict(type_id=self.kind.pk,date_from='2027-01-10',date_to='2027-01-11',days=2)
        bad=SimpleUploadedFile('test.exe',b'test',content_type='application/octet-stream')
        response=self.client.post('/api/v1/licenses/upload',{**payload,'attachment':bad},format='multipart',**self.headers)
        self.assertEqual(response.status_code,415)
        self.assertFalse(SolicitudLicencia.objects.exists())
        upload=SimpleUploadedFile('test.pdf',b'%PDF-1.4\nsynthetic',content_type='application/pdf')
        response=self.client.post('/api/v1/licenses/upload',{**payload,'attachment':upload},format='multipart',**self.headers)
        self.assertEqual(response.status_code,201,response.data)
        item=SolicitudLicencia.objects.get(pk=response.data['id'])
        self.assertTrue(response.data['has_attachment'])
        self.assertTrue(Path(item.archivo_adjunto).is_file())

    def test_supervisor_then_hr_approve_and_notify_both(self):
        item=self.create_leave()
        self.assertEqual(self.decide(item,self.hr,'hr').status_code,409)
        self.assertEqual(self.decide(item,self.other).status_code,200)
        item.refresh_from_db()
        self.assertEqual(item.estado,'Pendiente')
        self.assertEqual(item.estado_supervisor,'Aprobada')
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.hr.pk,referencia_tipo='license_hr').exists())
        self.assertEqual(self.decide(item,self.hr,'hr').status_code,200)
        self.assertEqual(set(Notificacion.objects.filter(referencia_tipo='license').values_list('usuario_id',flat=True)),{self.owner.pk,self.other.pk})
        item.refresh_from_db()
        self.assertEqual(item.estado,'Aprobada')
        self.assertEqual(item.aprobado_por,self.hr.pk)
        self.assertEqual(self.decide(item,self.hr,'hr').status_code,409)

    def test_supervisor_then_hr_reject_and_notify_both(self):
        item=self.create_leave()
        self.decide(item,self.other)
        self.assertEqual(self.decide(item,self.hr,'hr','Rechazada').status_code,200)
        item.refresh_from_db()
        self.assertEqual(item.estado,'Rechazada')
        self.assertEqual(set(Notificacion.objects.filter(referencia_tipo='license').values_list('usuario_id',flat=True)),{self.owner.pk,self.other.pk})

    def test_supervisor_rejection_ends_request_and_notifies_both(self):
        item=self.create_leave()
        self.assertEqual(self.decide(item,self.other,decision='Rechazada').status_code,200)
        item.refresh_from_db()
        self.assertEqual(item.estado,'Rechazada')
        self.assertEqual(set(Notificacion.objects.filter(referencia_tipo='license_supervisor_result').values_list('usuario_id',flat=True)),{self.owner.pk,self.other.pk})
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.hr.pk,referencia_tipo='license_received').exists())
        self.assertFalse(Notificacion.objects.filter(usuario_id=self.hr.pk,referencia_tipo='license_hr').exists())

    def test_unrelated_user_and_owner_cannot_resolve_as_supervisor(self):
        item=self.create_leave()
        for user in (self.owner,self.hr,self.make_user('ajeno','empleado')):
            self.assertEqual(self.decide(item,user).status_code,403)

    def test_no_supervisor_notifies_hr_but_cannot_skip_first_stage(self):
        self.employee.supervisor_id=None
        self.employee.save()
        item=self.create_leave()
        self.assertEqual(item.estado_supervisor,'Sin asignar')
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.hr.pk,referencia_tipo='license_no_supervisor').exists())
        for decision in ('Aprobada','Rechazada'):
            self.assertEqual(self.decide(item,self.hr,'hr',decision).status_code,409)
        self.employee.supervisor_id=self.other_employee.pk
        self.employee.save()
        self.assertEqual(self.decide(item,self.other).status_code,200)

    def test_hr_who_is_also_supervisor_can_complete_only_its_current_stage(self):
        UsuarioRol.objects.create(usuario=self.other,rol=self.roles['recursos_humanos'],creado_en=timezone.now())
        item=self.create_leave()
        self.login(self.other)
        row=self.client.get('/api/v1/licenses').json()[0]
        self.assertTrue(row['can_supervisor_resolve'])
        self.assertFalse(row['can_hr_resolve'])
        self.assertEqual(self.decide(item,self.other).status_code,200)

    def test_hr_cannot_resolve_own_request(self):
        self.hr.empleado_id=self.employee.pk
        self.hr.save()
        item=self.create_leave()
        self.decide(item,self.other)
        self.assertEqual(self.decide(item,self.hr,'hr').status_code,403)

    def test_supervisor_buttons_and_api_respect_individual_approval_permissions(self):
        from usuarios.models import PermisoUsuario
        item=self.create_leave()
        PermisoUsuario.objects.create(usuario=self.other,modulo='licencias',accion='consultar',permitido=True,actualizado_en=timezone.now())
        self.login(self.other)
        row=self.client.get('/api/v1/licenses').json()[0]
        self.assertFalse(row['can_supervisor_resolve'])
        self.assertEqual(self.decide(item,self.other).status_code,403)

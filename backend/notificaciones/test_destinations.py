from datetime import date
from django.utils import timezone
from core.testing import OfflineTestCase
from documentos.models import Documento,TipoDocumento,Recibo
from licencias.models import TipoLicencia,SolicitudLicencia
from usuarios.models import PermisoUsuario
from .models import Notificacion


class NotificationDestinationTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.kind=TipoDocumento.objects.create(nombre='Documento',creado_en=timezone.now())
        self.document=Documento.objects.create(empleado=self.employee,tipo=self.kind,cargador=self.owner,
            nombre_documento='Documento sintetico',nombre_archivo='synthetic.pdf',ruta_archivo='synthetic.pdf',
            visible_empleado=False,estado='Activo',creado_en=timezone.now())

    def notice(self,user=None,kind='documento_rrhh',reference=None):
        return Notificacion.objects.create(usuario_id=(user or self.hr).pk,titulo='Aviso sintetico',mensaje='Mensaje',
            tipo='documento',referencia_tipo=kind,referencia_id=self.document.pk if reference is None else reference,
            leida=False,creado_en=timezone.now())

    def notices(self,user):
        self.login(user)
        response=self.client.get('/api/v1/notifications')
        self.assertEqual(response.status_code,200)
        return response.json()

    def test_hr_document_target_identifies_document_and_employee(self):
        for alias in ['documento_rrhh','documento','documento_empleado']:
            self.notice(kind=alias)
        for item in self.notices(self.hr):
            self.assertTrue(item['target_url'].startswith('/documentos?'))
            self.assertIn('referencia='+str(self.document.pk),item['target_url'])
            self.assertIn('empleado='+str(self.employee.pk),item['target_url'])
            self.assertIn('Documento sintetico',item['target_label'])
            self.assertIn(self.employee.nombre_apellido,item['target_label'])

    def test_unavailable_deleted_or_unknown_reference_never_redirects(self):
        self.notice(reference=999999)
        self.notice(kind='https://external.invalid')
        self.assertTrue(all(item['target_url'] is None for item in self.notices(self.hr)))

    def test_wrong_employee_never_gets_confidential_document_metadata(self):
        self.notice(user=self.other)
        item=self.notices(self.other)[0]
        self.assertIsNone(item['target_url'])
        self.assertIsNone(item['target_label'])

    def test_owner_of_notification_only_and_reading_does_not_grant_access(self):
        private=self.notice(user=self.hr)
        self.notice(user=self.other)
        self.notices(self.owner)
        self.assertEqual(self.client.get('/api/v1/notifications').json(),[])
        self.assertEqual(self.post(f'/api/v1/notifications/{private.pk}/read',{}).status_code,404)
        private.refresh_from_db()
        self.assertFalse(private.leida)

    def test_read_notification_keeps_destination_available(self):
        row=self.notice()
        self.notices(self.hr)
        self.assertEqual(self.post(f'/api/v1/notifications/{row.pk}/read',{}).status_code,204)
        data=self.client.get('/api/v1/notifications').json()[0]
        self.assertTrue(data['read'])
        self.assertIsNotNone(data['target_url'])

    def test_granular_permission_does_not_leak_destination(self):
        self.notice(user=self.owner)
        for module in ['notificaciones']:
            PermisoUsuario.objects.create(usuario=self.owner,modulo=module,accion='consultar',permitido=True,actualizado_en=timezone.now())
        self.assertIsNone(self.notices(self.owner)[0]['target_url'])

    def test_direct_document_filter_keeps_existing_access_controls(self):
        self.login(self.hr)
        response=self.client.get(f'/api/v1/documents?document_id={self.document.pk}')
        self.assertEqual([r['id'] for r in response.json()],[self.document.pk])
        self.login(self.other)
        self.assertEqual(self.client.get(f'/api/v1/documents?document_id={self.document.pk}').json(),[])

    def test_unsigned_receipt_opens_receipts_not_pdf(self):
        receipt=Recibo.objects.create(documento=self.document,empleado=self.employee,periodo='2026-12',hash_archivo='a'*64,
            publicado_por=self.hr.pk,estado='Pendiente',creado_en=timezone.now())
        self.notice(user=self.owner,kind='recibo_sueldo',reference=receipt.pk)
        item=self.notices(self.owner)[0]
        self.assertEqual(item['target_url'],f'/recibos?referencia={receipt.pk}')
        self.assertEqual(self.client.get(f'/api/v1/documents/receipts/{receipt.pk}/file').status_code,503)

    def test_vacation_target_uses_management_view_only_for_authorized_roles(self):
        kind=TipoLicencia.objects.create(nombre='Vacaciones',activo=True)
        leave=SolicitudLicencia.objects.create(empleado=self.employee,tipo_licencia=kind,fecha_desde=date(2027,1,10),fecha_hasta=date(2027,1,12),
            cantidad_dias=3,estado='Pendiente',estado_supervisor='Sin asignar',creado_en=timezone.now())
        manager=self.make_user('manager','gerencia')
        self.notice(user=manager,kind='license_hr',reference=leave.pk)
        item=self.notices(manager)[0]
        self.assertIn('/vacaciones?',item['target_url'])
        self.assertIn('vista=gestion',item['target_url'])
        self.assertIn('year=2027',item['target_url'])
        self.notice(user=self.owner,kind='licencia',reference=leave.pk)
        self.assertIn('vista=personal',self.notices(self.owner)[0]['target_url'])

    def test_gerencia_does_not_get_medical_leave_target(self):
        kind=TipoLicencia.objects.create(nombre='Enfermedad',activo=True)
        leave=SolicitudLicencia.objects.create(empleado=self.employee,tipo_licencia=kind,fecha_desde=date(2027,1,10),fecha_hasta=date(2027,1,12),
            cantidad_dias=3,estado='Pendiente',estado_supervisor='No requerido',creado_en=timezone.now())
        manager=self.make_user('manager','gerencia')
        self.notice(user=manager,kind='license_hr',reference=leave.pk)
        self.assertIsNone(self.notices(manager)[0]['target_url'])

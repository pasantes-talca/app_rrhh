from django.test import override_settings
from django.utils import timezone
from core.testing import OfflineTestCase
from .models import Documento, Recibo, TipoDocumento, Firma, ConfirmacionNominal, Desafio


@override_settings(PAYROLL_RECEIPTS_ENABLED=False, RECEIPT_PASSKEY_ENABLED=True)
class ReceiptsPendingTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        now = timezone.now()
        kind = TipoDocumento.objects.create(nombre='Recibo de sueldo',creado_en=now)
        self.document = Documento.objects.create(empleado=self.employee,tipo=kind,nombre_documento='Recibo sintético',
            ruta_archivo='no-debe-leerse.pdf',visible_empleado=True,estado='Activo',cargador=self.hr,creado_en=now)
        self.receipt = Recibo.objects.create(documento=self.document,empleado=self.employee,periodo='2026-12',
            hash_archivo='a'*64,estado='Pendiente',publicado_por=self.hr.pk,creado_en=now)

    def test_all_roles_cannot_publish_sign_or_download_even_via_document_url(self):
        for user in (self.owner,self.hr,self.make_user('gerente','gerencia'),self.make_user('admin','administrador')):
            self.login(user)
            for url in ('/api/v1/documents/receipts/list',f'/api/v1/documents/receipts/{self.receipt.pk}/file',
                        f'/api/v1/documents/files/{self.document.pk}'):
                response = self.client.get(url)
                self.assertEqual(response.status_code,503,(user.usuario,url,response.data))
                self.assertIn('Próximamente',str(response.data))
            for url in ('/api/v1/documents/receipts',f'/api/v1/documents/receipts/{self.receipt.pk}/confirm-name',
                        f'/api/v1/documents/receipts/{self.receipt.pk}/respond',
                        f'/api/v1/documents/receipts/{self.receipt.pk}/passkeys/options',
                        f'/api/v1/documents/receipts/{self.receipt.pk}/passkeys/verify',
                        '/api/v1/documents/passkeys/options','/api/v1/documents/passkeys/verify'):
                self.assertEqual(self.post(url,{}).status_code,503,(user.usuario,url))
        self.receipt.refresh_from_db()
        self.assertEqual(self.receipt.estado,'Pendiente')
        self.assertEqual(Recibo.objects.count(),1)
        self.assertEqual(Documento.objects.count(),1)
        for model in (Firma,ConfirmacionNominal,Desafio):
            self.assertFalse(model.objects.exists())

    def test_profile_status_and_dashboard_do_not_offer_pending_workflow(self):
        status = self.client.get('/api/v1/documents/passkeys/status')
        self.assertEqual(status.status_code,200)
        self.assertFalse(status.json()['released'])
        self.assertFalse(status.json()['ready'])
        self.assertFalse(status.json()['enabled'])
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['pending_receipts'],0)
        self.assertEqual(self.client.get('/api/v1/documents').status_code,200)

from datetime import date, timedelta
from unittest.mock import patch
from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from core.testing import OfflineTestCase
from documentos.models import TipoDocumento, Documento
from licencias.models import SolicitudLicencia, TipoLicencia
from noticias.models import Noticia
from perfil.models import Empresa
from usuarios.models import PermisoUsuario
from .models import Tramite, RequisitoLegajo, LecturaComunicacion, ConstanciaVacaciones, LineaBaseProyecto


class WorkflowTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.override_review = self.settings(PROFILE_REVIEW_REQUIRED=True)
        self.override_review.enable()
        self.addCleanup(self.override_review.disable)
        self.kind = TipoDocumento.objects.create(nombre='Documento sintético', activo=True, creado_en=timezone.now())

    def profile_change(self, **changes):
        value = self.client.get('/api/v1/profile').json()
        from perfil.columns import EDITABLE_EXTRA
        for key in ['username','employee_id','source_employee2','has_photo','pending_review','change_request_id']:
            value.pop(key, None)
        value['employee_data'] = {key:val for key,val in value['employee_data'].items() if key in EDITABLE_EXTRA}
        value.update(changes)
        return self.client.put('/api/v1/profile', value, format='json', **self.headers)

    def rule(self, **values):
        return RequisitoLegajo.objects.create(titulo='DNI de prueba', clase='documento', tipo_documento_id=self.kind.pk,
            actualizado_por=self.hr.pk, **values)

    def submit(self, rule, values=None, upload=True):
        import json
        body = {'requirement_id':rule.pk,'values':json.dumps(values or {}),'confirmed':'true'}
        if upload:
            body['attachment'] = SimpleUploadedFile('synthetic.txt', b'synthetic file')
        return self.client.post('/api/v1/workflows/onboarding/submit', body, format='multipart', **self.headers)

    def review(self, pk, state='Aprobada', note='Verificado'):
        self.login(self.hr)
        return self.post(f'/api/v1/workflows/requests/{pk}/review', {'estado':state,'observacion':note})

    def test_profile_submission_does_not_write_master_until_hr_approval(self):
        response=self.profile_change(phone='Nuevo',employee_data={'banco':'Banco sintético'})
        self.assertEqual(response.status_code,202,response.data)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.telefono)
        self.assertIsNone(self.employee.banco)
        pk=response.data['change_request_id']
        self.assertEqual(Tramite.objects.get(pk=pk).cambios[0]['label'],'Teléfono')
        self.assertEqual(self.review(pk).status_code,200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.telefono,'Nuevo')
        self.assertEqual(self.employee.banco,'Banco sintético')
        self.assertEqual(Tramite.objects.get(pk=pk).eventos.count(),2)

    def test_rejection_leaves_original_values_unchanged(self):
        pk=self.profile_change(phone='No guardar').data['change_request_id']
        self.assertEqual(self.review(pk,'Rechazada').status_code,200)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.telefono)

    def test_duplicate_profile_noop_and_self_approval(self):
        self.assertEqual(self.profile_change().status_code,200)
        self.assertFalse(Tramite.objects.exists())
        pk=self.profile_change(phone='Pendiente').data['change_request_id']
        self.assertEqual(self.profile_change(phone='Otra').status_code,409)
        self.login(self.hr)
        self.hr.empleado_id=self.employee.pk
        self.hr.save(update_fields=['empleado_id'])
        pk2=self.profile_change(phone='Own').data['change_request_id']
        self.assertEqual(self.post(f'/api/v1/workflows/requests/{pk2}/review',{'estado':'Aprobada'}).status_code,403)

    def test_concurrent_master_change_prevents_silent_overwrite(self):
        pk=self.profile_change(phone='Solicitud').data['change_request_id']
        self.employee.telefono='RRHH actualizó antes'
        self.employee.save(update_fields=['telefono'])
        self.assertEqual(self.review(pk).status_code,409)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.telefono,'RRHH actualizó antes')
        self.assertEqual(Tramite.objects.get(pk=pk).estado,'Pendiente')

    def test_second_account_of_same_employee_cannot_self_approve(self):
        pk=self.profile_change(phone='Pendiente').data['change_request_id']
        self.hr.empleado_id=self.employee.pk
        self.hr.save(update_fields=['empleado_id'])
        self.assertEqual(self.review(pk).status_code,403)

    def test_profile_supervisor_cannot_form_indirect_cycle(self):
        self.other_employee.supervisor_id=self.employee.pk
        self.other_employee.save(update_fields=['supervisor_id'])
        self.assertEqual(self.profile_change(supervisor_id=self.other_employee.pk).status_code,400)
        self.assertFalse(Tramite.objects.exists())

    def test_unrelated_master_change_is_preserved_on_approval(self):
        pk=self.profile_change(phone='Solicitud').data['change_request_id']
        self.employee.banco='Banco vigente'
        self.employee.save(update_fields=['banco'])
        self.assertEqual(self.review(pk).status_code,200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.banco,'Banco vigente')

    def test_current_uniqueness_is_rechecked_when_approving(self):
        pk=self.post('/api/v1/profile/change-request', {'field':'document_number','value':'AVAILABLE','reason':'Corrección solicitada'}).data['id']
        self.other_employee.dni='AVAILABLE'
        self.other_employee.save(update_fields=['dni'])
        self.assertEqual(self.review(pk).status_code,409)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.dni,'TEST-1')

    def test_cancelled_request_can_be_replaced_without_erasing_history(self):
        pk=self.profile_change(phone='Primera').data['change_request_id']
        self.assertEqual(self.post(f'/api/v1/workflows/requests/{pk}/cancel',{}).status_code,200)
        self.assertEqual(self.profile_change(phone='Segunda').status_code,202)
        self.assertEqual(Tramite.objects.get(pk=pk).estado,'Cancelada')

    def test_other_employee_and_manager_cannot_read_private_profile_changes(self):
        pk=self.profile_change(employee_data={'cbu':'PRIVADO'}).data['change_request_id']
        for user in [self.other,self.make_user('manager','gerencia')]:
            self.login(user)
            self.assertEqual(self.client.get(f'/api/v1/workflows/requests/{pk}').status_code,403)
            self.assertEqual(self.client.get('/api/v1/workflows/requests').json()['total'],0)

    def test_missing_database_upgrade_fails_closed_not_direct_save(self):
        from .services import NeedsMigration
        with patch('tramites.services.ensure_ready',side_effect=NeedsMigration()):
            self.assertEqual(self.profile_change(phone='No guardar').status_code,503)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.telefono)

    def test_existing_read_views_stay_available_before_installation(self):
        row=Noticia.objects.create(titulo='Aviso previo',contenido='Texto',visible_todos=True,creado_en=timezone.now())
        pk=self.submit(self.rule()).data['id']
        with patch('tramites.services.tables_ready',return_value=False):
            news=self.client.get('/api/v1/news')
            docs=self.client.get('/api/v1/documents')
            self.assertEqual(news.status_code,200)
            self.assertEqual(docs.status_code,200)
            self.assertFalse(news.json()[0]['requires_acknowledgement'])
            self.assertIsNone(docs.json()[0]['review_status'])
            self.assertEqual(self.client.get('/api/v1/workflows/requests').status_code,503)

    def test_source_only_profile_is_approved_into_private_profile_not_master(self):
        self.owner.empleado_id=None
        self.owner.save(update_fields=['empleado_id'])
        pk=self.profile_change(phone='Personal').data['change_request_id']
        self.assertEqual(self.review(pk).status_code,200)
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/profile').json()['phone'],'Personal')

    def test_document_submission_approval_and_checklist(self):
        rule=self.rule()
        before=self.client.get('/api/v1/workflows/onboarding').json()
        self.assertEqual(before['missing'],1)
        response=self.submit(rule)
        self.assertEqual(response.status_code,201,response.data)
        pk=response.data['id']
        self.assertEqual(self.submit(rule).status_code,409)
        self.assertEqual(self.review(pk).status_code,200)
        self.login(self.owner)
        self.assertTrue(self.client.get('/api/v1/workflows/onboarding').json()['complete'])
        file=self.client.get(f'/api/v1/workflows/requests/{pk}/attachment')
        self.assertEqual(b''.join(file.streaming_content),b'synthetic file')

    def test_missing_file_company_and_required_form_fields(self):
        rule=self.rule()
        self.assertEqual(self.submit(rule,upload=False).status_code,400)
        rule.empresa_id=9999
        rule.save(update_fields=['empresa_id'])
        self.assertEqual(self.submit(rule).status_code,404)
        rule.empresa_id=None
        rule.campos=[{'key':'name','label':'Nombre','type':'text','required':True}]
        rule.save(update_fields=['empresa_id','campos'])
        self.assertEqual(self.submit(rule).status_code,400)
        self.assertEqual(self.submit(rule,{'injected':'x'}).status_code,400)

    def test_new_requirement_version_does_not_reuse_old_approval(self):
        rule=self.rule()
        pk=self.submit(rule).data['id']
        self.review(pk)
        rule.version+=1
        rule.save(update_fields=['version'])
        self.login(self.owner)
        result=self.client.get('/api/v1/workflows/onboarding').json()
        self.assertFalse(result['complete'])
        self.assertEqual(result['items'][0]['status'],'Faltante')

    def test_archived_or_mutated_document_cannot_be_validated(self):
        pk=self.submit(self.rule()).data['id']
        row=Tramite.objects.get(pk=pk)
        Documento.objects.filter(pk=row.documento_id).update(estado='Archivado')
        self.assertEqual(self.review(pk).status_code,409)
        self.assertEqual(self.review(pk,'Rechazada','Documento archivado').status_code,200)

    def test_requirement_change_while_pending_does_not_approve_old_version(self):
        rule=self.rule()
        pk=self.submit(rule).data['id']
        rule.version=2
        rule.save(update_fields=['version'])
        self.assertEqual(self.review(pk).status_code,409)
        self.login(self.owner)
        replacement=self.submit(rule)
        self.assertEqual(replacement.status_code,201)
        self.assertNotEqual(replacement.data['id'],pk)
        self.assertEqual(Tramite.objects.get(pk=pk).estado,'Cancelada')

    def test_missing_documentation_and_resubmission_preserves_old_events(self):
        rule=self.rule()
        pk=self.submit(rule).data['id']
        self.assertEqual(self.review(pk,'Falta documentación','No es legible').status_code,200)
        self.login(self.owner)
        self.assertEqual(self.submit(rule).status_code,201)
        self.assertEqual(Tramite.objects.get(pk=pk).estado,'Cancelada')
        self.assertEqual(Tramite.objects.get(pk=pk).eventos.count(),3)

    def test_configuration_requires_hr_and_validated_declaration_text(self):
        data={'titulo':'Declaración de prueba','clase':'declaracion','requiere_archivo':False,'obligatorio':True,'activo':True,'texto':'Declaro los datos','campos':[],'instrucciones':'','referencia_validacion':''}
        self.assertEqual(self.post('/api/v1/workflows/requirements',data).status_code,403)
        self.login(self.hr)
        self.assertEqual(self.post('/api/v1/workflows/requirements',data).status_code,400)
        data['referencia_validacion']='Validación sintética para prueba'
        response=self.post('/api/v1/workflows/requirements',data)
        self.assertEqual(response.status_code,201,response.data)
        self.login(self.owner)
        rule=RequisitoLegajo.objects.get(pk=response.data['id'])
        self.assertEqual(self.submit(rule,upload=False).status_code,201)

    def test_pdf_preserves_declared_values_and_is_private(self):
        pk=self.profile_change(phone='Valor sintético').data['change_request_id']
        pdf=self.client.get(f'/api/v1/workflows/requests/{pk}/pdf')
        self.assertEqual(pdf.status_code,200)
        self.assertEqual(pdf['Cache-Control'],'private, no-store')
        self.assertTrue(b''.join(pdf.streaming_content).startswith(b'%PDF'))

    def test_audit_failure_rolls_back_approval_and_data(self):
        pk=self.profile_change(phone='No persistir').data['change_request_id']
        self.login(self.hr)
        with patch('core.audit.Auditoria.objects.create',side_effect=ValueError('synthetic failure')):
            with self.assertRaises(ValueError):
                self.post(f'/api/v1/workflows/requests/{pk}/review',{'estado':'Aprobada'})
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.telefono)
        self.assertEqual(Tramite.objects.get(pk=pk).estado,'Pendiente')

    def test_paginated_unified_list_shows_all_requests(self):
        for i in range(35):
            Tramite.objects.create(clase='documento',titulo=f'Solicitud {i}',usuario_id=self.owner.pk,empleado_id=self.employee.pk)
        first=self.client.get('/api/v1/workflows/requests').json()
        second=self.client.get('/api/v1/workflows/requests?page=2').json()
        self.assertEqual(first['total'],35)
        self.assertEqual(len(first['items']),30)
        self.assertEqual(len(second['items']),5)
        self.assertFalse({r['id'] for r in first['items']}&{r['id'] for r in second['items']})

    def test_communication_confirmation_is_explicit_idempotent_and_versioned(self):
        row=Noticia.objects.create(titulo='Aviso',contenido='Primera versión',visible_todos=True,creado_en=timezone.now())
        path=f'/api/v1/workflows/communications/noticia/{row.pk}'
        value=self.client.get(path).json()
        self.assertFalse(LecturaComunicacion.objects.exists())
        self.assertEqual(self.post(path,{'confirmed':False,'version_hash':value['version_hash']}).status_code,400)
        self.assertEqual(self.post(path,{'confirmed':True,'version_hash':value['version_hash']}).status_code,200)
        self.assertEqual(self.post(path,{'confirmed':True,'version_hash':value['version_hash']}).status_code,200)
        self.assertEqual(LecturaComunicacion.objects.count(),1)
        row.contenido='Segunda versión'
        row.save(update_fields=['contenido'])
        self.assertFalse(self.client.get(path).json()['confirmed'])
        self.assertEqual(self.post(path,{'confirmed':True,'version_hash':value['version_hash']}).status_code,400)

    def test_communication_audience_and_readers_restricted(self):
        row=Noticia.objects.create(titulo='Privado',contenido='No ver',visible_todos=False,empresa_id=9999,creado_en=timezone.now())
        path=f'/api/v1/workflows/communications/noticia/{row.pk}'
        self.assertEqual(self.client.get(path).status_code,404)
        self.assertEqual(self.client.get(path+'/readers').status_code,403)
        self.assertEqual(self.client.get('/api/v1/workflows/communications/manual/0').status_code,404)

    def test_manual_has_no_confirmation_or_tracking_endpoint_for_any_role(self):
        for user in [self.owner,self.hr,self.make_user('gerencia-manual','gerencia'),
                     self.make_user('admin-manual','administrador')]:
            with self.subTest(role=user.rol.nombre):
                self.login(user)
                self.assertEqual(self.client.get('/api/v1/worker-handbook').status_code,200)
                path='/api/v1/workflows/communications/manual/0'
                self.assertEqual(self.client.get(path).status_code,404)
                self.assertIn(self.post(path,{'confirmed':True,'version_hash':'a'*64}).status_code,(404,405))
                self.assertEqual(self.client.get(path+'/readers').status_code,404)
        self.assertFalse(LecturaComunicacion.objects.exists())

    def test_project_metrics_endpoint_removed_for_every_role(self):
        for user in [self.owner,self.hr,self.make_user('proyecto-gerencia','gerencia'),
                     self.make_user('proyecto-admin','administrador')]:
            self.login(user)
            self.assertEqual(self.client.get('/api/v1/workflows/project').status_code,404)
            self.assertIn(self.post('/api/v1/workflows/project',{}).status_code,(404,405))
        self.assertFalse(LineaBaseProyecto.objects.exists())

    def test_retired_project_module_keeps_historical_baselines_without_exposing_them(self):
        baseline=LineaBaseProyecto.objects.create(desde=date(2026,1,1),hasta=date(2027,12,31),registrado_por=self.hr.pk,referencia='Medición sintética',datos={'formularios_antes':100,'formularios_ahora':20})
        self.login(self.hr)
        response=self.client.get(f'/api/v1/workflows/project?baseline={baseline.pk}')
        self.assertEqual(response.status_code,404)
        self.assertNotContains(response,'Medición sintética',status_code=404)
        baseline.refresh_from_db()
        self.assertEqual(baseline.datos,{'formularios_antes':100,'formularios_ahora':20})
        self.assertEqual(LineaBaseProyecto.objects.count(),1)

    def test_supervisor_assignment_refuses_cycles_and_non_hr(self):
        path=f'/api/v1/workflows/employees/{self.employee.pk}/supervisor'
        self.assertEqual(self.post(path,{'supervisor_id':self.other_employee.pk}).status_code,403)
        self.login(self.hr)
        self.assertEqual(self.post(path,{'supervisor_id':self.other_employee.pk}).status_code,200)
        other=f'/api/v1/workflows/employees/{self.other_employee.pk}/supervisor'
        self.assertEqual(self.post(other,{'supervisor_id':self.employee.pk}).status_code,400)

    def test_vacations_cannot_skip_supervisor_and_certificate_archived(self):
        kind=TipoLicencia.objects.create(nombre='Vacaciones',activo=True)
        row=SolicitudLicencia.objects.create(empleado=self.employee,tipo_licencia=kind,fecha_desde=date(2027,1,2),fecha_hasta=date(2027,1,3),cantidad_dias=2,estado='Pendiente',estado_supervisor='Sin asignar',creado_en=timezone.now())
        self.login(self.hr)
        self.assertEqual(self.post(f'/api/v1/vacations/requests/{row.pk}/hr-resolution',{'decision':'Aprobada'}).status_code,409)
        self.login(self.owner)
        result=self.post(f'/api/v1/vacations/requests/{row.pk}/certificate',{})
        self.assertEqual(result.status_code,200)
        self.assertTrue(b''.join(result.streaming_content).startswith(b'%PDF'))
        self.assertTrue(ConstanciaVacaciones.objects.filter(licencia_id=row.pk).exists())

    def test_hr_nominal_scope_applies_to_private_workflow(self):
        user=self.make_user('salonso','recursos_humanos')
        other=Empresa.objects.create(nombre='PCM',activo=True)
        self.employee.empresa_id=other.pk
        self.employee.save(update_fields=['empresa_id'])
        pk=self.profile_change(phone='Confidencial').data['change_request_id']
        self.login(user)
        self.assertEqual(self.client.get(f'/api/v1/workflows/requests/{pk}').status_code,404)
        self.assertEqual(self.client.get('/api/v1/workflows/requests?management=true').json()['total'],0)

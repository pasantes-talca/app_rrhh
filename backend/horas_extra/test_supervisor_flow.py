from datetime import date
from io import BytesIO
from zipfile import ZipFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy, EmpleadoSupervisor
from notificaciones.models import Notificacion
from perfil.models import Empresa
from .models import HoraExtra
from .reports import export_archive


class OvertimeSupervisorFlowTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        override=self.settings(OVERTIME_TEST_OPERATOR_IDS=(self.employee.pk,))
        override.enable();self.addCleanup(override.disable)
        west=Empresa.objects.create(nombre='Oeste',tarifa_lav=10,tarifa_sab=20,tarifa_dom_fer=30)
        self.employee.supervisor_id=self.other_employee.pk
        self.employee.empresa_id=west.pk
        self.employee.plaza='Mendoza'
        self.employee.cuil='20-12345678-9'
        self.employee.jornada_horas=8
        self.employee.save()

    def submit(self, day='2026-12-01'):
        self.login(self.owner)
        response=self.post('/api/v1/overtime',{'date':day,'hours':'1.25','reason':'Declaración sintética'})
        self.assertEqual(response.status_code,201,response.content)
        return response.json()['id']

    def resolve(self, pk, user, stage='supervisor', decision='approve'):
        self.login(user)
        return self.post(f'/api/v1/overtime/{pk}/'+('supervisor-' if stage=='supervisor' else '')+decision,{})

    def test_manual_requires_both_approvals_and_notifications_follow_the_stage(self):
        pk=self.submit()
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.other.pk,referencia_tipo='horas_extra_supervisor',referencia_id=pk).exists())
        self.assertFalse(Notificacion.objects.filter(usuario_id=self.hr.pk,referencia_id=pk).exists())
        for stage in ('supervisor','hr'):
            self.assertEqual(self.resolve(pk,self.owner,stage).status_code,403)
        self.assertEqual(self.resolve(pk,self.hr,'hr').status_code,409)
        self.assertEqual(self.client.get('/api/v1/overtime/export').status_code,404)
        self.assertEqual(self.resolve(pk,self.other).status_code,200)
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.hr.pk,referencia_tipo='horas_extra_rrhh',referencia_id=pk).exists())
        self.login(self.hr)
        self.assertEqual(self.client.get('/api/v1/overtime/export').status_code,404)
        inbox=self.client.get('/api/v1/workflows/inbox').json()
        self.assertIn(f'horas-{pk}',[row['key'] for row in inbox['items']])
        self.assertEqual(self.resolve(pk,self.hr,'hr').status_code,200)
        response=self.client.get('/api/v1/overtime/export?source=manual&from=2026-12-01&to=2026-12-01')
        self.assertEqual(response.status_code,200)
        self.assertIn('impresion_rrhh.xlsx',ZipFile(BytesIO(b''.join(response.streaming_content))).namelist())
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.other.pk,referencia_tipo='horas_extra',referencia_id=pk).exists())

    def test_supervisor_only_sees_direct_team_and_cannot_import_or_export(self):
        pk=self.submit()
        outsider=EmpleadoLegacy.objects.create(nombre_apellido='Fuera del equipo',dni='SYNTHETIC-OUTSIDE',estado='Activo')
        foreign=HoraExtra.objects.create(empleado=outsider,fecha=date(2026,12,1),cantidad_horas=2,creado_en=timezone.now())
        self.login(self.other)
        me=self.client.get('/api/v1/auth/me').json()
        self.assertTrue(me['can_review_overtime']);self.assertFalse(me['can_request_overtime'])
        self.assertEqual([row['id'] for row in self.client.get('/api/v1/overtime').json()['items']],[pk])
        self.assertEqual(self.post(f'/api/v1/overtime/{foreign.pk}/supervisor-approve',{}).status_code,403)
        self.assertEqual(self.client.get('/api/v1/overtime/export').status_code,403)
        self.assertEqual(self.post('/api/v1/overtime/import',{}).status_code,403)
        target=self.client.get('/api/v1/notifications').json()[0]['target_url']
        self.assertIn(f'referencia={pk}',target)

    def test_rejections_missing_supervisor_and_repeated_decisions_never_reach_sheets(self):
        pk=self.submit()
        self.assertEqual(self.resolve(pk,self.other,decision='reject').status_code,200)
        self.assertEqual(self.resolve(pk,self.other).status_code,403)
        self.assertEqual(self.resolve(pk,self.hr,'hr').status_code,409)
        pk=self.submit('2026-12-02')
        self.resolve(pk,self.other)
        self.assertEqual(self.resolve(pk,self.hr,'hr','reject').status_code,200)
        self.assertEqual(self.client.get('/api/v1/overtime/export').status_code,404)
        self.employee.supervisor_id=None;self.employee.save()
        pk=self.submit('2026-12-03')
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.hr.pk,referencia_tipo='horas_extra_sin_supervisor',referencia_id=pk).exists())
        self.assertEqual(self.resolve(pk,self.hr,'hr').status_code,409)

    def test_reassignment_and_second_account_cannot_bypass_current_relationship(self):
        pk=self.submit()
        second=self.make_user('segunda-cuenta','empleado',self.employee.pk)
        self.assertEqual(self.resolve(pk,second).status_code,403)
        replacement=self.make_user('nuevo-supervisor','empleado',self.other_employee.pk)
        self.employee.supervisor_id=None;self.employee.save()
        self.assertEqual(self.resolve(pk,self.other).status_code,403)
        self.employee.supervisor_id=self.other_employee.pk;self.employee.save()
        self.assertEqual(self.resolve(pk,replacement).status_code,200)

    def test_four_shared_supervisors_can_review_without_a_false_unassigned_alert(self):
        self.employee.supervisor_id=None
        self.employee.save(update_fields=['supervisor_id'])
        self.owner.empleado2_id=1001
        self.owner.save(update_fields=['empleado2_id'])
        self.other.empleado2_id=1002
        self.other.save(update_fields=['empleado2_id'])
        reviewers=[self.other]
        for index in range(3):
            person=EmpleadoLegacy.objects.create(nombre_apellido=f'Supervisor compartido {index}',dni=f'SHARED-{index}',estado='Activo')
            user=self.make_user(f'shared-{index}','empleado',person.pk)
            user.empleado2_id=1003+index
            user.save(update_fields=['empleado2_id'])
            reviewers.append(user)
        for reviewer in reviewers:
            EmpleadoSupervisor.objects.create(empleado2_id=1001,supervisor_empleado2_id=reviewer.empleado2_id,activo=True)
        pk=self.submit()
        self.assertEqual(set(Notificacion.objects.filter(referencia_tipo='horas_extra_supervisor',referencia_id=pk).values_list('usuario_id',flat=True)),{user.pk for user in reviewers})
        self.assertFalse(Notificacion.objects.filter(referencia_tipo='horas_extra_sin_supervisor',referencia_id=pk).exists())
        for reviewer in reviewers:
            self.login(reviewer)
            self.assertTrue(self.client.get('/api/v1/overtime').json()['items'][0]['can_supervisor_resolve'])
        self.assertEqual(self.resolve(pk,reviewers[2]).status_code,200)
        self.assertEqual(self.resolve(pk,reviewers[0]).status_code,403)
        self.assertEqual(HoraExtra.objects.get(pk=pk).estado,'Pendiente RRHH')
        self.assertEqual(self.resolve(pk,self.hr,'hr').status_code,200)

    def import_report(self, day='26/11/26'):
        self.login(self.hr)
        report=f'CUIT,Fecha,Entradas,Salidas,Total Hs\n20-12345678-9,{day},08:00,17:45,09:45\n'
        return self.client.post('/api/v1/overtime/import',{'report':SimpleUploadedFile('veotime.csv',report.encode())},**self.headers)

    def test_veotime_is_ready_without_manual_approval_reimport_is_idempotent_and_download_is_scoped(self):
        response=self.import_report()
        self.assertEqual(response.status_code,200)
        url=response.json()['download_url'];self.assertTrue(url)
        self.assertEqual(HoraExtra.objects.get().estado,'Importado')
        self.assertEqual(self.client.get(url).status_code,200)
        again=self.import_report()
        self.assertEqual((again.json()['created'],again.json()['skipped']),(0,1))
        self.assertEqual(HoraExtra.objects.count(),1)
        admin=self.make_user('otro-gestor','administrador');self.login(admin)
        self.assertEqual(self.client.get(url).status_code,403)
        self.login(self.hr)
        self.assertEqual(self.client.get(url+'alterado').status_code,403)

    def test_manual_and_veotime_for_same_day_do_not_double_pay(self):
        pk=self.submit('2026-11-26')
        response=self.import_report()
        self.assertEqual(response.json()['created'],0)
        self.assertIn('declaración manual',str(response.json()['errors']))
        self.assertEqual(HoraExtra.objects.count(),1)
        self.resolve(pk,self.other,decision='reject')
        self.assertEqual(self.import_report().json()['created'],1)
        self.login(self.owner)
        self.assertEqual(self.post('/api/v1/overtime',{'date':'2026-11-26','hours':1}).status_code,409)

    def test_planillas_split_weeks_without_merging_same_weekday(self):
        records=[HoraExtra.objects.create(empleado=self.employee,fecha=day,cantidad_horas=amount,creado_en=timezone.now())
                 for day,amount in [(date(2026,11,23),1),(date(2026,11,30),2)]]
        archive=ZipFile(export_archive(records))
        self.assertEqual(len(archive.namelist()),4)
        self.assertIn('semana_2026-11-23/impresion_rrhh.xlsx',archive.namelist())
        self.assertIn('semana_2026-11-30/impresion_rrhh.xlsx',archive.namelist())

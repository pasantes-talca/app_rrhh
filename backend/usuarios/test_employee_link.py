from datetime import date
from unittest.mock import patch

from django.utils import timezone
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy, TipoLicencia, SolicitudLicencia
from perfil.models import Empresa
from administracion.models import Auditoria
from usuarios.models import Usuario, PermisoUsuario, UsuarioRol
from .employee_link import candidate, resolve_employee_link, persist_employee_link


class HistoricalEmployeeLinkTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.employee.dni='30123456'
        self.employee.cuil='27-30123456-7'
        self.employee.legajo='132'
        self.employee.usuario_trilay='llocal'
        self.employee.fecha_ingreso=date(2020,1,1)
        self.employee.supervisor_id=self.other_employee.pk
        self.employee.empresa_id=Empresa.objects.create(nombre='Oeste').pk
        self.employee.save()
        self.source=Empleado.objects.create(numero_documento='27301234567',cuil='27301234567',
            numero_legajo='132',cod_usuario='llocal',nombre='Persona',apellido='Sintética')
        self.local=self.make_user('llocal','recursos_humanos')
        self.local.empleado2_id=self.source.pk
        self.local.save(update_fields=['empleado2_id'])
        self.leave=TipoLicencia.objects.create(nombre='Licencia sintética',activo=True)
        self.vacation=TipoLicencia.objects.create(nombre='Vacaciones',activo=True)

    def test_cuil_in_source_document_is_verified_and_read_only_until_login_or_request_post(self):
        before=(self.local.password,self.local.rol_id,self.local.activo,self.employee.nombre_apellido)
        self.assertEqual(candidate(self.local),(self.employee.pk,self.source.pk))
        self.login(self.local)
        session=self.client.get('/api/v1/auth/me').json()
        self.assertEqual(session['employee_id'],self.employee.pk)
        self.local.refresh_from_db()
        self.assertIsNone(self.local.empleado_id)
        response=self.post('/api/v1/licenses/upload',{'type_id':self.leave.pk,'date_from':'2027-01-05','date_to':'2027-01-06','days':2})
        self.assertEqual(response.status_code,201,response.content)
        self.assertEqual(response.data['employee_id'],self.employee.pk)
        self.local.refresh_from_db()
        self.assertEqual(self.local.empleado_id,self.employee.pk)
        self.assertEqual((self.local.password,self.local.rol_id,self.local.activo,self.employee.nombre_apellido),before)
        self.assertTrue(Usuario.objects.filter(pk=self.owner.pk,empleado_id=self.employee.pk).exists())
        self.assertEqual(Auditoria.objects.filter(accion='vinculo_empleado_verificado').count(),1)
        self.assertFalse(persist_employee_link(self.local))
        self.assertEqual(Auditoria.objects.filter(accion='vinculo_empleado_verificado').count(),1)

    def test_every_role_can_request_own_leave_and_vacation_without_management_permissions(self):
        for index,role in enumerate(['empleado','supervisor','recursos_humanos','gerencia','administrador','dual']):
            if role=='supervisor':
                from usuarios.models import Rol
                self.roles['supervisor']=Rol.objects.create(nombre='supervisor')
            self.local.rol=self.roles['gerencia' if role=='dual' else role]
            self.local.empleado_id=None
            self.local.save(update_fields=['rol','empleado_id'])
            if role=='dual':UsuarioRol.objects.create(usuario=self.local,rol=self.roles['recursos_humanos'],creado_en=timezone.now())
            # Grants for some other module must not suppress personal requests.
            PermisoUsuario.objects.get_or_create(usuario=self.local,modulo='noticias',accion='consultar',defaults={'permitido':True,'actualizado_en':timezone.now()})
            self.login(self.local)
            for module in ['licenses','vacations']:
                payload={'type_id':self.leave.pk,'date_from':f'2027-02-{index+1:02}','date_to':f'2027-02-{index+1:02}','days':1,'employee_id':self.other_employee.pk}
                url='/api/v1/licenses/upload'
                if module=='vacations':
                    payload['date_from']=payload['date_to']=f'2027-03-{index+1:02}'
                    url='/api/v1/vacations/requests'
                result=self.post(url,payload)
                self.assertEqual(result.status_code,201,(role,module,result.content))
                self.assertEqual(result.data['employee_id'],self.employee.pk)
                self.assertEqual(result.data['supervisor_status'],'Pendiente')
                self.assertEqual(result.data['status'],'Pendiente')
            self.assertEqual(self.client.get('/api/v1/licenses?scope=mine').status_code,200)
            self.assertEqual(self.client.get('/api/v1/licenses/types?year=2027').status_code,200)
            self.assertEqual(self.client.get('/api/v1/vacations/requests?scope=mine').status_code,200)
            self.assertEqual(self.client.get('/api/v1/vacations/summary?year=2027').status_code,200)
            # No management actions added by enabling personal requests.
            if role not in ['administrador']:
                self.assertEqual(self.post(f'/api/v1/vacations/requests/{result.data["id"]}/hr-resolution',{'decision':'Aprobada'}).status_code,403)

    def test_conflicting_document_ambiguous_matches_and_missing_source_do_not_link(self):
        self.source.numero_documento='39999999'
        self.source.save(update_fields=['numero_documento'])
        self.assertIsNone(candidate(self.local))
        self.source.numero_documento=self.employee.dni
        self.source.save(update_fields=['numero_documento'])
        extra=EmpleadoLegacy.objects.create(nombre_apellido='No fusionar',dni='30.123.456',estado='Activo')
        self.assertIsNone(candidate(self.local))
        extra.delete()
        self.source.numero_legajo='OTRO'
        self.source.save(update_fields=['numero_legajo'])
        self.assertIsNone(candidate(self.local))
        self.local.empleado2_id=999999
        self.assertIsNone(candidate(self.local))

    def test_existing_links_never_reassigned_and_names_alone_never_link(self):
        self.local.empleado_id=self.other_employee.pk
        self.assertIsNone(candidate(self.local))
        self.assertEqual(resolve_employee_link(self.local).empleado_id,self.other_employee.pk)
        no_link=self.make_user('sin-origen','gerencia')
        no_link.nombre_mostrar=self.employee.nombre_apellido
        self.assertIsNone(candidate(no_link))

    def test_explicit_system_username_and_source_username_can_resolve_without_names(self):
        self.local.empleado2_id=None
        self.assertEqual(candidate(self.local),(self.employee.pk,self.source.pk))
        self.source.cod_usuario='old-code'
        self.source.save(update_fields=['cod_usuario'])
        self.assertEqual(candidate(self.local),(self.employee.pk,None))
        self.other_employee.usuario_trilay='llocal'
        self.other_employee.save(update_fields=['usuario_trilay'])
        self.assertIsNone(candidate(self.local))

    def test_verified_external_and_inactive_links_are_still_blocked_by_authentication(self):
        self.employee.estado='Inactivo'
        self.employee.save(update_fields=['estado'])
        self.login(self.local)
        self.assertEqual(self.client.get('/api/v1/auth/me').status_code,403)
        self.employee.estado='Activo'
        self.employee.empresa_id=Empresa.objects.create(nombre='Consultora Bakim').pk
        self.employee.save(update_fields=['estado','empresa_id'])
        self.login(self.local)
        self.assertEqual(self.client.get('/api/v1/auth/me').status_code,403)
        self.local.refresh_from_db()
        self.assertIsNone(self.local.empleado_id)

    def test_login_persists_a_verified_link_without_resetting_password_or_roles(self):
        self.client.logout()
        csrf=self.client.get('/api/v1/auth/csrf').json()['csrf_token']
        response=self.client.post('/api/v1/auth/login',{'username':'llocal','password':'Synthetic!2026'},format='json',HTTP_X_CSRF_TOKEN=csrf,HTTP_ORIGIN='http://localhost:5173')
        self.assertEqual(response.status_code,200,response.content)
        self.local.refresh_from_db()
        self.assertEqual(self.local.empleado_id,self.employee.pk)
        self.assertEqual(response.json()['user']['role'],'recursos_humanos')

    def test_explicit_denial_and_csrf_still_apply(self):
        self.login(self.local)
        payload={'date_from':'2027-01-05','date_to':'2027-01-06'}
        self.assertEqual(self.client.post('/api/v1/vacations/requests',payload,format='json').status_code,403)
        PermisoUsuario.objects.create(usuario=self.local,modulo='vacaciones',accion='crear',permitido=False,actualizado_en=timezone.now())
        self.assertEqual(self.post('/api/v1/vacations/requests',payload).status_code,403)
        self.assertFalse(SolicitudLicencia.objects.exists())

    def test_persistence_and_audit_are_atomic(self):
        with patch('usuarios.employee_link.Auditoria.objects.create',side_effect=RuntimeError('synthetic audit failure')):
            with self.assertRaises(RuntimeError):persist_employee_link(self.local)
        self.local.refresh_from_db()
        self.assertIsNone(self.local.empleado_id)

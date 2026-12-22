from datetime import date
from unittest.mock import patch

from django.db import transaction
from django.utils import timezone
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from notificaciones.models import Notificacion
from usuarios.models import Usuario, UsuarioRol, PermisoUsuario
from .services import apply_snapshot, synchronize
from .notifications import NEW_EMPLOYEE, notify_new_employees
from .trilay_source import _normalize


class OnboardingNotificationTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.make_user('admin-altas', 'administrador')
        self.dual = self.make_user('rrhh-dual', 'gerencia')
        UsuarioRol.objects.create(usuario=self.dual, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        self.limited = self.make_user('salonso', 'recursos_humanos')
        self.inactive = self.make_user('rrhh-inactivo', 'recursos_humanos')
        self.inactive.activo = False
        self.inactive.save()
        self.denied = self.make_user('rrhh-sin-permiso', 'recursos_humanos')
        PermisoUsuario.objects.create(usuario=self.denied, modulo='notificaciones', accion='consultar', permitido=True, actualizado_en=timezone.now())
        PermisoUsuario.objects.create(usuario=self.denied, modulo='empleados', accion='consultar', permitido=False, actualizado_en=timezone.now())

    def source(self, **changes):
        return _normalize({'idUsuario':9001, 'codUsuario':'pnueva', 'nombre':'Persona', 'apellido':'Nueva',
            'numeroDoc':'39.876.543', 'nroLegajo':'NEW-NOTICE', 'cuil':'20-39876543-1',
            'fechaingreso':'22/12/2026', 'email':'persona@example.invalid', 'telefono':'1234567', **changes})

    @staticmethod
    def upsert_fixture(row):
        fields={field.attname for field in Empleado._meta.concrete_fields}-{'id','id_usuario'}
        Empleado.objects.update_or_create(id_usuario=row['id_usuario'], defaults={
            **{key:value for key,value in row.items() if key in fields}, 'presente_en_origen':True})

    def apply(self, row=None):
        with patch('integraciones.services.upsert', side_effect=self.upsert_fixture):
            return apply_snapshot([row or self.source()], 'Synthetic!PRIVATE')

    def test_new_employee_notifies_hr_admin_and_additional_hr_once_with_data_and_working_link(self):
        result = self.apply()
        employee = EmpleadoLegacy.objects.get(dni='39876543')
        notices = Notificacion.objects.filter(tipo=NEW_EMPLOYEE)
        self.assertEqual(result['notificaciones_altas'], 3)
        self.assertEqual(set(notices.values_list('usuario_id',flat=True)), {self.hr.pk,self.admin.pk,self.dual.pk})
        for notice in notices:
            self.assertEqual(notice.referencia_id, employee.pk)
            self.assertFalse(notice.leida)
            for expected in ('Nueva Persona','39876543','20-39876543-1','NEW-NOTICE','22/12/2026',
                             'Sin empresa','Plaza laboral: Sin informar','persona@example.invalid','1234567','pnueva'):
                self.assertIn(expected, notice.mensaje)
            self.assertNotIn('Synthetic!PRIVATE',notice.mensaje)
            self.assertNotIn('password',notice.mensaje)
        for user in (self.hr,self.admin,self.dual):
            self.login(user)
            if user == self.dual:
                self.assertEqual(self.post('/api/v1/company-scope',{'companies':['oeste'],'plazas':[]}).status_code,200)
            data=self.client.get('/api/v1/notifications').json()
            self.assertEqual(len(data),1)
            self.assertEqual(data[0]['target_url'],f'/empleados/{employee.pk}?company=')
            # The frontend turns company= into explicit empty company/plaza/region filters.
            detail=self.client.get(f'/api/v1/employees/{employee.pk}?company=&plaza=&regions=&plazas=')
            self.assertEqual(detail.status_code,200,detail.data)
            self.assertEqual(detail.json()['numero_documento'],'39876543')
        self.assertEqual(self.apply()['notificaciones_altas'],0)
        self.assertEqual(notices.count(),3)

    def test_new_source_reusing_existing_master_notifies_without_overwriting_master(self):
        employee=EmpleadoLegacy.objects.create(nombre_apellido='Nombre validado por RRHH',dni='39876543',estado='Activo',fecha_ingreso=date(2026,1,1))
        result=self.apply()
        self.assertEqual(result['fichas_creadas'],0)
        self.assertEqual(result['notificaciones_altas'],3)
        self.assertIn('Nombre validado por RRHH',Notificacion.objects.get(usuario_id=self.hr.pk).mensaje)
        self.assertIn('01/01/2026',Notificacion.objects.get(usuario_id=self.hr.pk).mensaje)
        self.assertEqual(Notificacion.objects.get(usuario_id=self.hr.pk).referencia_id,employee.pk)

    def test_role_or_permission_revocation_hides_stored_private_data_and_mark_read(self):
        self.apply()
        notice=Notificacion.objects.get(usuario_id=self.hr.pk)
        self.hr.rol=self.roles['empleado']
        self.hr.save()
        self.login(self.hr)
        self.assertEqual(self.client.get('/api/v1/notifications').json(),[])
        self.assertEqual(self.post(f'/api/v1/notifications/{notice.pk}/read',{}).status_code,404)
        self.hr.rol=self.roles['recursos_humanos']
        self.hr.save()
        PermisoUsuario.objects.create(usuario=self.hr,modulo='notificaciones',accion='consultar',permitido=True,actualizado_en=timezone.now())
        PermisoUsuario.objects.create(usuario=self.hr,modulo='empleados',accion='consultar',permitido=False,actualizado_en=timezone.now())
        self.login(self.hr)
        self.assertEqual(self.client.get('/api/v1/notifications').json(),[])

    def test_nominal_restrictions_are_rechecked_after_delivery_and_deletion(self):
        self.apply()
        notice=Notificacion.objects.get(usuario_id=self.hr.pk)
        self.hr.usuario='salonso'
        self.limited.delete()
        self.hr.save()
        self.login(self.hr)
        self.assertEqual(self.client.get('/api/v1/notifications').json(),[])
        employee=EmpleadoLegacy.objects.get(pk=notice.referencia_id)
        employee.delete()
        self.login(self.admin)
        self.assertEqual(self.client.get('/api/v1/notifications').json(),[])

    def test_notification_failure_rolls_back_entire_snapshot_and_never_announces_unsaved_employee(self):
        with patch('integraciones.services.upsert',side_effect=self.upsert_fixture),\
             patch('integraciones.notifications.Notificacion.objects.get_or_create',side_effect=RuntimeError('synthetic failure')),\
             self.assertRaises(RuntimeError):
            apply_snapshot([self.source()],'Synthetic!PRIVATE')
        self.assertFalse(EmpleadoLegacy.objects.filter(dni='39876543').exists())
        self.assertFalse(Empleado.objects.filter(id_usuario=9001).exists())
        self.assertFalse(Usuario.objects.filter(usuario='pnueva').exists())
        self.assertFalse(Notificacion.objects.exists())

    def test_simulation_invalid_identity_and_repeated_direct_notification_do_not_duplicate(self):
        with patch('integraciones.services.fetch_trilay',return_value=[self.source()]):
            synchronize({},apply=False)
        self.assertFalse(Notificacion.objects.exists())
        self.assertEqual(self.apply(self.source(numeroDoc=None))['notificaciones_altas'],0)
        # A separate new origin with a valid identity is an independent event.
        row=self.source(idUsuario=9002)
        self.apply(row)
        employee=EmpleadoLegacy.objects.get(dni='39876543')
        with transaction.atomic():
            self.assertEqual(notify_new_employees([row],{9002:employee.pk}),0)
        self.assertEqual(Notificacion.objects.count(),3)

    def test_inactive_entry_is_announced_without_claiming_login_is_enabled(self):
        self.apply(self.source(fechaegreso='01/01/2020'))
        notice=Notificacion.objects.get(usuario_id=self.hr.pk)
        self.assertIn('Estado laboral: Baja',notice.mensaje)
        self.assertIn('no confirma un acceso habilitado',notice.mensaje)
        self.assertFalse(Usuario.objects.filter(usuario='pnueva').exists())

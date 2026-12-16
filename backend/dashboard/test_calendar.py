"""Calendario con audiencia, alcance y fechas reales; solo fixtures SQLite."""
from datetime import date, datetime, timezone as utc

from django.test import override_settings
from django.utils import timezone

from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy, SolicitudLicencia, TipoLicencia
from noticias.models import Feriado, Noticia
from perfil.models import Empresa
from usuarios.models import PermisoUsuario, UsuarioRol


class CalendarAPITests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.west = Empresa.objects.create(nombre='Oeste')
        self.oelsas = Empresa.objects.create(nombre='Oelsas')
        self.employee.empresa_id = self.west.pk
        self.employee.plaza = 'Mendoza'
        self.employee.save()
        self.other_employee.empresa_id = self.oelsas.pk
        self.other_employee.plaza = 'Salta'
        self.other_employee.save()
        self.vacation = TipoLicencia.objects.create(nombre='Vacaciones', activo=True)
        self.leave = TipoLicencia.objects.create(nombre='Diagnóstico privado sintético', activo=True)

    def events(self, user=None, year=2026, month=12, extra=''):
        if user:
            self.login(user)
        response = self.client.get(f'/api/v1/dashboard?year={year}&month={month}{extra}')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()['calendar_events']

    def news(self, **overrides):
        values = dict(titulo='Noticia sintética', contenido='Contenido privado de prueba',
                      fecha_publicacion=datetime(2026, 12, 16, 15, tzinfo=utc.utc),
                      creado_en=timezone.now())
        return Noticia.objects.create(**{**values, **overrides})

    def request(self, employee=None, kind=None, **overrides):
        values = dict(empleado=employee or self.employee, tipo_licencia=kind or self.vacation,
                      fecha_desde=date(2026, 12, 15), fecha_hasta=date(2026, 12, 17),
                      estado='Pendiente', estado_supervisor='Pendiente', creado_en=timezone.now(),
                      motivo='Motivo confidencial', archivo_adjunto='privado.pdf')
        return SolicitudLicencia.objects.create(**{**values, **overrides})

    def test_every_published_news_appears_without_requiring_important_date(self):
        item = self.news()
        self.assertEqual(self.events(), [dict(date='2026-12-16', title=item.titulo,
            kind='news', url=f'/noticias?referencia={item.pk}')])

    def test_important_date_is_additional_and_deduplicated_when_same_day(self):
        item = self.news(es_fecha_importante=True, fecha_importante=date(2026, 12, 20))
        self.assertEqual([event['date'] for event in self.events()], ['2026-12-16', '2026-12-20'])
        item.fecha_importante = date(2026, 12, 16)
        item.save()
        self.assertEqual(len(self.events()), 1)
        item.fecha_importante = date(2027, 1, 3)
        item.save()
        self.assertEqual([event['date'] for event in self.events(year=2027, month=1)], ['2027-01-03'])

    def test_local_publication_date_and_legacy_created_date_fallback(self):
        self.news(fecha_publicacion=datetime(2027, 1, 1, 1, tzinfo=utc.utc))
        self.news(titulo='Sin timestamp de publicación', fecha_publicacion=None,
                  creado_en=datetime(2026, 12, 1, 2, tzinfo=utc.utc))
        self.assertEqual([event['date'] for event in self.events()], ['2026-12-31'])
        self.assertEqual(self.events(year=2027, month=1), [])
        self.assertEqual([event['date'] for event in self.events(month=11)], ['2026-11-30'])

    def test_drafts_and_other_audiences_do_not_leak_to_employee(self):
        self.news(titulo='Público')
        self.news(titulo='Borrador', estado='Borrador')
        self.news(titulo='Solo otra empresa', visible_todos=False, empresa_id=self.oelsas.pk)
        self.news(titulo='Mi empresa', visible_todos=False, empresa_id=self.west.pk)
        self.news(titulo='Sin audiencia', visible_todos=False)
        self.assertEqual({event['title'] for event in self.events()}, {'Público', 'Mi empresa'})
        self.owner.empleado_id = None
        self.owner.save()
        self.assertEqual(self.events(self.owner), [])

    def test_rh_and_administrator_see_every_day_and_status_not_confidential_details(self):
        vacation = self.request(fecha_desde=date(2026, 11, 30), fecha_hasta=date(2026, 12, 2))
        leave = self.request(self.other_employee, self.leave, estado='Aprobada',
                             fecha_desde=date(2026, 12, 31), fecha_hasta=date(2027, 1, 2))
        self.request(estado='Rechazada')
        self.request(estado='Cancelada')
        for user in [self.hr, self.make_user('admin', 'administrador')]:
            with self.subTest(user=user.usuario):
                events = self.events(user)
                self.assertEqual([event['date'] for event in events], ['2026-12-01', '2026-12-02', '2026-12-31'])
                self.assertEqual([event['kind'] for event in events], ['vacation', 'vacation', 'leave'])
                self.assertIn('Pendiente', events[0]['title'])
                self.assertIn('Aprobada', events[-1]['title'])
                self.assertIn(self.other_employee.nombre_apellido, events[-1]['title'])
                self.assertEqual(events[0]['url'], f'/vacaciones?vista=gestion&referencia={vacation.pk}&year=2026&month=12')
                self.assertEqual(events[-1]['url'], f'/licencias?referencia={leave.pk}&vista=gestion')
                for confidential in [self.leave.nombre, 'Motivo confidencial', 'privado.pdf']:
                    self.assertNotIn(confidential, str(events))
        self.assertEqual([event['date'] for event in self.events(self.hr, year=2027, month=1)], ['2027-01-01', '2027-01-02'])

    def test_only_rh_additional_role_grants_personnel_events_not_management_alone(self):
        self.request()
        self.request(kind=self.leave)
        manager = self.make_user('manager', 'gerencia', self.other_employee.pk)
        self.assertEqual(len(self.events(self.owner)), 6)
        self.assertEqual(self.events(manager), [])
        UsuarioRol.objects.create(usuario=manager, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        self.assertEqual(len(self.events(manager)), 6)

    def test_own_events_visible_for_every_role_without_leaking_other_employees(self):
        vacation = self.request(estado='Aprobada')
        leave = self.request(kind=self.leave, estado='Aprobada')
        self.request(self.other_employee)
        for role in ['empleado', 'gerencia', 'recursos_humanos', 'administrador']:
            user = self.make_user('calendario-'+role, role, self.employee.pk)
            events = self.events(user)
            mine = [event for event in events if 'vista=personal' in event['url']]
            self.assertEqual(len(mine), 6)
            self.assertTrue(any(f'referencia={vacation.pk}&' in event['url'] for event in mine))
            self.assertTrue(any(f'referencia={leave.pk}&' in event['url'] for event in mine))
            if role in ['empleado', 'gerencia']:
                self.assertEqual(len(events), 6)
            else:
                self.assertEqual(len(events), 9)

    def test_management_filter_does_not_hide_own_calendar(self):
        self.hr.empleado_id = self.employee.pk
        self.hr.save()
        UsuarioRol.objects.create(usuario=self.hr, rol=self.roles['gerencia'], creado_en=timezone.now())
        self.request(estado='Aprobada')
        self.request(self.other_employee, self.leave, estado='Aprobada')
        events = self.events(self.hr, extra=f'&companies={self.oelsas.pk}&plazas=salta')
        self.assertEqual(len(events), 6)
        self.assertEqual(sum('vista=personal' in event['url'] for event in events), 3)

    def test_module_restrictions_are_respected_independently(self):
        self.request()
        self.request(kind=self.leave)
        self.news()
        for module in ['dashboard', 'vacaciones']:
            PermisoUsuario.objects.create(usuario=self.hr, modulo=module, accion='consultar',
                                          permitido=True, actualizado_en=timezone.now())
        # Noticias ahora es una capacidad del rol RRHH. Una denegación explícita
        # sigue ocultándola también en el calendario.
        PermisoUsuario.objects.create(usuario=self.hr, modulo='noticias', accion='consultar',
                                      permitido=False, actualizado_en=timezone.now())
        self.assertEqual({event['kind'] for event in self.events(self.hr)}, {'vacation'})

    def test_nominal_scope_and_external_companies_cannot_be_bypassed(self):
        restricted = self.make_user('salonso', 'recursos_humanos')
        UsuarioRol.objects.create(usuario=restricted, rol=self.roles['gerencia'], creado_en=timezone.now())
        self.request()
        self.request(self.other_employee)
        for name in ['PCM', 'Consultora Officient', 'Consultora Bakim']:
            company = Empresa.objects.create(nombre=name)
            employee = EmpleadoLegacy.objects.create(nombre_apellido=name, dni='TEST-'+name,
                                                      empresa_id=company.pk, estado='Activo')
            self.request(employee)
        self.assertEqual(len(self.events(restricted)), 6)
        self.assertEqual(len(self.events(self.hr)), 9)  # PCM permitido a RRHH; consultoras no.
        events = self.events(restricted, extra='&plazas=salta')
        self.assertEqual(len(events), 3)
        self.assertTrue(all(self.other_employee.nombre_apellido in event['title'] for event in events))
        self.assertEqual(self.events(restricted, extra='&company=pcm'), [])

    def test_company_and_plaza_filter_matches_personnel_events(self):
        UsuarioRol.objects.create(usuario=self.hr, rol=self.roles['gerencia'], creado_en=timezone.now())
        self.request()
        self.request(self.other_employee)
        events = self.events(self.hr, extra=f'&companies={self.oelsas.pk}&plazas=salta')
        self.assertEqual(len(events), 3)
        self.assertTrue(all(self.other_employee.nombre_apellido in event['title'] for event in events))

    def test_invalid_ranges_are_ignored_and_long_ranges_bounded_to_selected_month(self):
        self.request(fecha_desde=date(2026, 12, 20), fecha_hasta=date(2026, 12, 15))
        self.request(fecha_desde=date(2020, 1, 1), fecha_hasta=date(2030, 1, 1))
        events = self.events(self.hr)
        self.assertEqual(len(events), 31)
        self.assertEqual(events[0]['date'], '2026-12-01')
        self.assertEqual(events[-1]['date'], '2026-12-31')

    def test_holidays_visible_in_past_months_and_month_boundaries(self):
        for day in [date(2025, 1, 1), date(2025, 1, 31), date(2025, 2, 1)]:
            Feriado.objects.create(fecha=day, descripcion='Fecha sintética', creado_en=timezone.now())
        self.assertEqual([event['date'] for event in self.events(year=2025, month=1)], ['2025-01-01', '2025-01-31'])

    @override_settings(NEWS_PUBLISHERS=['rrhh'])
    def test_publication_edit_and_delete_are_reflected_without_manual_calendar_records(self):
        self.login(self.hr)
        payload = {'title': 'Publicación API sintética', 'content': 'Noticia de prueba'}
        response = self.post('/api/v1/news', payload)
        self.assertEqual(response.status_code, 201, response.content)
        item_id = response.json()['id']
        today = timezone.localdate()
        self.assertEqual(len(self.events(self.owner, year=today.year, month=today.month)), 1)
        self.login(self.hr)
        payload.update(is_important_date=True, important_date='2027-02-03')
        response = self.client.put(f'/api/v1/news/{item_id}', payload, format='json', **self.headers)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual([event['date'] for event in self.events(self.owner, year=2027, month=2)], ['2027-02-03'])
        self.login(self.hr)
        self.assertEqual(self.client.delete(f'/api/v1/news/{item_id}', **self.headers).status_code, 204)
        self.assertEqual(self.events(self.owner, year=today.year, month=today.month), [])

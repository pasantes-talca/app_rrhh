from datetime import date, timedelta
from io import BytesIO
from unittest.mock import patch
from zipfile import ZipFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from openpyxl import load_workbook, Workbook
from core.testing import OfflineTestCase
from notificaciones.models import Notificacion
from perfil.models import Empresa, Sector
from noticias.models import Feriado
from usuarios.models import PermisoUsuario
from .models import HoraExtra
from .reports import dataframe, round_hours, export_archive


def veotime_block(name, cuil="", entry="08:00", end="17:45", total="09:45"):
    return f'''<table id="encabezado_print">
        <tr><td colspan="3">Cálculo de horas trabajadas</td></tr>
        <tr><td>CUIT: 30-99999999-0</td></tr>
        <tr><td>Apellido y Nombre: {name}</td><td>CUIL: {cuil}</td></tr>
        <tr><td>Legajo:</td></tr></table>
        <table id="result_table"><tr><td>Día</td><td>Fecha</td><td>Entradas</td>
        <td>Salidas</td><td>Carga Hra.</td><td>Total Hs</td></tr>
        <tr><td>Jue</td><td>26/11/26</td><td>{entry}</td><td>{end}</td><td>08:00</td><td>{total}</td></tr></table>'''


class OvertimeTests(OfflineTestCase):
    def test_import_groups_unknown_people_and_does_not_hide_late_jornada_errors(self):
        self.employee.cuil = '20-12345678-9'
        self.employee.jornada_horas = None
        self.employee.save()
        self.login(self.hr)
        html = veotime_block('Persona que no tiene ficha') * 60
        html += veotime_block('Persona con jornada pendiente', self.employee.cuil)
        response = self.client.post('/api/v1/overtime/import', {'report': SimpleUploadedFile('v.xls', html.encode())}, **self.headers)
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual((result['created'], result['skipped']), (0, 61))
        self.assertEqual(len(result['errors']), 50)
        self.assertEqual(len(result['issues']), 2)
        self.assertEqual(result['issues'][0]['count'], 60)
        self.assertEqual(len(result['issues'][0]['rows']), 10)
        self.assertIn('no encontrado', result['issues'][0]['reason'])
        self.assertIn('jornada', result['issues'][1]['reason'])
        self.assertEqual(result['issues'][1]['employee_name'], 'Persona con jornada pendiente')
        self.assertFalse(HoraExtra.objects.exists())

    def setUp(self):
        super().setUp()
        configured = self.settings(OVERTIME_TEST_OPERATOR_IDS=(self.employee.pk, self.other_employee.pk))
        configured.enable()
        self.addCleanup(configured.disable)
        # Las importaciones requieren jornada explícita, nunca un valor inventado.
        self.employee.jornada_horas = 9
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save()
        self.other_employee.jornada_horas = 9
        self.other_employee.save()

    def test_veotime_multiple_employee_blocks_and_reimport(self):
        self.employee.cuil, self.employee.jornada_horas = "20-12345678-9", 8
        self.employee.save()
        self.login(self.hr)
        # Latin-1/NUL-padded labels reproduce the actual export, not an XLS workbook.
        html = veotime_block("Persona sintética", self.employee.cuil)
        html += veotime_block(self.other_employee.nombre_apellido)
        html = html.replace("Apellido", "\x00A\x00p\x00e\x00l\x00l\x00i\x00d\x00o")
        for created in (2, 0):
            response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("veotime.xls", html.encode("latin1"))}, **self.headers)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()["created"], created)
        self.assertEqual(HoraExtra.objects.filter(empleado=self.employee).get().cantidad_horas, 2)
        self.assertEqual(HoraExtra.objects.count(), 2)

    def test_veotime_empty_days_inconsistencies_and_identity_not_inherited(self):
        self.employee.cuil = "20-12345678-9"
        self.employee.save()
        self.login(self.hr)
        html = veotime_block("", self.employee.cuil)
        html += veotime_block("", entry="", end="", total="")
        html += veotime_block("No existe persona")
        html += veotime_block("", self.employee.cuil, entry="08:00 18:00")
        html += veotime_block("", self.employee.cuil, entry="Incons.")
        response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("veotime.xls", html.encode())}, **self.headers)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["created"], 1)
        self.assertEqual(response.json()["skipped"], 4)
        self.assertEqual(len(response.json()["errors"]), 3)
        self.assertEqual(HoraExtra.objects.count(), 1)

    def test_veotime_name_match_is_exact_and_unambiguous(self):
        self.employee.nombre_apellido = "Pérez María"
        self.employee.save()
        self.other_employee.nombre_apellido = "María Pérez"
        self.other_employee.save()
        self.login(self.hr)
        html = veotime_block("MARIA PEREZ") + veotime_block("Maria")
        response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("veotime.xls", html.encode())}, **self.headers)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["created"], 0)
        self.assertEqual(len(response.json()["errors"]), 2)

    def test_flat_html_and_bom_utf16_are_supported(self):
        flat = '<table><tr><th>CUIT</th><th>Fecha</th><th>Entradas</th><th>Salidas</th><th>Total Hs</th></tr><tr><td>20-12345678-9</td><td>26/11/26</td><td>08:00</td><td>17:45</td><td>09:45</td></tr></table>'
        for content in (flat.encode(), flat.encode("utf-16")):
            frame = dataframe(content, "report.xls")
            self.assertEqual(len(frame), 1)
            self.assertEqual(frame.iloc[0]["total hs"], "09:45")

    def test_veotime_legajo_and_overnight_marker(self):
        self.employee.jornada_horas = 9
        self.employee.save()
        self.login(self.hr)
        html = veotime_block("", entry="18:00", end="06:00  ds", total="12:00")
        html = html.replace("Legajo:</td>", f"Legajo: {self.employee.legajo}</td>")
        response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("veotime.xls", html.encode())}, **self.headers)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["created"], 1)
        item = HoraExtra.objects.get()
        self.assertEqual(item.empleado_id, self.employee.pk)
        self.assertEqual(item.cantidad_horas, 3)
        self.assertEqual(str(item.hora_hasta), "06:00:00")

    def submit(self, **values):
        return self.post("/api/v1/overtime", {"date": str(timezone.localdate()), "hours": "1.25", "reason": "Prueba", **values})

    def test_employee_submission_scope_notification_and_duplicate(self):
        response = self.submit()
        self.assertEqual(response.status_code, 201)
        item = response.json()
        self.assertTrue(item["manually_loaded_by_employee"])
        self.assertEqual(Notificacion.objects.filter(usuario_id=self.hr.pk).count(), 0)
        self.assertEqual(Notificacion.objects.filter(usuario_id=self.other.pk, referencia_tipo='horas_extra_supervisor').count(), 1)
        self.assertEqual(self.submit().status_code, 409)
        self.login(self.other)
        self.assertEqual(self.client.get("/api/v1/overtime").json()["items"][0]['id'], item['id'])
        self.assertEqual(self.post(f'/api/v1/overtime/{item["id"]}/approve', {}).status_code, 403)

    def test_bounds_and_future(self):
        for hours in ("0", "0.24", "16.01", "NaN", "-1"):
            self.assertEqual(self.submit(hours=hours).status_code, 400)
        self.assertEqual(self.submit(date=str(timezone.localdate()+timedelta(days=1))).status_code, 400)

    def test_hr_approval_and_employee_notification(self):
        item = self.submit().json()
        self.login(self.hr)
        self.assertEqual(self.submit().status_code, 403)
        self.assertEqual(self.post(f'/api/v1/overtime/{item["id"]}/approve', {}).status_code,409)
        self.login(self.other)
        self.assertEqual(self.post(f'/api/v1/overtime/{item["id"]}/supervisor-approve', {}).status_code,200)
        self.login(self.hr)
        response = self.post(f'/api/v1/overtime/{item["id"]}/approve', {})
        self.assertEqual(response.json()["state"], "Aprobado")
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.owner.pk, referencia_tipo="horas_extra").exists())

    def test_csrf_and_granular_permissions(self):
        self.assertEqual(self.client.post("/api/v1/overtime", {}, format="json").status_code, 403)
        PermisoUsuario.objects.create(usuario=self.owner, modulo="_config", accion="_configured", permitido=True, actualizado_en=timezone.now())
        self.assertEqual(self.submit().status_code, 403)
        self.assertEqual(self.client.get("/api/v1/overtime").status_code, 403)

    def test_import_is_idempotent_and_preserves_rounding(self):
        self.employee.cuil, self.employee.jornada_horas = "20-12345678-9", 8
        self.employee.save()
        self.login(self.hr)
        data = b"CUIT,Fecha,Entradas,Salidas,Total Hs\n20-12345678-9,26/11/26,08:00,17:45,09:45\n"
        for created, skipped in ((1, 0), (0, 1)):
            response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("report.csv", data)}, **self.headers)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual((response.json()["created"], response.json()["skipped"]), (created, skipped))
        self.assertEqual(HoraExtra.objects.get().cantidad_horas, 2)
        self.assertEqual([round_hours(value) for value in (-1, .74, .75, 1.74, 1.75)], [0, 0, 1, 1, 2])

    def test_export_template_coordinates_and_manual_pending_exclusion(self):
        template = self.root / "synthetic-template.xlsx"
        Workbook().save(template)
        self.submit()
        self.login(self.hr)
        self.assertEqual(self.client.get("/api/v1/overtime/export").status_code, 404)
        item = HoraExtra.objects.get()
        item.estado = "Aprobado"
        item.save()
        company = Empresa.objects.create(nombre="Prueba", tarifa_lav=10, tarifa_sab=20, tarifa_dom_fer=30)
        self.employee.empresa_id = company.pk
        self.employee.save()
        with self.settings(OVERTIME_TEMPLATE=template):
            response = self.client.get("/api/v1/overtime/export")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'application/zip')
        archive = ZipFile(BytesIO(b"".join(response.streaming_content)))
        self.assertIn('impresion_rrhh.xlsx', archive.namelist())
        workbook = load_workbook(BytesIO(archive.read('horas_extra_Sin_sector.xlsx')))
        self.assertEqual(workbook.active.cell(7, 4).value, self.employee.nombre_apellido)
        self.assertEqual(workbook.active.cell(7, 3).value, self.employee.legajo)

    def test_import_never_guesses_missing_jornada_or_invalid_total(self):
        self.employee.cuil = '20-12345678-9'
        self.employee.jornada_horas = None
        self.employee.save()
        self.login(self.hr)
        html = veotime_block('', self.employee.cuil)
        response = self.client.post('/api/v1/overtime/import', {'report': SimpleUploadedFile('v.xls', html.encode())}, **self.headers)
        self.assertEqual(response.json()['created'], 0)
        self.assertIn('jornada', response.json()['errors'][0])
        self.employee.jornada_horas = 8
        self.employee.save()
        for total in ('', 'Incons.', '00:00'):
            html = veotime_block('', self.employee.cuil, total=total)
            response = self.client.post('/api/v1/overtime/import', {'report': SimpleUploadedFile('v.xls', html.encode())}, **self.headers)
            self.assertEqual(response.json()['created'], 0)
            self.assertIn('Total Hs', response.json()['errors'][0])
        self.assertFalse(HoraExtra.objects.exists())

    def test_archive_sectors_rates_holidays_and_print_totals_match(self):
        company = Empresa.objects.create(nombre='Prueba', tarifa_lav=10, tarifa_sab=20, tarifa_dom_fer=30)
        sectors = [Sector.objects.create(nombre=name) for name in ('Producción', '../Laboratorio')]
        for employee, sector in zip((self.employee, self.other_employee), sectors):
            employee.empresa_id, employee.sector_id = company.pk, sector.pk
            employee.save()
        Feriado.objects.create(fecha=date(2026, 11, 27), descripcion='Sintético', creado_en=timezone.now())
        items = []
        for day, hours in ((26, 1), (27, 2), (28, 3), (29, 4)):
            items.append(HoraExtra.objects.create(empleado=self.employee, fecha=date(2026, 11, day), cantidad_horas=hours, creado_en=timezone.now()))
        items.append(HoraExtra.objects.create(empleado=self.other_employee, fecha=date(2026, 11, 26), cantidad_horas=2, creado_en=timezone.now()))
        archive = ZipFile(export_archive(items))
        self.assertEqual(len(archive.namelist()), 3)
        self.assertTrue(all('/' not in name and '..' not in name for name in archive.namelist()))
        weekly = load_workbook(BytesIO(archive.read('horas_extra_Producción.xlsx'))).active
        self.assertEqual([weekly.cell(7, col).value for col in (9, 12, 11, 5)], [1, 2, 3, 4])
        self.assertEqual([weekly.cell(7, col).value for col in (13, 14, 15, 16, 18)], [10, 60, 180, 250, 250])
        self.assertIsNone(weekly.cell(7, 17).value)
        printed = load_workbook(BytesIO(archive.read('impresion_rrhh.xlsx'))).active
        printed_row = next(row for row in range(7, 9) if printed.cell(row, 2).value == self.employee.nombre_apellido)
        self.assertEqual([printed.cell(printed_row, col).value for col in (7, 10, 9, 3)], [1, 2, 3, 4])
        self.assertEqual([printed.cell(printed_row, col).value for col in (11, 12, 13, 14, 16)], [10, 60, 180, 250, 250])
        self.assertIsNone(printed.cell(printed_row, 17).value)
        self.assertIsNone(printed.cell(20, 14).value)  # No arrastra fórmulas/empleados de la plantilla.

    def test_import_subtracts_same_jornada_on_weekdays_weekends_and_holidays(self):
        self.employee.cuil, self.employee.jornada_horas = '20-12345678-9', 8
        self.employee.save()
        self.login(self.hr)
        Feriado.objects.create(fecha=date(2026, 11, 27), descripcion='Sintético', creado_en=timezone.now())
        data = 'CUIT,Fecha,Entradas,Salidas,Total Hs\n' + ''.join(f'20-12345678-9,{day}/11/26,08:00,17:45,09:45\n' for day in (26, 27, 28, 29))
        response = self.client.post('/api/v1/overtime/import', {'report': SimpleUploadedFile('v.csv', data.encode())}, **self.headers)
        self.assertEqual(response.json()['created'], 4)
        self.assertEqual(list(HoraExtra.objects.values_list('cantidad_horas', flat=True)), [2, 2, 2, 2])

    def test_missing_print_template_does_not_generate_partial_zip(self):
        item = HoraExtra.objects.create(empleado=self.employee, fecha=date(2026, 11, 26), cantidad_horas=2, creado_en=timezone.now())
        from rest_framework.exceptions import ValidationError
        with self.settings(OVERTIME_PRINT_TEMPLATE=self.root / 'missing.xlsx'), self.assertRaises(ValidationError):
            export_archive([item])

    def test_salta_requires_confirmed_salary_formula_before_exporting_amounts(self):
        from rest_framework.exceptions import ValidationError
        self.employee.plaza = "Salta"
        self.employee.save()
        item = HoraExtra.objects.create(empleado=self.employee, fecha=date(2026, 11, 26), cantidad_horas=2, creado_en=timezone.now())
        with self.assertRaisesMessage(ValidationError, "fórmula salarial de Salta"):
            export_archive([item])

    def test_export_does_not_invent_missing_liquidation_template(self):
        item = self.submit().json()
        self.login(self.other)
        self.post(f'/api/v1/overtime/{item["id"]}/supervisor-approve', {})
        self.login(self.hr)
        self.post(f'/api/v1/overtime/{item["id"]}/approve', {})
        with self.settings(OVERTIME_TEMPLATE=self.root / "missing.xlsx"):
            self.assertEqual(self.client.get("/api/v1/overtime/export").status_code, 400)

    def test_failed_notification_rolls_back_submission(self):
        with patch("horas_extra.views.notify", side_effect=RuntimeError("synthetic")), self.assertRaises(RuntimeError):
            self.submit()
        self.assertEqual(HoraExtra.objects.count(), 0)

    def test_bad_report_is_a_client_error_and_clear_requires_confirmation(self):
        self.submit()
        self.login(self.hr)
        response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("bad.xls", b"not an Excel report")}, **self.headers)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.post("/api/v1/overtime/clear", {"confirmation": "no"}).status_code, 400)
        self.assertEqual(HoraExtra.objects.count(), 1)
        self.assertEqual(self.post("/api/v1/overtime/clear", {"confirmation": "ELIMINAR"}).status_code, 204)
        self.assertFalse(HoraExtra.objects.exists())

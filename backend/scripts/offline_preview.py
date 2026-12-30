"""Servidor exclusivo de Playwright: SQLite efímero, personas sintéticas, sin red corporativa."""
import argparse
import os
import sys
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from wsgiref.simple_server import make_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["DJANGO_SETTINGS_MODULE"] = "config.test_settings"

import django
django.setup()

from django.conf import settings
from django.core.wsgi import get_wsgi_application
from django.db import connection
from django.test.utils import get_runner
from django.utils import timezone
from django.core.files.uploadedfile import SimpleUploadedFile
from reportlab.pdfgen import canvas
from werkzeug.security import generate_password_hash
from licencias.models import EmpleadoLegacy, TipoLicencia
from empleados.models import Empleado
from usuarios.models import Rol, Usuario, UsuarioRol, PermisoUsuario
from perfil.models import Empresa
from documentos.models import TipoDocumento, Documento, Recibo
from documentos.files import save_document


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8098)
    parser.add_argument("--origin", default="http://localhost:4173")
    parser.add_argument("--review", action="store_true", help="Verificar circuitos de revisión de RRHH, solo con datos sintéticos.")
    parser.add_argument('--historical-account',action='store_true',help='Cuenta de prueba RRHH/Gerencia con vínculo histórico incompleto, solo SQLite.')
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535 or not getattr(settings, "OFFLINE_TESTING", False):
        raise RuntimeError("Este servidor requiere configuración aislada y un puerto no privilegiado.")
    origin = urlsplit(args.origin)
    if origin.scheme != "http" or origin.hostname not in {"localhost", "127.0.0.1"} or origin.path or origin.query or origin.fragment or origin.username:
        raise RuntimeError("El origen de prueba debe ser HTTP local, sin rutas ni credenciales.")
    settings.RECEIPT_PASSKEY_ENABLED = True
    settings.WEBAUTHN_RP_ID = origin.hostname
    settings.WEBAUTHN_ORIGIN = args.origin
    settings.CSRF_TRUSTED_ORIGINS = [args.origin]
    settings.PROFILE_REVIEW_REQUIRED = args.review
    if args.review:
        settings.NEWS_PUBLISHERS = ['synthetic-hr']
    runner = get_runner(settings)(verbosity=0)
    state = runner.setup_databases()
    with TemporaryDirectory(prefix="talca-offline-") as folder:
        from ausentismo.models import TipoAusencia
        TipoAusencia.objects.create(codigo=5, categoria='INJUSTIFICADA', descripcion='FALTA SIN AVISO')
        settings.PRIVATE_UPLOAD_ROOT = Path(folder)
        settings.MEDIA_ROOT = Path(folder)
        settings.LEGACY_UPLOAD_ROOT = Path(folder) / "old"
        settings.LEGACY_MEDIA_ROOT = Path(folder) / "older"
        # Piezas de prueba inequívocas, sólo en este servidor SQLite efímero.
        # Nunca copiar estas imágenes al catálogo real de noticias.
        from PIL import Image, ImageDraw
        from noticias.artworks import OCCASIONS
        settings.NEWS_ARTWORK_ROOT = Path(folder) / 'synthetic-news-artworks'
        settings.NEWS_ARTWORK_ROOT.mkdir()
        for occasion in OCCASIONS:
            artwork = Image.new('RGB', (360, 640), '#17234a')
            drawing = ImageDraw.Draw(artwork)
            drawing.rectangle((12, 12, 347, 627), outline='white', width=4)
            drawing.text((25, 295), 'SYNTHETIC TEST ONLY', fill='white')
            drawing.text((25, 320), occasion, fill='white')
            artwork.save(settings.NEWS_ARTWORK_ROOT / f'{occasion}.jpg', format='JPEG')
        # Función de introspección equivalente para el esquema efímero de prueba.
        names = set(connection.introspection.table_names())
        connection.connection.create_function("to_regclass", 1,
            lambda name: name if name.removeprefix("rrhh.") in names else None)
        now = timezone.now()
        employee_role = Rol.objects.create(nombre="empleado")
        hr_role = Rol.objects.create(nombre="recursos_humanos")
        admin_role = Rol.objects.create(nombre="administrador")
        manager_role = Rol.objects.create(nombre="gerencia")
        west = Empresa.objects.create(nombre="Oeste")
        consulting = Empresa.objects.create(nombre="Consultora Officient")
        oelsas = Empresa.objects.create(nombre="Oelsas")
        employee = EmpleadoLegacy.objects.create(nombre_apellido="Persona Sintética", dni="SYNTHETIC-1", legajo="SYNTHETIC-1", estado="Activo", jornada_horas=9)
        employee.empresa_id = west.pk
        employee.plaza = 'Mendoza'
        personal_day = timezone.localdate() + timedelta(days=5)
        work_day = timezone.localdate() + timedelta(days=10)
        employee.fecha_nacimiento = date(1988, personal_day.month, personal_day.day)
        employee.fecha_ingreso = date(2018, work_day.month, min(work_day.day, 28))
        employee.save(update_fields=["empresa_id", "fecha_nacimiento", "fecha_ingreso", "plaza"])
        EmpleadoLegacy.objects.create(nombre_apellido="Otra Persona Sintética", dni="SYNTHETIC-2", legajo="SYNTHETIC-2", estado="Activo", empresa_id=oelsas.pk, plaza='Salta')
        Empleado.objects.create(id_usuario=2, cod_usuario="synthetic-other", numero_legajo="SYNTHETIC-2", nombre="Otra Persona", apellido="Sintética", nombre_completo="Otra Persona Sintética", empresa=str(oelsas.pk))
        source_employee = Empleado.objects.create(id_usuario=1, cod_usuario="synthetic",
            numero_legajo="SYNTHETIC-1", nombre="Persona", apellido="Sintética",
            nombre_completo="Persona Sintética", fecha_ingreso=date(2019, 1, 1), presente_en_origen=True)
        for username, role, employee_id in (("synthetic", employee_role, employee.pk), ("synthetic-hr", hr_role, None), ("synthetic-admin", admin_role, None)):
            Usuario.objects.create(usuario=username, rol=role, empleado_id=employee_id,
                empleado2_id=source_employee.pk if username == "synthetic" else None, nombre_mostrar="Persona Sintética",
                password=generate_password_hash("Synthetic!2026"), activo=True, creado_en=now)
        dual = Usuario.objects.create(usuario="synthetic-dual", rol=manager_role, nombre_mostrar="Persona Sintética",
            password=generate_password_hash("Synthetic!2026"), activo=True, creado_en=now)
        UsuarioRol.objects.create(usuario=dual, rol=hr_role, creado_en=now)
        # Lista nominal histórica: ahora permite Oeste + Oelsas, sin cuentas reales.
        settings.WEST_ONLY_MANAGEMENT_USERS = [*settings.WEST_ONLY_MANAGEMENT_USERS, "synthetic-west-only"]
        west_only = Usuario.objects.create(usuario="synthetic-west-only",rol=manager_role,nombre_mostrar="Gerencia Oeste Sintética",
            password=generate_password_hash("Synthetic!2026"),activo=True,creado_en=now)
        UsuarioRol.objects.create(usuario=west_only,rol=hr_role,creado_en=now)
        TipoLicencia.objects.create(nombre="Vacaciones",activo=True,requiere_adjunto=False)
        # Habilitación por ficha sintética, sin consultar el padrón corporativo.
        settings.OVERTIME_TEST_OPERATOR_IDS = (employee.pk,)
        TipoLicencia.objects.create(nombre="Licencia sintética",activo=True,requiere_adjunto=False,
            descripcion="Descripción sintética del catálogo",dias_por_solicitud=7,saldo_anual=100,tipo_dias="corridos")
        managed_employee=EmpleadoLegacy.objects.get(dni="SYNTHETIC-2")
        managed_employee.fecha_ingreso=date(2015,1,1)
        managed_employee.save(update_fields=["fecha_ingreso"])
        # La jerarquía es un fixture, nunca una edición de autogestión del empleado.
        employee.supervisor_id = managed_employee.pk
        employee.save(update_fields=['supervisor_id'])
        manager = Usuario.objects.create(usuario="synthetic-manager",rol=manager_role,empleado_id=managed_employee.pk,
            empleado2_id=Empleado.objects.get(id_usuario=2).pk,nombre_mostrar="Gerente Sintético",activo=True,
            password=generate_password_hash("Synthetic!2026"),creado_en=now)
        # Autorización sintética explícita de RRHH, no una habilitación de producción.
        from core.access import MODULES
        for module in MODULES:
            PermisoUsuario.objects.create(usuario=manager, modulo=module, accion="consultar", permitido=True, actualizado_en=now)
        for action in ("crear", "editar", "exportar"):
            PermisoUsuario.objects.create(usuario=manager, modulo="vacaciones", accion=action, permitido=True, actualizado_en=now)
        # Aprobación de licencias habilitada expresamente sólo para esta cuenta sintética.
        PermisoUsuario.objects.create(usuario=manager,modulo='licencias',accion='editar',permitido=True,actualizado_en=now)
        PermisoUsuario.objects.create(usuario=manager,modulo='notificaciones',accion='crear',permitido=True,actualizado_en=now)
        hr = Usuario.objects.get(usuario="synthetic-hr")
        kind = TipoDocumento.objects.create(nombre="Recibo de sueldo", creado_en=now)
        TipoDocumento.objects.create(nombre="Constancia sintética",creado_en=now)
        output = BytesIO()
        pdf = canvas.Canvas(output, invariant=1)
        pdf.drawString(50, 700, "Synthetic offline receipt - no real employee data")
        pdf.save()
        original, stored, digest, _ = save_document(SimpleUploadedFile("synthetic.pdf", output.getvalue()), pdf_only=True)
        doc = Documento.objects.create(empleado=employee, tipo=kind, nombre_documento="Recibo sintético", nombre_archivo=original,
            ruta_archivo=stored, visible_empleado=True, cargador=hr, estado="Activo", creado_en=now)
        Recibo.objects.create(documento=doc, empleado=employee, periodo="2026-11", hash_archivo=digest,
            publicado_por=hr.pk, estado="Pendiente", creado_en=now)
        if args.historical_account:
            employee.dni,employee.cuil,employee.legajo,employee.usuario_trilay='30123456','27-30123456-7','132','synthetic-historical'
            employee.save(update_fields=['dni','cuil','legajo','usuario_trilay'])
            historical_source=Empleado.objects.create(id_usuario=9009,cod_usuario='synthetic-historical',
                numero_documento='27301234567',cuil='27301234567',numero_legajo='132',nombre='Persona',apellido='Histórica Sintética')
            historical=Usuario.objects.create(usuario='synthetic-historical',rol=manager_role,empleado2_id=historical_source.pk,
                nombre_mostrar='Persona Histórica Sintética',activo=True,password=generate_password_hash('Synthetic!2026'),creado_en=now)
            UsuarioRol.objects.create(usuario=historical,rol=hr_role,creado_en=now)
        try:
            with make_server("127.0.0.1", args.port, get_wsgi_application()) as server:
                print(f"Synthetic offline API on 127.0.0.1:{args.port}", flush=True)
                server.serve_forever()
        finally:
            runner.teardown_databases(state)


if __name__ == "__main__":
    main()

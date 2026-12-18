from datetime import timedelta
import csv
from io import StringIO
import platform
import time
from django.conf import settings
from django.db import connection, IntegrityError, transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from core.audit import record
from core.personnel_policy import external_employee, external_query, external_user_ids
from licencias.models import EmpleadoLegacy
from usuarios.models import PermisoUsuario, Rol, Usuario
from usuarios.passwords import hash_password
from .models import Auditoria, Configuracion, ErrorSistema, SesionUsuario
from .serializers import PasswordReset, PermissionInput, ReviewInput, SecurityInput, UserInput
from .services import admin, can_reset_password, close_user_sessions, config_int, editable, user_view


def target(request, user_id):
    # Sin JOIN ni OF: Django cualifica db_table con rrhh, pero PostgreSQL
    # no admite un nombre esquema.tabla en FOR UPDATE OF. El rol se lee aparte
    # y se conserva el bloqueo exclusivo de la cuenta dentro de la transacción.
    user = get_object_or_404(Usuario.objects.select_for_update(), pk=user_id)
    if not editable(user, request.user):
        raise PermissionDenied("La cuenta está protegida.")
    return user


@api_view(["GET"])
def resumen(request):
    admin(request.user)
    return Response({"users": Usuario.objects.count(), "active_users": Usuario.objects.filter(activo=True).count(),
        "operations_30_days": Auditoria.objects.filter(creado_en__gte=timezone.now()-timedelta(days=30)).count(),
        "unreviewed_errors": ErrorSistema.objects.filter(revisado=False).count(), "open_sessions": SesionUsuario.objects.filter(cerrada_en__isnull=True).count()})


@api_view(["GET"])
def roles(request):
    admin(request.user)
    return Response([{"id": role.pk, "name": role.nombre} for role in Rol.objects.filter(activo=True, nombre__in=["empleado", "supervisor", "recursos_humanos", "gerencia"]).order_by("nombre")])


@api_view(["GET"])
def empleados(request):
    admin(request.user)
    return Response([{"id": row.pk, "display_name": row.nombre_apellido, "employee_number": row.legajo}
        for row in EmpleadoLegacy.objects.exclude(external_query()).order_by("nombre_apellido")])


@api_view(["GET", "POST", "PUT"])
def usuarios(request, user_id=None):
    admin(request.user)
    if request.method == "GET":
        rows = Usuario.objects.select_related("rol").prefetch_related("roles_adicionales__rol").order_by("usuario")
        query = request.query_params.get("q", "").strip()
        if query:
            rows = rows.filter(Q(usuario__icontains=query) | Q(nombre_mostrar__icontains=query) | Q(correo__icontains=query))
        rows = list(rows)
        external = external_user_ids(rows)
        return Response([user_view(row, request.user, row.pk in external) for row in rows])
    if (request.method == "PUT") != (user_id is not None):
        return Response(status=405)
    serializer = UserInput(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    try:
        with transaction.atomic():
            Usuario.objects.select_for_update().get(pk=request.user.pk)
            item = target(request, user_id) if user_id else Usuario(creado_en=timezone.now(), cuenta_protegida=False)
            role = get_object_or_404(Rol, pk=data["role_id"], activo=True)
            if role.nombre not in {"empleado", "supervisor", "recursos_humanos", "gerencia"}:
                raise ValidationError("Rol no asignable.")
            if Usuario.objects.filter(usuario__iexact=data["username"]).exclude(pk=item.pk).exists():
                return Response({"detail": "username_exists"}, status=409)
            employee_id = data.get("employee_id")
            if employee_id:
                get_object_or_404(EmpleadoLegacy, pk=employee_id)
            item.usuario, item.nombre_mostrar, item.correo = data["username"], data["display_name"], data.get("email") or None
            item.empleado_id, item.rol, item.activo = employee_id, role, data["active"]
            if external_employee(item) and (not user_id or item.activo):
                raise PermissionDenied("El personal de consultoras no tiene cuentas de acceso habilitadas por el momento.")
            if not user_id:
                password = data.get("password") or ""
                if not config_int("password_min_length", 8) <= len(password) <= 128:
                    raise ValidationError("La contraseña no cumple la longitud configurada.")
                item.password, item.debe_cambiar_password = hash_password(password), True
            elif data.get("password"):
                raise ValidationError("Usá el restablecimiento de contraseña.")
            item.save()
            if not item.activo:
                close_user_sessions(item.pk, request.user.pk, "Cuenta desactivada")
            record(request, "administracion", "editar_usuario" if user_id else "crear_usuario", item.pk)
    except IntegrityError:
        return Response({"detail": "account_conflict"}, status=409)
    return Response(user_view(item, request.user), status=200 if user_id else 201)


@api_view(["POST"])
def password(request, user_id):
    admin(request.user)
    serializer = PasswordReset(data=request.data)
    serializer.is_valid(raise_exception=True)
    value = serializer.validated_data["password"]
    if len(value) < config_int("password_min_length", 8):
        raise ValidationError("La contraseña es demasiado corta.")
    with transaction.atomic():
        item = get_object_or_404(Usuario.objects.select_for_update(), pk=user_id)
        if not can_reset_password(item, request.user):
            raise PermissionDenied("No se permite restablecer esta cuenta. Tu propia contraseña se cambia desde Mi perfil; las cuentas de administración y consultoras mantienen sus restricciones.")
        item.password, item.debe_cambiar_password = hash_password(value), True
        item.save(update_fields=["password", "debe_cambiar_password"])
        close_user_sessions(item.pk, request.user.pk, "Contraseña restablecida")
        record(request, "administracion", "restablecer_password", item.pk, 204)
    return Response(status=204)


@api_view(["GET", "PUT"])
def permisos(request, user_id):
    admin(request.user)
    with transaction.atomic():
        item = target(request, user_id)
        if request.method == "GET":
            return Response([f"{p.modulo}:{p.accion}" for p in item.permisos_asignados.filter(permitido=True).exclude(modulo="_config")])
        serializer = PermissionInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        item.permisos_asignados.all().delete()
        values = [("_config", "_configured")] + [value.split(":") for value in serializer.validated_data["permissions"]]
        PermisoUsuario.objects.bulk_create([PermisoUsuario(usuario=item, modulo=module, accion=action, permitido=True,
            asignado_por=request.user.pk, actualizado_en=timezone.now()) for module, action in values])
        record(request, "administracion", "permisos", item.pk, 204)
    return Response(status=204)


@api_view(["GET"])
def auditoria(request, export=False):
    admin(request.user)
    rows = Auditoria.objects.order_by("-creado_en", "-pk")
    for key, field in (("module", "modulo"), ("action", "accion"), ("username", "usuario_nombre__icontains")):
        if request.query_params.get(key):
            rows = rows.filter(**{field: request.query_params[key]})
    items = [{"id": row.pk, "username": row.usuario_nombre, "module": row.modulo, "action": row.accion,
        "endpoint": row.endpoint, "method": row.metodo, "detail": row.detalle, "ip": row.ip, "http_status": row.estado_http,
        "created_at": row.creado_en} for row in rows[:500]]
    return csv_response(items, ["created_at", "username", "module", "action", "method", "detail", "ip", "http_status"], "auditoria.csv") if export else Response(items)


@api_view(["GET"])
def actividad(request, export=False):
    admin(request.user)
    rows = Auditoria.objects.all()
    from rest_framework.fields import DateField
    for key, lookup in (("date_from", "creado_en__date__gte"), ("date_to", "creado_en__date__lte")):
        if request.query_params.get(key):
            rows = rows.filter(**{lookup: DateField().run_validation(request.query_params[key])})
    groups = rows.values("usuario_nombre", "modulo", "accion").annotate(total=Count("id")).order_by("-total", "usuario_nombre")
    items = [{"username": row["usuario_nombre"], "module": row["modulo"], "action": row["accion"], "total": row["total"]} for row in groups]
    return csv_response(items, ["username", "module", "action", "total"], "reporte_actividad.csv") if export else Response(items)


def csv_response(items, fields, filename):
    stream = StringIO()
    writer = csv.writer(stream)
    writer.writerow(fields)
    for item in items:
        values = [item[field] for field in fields]
        writer.writerow(["'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value for value in values])
    response = HttpResponse("\ufeff" + stream.getvalue(), content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Cache-Control"] = "no-store"
    return response


def error_view(item):
    return {"id": item.pk, "code": item.codigo, "endpoint": item.endpoint, "method": item.metodo,
        "message": item.mensaje, "ip": item.ip, "reviewed": item.revisado, "review_reason": item.motivo_revision, "created_at": item.creado_en}


@api_view(["GET", "POST"])
def errores(request, item_id=None):
    admin(request.user)
    if request.method == "GET":
        return Response([error_view(item) for item in ErrorSistema.objects.order_by("-creado_en", "-pk")[:300]])
    if item_id is None:
        return Response(status=405)
    serializer = ReviewInput(data=request.data)
    serializer.is_valid(raise_exception=True)
    with transaction.atomic():
        item = get_object_or_404(ErrorSistema.objects.select_for_update(), pk=item_id)
        item.revisado, item.revisado_por, item.revisado_en = True, request.user.pk, timezone.now()
        item.motivo_revision = serializer.validated_data["reason"]
        item.save()
        record(request, "administracion", "revisar_error", item.pk)
    return Response(error_view(item))


@api_view(["GET", "PUT"])
def seguridad(request):
    admin(request.user)
    if request.method == "PUT":
        serializer = SecurityInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            for key, value in serializer.validated_data.items():
                Configuracion.objects.update_or_create(clave=key, defaults={"valor": str(value), "actualizado_por": request.user.pk, "actualizado_en": timezone.now()})
            record(request, "administracion", "seguridad", None)
    return Response({"password_min_length": config_int("password_min_length", 8), "session_max_minutes": config_int("session_max_minutes", 480)})


@api_view(["GET"])
def sesiones(request):
    admin(request.user)
    return Response([{"id": item.pk, "username": item.usuario.usuario, "ip": item.ip,
        "started_at": item.iniciada_en, "last_activity": item.ultima_actividad}
        for item in SesionUsuario.objects.select_related("usuario").filter(cerrada_en__isnull=True).order_by("-ultima_actividad")])


@api_view(["POST"])
def cerrar_sesion(request, session_id):
    admin(request.user)
    with transaction.atomic():
        item = get_object_or_404(SesionUsuario.objects.select_for_update(), pk=session_id)
        if not editable(item.usuario, request.user):
            raise PermissionDenied("Sesión protegida.")
        item.cerrada_en, item.cerrada_por, item.motivo_cierre = timezone.now(), request.user.pk, "Cierre administrativo"
        item.save(update_fields=["cerrada_en", "cerrada_por", "motivo_cierre"])
        record(request, "administracion", "cerrar_sesion", item.pk, 204)
    return Response(status=204)


@api_view(["GET"])
def sistema(request):
    admin(request.user)
    start = time.perf_counter()
    with connection.cursor() as cursor:
        cursor.execute("SELECT version(), current_database()" if connection.vendor == "postgresql" else "SELECT sqlite_version(), 'offline-memory'")
        version, name = cursor.fetchone()
    return Response({"database_version": version, "database_name": name, "database_latency_ms": round((time.perf_counter()-start)*1000, 2),
        "schema_name": "rrhh", "python_version": platform.python_version(), "environment": "offline-test" if getattr(settings, "OFFLINE_TESTING", False) else "configured",
        "controls": {"session_secret_configured": bool(settings.SECRET_KEY), "secure_cookie": settings.SESSION_COOKIE_SECURE, "trilay_read_only": True}})

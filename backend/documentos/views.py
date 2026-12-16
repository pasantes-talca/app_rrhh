from django.db import IntegrityError, transaction
from django.db.models import Q, Count, Max
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from licencias.models import EmpleadoLegacy
from usuarios.models import Usuario
from core.audit import record
from core.company_scope import operational
from core.validation import query_int
from usuarios.roles import users_with_roles
from .models import Documento, TipoDocumento, Recibo, Firma, ConfirmacionNominal
from .serializers import DocumentoSerializer, ReciboSerializer
from .release import require_receipts_enabled
from .files import save_document, document_path, Conflict
from .services import management, can_access, document_view, receipt_view, receipt_file, notify, notify_hr, table_exists


def _manage(user):
    if not management(user):
        raise PermissionDenied()


def _documents():
    return Documento.objects.select_related("empleado", "tipo", "cargador__rol")


def _document_change(request, item=None):
    manager = management(request.user)
    from tramites.services import tables_ready, ensure_ready
    if not manager:
        ensure_ready()
    if item is not None:
        _manage(request.user)
        from tramites.models import Tramite
        if tables_ready() and Tramite.objects.filter(documento_id=item.pk).exists():
            raise Conflict('Este archivo forma parte de una presentación. Para conservar su historial, cargá una nueva versión en lugar de editarlo.')
        if Recibo.objects.filter(documento_id=item.pk).exists():
            raise Conflict("Un recibo publicado no puede reemplazarse ni editarse como documento.")
    serializer = DocumentoSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    kind = get_object_or_404(TipoDocumento, pk=data["type_id"], activo=True)
    if kind.nombre.casefold() == "recibo de sueldo":
        raise ValidationError({"type_id": "Publicá los recibos desde Recibos de sueldo para exigir su firma."})
    target = data.get("employee_id") if manager else request.user.empleado_id
    if not manager and target is None:
        raise ValidationError({"employee_id": "Tu cuenta necesita una ficha de empleado."})
    if target:
        get_object_or_404(EmpleadoLegacy, pk=target)
    upload = request.FILES.get("attachment")
    if item is None and upload is None:
        raise ValidationError({"attachment": "Seleccioná un archivo."})
    stored = save_document(upload) if upload else None
    previous_visible = item.visible_empleado if item else False
    try:
        with transaction.atomic():
            if item is None:
                item = Documento(cargador_id=request.user.pk, creado_en=timezone.now(), estado="Activo")
            item.empleado_id, item.tipo = target, kind
            item.nombre_documento, item.observaciones = data["name"], data.get("observations")
            item.visible_empleado = bool(manager and target and data["visible_to_employee"])
            if stored:
                item.nombre_archivo, item.ruta_archivo = stored[0], stored[1]
            item.save()
            if item.visible_empleado and not previous_visible:
                notify(Usuario.objects.filter(activo=True, empleado_id=target), "Nuevo documento disponible",
                       f"RR. HH. compartió el documento: {item.nombre_documento}.", "documento_rrhh", item.pk)
            elif not manager and upload:
                from tramites.documents import register_document
                register_document(item, request.user)
                notify_hr(request.user, "Nuevo documento enviado", "Un empleado envió documentación a RR. HH.", "documento_rrhh", item.pk)
            record(request, "documentos", "documento_editado" if request.method == "PUT" else "documento_cargado", item.pk,
                   200 if request.method == "PUT" else 201)
    except Exception:
        if stored:
            stored[3].unlink(missing_ok=True)
        raise
    item = _documents().get(pk=item.pk)
    return Response(document_view(item), status=201 if request.method == "POST" else 200)


@api_view(["GET", "POST"])
def documentos(request):
    if request.method == "POST":
        return _document_change(request)
    items = _documents().filter(recibo__isnull=True)
    if request.query_params.get('document_id'):
        items=items.filter(pk=query_int(request,'document_id',0,1,2147483647))
    if request.query_params.get("private_only") == "true":
        _manage(request.user)
        items = items.filter(visible_empleado=False, cargador_id__in=users_with_roles(Usuario.objects.all(), "administrador", "recursos_humanos").values("pk"))
    if not management(request.user):
        condition = Q(cargador_id=request.user.pk)
        if request.user.empleado_id:
            condition |= Q(empleado_id=request.user.empleado_id, visible_empleado=True, estado="Activo")
        items = items.filter(condition)
    else:
        items = operational(items, request)
    state = request.query_params.get("state", "Activo")
    if state in {"Activo", "Archivado"}:
        items = items.filter(estado=state)
    if query := request.query_params.get("q", "").strip()[:150]:
        items = items.filter(Q(nombre_documento__icontains=query) | Q(nombre_archivo__icontains=query) |
                             Q(empleado__nombre_apellido__icontains=query) | Q(empleado__legajo__icontains=query))
    if value := request.query_params.get("employee_id"):
        try:
            items = items.filter(empleado_id=int(value))
        except ValueError as error:
            raise ValidationError({"employee_id": "Ingresá un número entero."}) from error
    return Response([document_view(item) for item in items.order_by("-creado_en", "-id")])


@api_view(["GET"])
def tipos(request):
    return Response([{"id": item.pk, "name": item.nombre} for item in TipoDocumento.objects.filter(activo=True).order_by("nombre")])


@api_view(["PUT"])
def editar(request, document_id):
    _manage(request.user)
    with transaction.atomic():
        item = get_object_or_404(Documento.objects.select_for_update(), pk=document_id)
        return _document_change(request, item)


@api_view(["PATCH"])
def estado(request, document_id):
    _manage(request.user)
    state = request.query_params.get("state")
    if state not in {"Activo", "Archivado"}:
        raise ValidationError({"state": "Estado inválido."})
    with transaction.atomic():
        item = get_object_or_404(Documento.objects.select_for_update(), pk=document_id)
        if Recibo.objects.filter(documento_id=item.pk).exists():
            raise Conflict("Los recibos publicados no se archivan por la ruta de Documentos.")
        item.estado = state
        item.save(update_fields=["estado"])
        record(request, "documentos", "documento_estado", item.pk)
    return Response(document_view(_documents().get(pk=item.pk)))


@api_view(["GET"])
def archivo(request, document_id):
    item = get_object_or_404(_documents(), pk=document_id)
    # Se comprueba la relación con recibos ANTES de permitir acceso por cargador.
    receipt = Recibo.objects.select_related("documento", "empleado").filter(documento_id=item.pk).first()
    if receipt:
        return receipt_file(receipt, request.user, request.query_params.get("download") == "true")
    if not can_access(item, request.user):
        raise Http404()
    response = FileResponse(document_path(item.ruta_archivo).open("rb"), as_attachment=request.query_params.get("download") == "true", filename=item.nombre_archivo or "documento")
    response["Cache-Control"] = "private, no-store"
    return response


@api_view(["GET"])
def carpetas(request):
    _manage(request.user)
    items = Documento.objects.filter(empleado__isnull=False).filter(Q(cargador__rol__nombre="empleado") | Q(visible_empleado=True))
    items = operational(items, request)
    if query := request.query_params.get("q", "").strip()[:150]:
        items = items.filter(Q(empleado__nombre_apellido__icontains=query) | Q(empleado__legajo__icontains=query) | Q(empleado__dni__icontains=query))
    rows = items.values("empleado_id", "empleado__nombre_apellido", "empleado__legajo").annotate(
        employee_sent=Count("pk", filter=Q(cargador__rol__nombre="empleado")),
        shared_by_hr=Count("pk", filter=Q(cargador_id__in=users_with_roles(Usuario.objects.all(), "administrador", "recursos_humanos").values("pk"))),
        total=Count("pk"), last_document_at=Max("creado_en")).order_by("empleado__nombre_apellido")
    return Response([{"employee_id": row["empleado_id"], "employee_name": row["empleado__nombre_apellido"],
        "employee_number": row["empleado__legajo"], **{key: row[key] for key in ("employee_sent", "shared_by_hr", "total", "last_document_at")}} for row in rows])


@api_view(["GET"])
def recibos(request):
    require_receipts_enabled()
    items = Recibo.objects.select_related("empleado", "documento").order_by("-periodo", "-id")
    if not management(request.user):
        items = items.filter(empleado_id=request.user.empleado_id) if request.user.empleado_id else items.none()
    else:
        items = operational(items, request)
    counts = items.aggregate(total=Count("pk"), pending=Count("pk", filter=Q(estado="Pendiente")),
        compliant=Count("pk", filter=Q(estado="Conforme")), non_compliant=Count("pk", filter=Q(estado="Disconforme")))
    state = request.query_params.get("state")
    if state in {"Pendiente", "Conforme", "Disconforme"}:
        items = items.filter(estado=state)
    items = list(items)
    signatures = set(Firma.objects.filter(recibo_id__in=[item.pk for item in items]).values_list("recibo_id", flat=True)) if table_exists("recibo_firmas") else set()
    if table_exists("recibo_confirmaciones_nominales"):
        signatures.update(ConfirmacionNominal.objects.filter(recibo_id__in=[item.pk for item in items]).values_list("recibo_id", flat=True))
    return Response({**counts, "items": [receipt_view(item, request.user, item.pk in signatures) for item in items]})


@api_view(["POST"])
def publicar_recibo(request):
    require_receipts_enabled()
    _manage(request.user)
    serializer = ReciboSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    employee = get_object_or_404(EmpleadoLegacy, pk=data["employee_id"], estado="Activo")
    if Recibo.objects.filter(empleado=employee, periodo=data["period"]).exists():
        raise Conflict("Ya existe un recibo para este empleado y período.")
    stored = save_document(request.FILES.get("attachment"), pdf_only=True)
    try:
        with transaction.atomic():
            # Bloquea al empleado para serializar publicaciones concurrentes del período.
            EmpleadoLegacy.objects.select_for_update().get(pk=employee.pk)
            if Recibo.objects.filter(empleado=employee, periodo=data["period"]).exists():
                raise Conflict("Ya existe un recibo para este empleado y período.")
            now = timezone.now()
            kind = TipoDocumento.objects.filter(nombre__iexact="Recibo de sueldo").first()
            if kind is None:
                kind = TipoDocumento.objects.create(nombre="Recibo de sueldo", descripcion="Recibo de haberes del empleado", activo=True, creado_en=now)
            doc = Documento.objects.create(empleado=employee, tipo=kind, nombre_documento=f'Recibo de sueldo - {data["period"][5:]}/{data["period"][:4]}',
                nombre_archivo=stored[0], ruta_archivo=stored[1], visible_empleado=True, observaciones=data.get("observations"),
                estado="Activo", cargador_id=request.user.pk, creado_en=now)
            receipt = Recibo.objects.create(documento=doc, empleado=employee, periodo=data["period"], fecha_limite=data.get("deadline"),
                hash_archivo=stored[2], estado="Pendiente", publicado_por=request.user.pk, creado_en=now)
            notify(Usuario.objects.filter(activo=True, empleado_id=employee.pk), "Nuevo recibo de sueldo",
                "Tu recibo está disponible para firmar. El PDF se habilita después de verificar tu identidad.", "recibo_sueldo", receipt.pk)
            record(request, "documentos", "recibo_publicado", receipt.pk, 201)
    except Exception as error:
        stored[3].unlink(missing_ok=True)
        if isinstance(error, IntegrityError):
            raise Conflict("La publicación entró en conflicto con otra operación. Recargá antes de intentar otra vez.") from error
        raise
    return Response(receipt_view(receipt, request.user), status=201)


@api_view(["GET"])
def archivo_recibo(request, receipt_id):
    require_receipts_enabled()
    receipt = get_object_or_404(Recibo.objects.select_related("documento", "empleado"), pk=receipt_id)
    return receipt_file(receipt, request.user, request.query_params.get("download") == "true")


@api_view(["POST"])
def respuesta_anterior(request, receipt_id):
    require_receipts_enabled()
    raise PermissionDenied("Para responder un recibo es obligatorio verificar una passkey.")


@api_view(["GET"])
def destinatarios(request):
    _manage(request.user)
    return Response([{"id": item.pk, "display_name": item.nombre_apellido, "employee_number": item.legajo}
        for item in operational(EmpleadoLegacy.objects.filter(estado="Activo"), request, "pk").order_by("nombre_apellido")])

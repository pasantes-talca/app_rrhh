import hashlib
import json
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from core.access import require
from core.audit import record
from core.company_scope import scoped_employees
from core.personnel_policy import limited_management
from documentos.files import save_document, document_path, Conflict
from documentos.models import Documento, TipoDocumento
from licencias.models import EmpleadoLegacy, SolicitudLicencia
from usuarios.roles import has_role
from .access import require_hr, scoped_requests
from .models import RequisitoLegajo, Tramite
from .serializers import RequisitoInput, RevisionInput, validate_form
from .services import ensure_ready, applicable, checklist, rule_view, request_view, resolve_request, event, notify, OPEN, plain


def accessible(request, pk):
    row = get_object_or_404(Tramite, pk=pk)
    if row.usuario_id == request.user.pk:
        return row
    return get_object_or_404(scoped_requests(request, Tramite.objects.all(), True), pk=pk)


def _company_rule(request, company):
    if limited_management(request.user):
        if not company or not scoped_employees(request).filter(empresa_id=company).exists():
            raise PermissionDenied('Solo podés configurar requisitos de las empresas bajo tu alcance.')


@api_view(['GET', 'POST'])
def requirements(request):
    ensure_ready()
    require_hr(request, 'editar' if request.method == 'POST' else 'consultar')
    if request.method == 'GET':
        rows = RequisitoLegajo.objects.all()
        if limited_management(request.user):
            rows = rows.filter(Q(empresa_id=None) | Q(empresa_id__in=scoped_employees(request).values('empresa_id')))
        return Response([rule_view(row) for row in rows.order_by('pk')])
    value = RequisitoInput(data=request.data)
    value.is_valid(raise_exception=True)
    _company_rule(request, value.validated_data.get('empresa_id'))
    with transaction.atomic():
        row = value.save(actualizado_por=request.user.pk)
        record(request, 'legajos', 'requisito_creado', row.pk, 201)
    return Response(rule_view(row), status=201)


@api_view(['PUT'])
def requirement(request, pk):
    ensure_ready()
    require_hr(request, 'editar')
    with transaction.atomic():
        row = get_object_or_404(RequisitoLegajo.objects.select_for_update(), pk=pk)
        _company_rule(request, row.empresa_id)
        value = RequisitoInput(row, data=request.data)
        value.is_valid(raise_exception=True)
        _company_rule(request, value.validated_data.get('empresa_id'))
        if any(getattr(row, key) != val for key, val in value.validated_data.items()):
            row = value.save(version=row.version + 1, actualizado_por=request.user.pk, actualizado_en=timezone.now())
            record(request, 'legajos', 'requisito_actualizado', row.pk)
    return Response(rule_view(row))


@api_view(['GET'])
def onboarding(request):
    ensure_ready()
    employee_id = serializers.IntegerField(min_value=1).run_validation(request.query_params.get('employee_id') or request.user.empleado_id)
    if employee_id == request.user.empleado_id:
        employee = get_object_or_404(EmpleadoLegacy, pk=employee_id)
    else:
        require_hr(request)
        employee = get_object_or_404(scoped_employees(request), pk=employee_id)
    return Response(checklist(employee))


@api_view(['POST'])
def submit_onboarding(request):
    ensure_ready()
    if not request.user.empleado_id:
        raise ValidationError('RRHH debe vincular tu cuenta con la ficha antes de presentar el legajo.')
    stored = None
    try:
        with transaction.atomic():
            employee = get_object_or_404(EmpleadoLegacy.objects.select_for_update(), pk=request.user.empleado_id)
            rule_id = serializers.IntegerField(min_value=1).run_validation(request.data.get('requirement_id'))
            rule = get_object_or_404(applicable(employee).select_for_update(), pk=rule_id)
            previous_items = list(Tramite.objects.filter(empleado_id=employee.pk, requisito=rule, estado__in=OPEN))
            if any(item.estado in ['Pendiente', 'En revisión'] and item.datos.get('version') == rule.version for item in previous_items):
                raise Conflict('Esta presentación ya está pendiente de revisión.')
            raw = request.data.get('values', {})
            if isinstance(raw, str):
                if len(raw) > 100000:
                    raise ValidationError('El formulario es demasiado extenso.')
                try:
                    raw = json.loads(raw)
                except ValueError:
                    raise ValidationError('El formulario no contiene JSON válido.')
            values = validate_form(rule.campos, raw)
            confirmed = serializers.BooleanField().run_validation(request.data.get('confirmed', False))
            if rule.clase == 'declaracion' and not confirmed:
                raise ValidationError('Confirmá que los datos declarados son los que querés presentar. Esto no equivale a una firma digital certificada.')
            upload = request.FILES.get('attachment')
            if rule.requiere_archivo and not upload:
                raise ValidationError('Falta el documento requerido por RRHH.')
            document = None
            if upload:
                if not rule.tipo_documento_id:
                    raise ValidationError('RRHH debe configurar un tipo documental para aceptar archivos.')
                kind = get_object_or_404(TipoDocumento.objects.exclude(nombre__iexact='Recibo de sueldo'), pk=rule.tipo_documento_id, activo=True)
                stored = save_document(upload)
                document = Documento.objects.create(empleado=employee, tipo=kind, nombre_documento=rule.titulo,
                    nombre_archivo=stored[0], ruta_archivo=stored[1], visible_empleado=False, cargador=request.user, creado_en=timezone.now())
            for previous in previous_items:
                previous.estado = 'Cancelada'
                previous.observacion = 'Reemplazada por una nueva presentación del empleado.' if previous.datos.get('version') == rule.version else 'Reemplazada por una presentación de la versión vigente del requisito.'
                previous.actualizado_en = previous.resuelto_en = timezone.now()
                previous.save(update_fields=['estado', 'observacion', 'actualizado_en', 'resuelto_en'])
                event(previous, request.user, previous.observacion)
            row = Tramite.objects.create(clase='legajo', titulo=rule.titulo, empleado_id=employee.pk, usuario_id=request.user.pk,
                requisito=rule, documento_id=document.pk if document else None, documento_hash=stored[2] if stored else '',
                datos=plain({'version': rule.version, 'requirement': rule_view(rule), 'values': values,
                             'confirmed': confirmed, 'employee_name': employee.nombre_apellido}))
            event(row, request.user)
            notify(row, hr=True)
            record(request, 'legajos', 'presentacion_enviada', row.pk, 201)
    except Exception:
        if stored:
            stored[3].unlink(missing_ok=True)
        raise
    return Response(request_view(row), status=201)


@api_view(['GET'])
def requests(request):
    ensure_ready()
    manage = request.query_params.get('management') == 'true'
    from core.validation import query_int
    page, size = query_int(request, 'page', 1, 1, 10000), query_int(request, 'page_size', 30, 1, 100)
    end = page * size
    rows = scoped_requests(request, Tramite.objects.all(), manage)
    total = rows.count()
    result = [{**request_view(row), 'key': f'tramite-{row.pk}', 'url': f'/mis-solicitudes?tramite={row.pk}'} for row in rows.order_by('-creado_en', '-pk')[:end]]
    # Las otras solicitudes mantienen sus permisos y rutas de resolución existentes.
    if not manage and request.user.empleado_id:
        from vacaciones.services import is_vacation
        from horas_extra.models import HoraExtra
        leaves = SolicitudLicencia.objects.select_related('tipo_licencia').filter(empleado_id=request.user.empleado_id).order_by('-creado_en', '-pk')
        allowed_types = []
        from licencias.models import TipoLicencia
        for kind in TipoLicencia.objects.all():
            try:
                require(request.user, 'vacaciones' if is_vacation(kind.nombre) else 'licencias')
                allowed_types.append(kind.pk)
            except PermissionDenied:
                pass
        leaves = leaves.filter(tipo_licencia_id__in=allowed_types)
        total += leaves.count()
        for row in leaves[:end]:
            vacation = is_vacation(row.tipo_licencia.nombre)
            try:
                require(request.user, 'vacaciones' if vacation else 'licencias')
            except PermissionDenied:
                continue
            result.append({'id': row.pk, 'key': f'licencia-{row.pk}', 'kind': 'vacaciones' if vacation else 'licencia',
                'title': row.tipo_licencia.nombre, 'status': row.estado, 'created_at': row.creado_en,
                'observation': row.observacion_rrhh or row.observacion_supervisor or '', 'employee_name': '',
                'url': ('/vacaciones?vista=personal&' if vacation else '/licencias?') + f'referencia={row.pk}',
                'has_attachment': bool(row.archivo_adjunto)})
        try:
            require(request.user, 'horas_extra')
        except PermissionDenied:
            pass
        else:
            overtime = HoraExtra.objects.filter(empleado_id=request.user.empleado_id, cargador_id=request.user.pk).order_by('-creado_en', '-pk')
            total += overtime.count()
            for row in overtime[:end]:
                result.append({'id': row.pk, 'key': f'horas-{row.pk}', 'kind': 'horas_extra', 'title': 'Solicitud de horas extra',
                    'status': row.estado, 'created_at': row.creado_en, 'observation': row.observaciones or '', 'employee_name': '',
                    'url': f'/horas-extra?referencia={row.pk}', 'has_attachment': False})
    result.sort(key=lambda row: (str(row['created_at']), row['key']), reverse=True)
    return Response({'items': result[(page-1)*size:end], 'page': page, 'page_size': size, 'total': total})


@api_view(['GET'])
def detail(request, pk):
    ensure_ready()
    return Response(request_view(accessible(request, pk), detail=True))


@api_view(['POST'])
def review(request, pk):
    ensure_ready()
    require_hr(request, 'editar')
    data = RevisionInput(data=request.data)
    data.is_valid(raise_exception=True)
    with transaction.atomic():
        row = get_object_or_404(scoped_requests(request, Tramite.objects.select_for_update(), True), pk=pk)
        resolve_request(request, row, data.validated_data['estado'], data.validated_data['observacion'])
    return Response(request_view(row, detail=True))


@api_view(['POST'])
def cancel(request, pk):
    ensure_ready()
    with transaction.atomic():
        row = get_object_or_404(Tramite.objects.select_for_update(), pk=pk, usuario_id=request.user.pk)
        if row.estado not in OPEN:
            raise Conflict('Este trámite ya está resuelto.')
        row.estado, row.observacion = 'Cancelada', 'Cancelada por su solicitante.'
        row.actualizado_en = row.resuelto_en = timezone.now()
        row.save(update_fields=['estado', 'observacion', 'actualizado_en', 'resuelto_en'])
        event(row, request.user, row.observacion)
        notify(row, hr=True)
        record(request, 'tramites', 'solicitud_cancelada', row.pk)
    return Response(request_view(row))


@api_view(['GET'])
def attachment(request, pk):
    ensure_ready()
    row = accessible(request, pk)
    document = get_object_or_404(Documento, pk=row.documento_id)
    path = document_path(document.ruta_archivo)
    if hashlib.sha256(path.read_bytes()).hexdigest() != row.documento_hash:
        raise Conflict('El archivo no coincide con la versión presentada.')
    result = FileResponse(path.open('rb'), as_attachment=True, filename=document.nombre_archivo or 'documento')
    result['Cache-Control'] = 'private, no-store'
    return result


@api_view(['GET'])
def presentation_pdf(request, pk):
    ensure_ready()
    from .pdf import request_pdf, response
    row = accessible(request, pk)
    record(request, 'tramites', 'constancia_descargada', row.pk)
    return response(request_pdf(row), f'tramite-{row.pk}.pdf')


@api_view(['POST'])
def assign_supervisor(request, pk):
    require_hr(request, 'editar')
    value = serializers.IntegerField(min_value=1).run_validation(request.data.get('supervisor_id'))
    get_object_or_404(scoped_employees(request), pk=pk)
    get_object_or_404(scoped_employees(request), pk=value)
    with transaction.atomic():
        # Serializar la modificación del grafo; evita ciclos entre asignaciones concurrentes.
        rows = list(EmpleadoLegacy.objects.select_for_update().only('id', 'supervisor_id').order_by('pk'))
        parents = {row.pk: row.supervisor_id for row in rows}
        seen, cursor = {pk}, value
        while cursor:
            if cursor in seen:
                raise ValidationError('Esta asignación formaría un ciclo de supervisión.')
            seen.add(cursor)
            cursor = parents.get(cursor)
        employee = next(row for row in rows if row.pk == pk)
        employee.supervisor_id = value
        employee.actualizado_en = timezone.now()
        employee.save(update_fields=['supervisor_id', 'actualizado_en'])
        record(request, 'empleados', 'supervisor_asignado', pk)
    return Response({'employee_id': pk, 'supervisor_id': value})


@api_view(['POST'])
def register_document_review(request, pk):
    ensure_ready()
    require_hr(request, 'editar')
    require(request.user, 'documentos')
    from core.company_scope import operational
    from documentos.models import Recibo
    from .documents import register_document
    with transaction.atomic():
        document = get_object_or_404(operational(Documento.objects.select_for_update(), request), pk=pk)
        if Recibo.objects.filter(documento_id=pk).exists():
            raise ValidationError('Los recibos están fuera de este circuito.')
        existing = Tramite.objects.filter(documento_id=pk).order_by('-pk').first()
        if existing:
            return Response(request_view(existing))
        from usuarios.models import Usuario
        actor = get_object_or_404(Usuario, pk=document.cargador_id)
        row = register_document(document, actor, request.user)
        record(request, 'documentos', 'revision_iniciada', row.pk, 201)
    return Response(request_view(row), status=201)


@api_view(['POST'])
def evidence(request, pk):
    ensure_ready()
    stored = None
    try:
        with transaction.atomic():
            row = get_object_or_404(Tramite.objects.select_for_update(), pk=pk, usuario_id=request.user.pk)
            if row.estado not in OPEN or row.documento_id:
                raise Conflict('El trámite ya está resuelto o tiene un archivo. Se conserva la versión original; presentá una nueva solicitud para reemplazarla.')
            kind_id = serializers.IntegerField(min_value=1).run_validation(request.data.get('type_id'))
            kind = get_object_or_404(TipoDocumento.objects.exclude(nombre__iexact='Recibo de sueldo'), pk=kind_id, activo=True)
            stored = save_document(request.FILES.get('attachment'))
            document = Documento.objects.create(empleado_id=row.empleado_id, tipo=kind, nombre_documento='Respaldo de ' + row.titulo[:180],
                nombre_archivo=stored[0], ruta_archivo=stored[1], cargador=request.user, visible_empleado=False, creado_en=timezone.now())
            row.documento_id, row.documento_hash = document.pk, stored[2]
            row.estado, row.actualizado_en = 'Pendiente', timezone.now()
            row.save(update_fields=['documento_id', 'documento_hash', 'estado', 'actualizado_en'])
            event(row, request.user, 'Adjuntó documentación respaldatoria.')
            notify(row, hr=True)
            record(request, 'tramites', 'respaldo_adjuntado', row.pk)
    except Exception:
        if stored:
            stored[3].unlink(missing_ok=True)
        raise
    return Response(request_view(row, detail=True))


@api_view(['GET'])
def catalogs(request):
    ensure_ready()
    from perfil.models import Empresa
    companies = Empresa.objects.filter(activo=True)
    if limited_management(request.user):
        companies = companies.filter(pk__in=scoped_employees(request).values('empresa_id'))
    # Las listas de personal solo están disponibles para RRHH.
    people = []
    if has_role(request.user, 'recursos_humanos', 'administrador'):
        require_hr(request)
        people = list(scoped_employees(request).order_by('nombre_apellido').values('id', 'nombre_apellido', 'supervisor_id'))
    return Response({'companies': list(companies.order_by('nombre').values('id', 'nombre')),
        'document_types': list(TipoDocumento.objects.filter(activo=True).exclude(nombre__iexact='Recibo de sueldo').order_by('nombre').values('id', 'nombre')),
        'people': people})

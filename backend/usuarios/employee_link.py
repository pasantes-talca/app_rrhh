"""Resolve historical accounts against the canonical employee, never by name.

Reads may resolve a verified link in memory. Only login/request POSTs persist
that same link. Existing links, passwords, roles and employee data are untouched.
"""
from django.db import transaction
from django.utils import timezone

from administracion.models import Auditoria
from empleados.models import Empleado
from integraciones.employee_intake import document, identity_value
from licencias.models import EmpleadoLegacy
from .models import Usuario


def dni(value, cuil):
    number, tax_id = document(value), document(cuil)
    # Some Trilay rows put the full CUIL in numero_documento (Luciana's case).
    # Strip it only when the CUIL column corroborates the complete number.
    if number and tax_id and number == tax_id and len(tax_id) == 11:
        return tax_id[2:-1]
    return identity_value(value, numeric=True)


def candidate(user):
    if user.empleado_id:
        return None
    if user.empleado2_id:
        source=Empleado.objects.filter(pk=user.empleado2_id).first()
        if not source:
            return None
    else:
        sources=list(Empleado.objects.filter(cod_usuario__iexact=user.usuario)[:2])
        if len(sources)>1:
            return None
        source=sources[0] if sources else None
    fields=('id','dni','cuil','legajo','usuario_trilay')
    masters=list(EmpleadoLegacy.objects.only(*fields))
    if source:
        source_dni,source_cuil=dni(source.numero_documento,source.cuil),identity_value(source.cuil,numeric=True)
        matches=[m for m in masters if (source_dni and dni(m.dni,m.cuil)==source_dni) or
                 (source_cuil and identity_value(m.cuil,numeric=True)==source_cuil)]
        if len(matches)!=1:
            return None
        master=matches[0]
        pairs=[(source_dni,dni(master.dni,master.cuil)),(source_cuil,identity_value(master.cuil,numeric=True)),
               (identity_value(source.numero_legajo),identity_value(master.legajo))]
        if any(a and b and a!=b for a,b in pairs):
            return None
        # A conflicting explicit system-username assignment also needs review.
        assigned=[m.pk for m in masters if identity_value(m.usuario_trilay)==identity_value(user.usuario)]
        if assigned and assigned!=[master.pk]:
            return None
        return master.pk,source.pk
    # This read-only system field is an explicit assignment, not a guess from
    # display names/email or an employee-select dropdown supplied by the client.
    matches=[m for m in masters if identity_value(m.usuario_trilay)==identity_value(user.usuario)]
    return (matches[0].pk,None) if len(matches)==1 else None


def resolve_employee_link(user):
    match=candidate(user)
    if match:
        user.empleado_id,user.empleado2_id=match
    return user


def persist_employee_link(user):
    """Recheck under a user lock, idempotently, during an authenticated POST."""
    with transaction.atomic():
        stored=Usuario.objects.select_for_update().get(pk=user.pk)
        if stored.empleado_id:
            user.empleado_id,user.empleado2_id=stored.empleado_id,stored.empleado2_id
            return False
        match=candidate(stored)
        if not match:
            user.empleado_id,user.empleado2_id=stored.empleado_id,stored.empleado2_id
            return False
        master_id,source_id=match
        # Lock the canonical row too; never transfer/update somebody's ficha.
        EmpleadoLegacy.objects.select_for_update().get(pk=master_id)
        stored.empleado_id,stored.empleado2_id=master_id,source_id
        stored.save(update_fields=['empleado_id','empleado2_id'])
        Auditoria.objects.create(usuario_id=user.pk,usuario_nombre=user.usuario[:100],modulo='usuarios',
            accion='vinculo_empleado_verificado',detalle=f'empleado_id={master_id}; origen=identidad_verificada',
            estado_http=200,creado_en=timezone.now())
        user.empleado_id,user.empleado2_id=master_id,source_id
        return True

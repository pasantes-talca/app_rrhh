from empleados.models import Empleado
from administracion.models import Auditoria
from django.utils import timezone
from django.db import transaction
import json
from .accounts import ensure_accounts
from .employee_intake import intake_new_employees
from .notifications import notify_new_employees
from .planner import build_sync_plan
from .trilay_repository import fetch_trilay, sync_lock, upsert


def synchronize(config, *, apply=False, initial_password=None):
    records = fetch_trilay(config)
    # Una instantánea vacía o inconsistente no debe alterar ninguna persona.
    if not records:
        raise ValueError("Trilay devolvió una instantánea vacía; se canceló la sincronización.")
    if apply:
        with sync_lock():
            return apply_snapshot(records, initial_password)
    plan = build_sync_plan(records, Empleado.objects.exclude(id_usuario=None).values_list("id_usuario", flat=True), complete_snapshot=True)
    if plan.errors or plan.duplicate_ids:
        raise ValueError("Instantánea con identificadores inválidos o duplicados.")
    current = dict(Empleado.objects.values_list("id_usuario", "huella_origen"))
    return {"consultados": len(records), "por_actualizar": sum(current.get(row["id_usuario"]) != row["huella_origen"] for row in plan.upserts),
        "altas_nuevas_para_empleados": sum(row["id_usuario"] not in current for row in plan.upserts),
        "por_marcar_ausentes": len(plan.mark_absent_ids), "aplicado": False}


@transaction.atomic
def apply_snapshot(records, initial_password):
    current = {row.id_usuario: row for row in Empleado.objects.select_for_update().exclude(id_usuario=None)}
    plan = build_sync_plan(records, current, complete_snapshot=True)
    if plan.errors or plan.duplicate_ids or not plan.upserts:
        raise ValueError("Instantánea inválida; no se aplicaron cambios.")
    changed = unchanged = 0
    for row in plan.upserts:
        existing = current.get(row["id_usuario"])
        if existing and existing.huella_origen == row["huella_origen"] and existing.presente_en_origen:
            unchanged += 1
        else:
            upsert(row)
            changed += 1
    Empleado.objects.filter(id_usuario__in=plan.mark_absent_ids).update(presente_en_origen=False)
    new_records = [row for row in plan.upserts if row["id_usuario"] not in current]
    intake, operational_links = intake_new_employees(new_records)
    result = ensure_accounts(initial_password, operational_links=operational_links)
    notifications = notify_new_employees(new_records, operational_links)
    summary = {"consultados": len(records), "insertados_o_actualizados": changed, "sin_cambios": unchanged, "aplicado": True,
               "notificaciones_altas": notifications, **intake, **result}
    Auditoria.objects.create(usuario_nombre="sync_trilay", modulo="integraciones", accion="sincronizar",
        endpoint="manage.py sync_trilay", metodo="COMMAND", detalle=json.dumps(summary), estado_http=200, creado_en=timezone.now())
    return summary

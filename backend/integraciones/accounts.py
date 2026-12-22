"""Vinculación por identidad, nunca por semejanza de nombres."""
from collections import Counter
from django.utils import timezone
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from usuarios.models import Rol, Usuario
from usuarios.passwords import hash_password
from core.personnel_policy import EXTERNAL_COMPANIES, external_query
from perfil.models import Empresa
from .trilay_source import USERNAME_OVERRIDES, _text
from .employee_intake import identity_value


def ensure_accounts(initial_password, *, operational_links=None):
    operational_links = operational_links or {}
    role = Rol.objects.get(nombre="empleado", activo=True)
    masters = {employee.pk: employee for employee in EmpleadoLegacy.objects.only('id', 'dni', 'cuil', 'legajo', 'empresa_id', 'estado')}
    identities = {}
    for source, local in (("numero_documento", "dni"), ("cuil", "cuil"), ("numero_legajo", "legajo")):
        values = {}
        for employee in masters.values():
            value = identity_value(getattr(employee, local), numeric=local in {'dni', 'cuil'})
            if value:
                values.setdefault(value, set()).add(employee.pk)
        identities[source] = values
    users = list(Usuario.objects.select_for_update().select_related("rol").order_by("pk"))
    linked = {user.empleado2_id: user for user in users if user.empleado2_id}
    ambiguous_sources = {source for source,count in Counter(user.empleado2_id for user in users if user.empleado2_id).items() if count>1}
    master_accounts = {}
    for user in users:
        if user.empleado_id:
            master_accounts.setdefault(user.empleado_id, []).append(user)
    unlinked = {user.empleado_id: user for user in users if user.empleado_id and not user.empleado2_id and user.rol_id == role.pk}
    usernames = {user.usuario.lower(): user.pk for user in users}
    external_ids = set(EmpleadoLegacy.objects.filter(external_query()).values_list("pk", flat=True))
    classified_ids = set(EmpleadoLegacy.objects.exclude(empresa_id=None).values_list("pk", flat=True))
    external_names = {value.casefold() for value in EXTERNAL_COMPANIES}
    external_company_ids = {str(pk) for pk, name in Empresa.objects.values_list("pk", "nombre")
                            if (name or "").casefold() in external_names}
    result = {"cuentas_creadas": 0, "cuentas_vinculadas": 0, "usuarios_actualizados": 0, "conflictos_usuario": 0,
              "consultoras_sin_cuenta": 0, "identidades_para_revision": 0, "sin_ficha_verificada": 0,
              "fichas_vinculadas": 0, "sin_usuario_origen": 0, "inactivos_sin_cuenta": 0}
    for employee in Empleado.objects.filter(presente_en_origen=True).order_by("pk"):
        if employee.pk in ambiguous_sources:
            result['identidades_para_revision'] += 1
            continue
        username = USERNAME_OVERRIDES.get(employee.id_usuario, _text(employee.cod_usuario))
        if not username:
            result['sin_usuario_origen'] += 1
            continue
        user = linked.get(employee.pk)
        candidates = set()
        if user is None or user.empleado_id is None:
            for field in identities:
                value = identity_value(getattr(employee, field), numeric=field in {'numero_documento', 'cuil'})
                if value:
                    candidates.update(identities[field].get(value, set()))
            if user is None:
                user = unlinked.get(next(iter(candidates))) if len(candidates) == 1 else None
        # La ficha maestra es la autoridad. Sin vínculo maestro, comprobar la
        # empresa de origen; nunca crear credenciales para ambas consultoras.
        master_id = (user.empleado_id if user else None) or operational_links.get(employee.id_usuario)
        if master_id is None and len(candidates) == 1:
            master_id = next(iter(candidates))
        external = master_id in external_ids if master_id in classified_ids else (
            bool(candidates & external_ids) or
            (_text(employee.empresa) or '').casefold() in external_names or _text(employee.empresa) in external_company_ids)
        if external:
            result["consultoras_sin_cuenta"] += 1
            continue
        if len(candidates)>1 or (master_id is not None and (master_id not in masters or candidates-{master_id})):
            result['identidades_para_revision'] += 1
            continue
        # Un legajo o CUIL coincidente no puede imponerse sobre un DNI distinto.
        # Tampoco completar un vínculo si contradice identificadores ya cargados.
        master=masters.get(master_id)
        if master and any(identity_value(getattr(employee,source),numeric=True) and
                          identity_value(getattr(master,target),numeric=True) and
                          identity_value(getattr(employee,source),numeric=True)!=identity_value(getattr(master,target),numeric=True)
                          for source,target in (('numero_documento','dni'),('cuil','cuil'))):
            result['identidades_para_revision'] += 1
            continue
        if (user is None or user.empleado_id is None) and master_id is not None and any(
                account.pk != (user.pk if user else None) for account in master_accounts.get(master_id, [])):
            result['identidades_para_revision'] += 1
            continue
        if username.lower() in usernames and (user is None or usernames[username.lower()] != user.pk):
            result["conflictos_usuario"] += 1
            continue
        if user is None:
            # No crear otra cuenta para una persona ya vinculada a otro origen,
            # ni una cuenta huérfana que no tenga ficha de empleados comprobada.
            if master_id is None:
                result['sin_ficha_verificada'] += 1
                continue
            if (masters[master_id].estado or '').strip().casefold() in {'inactivo', 'baja', 'dado de baja'}:
                result['inactivos_sin_cuenta'] += 1
                continue
            if not initial_password or not 8 <= len(initial_password) <= 128:
                raise ValueError("Se requiere TRILAY_NEW_USER_PASSWORD para las cuentas nuevas; no se aplicaron cambios.")
            user = Usuario.objects.create(usuario=username, nombre_mostrar=f'{employee.nombre or ""} {employee.apellido or ""}'.strip() or username,
                empleado2_id=employee.pk, empleado_id=master_id, rol=role, password=hash_password(initial_password), activo=True,
                cuenta_protegida=False, debe_cambiar_password=True, creado_en=timezone.now())
            result["cuentas_creadas"] += 1
        else:
            if not user.empleado2_id:
                unlinked.pop(user.empleado_id, None)
                user.empleado2_id = employee.pk
                result["cuentas_vinculadas"] += 1
            if user.usuario != username:
                usernames.pop(user.usuario.lower(), None)
                user.usuario = username
                result["usuarios_actualizados"] += 1
            if not user.nombre_mostrar:
                user.nombre_mostrar = f'{employee.nombre or ""} {employee.apellido or ""}'.strip() or username
            if user.empleado_id is None and master_id is not None:
                user.empleado_id = master_id
                result['fichas_vinculadas'] += 1
            # No resetear contraseñas ni cambiar roles/estado/supervisor existentes.
            user.save(update_fields=["usuario", "empleado2_id", "empleado_id", "nombre_mostrar"])
        usernames[username.lower()] = user.pk
        linked[employee.pk] = user
        if user.empleado_id and all(account.pk != user.pk for account in master_accounts.get(user.empleado_id, [])):
            master_accounts.setdefault(user.empleado_id, []).append(user)
    return result

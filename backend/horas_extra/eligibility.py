"""Autorización por ficha verificada, nunca por campos editables del perfil.

El padrón es una configuración protegida del servidor, no una coincidencia de
nombres en cada petición. Nuevos operarios requieren verificar y actualizar su
ID al cambiar la nómina/organigrama. No concede acceso a consultoras ni altas.
"""
import json
from functools import lru_cache
from pathlib import Path

from django.conf import settings
from rest_framework.exceptions import PermissionDenied
from core.access import require
from usuarios.roles import has_role


@lru_cache(maxsize=1)
def operator_employee_ids():
    roster = json.loads(Path(__file__).with_name('operator_roster.json').read_text(encoding='utf-8'))
    return frozenset(pk for site in ('mendoza', 'salta') for ids in roster[site].values() for pk in ids)


def is_operator(user):
    ids = operator_employee_ids()
    if getattr(settings, 'OFFLINE_TESTING', False):
        # IDs sintéticos únicamente en entornos aislados, sin cruces con el padrón real.
        ids = frozenset(getattr(settings, 'OVERTIME_TEST_OPERATOR_IDS', ()))
    return bool(getattr(user, 'empleado_id', None) in ids)


def can_request_overtime(user):
    # Se conserva la separación existente entre gestores/importadores y solicitantes.
    if not is_operator(user) or has_role(user, 'administrador', 'recursos_humanos'):
        return False
    try:
        require(user, 'horas_extra', 'crear')
        require(user, 'horas_extra', 'consultar')
    except PermissionDenied:
        return False
    return True


def require_overtime_access(user, *, create=False):
    from .workflow import can_review_overtime
    allowed = can_request_overtime(user) if create else (has_role(user, 'administrador', 'recursos_humanos') or is_operator(user) or can_review_overtime(user))
    if not allowed:
        raise PermissionDenied('La solicitud de horas extra está habilitada únicamente para los operarios identificados en el organigrama.')

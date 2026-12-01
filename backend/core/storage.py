"""Compatibilidad de rutas antiguas sin modificar registros ni exponer carpetas."""
from pathlib import Path
from django.conf import settings
from django.http import Http404


def roots():
    return tuple(dict.fromkeys(Path(root).resolve() for root in (
        settings.PRIVATE_UPLOAD_ROOT, settings.LEGACY_UPLOAD_ROOT, settings.LEGACY_MEDIA_ROOT)))


def resolve(stored, folders=()):
    if not stored:
        raise Http404()
    value = Path(str(stored).replace("\\", "/"))
    bases = roots()
    relatives = []
    if value.is_absolute():
        for base in bases:
            try:
                relatives.append(value.relative_to(base))
            except ValueError:
                continue
    else:
        relatives.append(value)
        # Rutas históricas 'uploads/licencias/archivo.pdf'.
        for base in bases:
            if value.parts and value.parts[0] == base.name:
                relatives.append(Path(*value.parts[1:]))
    candidates = [base / relative for base in bases for relative in relatives]
    if not value.is_absolute() and len(value.parts) == 1:
        candidates += [base / folder / value for base in bases for folder in folders]
    for candidate in candidates:
        path = candidate.resolve()
        if path.is_file() and any(base in path.parents and (not folders or any((base / folder).resolve() in path.parents for folder in folders)) for base in bases):
            return path
    raise Http404()

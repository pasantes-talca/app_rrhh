import hashlib
import secrets
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from pypdf import PdfReader
from pypdf.errors import PyPdfError
from rest_framework.exceptions import APIException, ValidationError


class Conflict(APIException):
    status_code = 409
    default_detail = "El archivo cambió o la operación ya fue registrada. Contactá a RR. HH."


def document_path(stored):
    from core.storage import resolve
    return resolve(stored, ("documentos_privados", "documents_private"))


def original_bytes(receipt):
    data = document_path(receipt.documento.ruta_archivo).read_bytes()
    if not secrets.compare_digest(hashlib.sha256(data).hexdigest(), receipt.hash_archivo):
        raise Conflict("El PDF original cambió. RR. HH. debe revisar su integridad.")
    return data


def save_document(upload, pdf_only=False):
    if upload is None or upload.size > 20 * 1024 * 1024:
        raise ValidationError({"attachment": "Seleccioná un archivo de hasta 20 MB."})
    original = Path(upload.name.replace("\\", "/")).name[:255]
    suffix = Path(original).suffix.lower()
    allowed = {".pdf"} if pdf_only else {".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".jpg", ".jpeg", ".png", ".gif", ".webp"}
    if suffix not in allowed:
        raise ValidationError({"attachment": "El tipo de archivo no está permitido."})
    data = upload.read()
    if pdf_only:
        if not data.startswith(b"%PDF-"):
            raise ValidationError({"attachment": "El recibo debe ser un PDF legible sin contraseña."})
        try:
            reader = PdfReader(BytesIO(data))
            if reader.is_encrypted or not reader.pages:
                raise ValueError()
        except (PyPdfError, ValueError, OSError) as error:
            raise ValidationError({"attachment": "El recibo debe ser un PDF legible sin contraseña."}) from error
    name = uuid4().hex + suffix
    path = Path(settings.PRIVATE_UPLOAD_ROOT).resolve() / "documentos_privados" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as target:
        target.write(data)
    return original, name, hashlib.sha256(data).hexdigest(), path

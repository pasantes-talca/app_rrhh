"""Copia PDF con constancia visible; conserva el original privado sin modificar."""
import hashlib
import secrets
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from flask import abort, current_app, send_file
from flask_login import current_user
from sqlalchemy import inspect
from pypdf.errors import PyPdfError

from extensions import db
from .passkey_models import ReceiptSignature


def signature_for(receipt):
    if not inspect(db.engine).has_table('recibo_firmas', schema='rrhh'):
        return None
    return ReceiptSignature.query.filter_by(recibo_id=receipt.id).first()


def original_bytes(receipt):
    from .routes import carpeta_documentos
    root = Path(carpeta_documentos()).resolve()
    path = (root / receipt.documento.ruta_archivo).resolve()
    if not path.is_relative_to(root):
        abort(403)
    if not path.is_file():
        abort(404, description='No se encontró el PDF original del recibo.')
    data = path.read_bytes()
    if not secrets.compare_digest(hashlib.sha256(data).hexdigest(), receipt.hash_archivo):
        abort(409, description='El PDF original cambió. RR. HH. debe revisar su integridad.')
    return data


def signed_copy(source, name, signed_at, response, reference):
    from pypdf import PdfReader, PdfWriter
    from reportlab.pdfgen import canvas
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import Paragraph
    from reportlab.lib.enums import TA_RIGHT

    reader = PdfReader(BytesIO(source))
    if reader.is_encrypted or not reader.pages:
        raise ValueError('El recibo debe ser un PDF legible y sin contraseña.')
    writer = PdfWriter()
    for original in reader.pages[:-1]:
        writer.add_page(original)
    page = reader.pages[-1]
    page.transfer_rotation_to_content()
    width, height = float(page.cropbox.width), float(page.cropbox.height)
    if width < 120 or height < 120:
        raise ValueError('El tamaño del PDF no permite incorporar la constancia de firma.')
    block_width = min(290, width - 40)
    paragraph = Paragraph(escape(name), ParagraphStyle(
        'ReceiptSigner', fontName='Times-Italic', fontSize=15, leading=18, alignment=TA_RIGHT,
    ))
    _, name_height = paragraph.wrap(block_width, 10000)
    band = max(104, name_height + 80)
    target = writer.add_blank_page(width=width, height=height + band)
    target.merge_transformed_page(page, (1, 0, 0, 1, -float(page.cropbox.left), band - float(page.cropbox.bottom)))
    overlay = BytesIO()
    pen = canvas.Canvas(overlay, pagesize=(width, height + band), invariant=1)
    right = width - 20
    pen.setStrokeColorRGB(.6, .6, .6)
    pen.line(right - block_width, band - 12, right, band - 12)
    paragraph.drawOn(pen, right - block_width, band - 20 - name_height)
    pen.setFont('Helvetica', 8)
    pen.setFillColorRGB(.25, .25, .25)
    y = band - 34 - name_height
    for line in (
        'Firma electrónica · Identidad verificada con passkey',
        f'{signed_at:%d/%m/%Y %H:%M:%S} UTC · {response}',
        f'Constancia {reference}',
    ):
        # Ajustar a páginas angostas, sin recortar la referencia.
        size = min(8, block_width / max(pen.stringWidth(line, 'Helvetica', 1), 1))
        pen.setFont('Helvetica', size)
        pen.drawRightString(right, y, line)
        y -= 12
    pen.save()
    target.merge_page(PdfReader(overlay).pages[0])
    writer.add_metadata({'/Title': 'Recibo de sueldo con constancia de firma', '/Author': 'Talca Capital Humano'})
    result = BytesIO()
    writer.write(result)
    result.seek(0)
    return result


def serve_receipt(receipt, attachment):
    """Devuelve None solo para administración de un recibo ajeno aún sin firma."""
    signature = signature_for(receipt)
    manager = bool(current_user.rol and current_user.rol.nombre in ('administrador', 'recursos_humanos'))
    owner = current_user.empleado_id == receipt.empleado_id
    if not signature:
        if not manager or owner:
            abort(403, description='Primero debés firmar este recibo con tu passkey para visualizarlo o descargarlo.')
        return None
    if signature.document_hash != receipt.hash_archivo:
        abort(409, description='La firma no corresponde a la versión actual del PDF.')
    metadata = signature.evidencia.get('talca_receipt', {})
    name = metadata.get('signer_name')
    if not name:
        # Las constancias antiguas no guardaban un nombre inmutable para imprimir.
        abort(409, description='Esta constancia anterior requiere revisión de RR. HH. para emitir una copia con firma visible.')
    try:
        output = signed_copy(original_bytes(receipt), name, signature.firmado_en,
                             signature.respuesta, signature.desafio_id)
    except (ValueError, OSError, PyPdfError):
        abort(409, description='No se pudo generar la copia firmada. Contactá a RR. HH.')
    if owner and not receipt.visualizado_en:
        from datetime import datetime
        receipt.visualizado_en = datetime.utcnow()
        db.session.commit()
    response = send_file(output, mimetype='application/pdf', as_attachment=attachment,
                         download_name=f'recibo-{receipt.periodo}-firmado.pdf', max_age=0)
    response.headers['Cache-Control'] = 'private, no-store'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response

"""Generaci?n PDF independiente del framework; conserva el original."""
from io import BytesIO
from xml.sax.saxutils import escape

def signed_copy(source, name, signed_at, response, reference, method="passkey"):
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
        'Confirmación nominal · Sesión autenticada' if method == "name" else 'Firma electrónica · Identidad verificada con passkey',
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

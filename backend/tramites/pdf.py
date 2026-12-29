from io import BytesIO
from xml.sax.saxutils import escape
from django.http import FileResponse
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer


def pdf_bytes(title, rows, paragraphs=()):
    output = BytesIO()
    styles = getSampleStyleSheet()
    def paragraph(text, style='BodyText'):
        return Paragraph(escape(str(text if text is not None else 'Sin informar')).replace('\n', '<br/>'), styles[style])
    content = [paragraph('TALCA · Recursos Humanos', 'Heading2'), paragraph(title, 'Title'), Spacer(1, 16)]
    for key, value in rows:
        content.extend([paragraph(key, 'Heading4'), paragraph(value), Spacer(1, 7)])
    for text in paragraphs:
        content.extend([Spacer(1, 12), paragraph(text)])
    SimpleDocTemplate(output, pagesize=A4, leftMargin=45, rightMargin=45, topMargin=40, bottomMargin=40,
                      title=title, author='Talca Capital Humano').build(content)
    return output.getvalue()


def response(data, filename):
    result = FileResponse(BytesIO(data), as_attachment=True, filename=filename, content_type='application/pdf')
    result['Cache-Control'] = 'private, no-store'
    result['X-Content-Type-Options'] = 'nosniff'
    return result


def request_pdf(item):
    rows = [('Trámite', item.pk), ('Solicitante', item.datos.get('employee_name', item.usuario_id)),
            ('Estado', item.estado), ('Presentado', item.creado_en.isoformat()), ('Observación de RRHH', item.observacion or '—')]
    rule = item.datos.get('requirement', {})
    for field in rule.get('campos', []):
        rows.append((field['label'], item.datos.get('values', {}).get(field['key'])))
    for change in item.cambios:
        rows.append((change['label'], f'Anterior: {change["before_label"]}\nPropuesto: {change["after_label"]}'))
    notes = [rule.get('texto', ''), 'Constancia de presentación digital. No constituye firma digital certificada ni sustituye las formalidades definidas por RRHH y Legales.']
    if rule.get('referencia_validacion'):
        notes.insert(0, 'Referencia de la plantilla declarada por RRHH: ' + rule['referencia_validacion'])
    if item.documento_hash:
        notes.append('SHA-256 del archivo presentado: ' + item.documento_hash)
    return pdf_bytes(item.titulo, rows, notes)

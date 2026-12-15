"""Declaración descargable: los datos guardados no equivalen a una firma física."""
from io import BytesIO
from xml.sax.saxutils import escape
from django.http import FileResponse
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from core.audit import record
from .services import profile_view


@api_view(["GET"])
def address_declaration(request):
    # No IDs proporcionados por el cliente: exclusivamente la persona autenticada.
    profile = profile_view(request.user)
    required = ("display_name", "document_number", "address", "province")
    if any(not str(profile.get(key) or "").strip() for key in required):
        raise ValidationError("Guardá tu nombre, DNI, domicilio y provincia antes de descargar la declaración.")
    styles = getSampleStyleSheet()
    def paragraph(text, style="BodyText"):
        return Paragraph(escape(str(text)), styles[style])
    now = timezone.localtime()
    output = BytesIO()
    doc = SimpleDocTemplate(output, pagesize=A4, rightMargin=50, leftMargin=50, topMargin=50, bottomMargin=50)
    fields = [("Nombre y apellido", profile["display_name"]), ("DNI", profile["document_number"]),
              ("CUIL", profile.get("cuil") or "—"), ("Legajo", profile.get("employee_number") or "—"),
              ("Domicilio", profile["address"]), ("Provincia", profile["province"]),
              ("Código postal", profile.get("postal_code") or "—")]
    table = Table([[paragraph(key), paragraph(value)] for key, value in fields], colWidths=[140, 355])
    table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
                               ("LINEBELOW", (0, 0), (-1, -1), .3, colors.lightgrey)]))
    doc.build([paragraph("TALCA · Recursos Humanos", "Heading2"),
               paragraph("Declaración jurada de domicilio", "Title"), Spacer(1, 20), table, Spacer(1, 24),
               paragraph("Declaro bajo juramento que el domicilio indicado es mi domicilio actual. Me comprometo a informar a Recursos Humanos cualquier modificación."),
               Spacer(1, 14), paragraph("Imprimir, firmar de puño y letra y entregar a RRHH. Este documento descargado no está firmado y no sustituye la firma física."),
               Spacer(1, 55), paragraph("Firma: __________________________________________"), Spacer(1, 20),
               paragraph("Aclaración: ______________________________________"), Spacer(1, 20),
               paragraph("Lugar y fecha: ___________________________________"), Spacer(1, 32),
               paragraph(f"Emitido el {now:%d/%m/%Y %H:%M} · Usuario: {request.user.usuario}")])
    output.seek(0)
    record(request, "perfil", "declaracion_domicilio_descargada", request.user.pk)
    response = FileResponse(output, as_attachment=True, filename="declaracion-jurada-domicilio.pdf", content_type="application/pdf")
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response

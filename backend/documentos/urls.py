from django.urls import path
from . import views, passkeys
from .acknowledgements import confirm

urlpatterns = [
    path("", views.documentos), path("types", views.tipos), path("folders", views.carpetas),
    path("employees", views.destinatarios), path("items/<int:document_id>", views.editar),
    path("items/<int:document_id>/state", views.estado), path("files/<int:document_id>", views.archivo),
    path("receipts/list", views.recibos), path("receipts", views.publicar_recibo),
    path("receipts/<int:receipt_id>/file", views.archivo_recibo),
    path("receipts/<int:receipt_id>/respond", views.respuesta_anterior),
    path("receipts/<int:receipt_id>/confirm-name", confirm),
    path("passkeys/status", passkeys.estado), path("passkeys/options", passkeys.opciones), path("passkeys/verify", passkeys.verificar),
    path("receipts/<int:receipt_id>/passkeys/options", passkeys.opciones),
    path("receipts/<int:receipt_id>/passkeys/verify", passkeys.verificar),
]

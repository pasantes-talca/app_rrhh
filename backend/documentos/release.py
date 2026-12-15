"""Los recibos conservan sus datos, pero no se operan hasta su lanzamiento."""
from django.conf import settings
from rest_framework.exceptions import APIException


class ReceiptsPending(APIException):
    status_code = 503
    default_detail = "Recibos de sueldo: pendiente. Próximamente su lanzamiento."
    default_code = "receipts_pending"


def require_receipts_enabled():
    if not settings.PAYROLL_RECEIPTS_ENABLED:
        raise ReceiptsPending()

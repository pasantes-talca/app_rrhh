"""Manual de consulta para todas las cuentas habilitadas, sin modificar el texto."""
import hashlib
import json
from pathlib import Path

from rest_framework.decorators import api_view
from rest_framework.response import Response

DOCUMENT = Path(__file__).resolve().parent / 'content' / 'worker-handbook.json'


@api_view(['GET'])
def worker_handbook(request):
    # Conserva autenticación, bajas y cambio de clave; no exige un rol de gestión.
    document = json.loads(DOCUMENT.read_text(encoding='utf-8'))
    content = document['content']
    response = Response({'title':document['title'],'content':content,
                         'sha256':hashlib.sha256(content.encode('utf-8')).hexdigest()})
    response['Cache-Control'] = 'private, no-store'
    return response

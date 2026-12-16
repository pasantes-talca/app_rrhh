"""Selecciones privadas de importación, con enlaces breves y vencimiento de 24 h."""
import json
import re
from pathlib import Path
from uuid import uuid4
from django.conf import settings
from django.core import signing


def selection_url(user_id, ids):
    root = Path(settings.MEDIA_ROOT) / 'overtime-reports'
    root.mkdir(parents=True, exist_ok=True)
    reference = uuid4().hex
    target = root / (reference + '.json')
    with target.open('x', encoding='utf-8') as stream:
        json.dump({'user':user_id, 'ids':ids}, stream)
    token = signing.dumps({'user':user_id, 'report':reference}, salt='overtime-import', compress=True)
    from urllib.parse import urlencode
    return '/api/v1/overtime/export?' + urlencode({'report':token})


def selection_ids(token, user_id):
    selection = signing.loads(token, salt='overtime-import', max_age=86400)
    if selection.get('user') != user_id or not re.fullmatch(r'[a-f0-9]{32}', selection.get('report', '')):
        raise signing.BadSignature()
    target = Path(settings.MEDIA_ROOT) / 'overtime-reports' / (selection['report'] + '.json')
    try:
        content = json.loads(target.read_text(encoding='utf-8'))
    except (OSError, ValueError) as error:
        raise signing.BadSignature() from error
    ids = content.get('ids')
    if content.get('user') != user_id or not isinstance(ids, list) or not ids or len(ids)>10000 or any(type(pk) is not int or pk<=0 for pk in ids):
        raise signing.BadSignature()
    return ids

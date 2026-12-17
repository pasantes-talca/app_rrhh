"""Copias visuales fieles de los PDF aportados; no dependen de la BD ni de Downloads."""
import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent / 'references'


@lru_cache(maxsize=1)
def manifest():
    return json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))


def reference_view(site, matches_current):
    source = manifest()[site]
    return {'filename': source['filename'], 'sha256': source['sha256'],
            'matches_current': matches_current,
            'pages': [{'title': page['title'], 'width': page['width'], 'height': page['height'],
                       'url': f'/api/v1/organization/reference/{index+1}?site={site}'}
                      for index, page in enumerate(source['pages'])]}


def same_chart(left, right):
    from .services import validate_chart
    def normalized(value):
        result = validate_chart(value)
        for area in result['areas']:
            area.setdefault('reporta_a', 'operaciones')
            area.setdefault('tipo_relacion', 'jerarquica')
        return result
    return normalized(left) == normalized(right)


@lru_cache(maxsize=1)
def mendoza_diagram():
    """Texto y geometría del Draw.io aportado, sin HTML ni recursos externos."""
    return json.loads((ROOT / 'mendoza-drawio.json').read_text(encoding='utf-8'))

"""Evita reintroducir dependencias de los prototipos retirados en Django."""
import ast
from pathlib import Path

from django.apps import apps
from django.conf import settings
from django.test import SimpleTestCase


class NativeArchitectureTests(SimpleTestCase):
    def test_native_apps_do_not_import_retired_frameworks(self):
        base = settings.BASE_DIR.resolve()
        roots = [base / "config"]
        roots.extend(Path(app.path) for app in apps.get_app_configs() if Path(app.path).resolve().parent == base)
        forbidden = {"app", "fastapi", "uvicorn", "sqlalchemy", "alembic"}
        references = []
        for root in roots:
            for source in root.rglob("*.py"):
                tree = ast.parse(source.read_text(encoding="utf-8-sig"))
                for node in ast.walk(tree):
                    if isinstance(node, ast.Import):
                        names = [item.name for item in node.names]
                    elif isinstance(node, ast.ImportFrom) and node.level == 0:
                        names = [node.module]
                    else:
                        continue
                    if any(name and name.split(".")[0] in forbidden for name in names):
                        references.append(str(source.relative_to(base)))
        self.assertEqual(references, [])

"""Build React público. Nunca servir fuentes, uploads, secretos ni API como HTML."""
from pathlib import Path
from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.views.decorators.http import require_safe

ASSET_EXTENSIONS = {".js", ".css", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico", ".woff", ".woff2", ".ttf"}
RESERVED = {"api", "uploads", "media", "storage", "backend", "legacy-flask", "static"}


@require_safe
def frontend(request, path=""):
    value = Path(path)
    if path.split("/", 1)[0] == "api":
        return JsonResponse({"detail": "not_found"}, status=404)
    if value.is_absolute() or "\\" in path or any(part.startswith(".") for part in value.parts) or (value.parts and value.parts[0] in RESERVED):
        raise Http404()
    root = Path(settings.FRONTEND_DIST).resolve()
    target = (root / value).resolve()
    if target != root and root not in target.parents:
        raise Http404()
    if target.suffix:
        manifest = path == 'manifest.webmanifest'
        if (target.suffix.lower() not in ASSET_EXTENSIONS and not manifest) or not target.is_file():
            raise Http404()
        response = FileResponse(target.open("rb"), content_type='application/manifest+json' if manifest else None)
        # Solo assets de Vite, con nombre versionado, pueden cachearse largo tiempo.
        response["Cache-Control"] = 'no-cache' if manifest else "public, max-age=31536000, immutable" if value.parts[0] == "assets" else "public, max-age=3600"
        return response
    index = root / "index.html"
    if not index.is_file():
        return HttpResponse("Falta compilar React: ejecutá npm run build en frontend.", status=503, content_type="text/plain; charset=utf-8")
    response = FileResponse(index.open("rb"), content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-store"
    return response

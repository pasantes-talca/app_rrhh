import json
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from django.conf import settings
from django.test import SimpleTestCase
from PIL import Image
from .pwa import _icon


class AppInstallationTests(SimpleTestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.override = self.settings(FRONTEND_DIST=self.root)
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.addCleanup(_icon.cache_clear)
        self.public = settings.BASE_DIR.parent / 'frontend' / 'public'
        (self.root / 'manifest.webmanifest').write_bytes((self.public / 'manifest.webmanifest').read_bytes())
        (self.root / 'favicon-capital-humano.png').write_bytes((self.public / 'favicon-capital-humano.png').read_bytes())
        self.logo = self.root / 'logo-talca-capital-humano-ondas.png'
        self.logo.write_bytes((self.public / self.logo.name).read_bytes())
        Image.new('RGBA', (600, 300), '#ed1c24').save(self.root / 'logo-talca.png')

    def test_manifest_and_icons_are_public_without_authentication_or_database(self):
        response = self.client.get('/manifest.webmanifest')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'application/manifest+json')
        self.assertEqual(response['Cache-Control'], 'no-cache')
        manifest = json.loads(b''.join(response.streaming_content))
        response.close()
        self.assertEqual(manifest['name'], 'Talca Capital Humano')
        self.assertEqual(manifest['short_name'], 'Talca Capital Humano')
        self.assertEqual(manifest['id'], '/')
        self.assertEqual(manifest['scope'], '/')
        self.assertEqual(manifest['start_url'], '/')
        self.assertEqual(manifest['display'], 'standalone')
        self.assertEqual({icon['sizes'] for icon in manifest['icons']}, {'192x192', '512x512'})
        for icon in manifest['icons']:
            result = self.client.get(icon['src'])
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result['Content-Type'], 'image/png')
            image = Image.open(BytesIO(result.content))
            self.assertEqual(image.size, tuple(map(int, icon['sizes'].split('x'))))
            self.assertEqual(image.mode, 'RGB')
        self.assertEqual(Image.open(BytesIO(self.client.get('/api/v1/app-icons/180.png').content)).size, (180, 180))

    def test_only_explicit_public_files_sizes_and_safe_methods_are_served(self):
        for path in ('/other.webmanifest', '/secrets.json', '/api/v1/app-icons/999999.png', '/api/v1/app-icons/0.png', '/sw.js'):
            self.assertEqual(self.client.get(path).status_code, 404, path)
        self.assertEqual(self.client.post('/manifest.webmanifest').status_code, 405)
        self.assertEqual(self.client.post('/api/v1/app-icons/192.png').status_code, 405)
        response = self.client.head('/manifest.webmanifest')
        self.assertEqual(response.status_code, 200)
        response.close()

    def test_apple_metadata_and_relative_same_origin_manifest_are_in_html(self):
        html = (settings.BASE_DIR.parent / 'frontend' / 'index.html').read_text(encoding='utf-8')
        self.assertIn('rel="manifest" href="/manifest.webmanifest"', html)
        self.assertIn('rel="apple-touch-icon"', html)
        self.assertIn('/api/v1/app-icons/180.png', html)
        self.assertIn('apple-mobile-web-app-capable', html)
        self.assertIn('<title>Talca Capital Humano</title>', html)
        self.assertIn('name="apple-mobile-web-app-title" content="Talca Capital Humano"', html)

    def test_favicon_keeps_previous_art_and_installation_keeps_new_brand(self):
        source = self.logo.read_bytes()
        logo_before = (self.root / 'logo-talca.png').read_bytes()
        html = (settings.BASE_DIR.parent / 'frontend' / 'index.html').read_text(encoding='utf-8')
        self.assertIn('rel="icon" type="image/png" sizes="any" href="/favicon-capital-humano.png"', html)
        response = self.client.get('/favicon-capital-humano.png')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'image/png')
        self.assertEqual(b''.join(response.streaming_content), (self.public / 'favicon-capital-humano.png').read_bytes())
        response.close()
        for size in (180, 192, 512):
            url = f'/api/v1/app-icons/{size}.png?v=ondas-rojas-1'
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response['Content-Type'], 'image/png')
            image = Image.open(BytesIO(response.content))
            self.assertEqual(image.size, (size, size))
            # La nueva placa incluye blanco, no el fondo oscuro del icono anterior.
            self.assertTrue(all(channel > 220 for channel in image.getpixel((size // 10, size // 2))))
        self.assertEqual(self.logo.read_bytes(), source)
        self.assertEqual((self.root / 'logo-talca.png').read_bytes(), logo_before)

    def test_icon_generation_does_not_touch_source_and_missing_logo_is_404(self):
        before = self.logo.read_bytes()
        for _ in range(2):
            self.assertEqual(self.client.get('/api/v1/app-icons/192.png').status_code, 200)
        self.assertEqual(_icon.cache_info().hits, 1)
        self.assertEqual(self.logo.read_bytes(), before)
        with self.settings(FRONTEND_DIST=self.root / 'missing'):
            self.assertEqual(self.client.get('/api/v1/app-icons/192.png').status_code, 404)

from io import StringIO
import os
import runpy
import sys
from unittest.mock import Mock, patch

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command, CommandError
from rest_framework.test import APIClient
from config.lan_config import lan_access, lan_settings
from core.testing import OfflineTestCase
from core.management.commands.servir_rrhh import worker_command

SECRET='synthetic-public-only-for-tests-1234567890-abcdefghijklmno'
PUBLIC='https://rrhh.example.invalid'
INTERNAL='http://10.242.4.13:5000'


class DualAccessTests(OfflineTestCase):
    def public_profile(self):
        return dict(SECRET_KEY=SECRET,SECRET_KEY_FALLBACKS=[],ALLOWED_HOSTS=['rrhh.example.invalid'],
                    CSRF_TRUSTED_ORIGINS=[PUBLIC],SESSION_COOKIE_SECURE=True,CSRF_COOKIE_SECURE=True,
                    SESSION_COOKIE_NAME='talca_session',CSRF_COOKIE_NAME='csrftoken',
                    SECURE_SSL_REDIRECT=True,SECURE_HSTS_SECONDS=3600)

    def lan_profile(self):
        return {**lan_settings(SECRET),'MIDDLEWARE':['core.middleware.LanAccessMiddleware',*settings.MIDDLEWARE,'core.middleware.ProductionHeaders']}

    def authenticated(self,internal=False):
        client=APIClient(enforce_csrf_checks=True)
        host='10.242.4.13:5000' if internal else 'rrhh.example.invalid'
        client.defaults.update(HTTP_HOST=host,REMOTE_ADDR='10.242.4.20' if internal else '127.0.0.1')
        response=client.get('/api/v1/auth/csrf',secure=not internal)
        self.assertEqual(response.status_code,200,response.content)
        token=response.json()['csrf_token']
        response=client.post('/api/v1/auth/login',{'username':self.owner.usuario,'password':'Synthetic!2026'},format='json',
            secure=not internal,HTTP_X_CSRF_TOKEN=token,HTTP_ORIGIN=INTERNAL if internal else PUBLIC)
        self.assertEqual(response.status_code,200,response.content)
        self.assertEqual(client.get('/api/v1/auth/me',secure=not internal).status_code,200)
        return client,response

    def test_both_profiles_allow_real_login_with_separate_cookie_names_and_signing_keys(self):
        with self.settings(**self.lan_profile()):
            lan,response=self.authenticated(internal=True)
            lan_cookie=lan.cookies['talca_lan_session'].value
            self.assertFalse(response.cookies['talca_lan_session']['secure'])
            self.assertTrue(response.cookies['talca_lan_session']['httponly'])
            self.assertEqual(response.cookies['talca_lan_session']['samesite'],'Strict')
            self.assertNotIn('talca_session',response.cookies)
            self.assertNotIn('Strict-Transport-Security',response)
            self.assertEqual(response['X-Talca-Access'],'internal-http')
            self.assertFalse(settings.RECEIPT_PASSKEY_ENABLED)
            bad=lan.post('/api/v1/auth/login',{'username':self.owner.usuario,'password':'Synthetic!2026'},format='json',HTTP_ORIGIN='https://evil.invalid')
            self.assertEqual(bad.status_code,403)
        with self.settings(**self.public_profile()):
            public,response=self.authenticated()
            public_cookie=public.cookies['talca_session'].value
            self.assertTrue(response.cookies['talca_session']['secure'])
            self.assertTrue(public.cookies['csrftoken']['secure'])
            self.assertNotIn('talca_lan_session',response.cookies)
            self.assertIn('max-age=3600',response['Strict-Transport-Security'])
            public.cookies['talca_session']=lan_cookie
            self.assertIn(public.get('/api/v1/auth/me',secure=True).status_code,(401,403))
        with self.settings(**self.lan_profile()):
            lan.cookies['talca_lan_session']=public_cookie
            self.assertIn(lan.get('/api/v1/auth/me').status_code,(401,403))

    def test_lan_rejects_unknown_peers_spoofed_forwarding_and_wrong_host(self):
        with self.settings(**self.lan_profile()):
            client=APIClient()
            for peer in ('8.8.8.8','192.168.10.20','10.242.5.20',''):
                response=client.get('/api/v1/health',HTTP_HOST='10.242.4.13:5000',REMOTE_ADDR=peer,HTTP_X_FORWARDED_FOR='10.242.4.20',HTTP_X_FORWARDED_PROTO='https')
                self.assertEqual(response.status_code,403)
            self.assertEqual(client.get('/api/v1/health',HTTP_HOST='rrhh.example.invalid',REMOTE_ADDR='10.242.4.20').status_code,400)
            self.assertEqual(client.get('/api/v1/health',HTTP_HOST='10.242.4.13:8000',REMOTE_ADDR='10.242.4.20').status_code,400)
            self.assertEqual(client.get('/api/v1/health',HTTP_HOST='10.242.4.13:5000',REMOTE_ADDR='10.242.4.20').status_code,200)
        with self.settings(**self.public_profile()):
            response=APIClient().get('/api/v1/health',HTTP_HOST='rrhh.example.invalid')
            self.assertEqual(response.status_code,301)
            self.assertTrue(response['Location'].startswith(PUBLIC))

    def test_configuration_is_explicit_and_never_allows_wildcard_or_public_networks(self):
        self.assertEqual(lan_access(),('10.242.4.13',('10.242.4.0/24',)))
        self.assertEqual(lan_access('10.242.4.13',['192.168.10.0/24'])[1],('192.168.10.0/24',))
        for host,networks in [('0.0.0.0',None),('8.8.8.8',None),('localhost',None),('::1',None),
                              ('10.242.4.13',[]),('10.242.4.13',['0.0.0.0/0']),('10.242.4.13',['8.8.8.0/24'])]:
            with self.subTest(host=host,networks=networks),self.assertRaises(ImproperlyConfigured):
                lan_access(host,networks)
        with patch.dict(os.environ,{'TALCA_PUBLIC_ORIGIN':PUBLIC,'TALCA_LAN_HTTP_ENABLED':'false'}),patch('config.settings.SECRET_KEY',SECRET),patch.dict(sys.modules):
            sys.modules.pop('config.production',None)
            with self.assertRaises(ImproperlyConfigured):
                runpy.run_module('config.production_lan')
            with patch.dict(os.environ,{'TALCA_LAN_HTTP_ENABLED':'true','TALCA_LAN_HOST':'10.242.4.13','TALCA_LAN_ALLOWED_NETWORKS':'10.242.4.0/24'}):
                lan=runpy.run_module('config.production_lan')
            public=sys.modules['config.production']
            self.assertTrue(public.SESSION_COOKIE_SECURE)
            self.assertTrue(public.SECURE_SSL_REDIRECT)
            self.assertFalse(lan['SESSION_COOKIE_SECURE'])
            self.assertNotEqual(lan['SECRET_KEY'],public.SECRET_KEY)
            self.assertEqual(lan['SECRET_KEY_FALLBACKS'],[])

    def prepare_launcher(self):
        dist=self.root/'dist'
        dist.mkdir()
        (dist/'index.html').write_text('synthetic-react',encoding='utf-8')
        return self.settings(SETTINGS_MODULE='config.production',FRONTEND_DIST=dist,PUBLIC_ORIGIN=PUBLIC)

    def test_launcher_uses_two_specific_addresses_same_port_and_stops_own_workers(self):
        public,lan=Mock(),Mock()
        public.poll.return_value=lan.poll.return_value=None
        with self.prepare_launcher(),patch.dict(os.environ,{'TALCA_LAN_HOST':'10.242.4.13','TALCA_LAN_ALLOWED_NETWORKS':'10.242.4.0/24'}),\
             patch('core.management.commands.servir_rrhh.socket.socket') as socket,\
             patch('core.management.commands.servir_rrhh.subprocess.Popen',side_effect=[public,lan]) as start,\
             patch('core.management.commands.servir_rrhh.time.sleep',side_effect=KeyboardInterrupt):
            call_command('servir_rrhh',lan=True,stdout=StringIO())
        calls=start.call_args_list
        self.assertEqual(calls[0].kwargs['env']['DJANGO_SETTINGS_MODULE'],'config.production')
        self.assertNotIn('TALCA_LAN_HTTP_ENABLED',calls[0].kwargs['env'])
        self.assertEqual(calls[1].kwargs['env']['DJANGO_SETTINGS_MODULE'],'config.production_lan')
        self.assertEqual(calls[1].kwargs['env']['TALCA_LAN_HTTP_ENABLED'],'true')
        self.assertIn('--listen=127.0.0.1:5000',calls[0].args[0])
        self.assertIn('--listen=10.242.4.13:5000',calls[1].args[0])
        self.assertFalse(any('trusted-proxy=' in argument for argument in calls[1].args[0]))
        binds=socket.return_value.__enter__.return_value.bind.call_args_list
        self.assertEqual([call.args[0] for call in binds],[('127.0.0.1',5000),('10.242.4.13',5000)])
        for worker in (public,lan):
            worker.terminate.assert_called_once()
            worker.wait.assert_called_once_with(timeout=5)
        # Verifica los flags con el parser de la versión instalada de Waitress.
        from waitress.adjustments import Adjustments
        for is_public,host in ((True,'127.0.0.1'),(False,'10.242.4.13')):
            values,_=Adjustments.parse_args(worker_command(host,is_public)[3:])
            values.pop('help')
            values.pop('call')
            self.assertTrue(Adjustments(**values).clear_untrusted_proxy_headers)

    def test_launcher_does_not_kill_existing_process_or_leave_partial_start(self):
        with self.prepare_launcher(),patch('core.management.commands.servir_rrhh.socket.socket') as socket,\
             patch('core.management.commands.servir_rrhh.subprocess.Popen') as start:
            socket.return_value.__enter__.return_value.bind.side_effect=OSError('occupied')
            with self.assertRaises(CommandError):
                call_command('servir_rrhh',lan=True,stdout=StringIO())
            start.assert_not_called()
        # Reutiliza el build temporal, sin abrir ningún puerto real.
        with self.settings(SETTINGS_MODULE='config.production',FRONTEND_DIST=self.root/'dist',PUBLIC_ORIGIN=PUBLIC),\
             patch('core.management.commands.servir_rrhh.socket.socket'),\
             patch('core.management.commands.servir_rrhh.subprocess.Popen') as start:
            first,second=Mock(),Mock()
            first.poll.return_value=None
            second.poll.return_value=1
            start.side_effect=[first,second]
            with self.assertRaises(CommandError):
                call_command('servir_rrhh',lan=True,stdout=StringIO())
            first.terminate.assert_called_once()
            second.terminate.assert_not_called()

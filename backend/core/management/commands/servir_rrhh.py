"""Arranque supervisado: HTTPS/Cloudflare y HTTP LAN con perfiles independientes."""
import os
import socket
import subprocess
import sys
import time

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.core.wsgi import get_wsgi_application
from config.lan_config import lan_access


def worker_command(host, public=False):
    command=[sys.executable,'-m','waitress',f'--listen={host}:5000','--threads=4',
             '--max-request-body-size=26214400','--channel-timeout=60','--clear-untrusted-proxy-headers']
    if public:
        command += ['--trusted-proxy=127.0.0.1','--trusted-proxy-count=1','--trusted-proxy-headers=x-forwarded-proto']
    return [*command,'config.wsgi:application']


def stop_workers(workers):
    # Sólo los procesos creados por este arranque; nunca por nombre ni por puerto.
    for worker in workers:
        if worker.poll() is None:
            worker.terminate()
    for worker in workers:
        try:
            worker.wait(timeout=5)
        except subprocess.TimeoutExpired:
            worker.kill()
            worker.wait(timeout=5)


class Command(BaseCommand):
    help='Sirve React + Django en el puerto 5000. --lan agrega HTTP interno sin debilitar la entrada HTTPS de Cloudflare.'

    def add_arguments(self,parser):
        parser.add_argument('--lan',action='store_true',help='Habilitar también la IP privada interna:5000 (HTTP, sin cifrado).')
        parser.add_argument('--sync-trilay',action='store_true',help='Iniciar además el worker de altas si TRILAY_SYNC_ENABLED está habilitado.')
        parser.add_argument('--news-worker', action='store_true', help='Notificar noticias programadas cada minuto.')

    def start_news_worker(self, enabled):
        if not enabled:
            return None
        if getattr(settings, 'OFFLINE_TESTING', False):
            raise CommandError('No iniciar procesos corporativos desde pruebas aisladas.')
        child_env = {**os.environ, 'DJANGO_SETTINGS_MODULE': 'config.production', 'PYTHONUNBUFFERED': '1'}
        child_env.pop('TALCA_LAN_HTTP_ENABLED', None)
        try:
            return subprocess.Popen([sys.executable, str(settings.BASE_DIR/'manage.py'), 'publicar_noticias',
                                     '--worker', '--settings=config.production'], cwd=settings.BASE_DIR, env=child_env)
        except OSError:
            self.stderr.write('No se inició el worker de noticias; la visibilidad sigue vigente, pero los avisos programados necesitan el worker.')
            return None

    def start_trilay_worker(self, enabled):
        if not enabled:
            return None
        if getattr(settings,'OFFLINE_TESTING',False):
            raise CommandError('No se inicia el worker corporativo desde pruebas aisladas.')
        from config.settings import env
        if not env.bool('TRILAY_SYNC_ENABLED',default=False):
            self.stdout.write('Trilay: sincronización desactivada en la configuración; no se inició el worker.')
            return None
        required=('TRILAY_SQLSERVER_HOST','TRILAY_SQLSERVER_DATABASE','TRILAY_SQLSERVER_USER',
                  'TRILAY_SQLSERVER_PASSWORD','TRILAY_NEW_USER_PASSWORD')
        if any(not env(key,default='') for key in required):
            self.stderr.write('Trilay: falta configuración de conexión o contraseña temporal; el portal continúa sin sincronización.')
            return None
        child_env={**os.environ,'DJANGO_SETTINGS_MODULE':'config.production','PYTHONUNBUFFERED':'1'}
        child_env.pop('TALCA_LAN_HTTP_ENABLED',None)
        try:
            worker=subprocess.Popen([sys.executable,str(settings.BASE_DIR/'manage.py'),'sync_trilay',
                '--apply','--worker','--settings=config.production'],cwd=settings.BASE_DIR,env=child_env)
        except OSError:
            self.stderr.write('Trilay: no se pudo iniciar el worker; el portal continúa sin sincronización.')
            return None
        self.stdout.write('Trilay: worker de altas iniciado. Consulta inicial y luego cada hora como mínimo; Ctrl+C también lo detiene.')
        return worker

    def handle(self,*args,**options):
        if settings.SETTINGS_MODULE!='config.production':
            raise CommandError('Usá --settings=config.production; nunca el perfil de desarrollo.')
        if not (settings.FRONTEND_DIST/'index.html').is_file():
            raise CommandError('Falta el build: ejecutá npm.cmd run build desde frontend.')
        try:
            from waitress import serve
        except ImportError:
            raise CommandError('Instalá las dependencias de backend/requirements.txt.') from None
        if not options['lan']:
            self.stdout.write('React + Django en 127.0.0.1:5000, detrás de Cloudflare/HTTPS. Ctrl+C para detener.')
            sync=self.start_trilay_worker(options['sync_trilay'])
            news=self.start_news_worker(options['news_worker'])
            try:
                serve(get_wsgi_application(),listen='127.0.0.1:5000',threads=4,trusted_proxy='127.0.0.1',
                      trusted_proxy_count=1,trusted_proxy_headers={'x-forwarded-proto'},clear_untrusted_proxy_headers=True,
                      max_request_body_size=25*1024*1024,channel_timeout=60)
            finally:
                stop_workers([worker for worker in [sync, news] if worker is not None])
            return
        host,networks=lan_access(getattr(settings,'LAN_HTTP_HOST','10.242.4.13'),
            getattr(settings,'LAN_HTTP_ALLOWED_NETWORKS',None))
        for address in ('127.0.0.1',host):
            try:
                with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as probe:
                    if hasattr(socket,'SO_EXCLUSIVEADDRUSE'):
                        probe.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
                    probe.bind((address,5000))
            except OSError:
                raise CommandError(f'No se puede usar {address}:5000. Verificá que sea una IP de este servidor y detené con Ctrl+C el arranque anterior si ocupa el puerto. No se detuvo ningún otro proceso.') from None
        self.stdout.write(f'Iniciando {settings.PUBLIC_ORIGIN} mediante 127.0.0.1:5000 y http://{host}:5000.')
        self.stdout.write('HTTP interno sin cifrado. Redes autorizadas: '+', '.join(networks)+'. Ctrl+C detiene ambas entradas.')
        workers=[]
        sync=None
        news=None
        try:
            for public,address in ((True,'127.0.0.1'),(False,host)):
                child_env={**os.environ,'DJANGO_SETTINGS_MODULE':'config.production' if public else 'config.production_lan','PYTHONUNBUFFERED':'1'}
                if not public:
                    child_env.update(TALCA_LAN_HTTP_ENABLED='true',TALCA_LAN_HOST=host,TALCA_LAN_ALLOWED_NETWORKS=','.join(networks))
                else:
                    child_env.pop('TALCA_LAN_HTTP_ENABLED',None)
                workers.append(subprocess.Popen(worker_command(address,public),cwd=settings.BASE_DIR,env=child_env))
            sync=self.start_trilay_worker(options['sync_trilay'])
            news=self.start_news_worker(options['news_worker'])
            while True:
                if any(worker.poll() is not None for worker in workers):
                    raise CommandError('Una de las entradas terminó. Revisá el error anterior; se cierran únicamente los procesos de este arranque para no dejar una ejecución parcial.')
                if sync is not None and sync.poll() is not None:
                    self.stderr.write('El worker de Trilay se detuvo. Revisá su configuración; el portal sigue disponible.')
                    sync=None
                if news is not None and news.poll() is not None:
                    self.stderr.write('El worker de noticias se detuvo; revisá el error y reiniciá el lanzador para reanudar los avisos programados.')
                    news=None
                time.sleep(.5)
        except KeyboardInterrupt:
            self.stdout.write('\nDeteniendo RRHH…')
        except OSError:
            raise CommandError('No se pudo iniciar uno de los procesos de RRHH. Revisá Python y Waitress.') from None
        finally:
            stop_workers([*workers, *[worker for worker in [sync, news] if worker is not None]])

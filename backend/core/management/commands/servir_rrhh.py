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
            serve(get_wsgi_application(),listen='127.0.0.1:5000',threads=4,trusted_proxy='127.0.0.1',
                  trusted_proxy_count=1,trusted_proxy_headers={'x-forwarded-proto'},clear_untrusted_proxy_headers=True,
                  max_request_body_size=25*1024*1024,channel_timeout=60)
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
        try:
            for public,address in ((True,'127.0.0.1'),(False,host)):
                child_env={**os.environ,'DJANGO_SETTINGS_MODULE':'config.production' if public else 'config.production_lan','PYTHONUNBUFFERED':'1'}
                if not public:
                    child_env.update(TALCA_LAN_HTTP_ENABLED='true',TALCA_LAN_HOST=host,TALCA_LAN_ALLOWED_NETWORKS=','.join(networks))
                else:
                    child_env.pop('TALCA_LAN_HTTP_ENABLED',None)
                workers.append(subprocess.Popen(worker_command(address,public),cwd=settings.BASE_DIR,env=child_env))
            while True:
                if any(worker.poll() is not None for worker in workers):
                    raise CommandError('Una de las entradas terminó. Revisá el error anterior; se cierran únicamente los procesos de este arranque para no dejar una ejecución parcial.')
                time.sleep(.5)
        except KeyboardInterrupt:
            self.stdout.write('\nDeteniendo RRHH…')
        except OSError:
            raise CommandError('No se pudo iniciar uno de los procesos de RRHH. Revisá Python y Waitress.') from None
        finally:
            stop_workers(workers)

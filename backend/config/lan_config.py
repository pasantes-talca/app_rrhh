"""Validación del acceso HTTP interno, independiente de la entrada HTTPS pública."""
import hashlib
import hmac
from ipaddress import ip_address, ip_network

from django.core.exceptions import ImproperlyConfigured

PRIVATE_NETWORKS = tuple(ip_network(value) for value in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'))


def lan_access(host='10.242.4.13', networks=None):
    try:
        address=ip_address(host)
        if address.version!=4 or not any(address in network for network in PRIVATE_NETWORKS):
            raise ValueError()
        ranges=tuple(ip_network(value.strip(),strict=True) for value in
                     (networks if networks is not None else [str(ip_network(f'{address}/24',strict=False))]))
        if not ranges or any(network.version!=4 or not any(network.subnet_of(private) for private in PRIVATE_NETWORKS) for network in ranges):
            raise ValueError()
    except (ValueError,TypeError,AttributeError):
        raise ImproperlyConfigured('TALCA_LAN_HOST debe ser una IPv4 privada y TALCA_LAN_ALLOWED_NETWORKS una lista de subredes privadas CIDR explícitas. No se admiten comodines ni acceso público.') from None
    return str(address),tuple(str(network) for network in ranges)


def lan_settings(public_secret, host='10.242.4.13', networks=None):
    host,networks=lan_access(host,networks)
    origin=f'http://{host}:5000'
    return {
        'LAN_HTTP_HOST':host, 'LAN_HTTP_PORT':5000, 'LAN_HTTP_ALLOWED_NETWORKS':networks,
        'LAN_HTTP_ENABLED':True, 'ALLOWED_HOSTS':[host],
        'CORS_ALLOWED_ORIGINS':[origin], 'CSRF_TRUSTED_ORIGINS':[origin],
        'SECURE_SSL_REDIRECT':False, 'SECURE_HSTS_SECONDS':0,
        'SESSION_COOKIE_SECURE':False, 'CSRF_COOKIE_SECURE':False,
        'SESSION_COOKIE_NAME':'talca_lan_session', 'CSRF_COOKIE_NAME':'talca_lan_csrf',
        'SESSION_COOKIE_DOMAIN':None, 'CSRF_COOKIE_DOMAIN':None,
        # Una cookie HTTP robada no se acepta como cookie de sesión del dominio.
        'SECRET_KEY':hmac.new(public_secret.encode('utf-8'),b'talca-rrhh-internal-http-v1',hashlib.sha256).hexdigest(),
        'SECRET_KEY_FALLBACKS':[], 'SECURE_PROXY_SSL_HEADER':None,
        'USE_X_FORWARDED_HOST':False, 'USE_X_FORWARDED_PORT':False,
        # Las passkeys permanecen disponibles únicamente en el origen HTTPS.
        'RECEIPT_PASSKEY_ENABLED':False,
    }

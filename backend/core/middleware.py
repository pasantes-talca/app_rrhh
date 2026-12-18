class LanAccessMiddleware:
    """No confía en X-Forwarded-For: el listener LAN recibe conexiones directas."""
    def __init__(self,get_response):
        from django.conf import settings
        from ipaddress import ip_network
        self.get_response=get_response
        self.host=f'{settings.LAN_HTTP_HOST}:{settings.LAN_HTTP_PORT}'
        self.networks=tuple(ip_network(value) for value in settings.LAN_HTTP_ALLOWED_NETWORKS)

    def __call__(self,request):
        from ipaddress import ip_address
        from django.http import HttpResponseBadRequest, HttpResponseForbidden
        try:
            peer=ip_address(request.META.get('REMOTE_ADDR',''))
            allowed=any(peer in network for network in self.networks)
        except ValueError:
            allowed=False
        if not allowed:
            return HttpResponseForbidden('Acceso HTTP permitido únicamente desde la red interna autorizada.')
        if request.get_host()!=self.host:
            return HttpResponseBadRequest('Utilizá la dirección IP interna y el puerto 5000.')
        response=self.get_response(request)
        response['X-Talca-Access']='internal-http'
        response['Permissions-Policy']='camera=(), microphone=(), geolocation=(), publickey-credentials-create=(), publickey-credentials-get=()'
        return response


class ProductionHeaders:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
        response["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), publickey-credentials-create=(self), publickey-credentials-get=(self)"
        if request.path.startswith("/api/"):
            response["Cache-Control"] = "no-store"
        return response

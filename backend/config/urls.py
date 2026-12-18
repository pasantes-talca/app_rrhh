from django.urls import include, path
from notificaciones import views as self_service_views

from core.views import health
from core.pwa import app_icon
from core.company_views import company_scope
from core.handbook import worker_handbook
from empleados.views import listar as empleados_listar
from licencias.views import listar as licencias_listar
from notificaciones.views import listar as notificaciones_listar
from dashboard.views import resumen as dashboard_resumen
from estructura.views import estructura
from noticias import views as noticias_views
from ausentismo.views import listar as ausentismo_listar
from perfil.views import perfil
from documentos.views import documentos
from horas_extra.views import listar as overtime_listar
from sanciones.views import listar as sanctions_listar
from core.frontend import frontend

urlpatterns = [
    path('api/v1/app-icons/<int:size>.png', app_icon, name='app-icon'),
    path('api/v1/workflows/', include('tramites.urls')),
    path("api/v1/worker-handbook", worker_handbook),
    path("api/v1/company-scope", company_scope),
    path("api/v1/overtime", overtime_listar),
    path("api/v1/sanctions", sanctions_listar),
    path("api/v1/documents", documentos),
    path("api/v1/profile", perfil),
    path("api/v1/absence", ausentismo_listar),
    path("api/v1/news", noticias_views.noticias),
    path("api/v1/important-dates", noticias_views.fechas),
    path("api/v1/important-dates/<int:date_id>", noticias_views.eliminar_fecha),
    # El cliente REST usa colecciones sin barra final. No redirigir POST/PUT.
    path("api/v1/employees", empleados_listar),
    path("api/v1/licenses", licencias_listar),
    path("api/v1/notifications", notificaciones_listar),
    path("api/v1/dashboard", dashboard_resumen),
    path("api/v1/organization", estructura),
    path("api/v1/health", health, name="health"),
    path("api/v1/auth/", include("usuarios.urls")),
    path("api/v1/employees/", include("empleados.urls")),
    path("api/v1/vacations/", include("vacaciones.urls")),
    path("api/v1/licenses/", include("licencias.urls")),
    path("api/v1/absence/", include("ausentismo.urls")),
    path("api/v1/overtime/", include("horas_extra.urls")),
    path("api/v1/news/", include("noticias.urls")),
    path("api/v1/sanctions/", include("sanciones.urls")),
    path("api/v1/documents/", include("documentos.urls")),
    path("api/v1/notifications/", include("notificaciones.urls")),
    path("api/v1/checklist", self_service_views.checklist, name="checklist"),
    path("api/v1/checklist/<int:task_id>/toggle", self_service_views.alternar_tarea, name="checklist-toggle"),
    path("api/v1/checklist/<int:task_id>", self_service_views.eliminar_tarea, name="checklist-delete"),
    path("api/v1/administration/", include("administracion.urls")),
    path("api/v1/organization/", include("estructura.urls")),
    path("api/v1/indicators/", include("indicadores.urls")),
    path("api/v1/dashboard/", include("dashboard.urls")),
    path("api/v1/profile/", include("perfil.urls")),
    path("", frontend),
    path("<path:path>", frontend),
]

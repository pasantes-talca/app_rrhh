from django.urls import path
from . import views

urlpatterns = [path("summary", views.resumen), path("roles", views.roles), path("employees", views.empleados), path("users", views.usuarios),
    path("users/<int:user_id>", views.usuarios), path("users/<int:user_id>/password", views.password),
    path("users/<int:user_id>/permissions", views.permisos), path("audit", views.auditoria),
    path("reports/activity", views.actividad), path("errors", views.errores),
    path("audit.csv", views.auditoria, {"export": True}),
    path("reports/activity.csv", views.actividad, {"export": True}),
    path("errors/<int:item_id>/review", views.errores), path("security", views.seguridad), path("sessions", views.sesiones),
    path("sessions/<str:session_id>/close", views.cerrar_sesion), path("system", views.sistema)]

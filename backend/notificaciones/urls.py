from django.urls import path

from . import views

urlpatterns = [
    path("", views.listar, name="notificaciones-lista"),
    path('history', views.historial, name='notificaciones-historial'),
    path('<int:notification_id>/dismiss', views.ocultar, name='notificaciones-ocultar'),
    path('<int:notification_id>/restore', views.restaurar, name='notificaciones-restaurar'),
    path("<int:notification_id>/read", views.marcar_leida, name="notificaciones-leer"),
    path("read-all", views.marcar_todas, name="notificaciones-leer-todas"),
]

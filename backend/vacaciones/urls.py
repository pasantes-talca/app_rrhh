from django.urls import path

from . import views
from tramites.vacations import certificate
from .export import export_excel

urlpatterns = [
    path('manual', views.manual, name='vacaciones-manual'),
    path('preview', views.preview, name='vacaciones-previsualizacion'),
    path('export', export_excel, name='vacaciones-exportar'),
    path('requests/<int:pk>/certificate', certificate),
    path('people',views.personas,name='vacaciones-personas'),
    path('requests',views.solicitudes,name='vacaciones-solicitudes'),
    path('requests/<int:leave_id>/hr-resolution',views.resolver,name='vacaciones-resolver'),
    path('requests/<int:leave_id>/attachment',views.adjunto,name='vacaciones-adjunto'),
    path("summary", views.resumen, name="vacaciones-resumen"),
    path("calendar", views.calendario, name="vacaciones-calendario"),
]

from django.urls import path

from . import views
from .photos import employee_photo
from . import editing
from .export import export_excel, export_options

urlpatterns = [
    path("", views.listar, name="empleados-lista"),
    path('export', export_excel, name='empleados-exportar'),
    path('export/options', export_options, name='empleados-exportar-opciones'),
    path("<int:employee_id>", views.detalle, name="empleados-detalle"),
    path('<int:employee_id>/edit', editing.editar, name='empleados-editar'),
    path('<int:employee_id>/supervisor', editing.supervisor, name='empleados-supervisor'),
    path("<int:employee_id>/photo", employee_photo, name="empleados-foto"),
    path("<int:employee_id>/employment-status", views.cambiar_estado, name="empleados-estado"),
]

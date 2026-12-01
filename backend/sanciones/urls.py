from django.urls import path
from . import views

urlpatterns = [path("employees", views.empleados), path("active", views.activas),
    path("<int:item_id>", views.editar), path("<int:item_id>/file", views.archivo)]

from django.urls import path
from . import views

urlpatterns = [path("", views.listar), path("types", views.tipos), path('employees', views.empleados)]

from django.urls import path
from . import views

urlpatterns = [path("", views.perfil), path("catalogs", views.catalogos), path("photo", views.foto)]

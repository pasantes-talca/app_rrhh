from django.urls import path
from . import views
from .declarations import address_declaration

urlpatterns = [path("", views.perfil), path("catalogs", views.catalogos), path("photo", views.foto),
               path("address-declaration", address_declaration)]

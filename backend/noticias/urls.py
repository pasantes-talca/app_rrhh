from django.urls import path
from . import views

urlpatterns = [
    path('artworks/<str:occasion>', views.original_artwork),
    path("", views.noticias), path("featured", views.destacadas), path('recipients', views.destinatarios),
    path("<int:news_id>", views.detalle), path("<int:news_id>/image", views.imagen),
]

from django.urls import path
from . import views

urlpatterns = [path("", views.estructura), path('preview', views.previsualizar), path("pdf", views.descargar),
               path('reference/<int:page>', views.referencia)]

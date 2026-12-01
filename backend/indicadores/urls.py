from django.urls import path
from . import views

urlpatterns = [path("absence", views.ausentismo), path("absence/trend", views.tendencia),
               path("vacations", views.vacaciones)]

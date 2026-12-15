from django.urls import path
from . import views
from .overtime import overview

urlpatterns = [path("absence", views.ausentismo), path("absence/trend", views.tendencia),
               path("vacations", views.vacaciones), path("overtime", overview)]

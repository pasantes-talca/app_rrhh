from django.urls import path
from . import views, communications, inbox

urlpatterns = [
    path('inbox', inbox.inbox),
    path('catalogs', views.catalogs),
    path('requirements', views.requirements),
    path('requirements/<int:pk>', views.requirement),
    path('onboarding', views.onboarding),
    path('onboarding/submit', views.submit_onboarding),
    path('requests', views.requests),
    path('requests/<int:pk>', views.detail),
    path('requests/<int:pk>/review', views.review),
    path('requests/<int:pk>/cancel', views.cancel),
    path('requests/<int:pk>/attachment', views.attachment),
    path('requests/<int:pk>/evidence', views.evidence),
    path('requests/<int:pk>/pdf', views.presentation_pdf),
    path('employees/<int:pk>/supervisor', views.assign_supervisor),
    path('documents/<int:pk>/review', views.register_document_review),
    path('communications/noticia/<int:pk>', communications.acknowledgement, {'kind':'noticia'}),
    path('communications/noticia/<int:pk>/readers', communications.readers, {'kind':'noticia'}),
]

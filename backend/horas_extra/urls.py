from django.urls import path
from . import views

urlpatterns = [
    path("import", views.importar), path("export", views.exportar), path("delete", views.eliminar),
    path("clear", views.vaciar),
    path("<int:item_id>/supervisor-approve", views.resolver_supervisor, {"decision": "approve"}),
    path("<int:item_id>/supervisor-reject", views.resolver_supervisor, {"decision": "reject"}),
    path("<int:item_id>/approve", views.resolver, {"decision": "approve"}),
    path("<int:item_id>/reject", views.resolver, {"decision": "reject"}),
]

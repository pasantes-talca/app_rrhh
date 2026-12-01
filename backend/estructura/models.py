from django.db import models
from core.fields import LegacyUTCDateTimeField


class OrganigramaVersion(models.Model):
    id = models.CharField(max_length=32, primary_key=True)
    anterior = models.CharField(max_length=32, unique=True)
    contenido = models.JSONField()
    publicado_por = models.IntegerField()
    publicado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."organigrama_versiones'

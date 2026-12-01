from django.db import models
from core.fields import LegacyUTCDateTimeField


class Noticia(models.Model):
    titulo = models.CharField(max_length=200)
    contenido = models.TextField()
    imagen = models.TextField(null=True, blank=True)
    estado = models.CharField(max_length=50, default="Publicada")
    visible_todos = models.BooleanField(default=True)
    es_fecha_importante = models.BooleanField(default=False)
    fecha_importante = models.DateField(null=True, blank=True)
    empresa_id = models.IntegerField(null=True, blank=True)
    sector_id = models.IntegerField(null=True, blank=True)
    publicado_por = models.IntegerField(null=True, blank=True)
    fecha_publicacion = LegacyUTCDateTimeField(null=True, blank=True)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."noticias'


class Feriado(models.Model):
    fecha = models.DateField(unique=True)
    descripcion = models.CharField(max_length=200, null=True, blank=True)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."feriados'

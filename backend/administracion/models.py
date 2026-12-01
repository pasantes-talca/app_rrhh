from django.db import models
from core.fields import LegacyUTCDateTimeField


class Auditoria(models.Model):
    usuario_id = models.IntegerField(null=True)
    usuario_nombre = models.CharField(max_length=100, null=True)
    modulo = models.CharField(max_length=60)
    accion = models.CharField(max_length=40)
    endpoint = models.CharField(max_length=150, null=True)
    metodo = models.CharField(max_length=10, null=True)
    detalle = models.TextField(null=True)
    ip = models.CharField(max_length=64, null=True)
    estado_http = models.IntegerField(null=True)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."auditoria'


class Configuracion(models.Model):
    clave = models.CharField(max_length=80, primary_key=True)
    valor = models.CharField(max_length=250)
    descripcion = models.CharField(max_length=250, null=True)
    actualizado_por = models.IntegerField(null=True)
    actualizado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."configuracion_sistema'


class ErrorSistema(models.Model):
    codigo = models.IntegerField(null=True)
    endpoint = models.CharField(max_length=150, null=True)
    metodo = models.CharField(max_length=10, null=True)
    mensaje = models.TextField()
    usuario_id = models.IntegerField(null=True)
    ip = models.CharField(max_length=64, null=True)
    revisado = models.BooleanField(default=False)
    revisado_por = models.IntegerField(null=True)
    revisado_en = LegacyUTCDateTimeField(null=True)
    motivo_revision = models.TextField(null=True)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."errores_sistema'


class SesionUsuario(models.Model):
    id = models.CharField(max_length=64, primary_key=True)
    usuario = models.ForeignKey("usuarios.Usuario", on_delete=models.DO_NOTHING)
    ip = models.CharField(max_length=64, null=True)
    agente = models.TextField(null=True)
    iniciada_en = LegacyUTCDateTimeField()
    ultima_actividad = LegacyUTCDateTimeField()
    cerrada_en = LegacyUTCDateTimeField(null=True)
    cerrada_por = models.IntegerField(null=True)
    motivo_cierre = models.CharField(max_length=200, null=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."sesiones_usuario'

from django.db import models
from core.fields import LegacyUTCDateTimeField


class Sancion(models.Model):
    empleado = models.ForeignKey("licencias.EmpleadoLegacy", on_delete=models.DO_NOTHING)
    tipo = models.CharField(max_length=50)
    fecha = models.DateField()
    fecha_desde = models.DateField(null=True)
    fecha_hasta = models.DateField(null=True)
    cantidad_dias = models.DecimalField(max_digits=6, decimal_places=2, null=True)
    motivo = models.CharField(max_length=200)
    descripcion = models.TextField(null=True)
    observaciones = models.TextField(null=True)
    nombre_archivo = models.CharField(max_length=255, null=True)
    ruta_archivo = models.TextField(null=True)
    estado = models.CharField(max_length=50)
    notificado_en = LegacyUTCDateTimeField(null=True)
    creado_por = models.IntegerField()
    creado_en = LegacyUTCDateTimeField()
    actualizado_en = LegacyUTCDateTimeField(null=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."sanciones_disciplinarias'

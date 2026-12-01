from django.db import models
from core.fields import LegacyUTCDateTimeField


class HoraExtra(models.Model):
    empleado = models.ForeignKey("licencias.EmpleadoLegacy", on_delete=models.DO_NOTHING)
    fecha = models.DateField()
    hora_desde = models.TimeField(null=True)
    hora_hasta = models.TimeField(null=True)
    cantidad_horas = models.DecimalField(max_digits=10, decimal_places=2, null=True)
    motivo = models.TextField(null=True)
    sector_id = models.IntegerField(null=True)
    supervisor_id = models.IntegerField(null=True)
    estado = models.CharField(max_length=50, default="Pendiente", null=True)
    observaciones = models.TextField(null=True)
    cargador = models.ForeignKey("usuarios.Usuario", db_column="cargado_por", on_delete=models.DO_NOTHING, null=True)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."horas_extra'

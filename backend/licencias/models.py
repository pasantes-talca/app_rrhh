from django.db import models
from core.fields import LegacyUTCDateTimeField
from django.utils import timezone


class EmpleadoLegacy(models.Model):
    nombre_apellido = models.CharField(max_length=150)
    legajo = models.CharField(max_length=50, null=True, blank=True, unique=True)
    dni = models.CharField(max_length=20, unique=True)
    estado = models.CharField(max_length=50, null=True, blank=True)
    empresa_id = models.IntegerField(null=True, blank=True)
    sector_id = models.IntegerField(null=True, blank=True)
    puesto_id = models.IntegerField(null=True, blank=True)
    supervisor_id = models.IntegerField(null=True, blank=True)
    jornada_id = models.IntegerField(null=True, blank=True)
    jornada_horas = models.DecimalField(max_digits=4, decimal_places=2, null=True)
    cuil = models.CharField(max_length=30, null=True, blank=True, unique=True)
    fecha_nacimiento = models.DateField(null=True, blank=True)
    domicilio = models.CharField(max_length=200, null=True, blank=True)
    telefono = models.CharField(max_length=50, null=True, blank=True)
    correo = models.CharField(max_length=150, null=True, blank=True)
    provincia = models.CharField(max_length=100, null=True, blank=True)
    codigo_postal = models.CharField(max_length=20, null=True, blank=True)
    fecha_ingreso = models.DateField(null=True, blank=True)
    licencia_conducir = models.CharField(max_length=100, null=True, blank=True)
    genero = models.CharField(max_length=50, null=True, blank=True)
    creado_en = LegacyUTCDateTimeField(default=timezone.now, null=True)
    actualizado_en = LegacyUTCDateTimeField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."empleados'


class TipoLicencia(models.Model):
    nombre = models.CharField(max_length=100)
    descripcion = models.TextField(null=True, blank=True)
    requiere_adjunto = models.BooleanField(default=False)
    activo = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."tipos_licencia'


class SolicitudLicencia(models.Model):
    empleado = models.ForeignKey(EmpleadoLegacy, db_column="empleado_id", on_delete=models.DO_NOTHING)
    tipo_licencia = models.ForeignKey(TipoLicencia, db_column="tipo_licencia_id", on_delete=models.DO_NOTHING)
    fecha_desde = models.DateField()
    fecha_hasta = models.DateField()
    cantidad_dias = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    motivo = models.TextField(null=True, blank=True)
    archivo_adjunto = models.TextField(null=True, blank=True)
    estado = models.CharField(max_length=50)
    estado_supervisor = models.CharField(max_length=30)
    observacion_rrhh = models.TextField(null=True, blank=True)
    observacion_supervisor = models.TextField(null=True, blank=True)
    aprobado_por = models.IntegerField(null=True, blank=True)
    fecha_resolucion = LegacyUTCDateTimeField(null=True, blank=True)
    supervisor_resuelto_por = models.IntegerField(null=True, blank=True)
    fecha_resolucion_supervisor = LegacyUTCDateTimeField(null=True, blank=True)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."licencias'


class EmpleadoSupervisor(models.Model):
    empleado2_id = models.BigIntegerField()
    supervisor_empleado2_id = models.BigIntegerField()
    activo = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."empleados_supervisores'

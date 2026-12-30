from django.db import models


class TipoAusencia(models.Model):
    codigo = models.IntegerField(primary_key=True)
    categoria = models.CharField(max_length=100)
    descripcion = models.CharField(max_length=200)
    impacto_productividad = models.CharField(max_length=100, null=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."tipos_ausencia'


class Ausencia(models.Model):
    empleado = models.ForeignKey("licencias.EmpleadoLegacy", db_column="empleado_id", on_delete=models.DO_NOTHING, null=True)
    empleado2 = models.ForeignKey("empleados.Empleado", db_column="empleado2_id", on_delete=models.DO_NOTHING, null=True)
    tipo = models.ForeignKey(TipoAusencia, db_column="tipo_codigo", on_delete=models.DO_NOTHING)
    fecha_inicio = models.DateField()
    fecha_fin = models.DateField()
    dias_calendario = models.IntegerField()
    legajo_origen = models.CharField(max_length=100)
    nombre_origen = models.CharField(max_length=350, null=True)
    area_origen = models.CharField(max_length=150, null=True)
    planta_origen = models.CharField(max_length=150, null=True)
    origen = models.CharField(max_length=30, default='SISTEMA')
    referencia_origen = models.CharField(max_length=150, default='', unique=False)
    tipo_descripcion_origen = models.CharField(max_length=200, null=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."ausencias'


class AusentismoEmpleado(models.Model):
    empleado2_id = models.BigIntegerField(null=True)
    legajo = models.CharField(max_length=100)
    nombre = models.CharField(max_length=350)
    area = models.CharField(max_length=150, null=True)
    planta = models.CharField(max_length=150, null=True)
    fecha_ingreso = models.DateField(null=True)
    fecha_baja = models.DateField(null=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."ausentismo_empleados'

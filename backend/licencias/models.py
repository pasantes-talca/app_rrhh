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
    plaza = models.TextField(null=True, blank=True)
    codigo_postal = models.CharField(max_length=20, null=True, blank=True)
    fecha_ingreso = models.DateField(null=True, blank=True)
    licencia_conducir = models.CharField(max_length=100, null=True, blank=True)
    genero = models.CharField(max_length=50, null=True, blank=True)
    creado_en = LegacyUTCDateTimeField(default=timezone.now, null=True)
    actualizado_en = LegacyUTCDateTimeField(null=True, blank=True)
    nombre = models.TextField(null=True, blank=True)
    apellido = models.TextField(null=True, blank=True)
    pasaporte = models.TextField(null=True, blank=True)
    curp = models.TextField(null=True, blank=True)
    numero_seguro_social = models.TextField(null=True, blank=True)
    sexo = models.TextField(null=True, blank=True)
    nacionalidad = models.TextField(null=True, blank=True)
    estado_civil = models.TextField(null=True, blank=True)
    empresa = models.TextField(null=True, blank=True)
    planta = models.TextField(null=True, blank=True)
    area = models.TextField(null=True, blank=True)
    departamento = models.TextField(null=True, blank=True)
    sector = models.TextField(null=True, blank=True)
    categoria = models.TextField(null=True, blank=True)
    supervisor = models.TextField(null=True, blank=True)
    fecha_egreso = models.DateField(null=True, blank=True)
    jornada_laboral = models.TextField(null=True, blank=True)
    trabajador_convencionado = models.TextField(null=True, blank=True)
    gremio = models.TextField(null=True, blank=True)
    numero_jubilacion = models.TextField(null=True, blank=True)
    telefono_principal = models.TextField(null=True, blank=True)
    telefono_laboral = models.TextField(null=True, blank=True)
    email_principal = models.TextField(null=True, blank=True)
    pais = models.TextField(null=True, blank=True)
    localidad = models.TextField(null=True, blank=True)
    domicilio_completo = models.TextField(null=True, blank=True)
    departamento_vivienda = models.TextField(null=True, blank=True)
    manzana = models.TextField(null=True, blank=True)
    barrio = models.TextField(null=True, blank=True)
    torre = models.TextField(null=True, blank=True)
    piso = models.TextField(null=True, blank=True)
    codigo_pais = models.TextField(null=True, blank=True)
    codigo_provincia = models.TextField(null=True, blank=True)
    codigo_localidad = models.TextField(null=True, blank=True)
    nivel_estudios = models.TextField(null=True, blank=True)
    titulo = models.TextField(null=True, blank=True)
    familiares_a_cargo = models.TextField(null=True, blank=True)
    movilidad = models.TextField(null=True, blank=True)
    nombre_contacto_emergencia = models.TextField(null=True, blank=True)
    dni_contacto_emergencia = models.TextField(null=True, blank=True)
    telefono_emergencia = models.TextField(null=True, blank=True)
    email_emergencia = models.TextField(null=True, blank=True)
    pais_emergencia = models.TextField(null=True, blank=True)
    provincia_emergencia = models.TextField(null=True, blank=True)
    localidad_emergencia = models.TextField(null=True, blank=True)
    direccion_emergencia = models.TextField(null=True, blank=True)
    grupo_sanguineo = models.TextField(null=True, blank=True)
    estado_salud = models.TextField(null=True, blank=True)
    salud_reporte = models.TextField(null=True, blank=True)
    obra_social = models.TextField(null=True, blank=True)
    codigo_obra_social = models.TextField(null=True, blank=True)
    codigo_siniestrado = models.TextField(null=True, blank=True)
    seguro_vida_colectivo = models.TextField(null=True, blank=True)
    banco = models.TextField(null=True, blank=True)
    numero_cuenta_bancaria = models.TextField(null=True, blank=True)
    cbu = models.TextField(null=True, blank=True)
    alias = models.TextField(null=True, blank=True)
    tipo_cuenta = models.TextField(null=True, blank=True)
    numero_tarjeta = models.TextField(null=True, blank=True)
    codigo_sucursal_bancaria = models.TextField(null=True, blank=True)
    codigo_cuenta = models.TextField(null=True, blank=True)
    id_empleado = models.BigIntegerField(null=True, blank=True)
    usuario_trilay = models.TextField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."empleados'


class TipoLicencia(models.Model):
    nombre = models.CharField(max_length=100)
    dias_por_solicitud = models.IntegerField(null=True, blank=True)
    saldo_anual = models.IntegerField(null=True, blank=True)
    saldo_anual_excepcional = models.IntegerField(null=True, blank=True)
    tipo_dias = models.CharField(max_length=30, null=True, blank=True)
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

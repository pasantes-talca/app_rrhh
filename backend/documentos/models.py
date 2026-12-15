from django.db import models
from core.fields import LegacyUTCDateTimeField


class TipoDocumento(models.Model):
    nombre = models.CharField(max_length=100, unique=True)
    descripcion = models.TextField(null=True)
    activo = models.BooleanField(default=True)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."tipos_documento'


class Documento(models.Model):
    empleado = models.ForeignKey("licencias.EmpleadoLegacy", db_column="empleado_id", null=True, on_delete=models.DO_NOTHING)
    tipo = models.ForeignKey(TipoDocumento, db_column="tipo_documento_id", on_delete=models.DO_NOTHING)
    nombre_documento = models.CharField(max_length=200)
    nombre_archivo = models.CharField(max_length=255, null=True)
    ruta_archivo = models.TextField()
    visible_empleado = models.BooleanField(default=False)
    observaciones = models.TextField(null=True)
    estado = models.CharField(max_length=50, default="Activo")
    cargador = models.ForeignKey("usuarios.Usuario", db_column="cargado_por", on_delete=models.DO_NOTHING)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."documentos_rrhh'


class Recibo(models.Model):
    documento = models.OneToOneField(Documento, db_column="documento_id", on_delete=models.DO_NOTHING)
    empleado = models.ForeignKey("licencias.EmpleadoLegacy", db_column="empleado_id", on_delete=models.DO_NOTHING)
    periodo = models.CharField(max_length=7)
    fecha_limite = models.DateField(null=True)
    estado = models.CharField(max_length=30, default="Pendiente")
    visualizado_en = LegacyUTCDateTimeField(null=True)
    respondido_en = LegacyUTCDateTimeField(null=True)
    respuesta = models.CharField(max_length=20, null=True)
    observacion_empleado = models.TextField(null=True)
    hash_archivo = models.CharField(max_length=64)
    ip_respuesta = models.CharField(max_length=64, null=True)
    agente_usuario = models.TextField(null=True)
    publicado_por = models.IntegerField()
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."recibos_sueldo'
        unique_together = [("empleado", "periodo")]


class Credencial(models.Model):
    usuario = models.OneToOneField("usuarios.Usuario", db_column="usuario_id", on_delete=models.DO_NOTHING)
    credential_id = models.TextField(unique=True)
    public_key = models.BinaryField()
    sign_count = models.BigIntegerField(default=0)
    creado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."recibo_credenciales'


class Desafio(models.Model):
    id = models.CharField(max_length=64, primary_key=True)
    usuario = models.ForeignKey("usuarios.Usuario", db_column="usuario_id", on_delete=models.DO_NOTHING)
    recibo = models.ForeignKey(Recibo, db_column="recibo_id", null=True, on_delete=models.DO_NOTHING)
    purpose = models.CharField(max_length=16)
    challenge = models.BinaryField()
    session_binding = models.CharField(max_length=64)
    respuesta = models.CharField(max_length=20, null=True)
    observacion = models.TextField(null=True)
    document_hash = models.CharField(max_length=64)
    expires_at = LegacyUTCDateTimeField()
    consumed_at = LegacyUTCDateTimeField(null=True)

    class Meta:
        managed = False
        db_table = 'rrhh"."recibo_desafios'


class Firma(models.Model):
    recibo = models.OneToOneField(Recibo, db_column="recibo_id", on_delete=models.DO_NOTHING)
    usuario = models.ForeignKey("usuarios.Usuario", db_column="usuario_id", on_delete=models.DO_NOTHING)
    credencial = models.ForeignKey(Credencial, db_column="credencial_id", on_delete=models.DO_NOTHING)
    desafio = models.OneToOneField(Desafio, db_column="desafio_id", on_delete=models.DO_NOTHING)
    document_hash = models.CharField(max_length=64)
    respuesta = models.CharField(max_length=20)
    observacion = models.TextField(null=True)
    evidencia = models.JSONField()
    origin = models.TextField()
    rp_id = models.TextField()
    firmado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."recibo_firmas'


class ConfirmacionNominal(models.Model):
    recibo = models.OneToOneField(Recibo, db_column="recibo_id", on_delete=models.DO_NOTHING)
    usuario = models.ForeignKey("usuarios.Usuario", db_column="usuario_id", on_delete=models.DO_NOTHING)
    referencia = models.CharField(max_length=64, unique=True)
    document_hash = models.CharField(max_length=64)
    respuesta = models.CharField(max_length=20)
    observacion = models.TextField(null=True)
    evidencia = models.JSONField()
    firmado_en = LegacyUTCDateTimeField()

    @property
    def desafio_id(self):
        return self.referencia

    class Meta:
        managed = False
        db_table = 'rrhh"."recibo_confirmaciones_nominales'

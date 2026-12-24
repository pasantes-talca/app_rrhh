from django.db import models
from django.core.serializers.json import DjangoJSONEncoder
from django.utils import timezone


class NotificacionOculta(models.Model):
    """Preferencia por usuario; el aviso original permanece en el historial."""
    usuario_id = models.IntegerField()
    notificacion_id = models.BigIntegerField()
    ocultada_en = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'rrhh"."notificaciones_ocultas'
        constraints = [models.UniqueConstraint(fields=['usuario_id', 'notificacion_id'], name='notificacion_oculta_usuario')]


class RequisitoLegajo(models.Model):
    titulo = models.CharField(max_length=200)
    clase = models.CharField(max_length=20, choices=[('documento', 'Documento'), ('declaracion', 'Declaración / formulario')])
    empresa_id = models.IntegerField(null=True, blank=True)
    tipo_documento_id = models.IntegerField(null=True, blank=True)
    obligatorio = models.BooleanField(default=True)
    requiere_archivo = models.BooleanField(default=True)
    activo = models.BooleanField(default=True)
    instrucciones = models.TextField(blank=True)
    texto = models.TextField(blank=True)
    campos = models.JSONField(default=list)
    referencia_validacion = models.CharField(max_length=500, blank=True)
    version = models.PositiveIntegerField(default=1)
    actualizado_por = models.IntegerField()
    actualizado_en = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'rrhh"."requisitos_legajo'


class Tramite(models.Model):
    ESTADOS = ['Pendiente', 'En revisión', 'Falta documentación', 'Aprobada', 'Rechazada', 'Cancelada']
    clase = models.CharField(max_length=30)
    titulo = models.CharField(max_length=200)
    usuario_id = models.IntegerField()
    empleado_id = models.IntegerField(null=True)
    requisito = models.ForeignKey(RequisitoLegajo, null=True, on_delete=models.PROTECT)
    documento_id = models.IntegerField(null=True)
    documento_hash = models.CharField(max_length=64, blank=True)
    estado = models.CharField(max_length=30, default='Pendiente', choices=[(v, v) for v in ESTADOS])
    datos = models.JSONField(default=dict, encoder=DjangoJSONEncoder)
    cambios = models.JSONField(default=list, encoder=DjangoJSONEncoder)
    observacion = models.TextField(blank=True)
    revisado_por = models.IntegerField(null=True)
    creado_en = models.DateTimeField(default=timezone.now)
    actualizado_en = models.DateTimeField(default=timezone.now)
    resuelto_en = models.DateTimeField(null=True)

    class Meta:
        db_table = 'rrhh"."tramites_personal'
        indexes = [models.Index(fields=['usuario_id', 'estado'], name='tramite_usuario_estado'),
                   models.Index(fields=['empleado_id', 'requisito'], name='tramite_empleado_requisito')]


class EventoTramite(models.Model):
    tramite = models.ForeignKey(Tramite, on_delete=models.PROTECT, related_name='eventos')
    actor_id = models.IntegerField()
    estado = models.CharField(max_length=30)
    observacion = models.TextField(blank=True)
    creado_en = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'rrhh"."tramites_eventos'


class LecturaComunicacion(models.Model):
    usuario_id = models.IntegerField()
    clase = models.CharField(max_length=20)
    referencia_id = models.BigIntegerField(default=0)
    version_hash = models.CharField(max_length=64)
    titulo = models.CharField(max_length=200)
    contenido = models.TextField()
    creado_en = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'rrhh"."lecturas_comunicaciones'
        constraints = [models.UniqueConstraint(fields=['usuario_id', 'clase', 'referencia_id', 'version_hash'], name='lectura_usuario_version')]


class ConfiguracionComunicacion(models.Model):
    noticia_id = models.IntegerField(unique=True)
    requiere_acuse = models.BooleanField(default=False)

    class Meta:
        db_table = 'rrhh"."comunicaciones_configuracion'


class PublicacionNoticia(models.Model):
    noticia_id = models.IntegerField(unique=True)
    audiencia = models.CharField(max_length=12, choices=[('todos', 'Todos'), ('seleccion', 'Seleccionados')])
    desde = models.DateTimeField()
    hasta = models.DateTimeField(null=True, blank=True)
    notificada = models.BooleanField(default=False)

    class Meta:
        db_table = 'rrhh"."noticias_publicacion'


class DestinatarioNoticia(models.Model):
    publicacion = models.ForeignKey(PublicacionNoticia, on_delete=models.CASCADE, related_name='destinatarios')
    empleado_id = models.IntegerField(db_index=True)
    excluido = models.BooleanField(default=False)

    class Meta:
        db_table = 'rrhh"."noticias_destinatarios'
        constraints = [models.UniqueConstraint(fields=['publicacion', 'empleado_id'], name='noticia_destinatario_unico')]


class ConstanciaVacaciones(models.Model):
    licencia_id = models.IntegerField()
    version_hash = models.CharField(max_length=64)
    datos = models.JSONField(encoder=DjangoJSONEncoder)
    creado_en = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'rrhh"."vacaciones_constancias'
        constraints = [models.UniqueConstraint(fields=['licencia_id', 'version_hash'], name='constancia_licencia_version')]


class LineaBaseProyecto(models.Model):
    empresa_id = models.IntegerField(null=True)
    desde = models.DateField()
    hasta = models.DateField()
    datos = models.JSONField(default=dict)
    referencia = models.CharField(max_length=500)
    registrado_por = models.IntegerField()
    creado_en = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = 'rrhh"."proyecto_lineas_base'

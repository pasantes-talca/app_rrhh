from django.db import models
from django.core.serializers.json import DjangoJSONEncoder
from core.fields import LegacyUTCDateTimeField


class Catalogo(models.Model):
    nombre = models.CharField(max_length=100)
    activo = models.BooleanField(default=True)

    class Meta:
        abstract = True
        managed = False


class Empresa(Catalogo):
    tarifa_lav = models.DecimalField(max_digits=10, decimal_places=2, null=True)
    tarifa_sab = models.DecimalField(max_digits=10, decimal_places=2, null=True)
    tarifa_dom_fer = models.DecimalField(max_digits=10, decimal_places=2, null=True)

    class Meta(Catalogo.Meta):
        db_table = 'rrhh"."empresas'


class Sector(Catalogo):
    class Meta(Catalogo.Meta):
        db_table = 'rrhh"."sectores'


class Puesto(Catalogo):
    class Meta(Catalogo.Meta):
        db_table = 'rrhh"."puestos'


class Jornada(Catalogo):
    class Meta(Catalogo.Meta):
        db_table = 'rrhh"."jornadas'


class PerfilPersonal(models.Model):
    usuario = models.OneToOneField('usuarios.Usuario', primary_key=True, db_column='usuario_id', on_delete=models.DO_NOTHING)
    datos = models.JSONField(default=dict, encoder=DjangoJSONEncoder)
    actualizado_en = LegacyUTCDateTimeField()

    class Meta:
        managed = False
        db_table = 'rrhh"."perfiles_personales'

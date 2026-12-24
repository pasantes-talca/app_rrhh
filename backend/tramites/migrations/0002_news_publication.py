import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('tramites', '0001_initial')]

    operations = [
        migrations.CreateModel(
            name='PublicacionNoticia',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('noticia_id', models.IntegerField(unique=True)),
                ('audiencia', models.CharField(choices=[('todos', 'Todos'), ('seleccion', 'Seleccionados')], max_length=12)),
                ('desde', models.DateTimeField()),
                ('hasta', models.DateTimeField(blank=True, null=True)),
                ('notificada', models.BooleanField(default=False)),
            ], options={'db_table': 'rrhh"."noticias_publicacion'},
        ),
        migrations.CreateModel(
            name='DestinatarioNoticia',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('empleado_id', models.IntegerField(db_index=True)),
                ('excluido', models.BooleanField(default=False)),
                ('publicacion', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE,
                                                 related_name='destinatarios', to='tramites.publicacionnoticia')),
            ], options={'db_table': 'rrhh"."noticias_destinatarios', 'constraints': [
                models.UniqueConstraint(fields=('publicacion', 'empleado_id'), name='noticia_destinatario_unico'),
            ]},
        ),
    ]

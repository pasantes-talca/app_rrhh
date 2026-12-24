from django.db import migrations, models
import django.utils.timezone


class Migration(migrations.Migration):
    dependencies = [('tramites', '0002_news_publication')]

    operations = [
        migrations.CreateModel(
            name='NotificacionOculta',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('usuario_id', models.IntegerField()),
                ('notificacion_id', models.BigIntegerField()),
                ('ocultada_en', models.DateTimeField(default=django.utils.timezone.now)),
            ],
            options={
                'db_table': 'rrhh"."notificaciones_ocultas',
                'constraints': [models.UniqueConstraint(fields=('usuario_id', 'notificacion_id'), name='notificacion_oculta_usuario')],
            },
        ),
    ]

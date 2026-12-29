"""Prepara un plan privado por defecto; --apply requiere el hash revisado."""
import json
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.utils import timezone

from estructura.sector_assignment import build_plan, digest, snapshot


class Command(BaseCommand):
    help = 'Asigna sectores desde los dos organigramas. Por defecto sólo prepara un informe privado.'

    def add_arguments(self, parser):
        parser.add_argument('--apply', metavar='PLAN', help='Nombre del plan privado revisado.')
        parser.add_argument('--confirm', help='SHA-256 del plan completo que se revisó.')
        parser.add_argument('--create-missing', action='store_true', help='Permite crear únicamente los sectores enumerados en el plan.')
        parser.add_argument('--resolutions', help='JSON ID de empleado → una de las áreas en las que figura.')
        parser.add_argument('--resolve', action='append', default=[], metavar='ID=AREA', help='Decisión explícita; se puede repetir sin escribir JSON.')
        parser.add_argument('--defer', action='append', type=int, default=[], metavar='ID', help='Persona que debe permanecer sin cambios por decisión de RRHH.')
        parser.add_argument('--sector-level', choices=['specific', 'area'], default='specific', help='Conservar los subsectores explícitos (predeterminado) o agrupar por área completa.')

    def handle(self, *args, **options):
        if options['apply'] and (options['resolutions'] or options['resolve'] or options['defer']):
            raise CommandError('Las decisiones se guardan al preparar el plan; --apply usa únicamente el plan revisado.')
        root = Path(settings.PRIVATE_UPLOAD_ROOT).resolve() / 'organization-sector-plans'
        root.mkdir(parents=True, exist_ok=True)
        if connection.vendor == 'postgresql':
            connection.settings_dict['OPTIONS']['connect_timeout'] = 5
        resolutions = {}
        if options['resolutions']:
            try:
                resolutions = json.loads(options['resolutions'])
                if not isinstance(resolutions, dict) or any(not isinstance(k, str) or not isinstance(v, str) for k, v in resolutions.items()):
                    raise ValueError()
            except (TypeError, ValueError) as error:
                raise CommandError('Las resoluciones deben ser un objeto JSON de ID a nombre de área.') from error
        for choice in options['resolve']:
            identifier, separator, area = choice.partition('=')
            if not separator or not identifier.isdecimal() or not area.strip() or identifier in resolutions:
                raise CommandError('Usá --resolve ID=AREA, sin repetir IDs.')
            resolutions[identifier] = area.strip()
        if not options['apply']:
            with transaction.atomic():
                if connection.vendor == 'postgresql':
                    connection.cursor().execute('SET TRANSACTION READ ONLY')
                try:
                    plan = build_plan(snapshot(), resolutions, options['sector_level'], options['defer'])
                except ValueError as error:
                    raise CommandError(str(error)) from error
            plan['resolutions'] = resolutions
            name = f'plan-{timezone.now():%Y%m%dT%H%M%S}-{uuid4().hex[:8]}.json'
            self.write(root / name, plan)
            self.stdout.write(json.dumps({'plan': name, 'sha256': digest(plan),
                'sector_level': plan['sector_level'],
                'updates': len(plan['updates']), 'unchanged': len(plan['unchanged']),
                'create_sectors': plan['create_sectors'], 'conflicts': plan['conflicts'],
                'unresolved': plan['unresolved'], 'leadership_without_area': plan['leadership_without_area'],
                'not_in_charts': len(plan['not_in_charts'])}, ensure_ascii=True))
            return
        name = options['apply']
        if Path(name).name != name or not name.startswith('plan-') or not name.endswith('.json'):
            raise CommandError('Elegí un archivo del directorio privado de planes.')
        try:
            plan = json.loads((root / name).read_text(encoding='utf-8'))
        except (OSError, ValueError) as error:
            raise CommandError('No se pudo leer el plan privado.') from error
        if digest(plan) != options['confirm']:
            raise CommandError('El hash no corresponde al plan revisado. No se modificó ningún dato.')
        if plan['create_sectors'] and not options['create_missing']:
            raise CommandError('El plan incluye sectores nuevos; requiere --create-missing explícito.')
        from administracion.models import Auditoria
        from licencias.models import EmpleadoLegacy
        from perfil.models import Sector
        with transaction.atomic():
            ids = [row['id'] for row in plan['updates']]
            employees = {row.pk: row for row in EmpleadoLegacy.objects.select_for_update().filter(pk__in=ids).order_by('pk')}
            fresh = build_plan(snapshot(), plan.get('resolutions', {}), plan.get('sector_level', 'area'), plan.get('deferred', []))
            reviewed = {key: value for key, value in plan.items() if key != 'resolutions'}
            if digest(fresh) != digest(reviewed):
                raise CommandError('Cambiaron el organigrama, el catálogo o las fichas. Prepará y revisá un nuevo plan.')
            backup_name = f'backup-{uuid4().hex}.json'
            self.write(root / backup_name, {'plan': name, 'plan_hash': digest(plan),
                'created_at': timezone.now().isoformat(), 'employees': [
                    {'id': row.pk, 'sector_id': row.sector_id, 'sector': row.sector,
                     'actualizado_en': row.actualizado_en} for row in employees.values()]})
            sector_ids = {}
            # Guardar la evidencia antes de cualquier modificación. No cambiar réplicas.
            for sector_name in plan['create_sectors']:
                sector_ids[sector_name] = Sector.objects.create(nombre=sector_name, activo=True).pk
            now = timezone.now()
            for row in plan['updates']:
                target_id = row['sector_id'] or sector_ids[row['sector']]
                EmpleadoLegacy.objects.filter(pk=row['id']).update(sector_id=target_id, sector=row['sector'], actualizado_en=now)
                Auditoria.objects.create(usuario_id=None, usuario_nombre='asignacion_organigrama',
                    modulo='empleados', accion='sector_organigrama', endpoint='management/assign_organization_sectors',
                    metodo='COMMAND', estado_http=200, creado_en=now,
                    detalle=json.dumps({'record_id': row['id'], 'plan': name, 'backup': backup_name,
                        'old_sector_id': row['old_sector_id'], 'new_sector_id': target_id,
                        'old_sector': row['old_sector'], 'new_sector': row['sector'], 'versions': plan['versions'],
                        'sector_level': plan['sector_level'], 'resolutions': plan.get('resolutions', {})}, ensure_ascii=False))
        self.stdout.write(json.dumps({'applied': len(plan['updates']), 'created_sectors': plan['create_sectors'],
            'backup': backup_name, 'conflicts_not_modified': len(plan['conflicts']),
            'unresolved_not_modified': len(plan['unresolved'])}, ensure_ascii=True))

    @staticmethod
    def write(path, data):
        with path.open('x', encoding='utf-8') as output:
            json.dump(data, output, ensure_ascii=False, indent=2, default=str)

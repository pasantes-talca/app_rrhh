from copy import deepcopy
from io import StringIO
import json
from unittest.mock import patch

from django.core.management import call_command, CommandError
from django.test import SimpleTestCase
from core.testing import OfflineTestCase
from administracion.models import Auditoria
from perfil.models import Sector
from estructura.sector_assignment import build_plan, chart_people, digest, name_candidates


def chart(area='Sistemas', manager='Daniel de prueba', members=None):
    return {'direccion': {'cargo': 'General', 'nombre': 'Directora de prueba'},
            'operaciones': {'cargo': 'Operaciones', 'nombre': 'Gerente de prueba'},
            'areas': [{'nombre': area, 'responsable': ['Líder', manager],
                       'equipos': [['Equipo', members or ['Adriano de prueba', 'Giuliana de prueba']]]}]}


def employee(pk=1, name='Daniel de prueba', sector_id=None, sector=None, **extra):
    return {'id': pk, 'nombre_apellido': name, 'plaza': 'Mendoza', 'sector_id': sector_id, 'sector': sector, 'estado': 'Activo', **extra}


def data():
    return {'charts': {'mendoza': chart()}, 'versions': {'mendoza': 'v1'},
            'employees': [employee(), employee(2, 'PRUEBA ADRIANO LUIS DE'), employee(3, 'Prueba Giuliana María de')],
            'sectors': [{'id': 17, 'nombre': 'Sistemas', 'activo': True}]}


class SectorPlanTests(SimpleTestCase):
    def test_specific_sectors_do_not_absorb_soplado_almacen_or_expedicion(self):
        sample = data()
        sample['charts']['mendoza'] = chart('Producción', members=['Soplador de prueba'])
        sample['charts']['mendoza']['areas'][0]['equipos'] = [['Supervisor de Soplado', ['Soplador de prueba']]]
        sample['charts']['salta'] = chart('Abastecimiento y Logística', 'Responsable de prueba', members=['Almacenero de prueba'])
        sample['charts']['salta']['areas'][0]['equipos'] = [
            ['Supervisor de Almacén', ['Almacenero de prueba'], [['Administrativo', ['Asistente de prueba']]]],
            ['Supervisor de Expedición', ['Expedidor de prueba']]]
        sample['employees'] = [employee(), employee(2, 'Soplador de prueba'), employee(3, 'Almacenero de prueba'),
                               employee(4, 'Asistente de prueba'), employee(5, 'Expedidor de prueba')]
        sample['sectors'] = [{'id': i, 'nombre': name, 'activo': True} for i, name in enumerate(
            ['Producción', 'Soplado', 'Almacén', 'Expedición'], 1)]
        plan = build_plan(sample)
        targets = {row['id']: row['sector'] for row in plan['updates']}
        self.assertEqual(targets, {1: 'Producción', 2: 'Soplado', 3: 'Almacén', 4: 'Almacén', 5: 'Expedición'})
        self.assertFalse(plan['create_sectors'])
        self.assertEqual(plan['sector_level'], 'specific')
        broad = build_plan(sample, sector_level='area')
        self.assertEqual({row['sector'] for row in broad['updates']}, {'Producción', 'Abastecimiento y Logística'})

    def test_specific_scope_does_not_move_systems_auxiliary_to_billing(self):
        sample = data()
        sample['charts']['mendoza']['areas'][0]['equipos'][0][0] = 'Auxiliar de Sistemas / Administrativo de Facturación'
        sample['sectors'].append({'id': 18, 'nombre': 'Facturación', 'activo': True})
        self.assertEqual({row['sector'] for row in build_plan(sample)['updates']}, {'Sistemas'})

    def test_explicit_distribution_and_deferred_people_do_not_change_each_other(self):
        sample = data()
        sample['charts'] = {'salta': chart('Canal Preventa')}
        sample['charts']['salta']['areas'].append(chart('Distribución')['areas'][0])
        sample['sectors'] = [{'id': 16, 'nombre': 'Distribución', 'activo': True}]
        plan = build_plan(sample, {'1': 'Distribución', '2': 'Distribución'}, deferred=[3])
        self.assertEqual({row['id']: row['sector_id'] for row in plan['updates']}, {1: 16, 2: 16})
        self.assertEqual([row['id'] for row in plan['conflicts']], [3])
        self.assertEqual(plan['conflicts'][0]['reason'], 'deferred_by_user')
        self.assertEqual(plan['deferred'], [3])
        with self.assertRaises(ValueError):
            build_plan(sample, {'1': 'Distribución'}, deferred=[1])
        with self.assertRaises(ValueError):
            build_plan(sample, deferred=[1000])

    def test_standalone_departments_and_known_subsectors_stay_specific(self):
        sample = data()
        sample['charts']['mendoza'] = chart('Supply Chain')
        sample['charts']['mendoza']['areas'][0]['equipos'] = [['Compras', ['Adriano de prueba']], ['Mantenimiento vehicular', ['Giuliana de prueba']]]
        sample['sectors'] = [{'id': 2, 'nombre': 'Mantenimiento', 'activo': True}]
        targets = {row['id']: row['sector'] for row in build_plan(sample)['updates']}
        self.assertEqual(targets, {1: 'Supply Chain', 2: 'Compras', 3: 'Mantenimiento'})

    def test_leader_and_all_members_inherit_area_not_job_title(self):
        plan = build_plan(data())
        self.assertEqual(len(plan['updates']), 3)
        self.assertEqual({row['sector_id'] for row in plan['updates']}, {17})
        self.assertFalse(plan['conflicts'])
        self.assertFalse(plan['create_sectors'])

    def test_nested_children_and_names_in_legacy_titles_are_included(self):
        charts = {'mendoza': chart('Comercial', members=['Una Persona'])}
        charts['mendoza']['areas'][0]['equipos'] = [['Canal · Otra Persona', ['Una Persona'], [['Subrama', ['Persona Anidada']]]]]
        names = {row['name'] for row in chart_people(charts)}
        self.assertEqual(names, {'Daniel de prueba', 'Otra Persona', 'Una Persona', 'Persona Anidada'})

    def test_order_accents_extra_names_supported_but_not_partial_words_or_typos(self):
        rows = [employee(name='ROVÉLLI BUSAJM ADRIANO LUIS')]
        self.assertEqual(name_candidates('Adriano Rovelli', rows), rows)
        self.assertFalse(name_candidates('Adri Rovelli', rows))
        self.assertFalse(name_candidates('Adriano Roveli', rows))
        self.assertFalse(name_candidates('Rovelli', rows))

    def test_two_active_people_never_choose_first_and_unknown_status_is_not_assumed_inactive(self):
        rows = [employee(name='Persona Ejemplo Uno'), employee(2, 'Persona Ejemplo Dos')]
        self.assertEqual(len(name_candidates('Persona Ejemplo', rows)), 2)
        rows[1]['estado'] = None
        self.assertEqual(len(name_candidates('Persona Ejemplo', rows)), 2)
        rows[1]['estado'] = 'Inactivo'
        self.assertEqual(name_candidates('Persona Ejemplo', rows), rows[:1])

    def test_verified_operator_identity_only_disambiguates_people_already_named(self):
        sample = data()
        sample['employees'].append(employee(4, 'Daniel de prueba Segundo'))
        sample['verified_operators'] = {'mendoza': {'Líder': [1, 9000]}}
        plan = build_plan(sample)
        self.assertEqual({row['id'] for row in plan['updates']}, {1, 2, 3})
        self.assertIn(4, plan['not_in_charts'])
        self.assertNotIn(9000, {row['id'] for row in plan['updates']})

    def test_missing_people_placeholders_and_heads_outside_area_not_assigned(self):
        sample = data()
        sample['charts']['mendoza']['areas'][0]['responsable'][1] = 'A definir'
        sample['charts']['mendoza']['areas'][0]['equipos'][0][1].append('Persona Ausente')
        sample['employees'].append(employee(4, 'Directora de prueba'))
        plan = build_plan(sample)
        self.assertIn(4, plan['not_in_charts'])
        self.assertEqual([row['name'] for row in plan['unresolved']], ['Persona Ausente'])
        self.assertEqual(len(plan['leadership_without_area']), 2)

    def test_same_person_shared_across_sites_is_deduplicated_but_distinct_areas_block(self):
        sample = data()
        sample['charts']['salta'] = chart()
        self.assertEqual(len(build_plan(sample)['updates']), 3)
        sample['charts']['salta']['areas'][0]['nombre'] = 'Contabilidad'
        plan = build_plan(sample)
        self.assertFalse(plan['updates'])
        self.assertEqual(len(plan['conflicts']), 3)
        plan = build_plan(sample, {'1': 'Sistemas'})
        self.assertEqual([row['id'] for row in plan['updates']], [1])
        with self.assertRaises(ValueError):
            build_plan(sample, {'1': 'Finanzas'})
        with self.assertRaises(ValueError):
            build_plan(sample, {'9999': 'Sistemas'})

    def test_rrhh_alias_and_security_order_reuse_catalogue_without_new_rows(self):
        for area, sector in [('Recursos Humanos', 'RRHH'), ('Higiene y Seguridad', 'Seguridad e Higiene')]:
            sample = data()
            sample['charts']['mendoza']['areas'][0]['nombre'] = area
            sample['sectors'][0]['nombre'] = sector
            plan = build_plan(sample)
            self.assertFalse(plan['create_sectors'])
            self.assertEqual({row['sector'] for row in plan['updates']}, {sector})

    def test_inactive_or_duplicate_catalogue_requires_review(self):
        sample = data()
        sample['sectors'][0]['activo'] = False
        self.assertEqual(len(build_plan(sample)['conflicts']), 3)
        self.assertFalse(build_plan(sample)['create_sectors'])
        sample['sectors'][0]['activo'] = True
        sample['sectors'].append({'id': 18, 'nombre': 'Sistemas', 'activo': True})
        self.assertEqual(len(build_plan(sample)['conflicts']), 3)

    def test_new_area_needs_catalogue_link_even_if_text_already_matches(self):
        sample = data()
        sample['sectors'] = []
        sample['employees'][0]['sector'] = 'Sistemas'
        plan = build_plan(sample)
        self.assertEqual(plan['create_sectors'], ['Sistemas'])
        self.assertEqual(len(plan['updates']), 3)

    def test_idempotence_checks_both_id_and_text_without_modifying_inputs(self):
        sample = data()
        sample['employees'][0].update(sector_id=17, sector='Sistemas')
        sample['employees'][1].update(sector_id=17, sector='Control Horario')
        previous = deepcopy(sample)
        plan = build_plan(sample)
        self.assertEqual([row['id'] for row in plan['unchanged']], [1])
        self.assertIn(2, [row['id'] for row in plan['updates']])
        self.assertEqual(previous, sample)


class SectorAssignmentCommandTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.charts = {'mendoza': chart(manager=self.employee.nombre_apellido, members=[self.other_employee.nombre_apellido]),
                       'salta': chart(manager='A definir', members=['No informado'])}
        loader = patch('estructura.views._load', side_effect=lambda site: (self.charts[site], site + '-v1', None, True))
        loader.start()
        self.addCleanup(loader.stop)

    def prepare(self):
        output = StringIO()
        call_command('assign_organization_sectors', stdout=output)
        summary = json.loads(output.getvalue())
        path = self.root / 'organization-sector-plans' / summary['plan']
        return summary, json.loads(path.read_text(encoding='utf-8'))

    def apply(self, summary, **options):
        output = StringIO()
        call_command('assign_organization_sectors', apply=summary['plan'], confirm=summary['sha256'], stdout=output, **options)
        return json.loads(output.getvalue())

    def test_default_is_dry_run_then_explicit_apply_backs_up_and_changes_only_master_sector_fields(self):
        sector = Sector.objects.create(nombre='Sistemas')
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save(update_fields=['supervisor_id'])
        summary, plan = self.prepare()
        self.assertEqual(summary['updates'], 2)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.sector_id)
        self.assertFalse(Auditoria.objects.filter(accion='sector_organigrama').exists())
        self.assertEqual(digest(plan), summary['sha256'])
        before = {key: value for key, value in vars(self.employee).items() if key not in {'_state', 'sector_id', 'sector', 'actualizado_en'}}
        result = self.apply(summary)
        self.assertEqual(result['applied'], 2)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.sector_id, sector.pk)
        self.assertEqual(self.employee.sector, 'Sistemas')
        self.assertEqual(before, {key: value for key, value in vars(self.employee).items() if key not in {'_state', 'sector_id', 'sector', 'actualizado_en'}})
        backup = json.loads((self.root / 'organization-sector-plans' / result['backup']).read_text(encoding='utf-8'))
        self.assertEqual(backup['employees'][0]['sector_id'], None)
        self.assertEqual(Auditoria.objects.filter(accion='sector_organigrama').count(), 2)
        self.assertEqual(self.prepare()[0]['updates'], 0)

    def test_missing_catalogue_requires_explicit_flag(self):
        summary, _ = self.prepare()
        with self.assertRaises(CommandError):
            self.apply(summary)
        self.assertFalse(Sector.objects.exists())
        self.apply(summary, create_missing=True)
        self.assertEqual(Sector.objects.count(), 1)

    def test_wrong_hash_edited_file_changed_person_or_changed_chart_aborts(self):
        Sector.objects.create(nombre='Sistemas')
        summary, _ = self.prepare()
        with self.assertRaises(CommandError):
            self.apply({**summary, 'sha256': '0' * 64})
        self.employee.nombre_apellido = 'Nombre cambiado'
        self.employee.save(update_fields=['nombre_apellido'])
        with self.assertRaises(CommandError):
            self.apply(summary)
        summary, _ = self.prepare()
        self.charts['mendoza']['areas'][0]['nombre'] = 'Otro sector'
        with self.assertRaises(CommandError):
            self.apply(summary)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.sector_id)
        self.assertFalse(Auditoria.objects.filter(accion='sector_organigrama').exists())

    def test_failure_mid_update_rolls_back_employees_and_new_sectors(self):
        summary, _ = self.prepare()
        with patch('administracion.models.Auditoria.objects.create', side_effect=RuntimeError('Synthetic failure')):
            with self.assertRaises(RuntimeError):
                self.apply(summary, create_missing=True)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.sector_id)
        self.assertFalse(Sector.objects.exists())
        self.assertEqual(len(list((self.root / 'organization-sector-plans').glob('backup-*.json'))), 1)

    def test_cannot_read_a_plan_outside_private_directory(self):
        with self.assertRaises(CommandError):
            self.apply({'plan': '../other.json', 'sha256': '0' * 64})

    def test_cli_preserves_resolutions_policy_and_deferred_people_through_apply(self):
        self.charts['salta'] = chart('Distribución', self.employee.nombre_apellido, [self.other_employee.nombre_apellido])
        target = Sector.objects.create(nombre='Distribución')
        output = StringIO()
        call_command('assign_organization_sectors', resolve=[f'{self.employee.pk}=Distribución'],
                     defer=[self.other_employee.pk], stdout=output)
        summary = json.loads(output.getvalue())
        self.assertEqual(summary['sector_level'], 'specific')
        self.assertEqual(summary['updates'], 1)
        result = self.apply(summary)
        self.assertEqual(result['applied'], 1)
        self.employee.refresh_from_db()
        self.other_employee.refresh_from_db()
        self.assertEqual(self.employee.sector_id, target.pk)
        self.assertIsNone(self.other_employee.sector_id)
        detail = json.loads(Auditoria.objects.get(accion='sector_organigrama').detalle)
        self.assertEqual(detail['resolutions'], {str(self.employee.pk): 'Distribución'})

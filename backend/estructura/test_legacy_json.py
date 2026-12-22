"""The legacy JSON driver must not attempt to decode an already decoded chart."""
from copy import deepcopy
from django.test import SimpleTestCase
from core.fields import LegacyJSONField
from .models import OrganigramaVersion
from .services import validate_chart, ORGANIGRAMA


class OrganizationLegacyJSONTests(SimpleTestCase):
    def setUp(self):
        self.field = OrganigramaVersion._meta.get_field('contenido')

    def test_native_dictionary_is_preserved_without_redecoding_or_mutation(self):
        value = validate_chart(deepcopy(ORGANIGRAMA))
        original = deepcopy(value)
        self.assertIsInstance(self.field, LegacyJSONField)
        self.assertIs(self.field.from_db_value(value, None, None), value)
        self.assertEqual(value, original)

    def test_native_lists_and_null_are_supported(self):
        value = [{'nombre': 'Área sintética'}]
        self.assertIs(self.field.from_db_value(value, None, None), value)
        self.assertIsNone(self.field.from_db_value(None, None, None))

    def test_text_from_jsonb_or_sqlite_still_uses_standard_decoding(self):
        self.assertEqual(self.field.from_db_value('{"site":"salta","areas":[]}', None, None),
                         {'site': 'salta', 'areas': []})
        self.assertEqual(self.field.from_db_value('[1,2]', None, None), [1, 2])
        self.assertEqual(self.field.from_db_value('true', None, None), True)
        self.assertEqual(self.field.from_db_value('3', None, None), 3)

    def test_malformed_text_is_not_silently_replaced_by_an_empty_chart(self):
        self.assertEqual(self.field.from_db_value('not-json', None, None), 'not-json')

    def test_storage_type_is_still_json_field_no_schema_change(self):
        self.assertEqual(self.field.get_internal_type(), 'JSONField')
        self.assertFalse(OrganigramaVersion._meta.managed)

from django.db import transaction
from core.testing import OfflineTestCase
from empleados.models import Empleado
from perfil.models import Empresa
from usuarios.models import Usuario
from .accounts import ensure_accounts


class ConsultancyAccountsTests(OfflineTestCase):
    def test_both_consultancies_are_imported_without_provisioning_accounts(self):
        initial_count = Usuario.objects.count()
        for number, name in enumerate(('Consultora Officient', 'Consultora Bakim'), 1):
            company = Empresa.objects.create(nombre=name)
            self.employee.empresa_id = company.pk
            self.employee.save()
            source = Empleado.objects.create(id_usuario=number, cod_usuario=f'external{number}',
                numero_documento=self.employee.dni, empresa='Oeste', presente_en_origen=True)
            with transaction.atomic():
                result = ensure_accounts(None, operational_links={number:self.employee.pk})
            self.assertEqual(result['consultoras_sin_cuenta'], 1)
            self.assertEqual(result['cuentas_creadas'], 0)
            self.assertEqual(Usuario.objects.count(), initial_count)
            source.delete()

    def test_source_only_external_company_text_or_id_never_gets_credentials(self):
        company = Empresa.objects.create(nombre='Consultora Bakim')
        for number, value in enumerate(('Consultora Officient', 'CONSULTORA BAKIM', str(company.pk)), 10):
            Empleado.objects.create(id_usuario=number, cod_usuario=f'external{number}', empresa=value, presente_en_origen=True)
        with transaction.atomic():
            result = ensure_accounts(None)
        self.assertEqual(result['consultoras_sin_cuenta'], 3)
        self.assertEqual(result['cuentas_creadas'], 0)
        self.assertEqual(Usuario.objects.count(), 3)

    def test_existing_external_account_is_not_renamed_reset_or_relinked(self):
        company = Empresa.objects.create(nombre='Consultora Officient')
        self.employee.empresa_id = company.pk
        self.employee.save()
        Empleado.objects.create(id_usuario=20, cod_usuario='nuevo-usuario', numero_documento=self.employee.dni,
                                presente_en_origen=True)
        original = (self.owner.usuario, self.owner.password, self.owner.empleado2_id)
        with transaction.atomic():
            ensure_accounts('Synthetic!NEW')
        self.owner.refresh_from_db()
        self.assertEqual((self.owner.usuario,self.owner.password,self.owner.empleado2_id),original)

    def test_master_company_is_authoritative_over_stale_trilay_company(self):
        company = Empresa.objects.create(nombre='Oeste')
        self.employee.empresa_id = company.pk
        self.employee.save()
        source = Empleado.objects.create(id_usuario=21, cod_usuario=self.owner.usuario,
            numero_documento=self.employee.dni, empresa='Consultora Bakim', presente_en_origen=True)
        with transaction.atomic():
            result = ensure_accounts(None)
        self.assertEqual(result['cuentas_vinculadas'],1)
        self.owner.refresh_from_db()
        self.assertEqual(self.owner.empleado2_id,source.pk)

    def test_unclassified_master_does_not_enable_known_external_source(self):
        source = Empleado.objects.create(id_usuario=22,cod_usuario=self.owner.usuario,
            numero_documento=self.employee.dni,empresa='Consultora Bakim',presente_en_origen=True)
        self.owner.empleado2_id = source.pk
        self.owner.save()
        with transaction.atomic():
            result = ensure_accounts(None)
        self.assertEqual(result['consultoras_sin_cuenta'],1)
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/auth/me').status_code,403)

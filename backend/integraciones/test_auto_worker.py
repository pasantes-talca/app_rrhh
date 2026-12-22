from io import StringIO
from unittest.mock import Mock, patch

from django.core.management import call_command, CommandError
from core.testing import OfflineTestCase
from core.management.commands.servir_rrhh import Command


class AutomaticWorkerTests(OfflineTestCase):
    def configured(self):
        config=patch('config.settings.env')
        return config

    def test_worker_disabled_or_missing_configuration_never_starts_a_process(self):
        output,errors=StringIO(),StringIO()
        command=Command(stdout=output,stderr=errors)
        with self.settings(OFFLINE_TESTING=False),self.configured() as env,patch('core.management.commands.servir_rrhh.subprocess.Popen') as start:
            env.bool.return_value=False
            self.assertIsNone(command.start_trilay_worker(True))
            env.bool.return_value=True
            env.return_value=''
            self.assertIsNone(command.start_trilay_worker(True))
            start.assert_not_called()
        self.assertIn('desactivada',output.getvalue())
        self.assertIn('continúa sin sincronización',errors.getvalue())

    def test_worker_cannot_start_from_an_offline_test(self):
        with patch('core.management.commands.servir_rrhh.subprocess.Popen') as start:
            with self.assertRaises(CommandError):
                Command().start_trilay_worker(True)
            start.assert_not_called()

    def test_start_uses_existing_python_and_no_credentials_in_arguments_or_messages(self):
        output,errors=StringIO(),StringIO()
        command=Command(stdout=output,stderr=errors)
        with self.settings(OFFLINE_TESTING=False),self.configured() as env,patch('core.management.commands.servir_rrhh.subprocess.Popen') as start:
            env.bool.return_value=True
            env.return_value='Synthetic!PRIVATE'
            self.assertIs(command.start_trilay_worker(True),start.return_value)
        arguments=start.call_args.args[0]
        self.assertIn('sync_trilay',arguments)
        self.assertIn('--apply',arguments)
        self.assertIn('--worker',arguments)
        self.assertIn('--settings=config.production',arguments)
        self.assertNotIn('Synthetic!PRIVATE',' '.join(arguments)+output.getvalue()+errors.getvalue())

    def test_two_web_listeners_have_only_one_additional_sync_worker_and_stop_only_owned_processes(self):
        dist=self.root/'dist'
        dist.mkdir()
        (dist/'index.html').write_text('synthetic-react',encoding='utf-8')
        public,lan,sync=Mock(),Mock(),Mock()
        public.poll.return_value=lan.poll.return_value=sync.poll.return_value=None
        with self.settings(OFFLINE_TESTING=False,SETTINGS_MODULE='config.production',FRONTEND_DIST=dist,PUBLIC_ORIGIN='https://example.invalid'),\
             self.configured() as env,\
             patch('core.management.commands.servir_rrhh.socket.socket'),\
             patch('core.management.commands.servir_rrhh.subprocess.Popen',side_effect=[public,lan,sync]) as start,\
             patch('core.management.commands.servir_rrhh.time.sleep',side_effect=KeyboardInterrupt):
            env.bool.return_value=True
            env.return_value='Synthetic!PRIVATE'
            call_command('servir_rrhh',lan=True,sync_trilay=True,stdout=StringIO())
        self.assertEqual(start.call_count,3)
        self.assertEqual(sum('sync_trilay' in call.args[0] for call in start.call_args_list),1)
        for worker in (public,lan,sync):
            worker.terminate.assert_called_once()
            worker.wait.assert_called_once_with(timeout=5)

    def test_unexpected_sync_exit_does_not_stop_the_web_listeners(self):
        dist=self.root/'dist'
        dist.mkdir()
        (dist/'index.html').write_text('synthetic-react',encoding='utf-8')
        public,lan,sync=Mock(),Mock(),Mock()
        public.poll.return_value=lan.poll.return_value=None
        sync.poll.return_value=1
        errors=StringIO()
        with self.settings(OFFLINE_TESTING=False,SETTINGS_MODULE='config.production',FRONTEND_DIST=dist,PUBLIC_ORIGIN='https://example.invalid'),\
             patch('core.management.commands.servir_rrhh.socket.socket'),\
             patch('core.management.commands.servir_rrhh.subprocess.Popen',side_effect=[public,lan]),\
             patch.object(Command,'start_trilay_worker',return_value=sync),\
             patch('core.management.commands.servir_rrhh.time.sleep',side_effect=[None,KeyboardInterrupt]) as sleep:
            call_command('servir_rrhh',lan=True,sync_trilay=True,stdout=StringIO(),stderr=errors)
        self.assertEqual(sleep.call_count,2)
        self.assertIn('portal sigue disponible',errors.getvalue())
        self.assertEqual(errors.getvalue().count('worker de Trilay se detuvo'),1)
        sync.terminate.assert_not_called()

"""Vista Salta transcripta de 'Organigrama Salta (13) (1).pdf', recibido el 14/12/2026.

Incluye las funciones corporativas de Mendoza presentes en ese documento: esta
vista organizativa no altera la plaza, el supervisor ni los permisos de una ficha.
"""

ORGANIGRAMA_SALTA = {
    'direccion': {'cargo': 'Gerente General', 'nombre': 'Sol Alonso'},
    'operaciones': {'cargo': 'Gerente de Operaciones', 'nombre': 'Ignacio Díaz'},
    'areas': [
        {'nombre': 'Contabilidad', 'icono': 'bi-bar-chart-line', 'color': 'violet',
         'responsable': ('Gerente de Contabilidad', 'Patricia Nicastro'), 'reporta_a': 'direccion', 'equipos': [
             ('Analista Contable', ['José López Mena']),
             ('Analista Contable', ['Facundo Molina']),
             ('Administración general', ['Claudia Lizondo'])]},
        {'nombre': 'Finanzas', 'icono': 'bi-cash-coin', 'color': 'gold',
         'responsable': ('Gerente de Finanzas', 'Marcos Ciaramitaro'), 'reporta_a': 'direccion', 'equipos': [
             ('Líder de Cobranzas y Pagos', ['Claudia Albornoz'], [
                 ('Auxiliar de Tesorería', ['Gonzalo López'])])]},
        {'nombre': 'Recursos Humanos', 'icono': 'bi-people', 'color': 'pink',
         'responsable': ('Gerente de RR. HH.', 'Luciana Liguori'), 'equipos': [
             ('Analista de RR. HH.', ['Marco Cortez'])]},
        {'nombre': 'Sistemas', 'icono': 'bi-people', 'color': 'cyan',
         'responsable': ('Líder de Sistemas', 'Daniel Rinaldi'), 'equipos': [
             ('Auxiliar de Sistemas / Administrativo de Facturación', ['Adolfo Li'])]},
        {'nombre': 'Abastecimiento y Logística', 'icono': 'bi-box-seam', 'color': 'orange',
         'responsable': ('Gerente de Supply Chain', 'Damián Díaz'), 'reporta_a': 'direccion',
         'vinculo_operaciones': [0], 'equipos': [
             ('Líder de Abastecimiento y Logística', ['Mónica Jiménez'], [
                 ('Supervisor de Almacén', ['Sergio Fernández'], [
                     ('Administrativo de Almacén', ['Joaquín Conde'])]),
                 ('Supervisor de Expedición', ['Raúl Araoz', 'Andrés Guaymas']),
                 ('Administrativo de Expedición', ['Pablo Chungara'])])]},
        {'nombre': 'Canal Preventa', 'icono': 'bi-graph-up-arrow', 'color': 'blue',
         'responsable': ('Líder Canal Preventa', 'Miguel Barbero'), 'equipos': [
             ('Ejecutivo de Cuentas', ['Hugo Portal'], [('Preventistas', [])])]},
        {'nombre': 'Canal Supermercados', 'icono': 'bi-graph-up-arrow', 'color': 'blue',
         'responsable': ('Gerente Canal Supermercados', 'Jorge Guillén'), 'equipos': [
             ('Ejecutivo de Cuentas', ['Felipe Olivares'])]},
        {'nombre': 'Distribución', 'icono': 'bi-truck', 'color': 'green',
         'responsable': ('Líder de Distribución', 'Manuel Castillo'), 'equipos': [
             ('Ejecutivo de Cuentas', ['Sergio Gómez', 'Felipe Olivares', 'Hugo Portal'])]},
        {'nombre': 'Producción', 'icono': 'bi-gear-wide-connected', 'color': 'red',
         'responsable': ('Líder de Producción', 'José Luis Juárez'), 'equipos': [
             ('Supervisores de Producción', ['Agustín Carreras', 'Cristian Palavecino', 'José Luis Arce']),
             ('Supervisor de Calidad y Laboratorio', ['Félix Patiño'])]},
        {'nombre': 'Mantenimiento', 'icono': 'bi-tools', 'color': 'slate',
         'responsable': ('Líder de Mantenimiento', 'Juan Pablo Longhin'), 'equipos': [
             ('Supervisor de Mantenimiento', ['Franco Ontivero'])]},
        {'nombre': 'Marketing', 'icono': 'bi-graph-up-arrow', 'color': 'gold',
         'responsable': ('Líder de Marketing', 'Victoria Lui'), 'equipos': []},
        {'nombre': 'Seguridad e Higiene', 'icono': 'bi-shield-check', 'color': 'cyan',
         'responsable': ('Líder de S&H', 'Celeste Rosales'), 'tipo_relacion': 'funcional', 'equipos': [
             ('Analista de S&H', ['Julieta Aparicio'])]},
    ],
}

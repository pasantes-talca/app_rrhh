"""Vista Salta transcripta de 'Organigrama Salta (13) (1).pdf', recibido el 14/12/2026.

Incluye las funciones corporativas de Mendoza presentes en ese documento: esta
vista organizativa no altera la plaza, el supervisor ni los permisos de una ficha.
"""

ORGANIGRAMA_SALTA = {
    'direccion': {'cargo': 'Gerente General', 'nombre': 'Sol Alonso'},
    'operaciones': {'cargo': 'Gerente de Operaciones', 'nombre': 'Ignacio Díaz'},
    'areas': [
        {'nombre': 'Contabilidad', 'icono': 'bi-bar-chart-line', 'color': 'violet',
         'responsable': ('Gerente de Contabilidad', 'Patricia Nicastro'), 'equipos': [
             ('Analistas contables', ['José López Mena', 'Facundo Molina']),
             ('Administración general', ['Claudia Lizondo'])]},
        {'nombre': 'Finanzas', 'icono': 'bi-cash-coin', 'color': 'gold',
         'responsable': ('Gerente de Finanzas', 'Marcos Ciaramitaro'), 'equipos': [
             ('Líder de Cobranzas y Pagos', ['Claudia Albornoz']),
             ('Auxiliar de Tesorería · Reporta a Claudia Albornoz', ['Gonzalo López'])]},
        {'nombre': 'Recursos Humanos', 'icono': 'bi-people', 'color': 'pink',
         'responsable': ('Gerente de RR. HH.', 'Luciana Liguori'), 'equipos': [
             ('Analista de RR. HH.', ['Marco Cortez'])]},
        {'nombre': 'Sistemas', 'icono': 'bi-people', 'color': 'cyan',
         'responsable': ('Líder de Sistemas', 'Daniel Rinaldi'), 'equipos': [
             ('Auxiliar de Sistemas / Administrativo de Facturación', ['Adolfo Li'])]},
        {'nombre': 'Abastecimiento y Logística', 'icono': 'bi-box-seam', 'color': 'orange',
         'responsable': ('Gerente de Supply Chain', 'Damián Díaz'), 'equipos': [
             ('Líder de Abastecimiento y Logística · Dependencia de Damián Díaz e Ignacio Díaz', ['Mónica Jiménez']),
             ('Supervisor de Almacén · Reporta a Mónica Jiménez', ['Sergio Fernández']),
             ('Supervisores de Expedición · Reportan a Mónica Jiménez', ['Raúl Araoz', 'Andrés Guaymas']),
             ('Administrativo de Expedición · Reporta a Mónica Jiménez', ['Pablo Chungara']),
             ('Administrativo de Almacén · Reporta a Sergio Fernández', ['Joaquín Conde'])]},
        {'nombre': 'Canal Preventa', 'icono': 'bi-graph-up-arrow', 'color': 'blue',
         'responsable': ('Líder Canal Preventa', 'Miguel Barbero'), 'equipos': [
             ('Ejecutivo de Cuentas', ['Hugo Portal']),
             ('Preventistas · Reportan a Hugo Portal', [])]},
        {'nombre': 'Canal Supermercados', 'icono': 'bi-graph-up-arrow', 'color': 'blue',
         'responsable': ('Gerente Canal Supermercados', 'Jorge Guillén'), 'equipos': [
             ('Ejecutivo de Cuentas', ['Felipe Olivares'])]},
        {'nombre': 'Distribución', 'icono': 'bi-truck', 'color': 'green',
         'responsable': ('Líder de Distribución', 'Manuel Castillo'), 'equipos': [
             ('Ejecutivos de Cuentas · Portal y Olivares también figuran en otros canales', ['Sergio Gómez', 'Felipe Olivares', 'Hugo Portal'])]},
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
         'responsable': ('Líder de Seguridad e Higiene', 'Celeste Rosales'), 'equipos': [
             ('Analista de Seguridad e Higiene', ['Julieta Aparicio'])]},
    ],
}

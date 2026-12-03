import json
from uuid import uuid4

from flask import Blueprint, render_template, request, abort, redirect, url_for, flash, send_file
from flask_login import login_required, current_user
from sqlalchemy.exc import IntegrityError

from extensions import db
from .forms import OrganigramaForm
from .models import OrganigramaVersion
from .services import load_chart, validate_chart, chart_pdf

estructura_bp = Blueprint('estructura', __name__, url_prefix='/estructura')

# Fuente: “Diagrama organigrama 08-10-2026”. Es explícito para no inferir
# jerarquías desde sectores todavía incompletos de la nómina.
ORGANIGRAMA = {
    'direccion': {'cargo': 'Gerente General', 'nombre': 'Sol Alonso'},
    'operaciones': {'cargo': 'Gerente de Operaciones', 'nombre': 'Ignacio Diaz'},
    'areas': [
        {'nombre': 'Finanzas', 'icono': 'bi-cash-coin', 'color': 'gold', 'responsable': ('Gerente de Finanzas', 'Marcos Ciaramitaro'), 'equipos': [
            ('Analista de Tesorería', ['Adrian Pamelin']), ('Administración general', ['Arancibia Emanuel']), ('Auditor interno', ['Armando Viani'])]},
        {'nombre': 'Contabilidad y BI', 'icono': 'bi-bar-chart-line', 'color': 'violet', 'responsable': ('Gerente de Contabilidad', 'Patricia Nicastro'), 'equipos': [
            ('Líder de Costo y BI', ['Diana Subia']), ('Equipo contable', ['Jorgelina Tonelli', 'Doris Barañao'])]},
        {'nombre': 'Supply Chain', 'icono': 'bi-box-seam', 'color': 'orange', 'responsable': ('Gerente Supply Chain', 'Damian Díaz'), 'equipos': [
            ('Responsable de Almacén', ['Jose Agricolo', 'Mauro Ticona']), ('Mantenimiento vehicular', ['Adrian Tello']), ('Operación de almacén', ['Miguel Monte']), ('Compras', ['Gabriel Dominguez'])]},
        {'nombre': 'Comercial', 'icono': 'bi-graph-up-arrow', 'color': 'blue', 'responsable': ('Gerente Comercial Nacional', 'Juan Ignacio Distefano'), 'equipos': [
            ('Canal Supermercados · Jorge Guillen', ['Carina Marzola', 'Guillermo Bean', 'Veronica Llaneza', 'Maximiliano Gagliano']),
            ('Canal Distribuidores · Manuel Castillo', ['Emiliano Calle', 'Fabián Cordoba', 'Martin Artigas', 'Eduardo Juarez', 'Pablo Castro', 'Gerardo Morales']),
            ('Canal Minorista · Miguel Barbero', ['Julio Peralta', 'Martin Pereira', 'Angel Corales', 'Ruben Reynoso']), ('Facturación', ['Roberto Albornoz'])]},
        {'nombre': 'Producción', 'icono': 'bi-gear-wide-connected', 'color': 'red', 'responsable': ('Gerente de Producción', 'Daniel Diaz'), 'equipos': [
            ('Líder de Producción · Matias Barroso', []), ('Supervisores de Producción', ['Marcelo Paez', 'Jorge Sotelo', 'Juan Sevilla', 'Darío Azzolina']), ('Supervisor de Soplado', ['Fabian Barraquero']),
            ('Operarios de Producción', ['Leandro Salinas', 'Carlos Garcia', 'Aldo Antonucci', 'Gaston Montiel', 'Danilo Lopez', 'Eduardo Albornoz', 'Santiago Borquez', 'Andres Sosa', 'Alejo Gauna', 'Alexander Gutierrez', 'Juan Escobar', 'Ernesto Gonzalez', 'Franco Lopez', 'Martin Sanchez', 'Felix Campillay']),
            ('Operarios de Soplado', ['Marcelo Rosales', 'Juan Soria', 'Marcelo Carbone', 'Miguel Avila', 'Cristian Calderon', 'Jose Quiroga', 'Walter Aguilera'])]},
        {'nombre': 'Mantenimiento', 'icono': 'bi-tools', 'color': 'slate', 'responsable': ('Líder de Mantenimiento', 'Juan Pablo Longhin'), 'equipos': [
            ('Operarios de Mantenimiento', ['Ricardo Zamora', 'Gustavo Muñoz', 'Hector Funes', 'Sebastian Pinti', 'Eduardo Mendoza', 'Gaspar Coria', 'Cristian Bertinatto', 'Roberto Videla', 'Zanabria Lucas'])]},
        {'nombre': 'Recursos Humanos', 'icono': 'bi-people', 'color': 'pink', 'responsable': ('Gerente de RR. HH.', 'Luciana Liguori'), 'equipos': [
            ('Analista Junior', ['Romina Subia']), ('Administración de RR. HH.', ['Andrea Alonso'])]},
        {'nombre': 'Logística y Expedición', 'icono': 'bi-truck', 'color': 'green', 'responsable': ('Líder de Logística y Expedición', 'Ariel Garro'), 'equipos': [
            ('Responsable de Expedición', ['Carlos Bagnardi']), ('Choferes de larga distancia', ['Alberto Olguin', 'Franco Mahona', 'Carlos Motta', 'Carlos Lescano']), ('Operarios de Expedición', ['Nestor Marin', 'Mauricio Montenegro', 'Nicolas Di Batista', 'Emiliano Flores', 'Facundo Gini'])]},
        {'nombre': 'Calidad, Seguridad y Tecnología', 'icono': 'bi-shield-check', 'color': 'cyan', 'responsable': ('Líder de Calidad y Jarabe', 'Agustin Rodriguez'), 'equipos': [
            ('Higiene y Seguridad · Celeste Rosales', []), ('Calidad y Jarabe', ['Dario Alonso', 'Luis Moya', 'Renna Juan', 'Juan Amaya', 'Gustavo Funes', 'Carlos Videla', 'Carlos Abrego', 'Mauro Diaz']),
            ('Sistemas · Daniel Rinaldi', ['Giuliana Bonora', 'Adriano Rovelli']), ('Legales', [])]},
    ],
}

def _area_coincide(area, termino):
    textos = [area['nombre'], *area['responsable']]
    for titulo, personas in area['equipos']:
        textos.extend([titulo, *personas])
    return termino in ' '.join(textos).casefold()

@estructura_bp.route('/')
@login_required
def index():
    busqueda = request.args.get('q', '').strip()
    chart, version, updated_at, ready = load_chart(ORGANIGRAMA)
    areas = chart['areas']
    if busqueda:
        areas = [area for area in areas if _area_coincide(area, busqueda.casefold())]
    personas = {chart['direccion']['nombre'], chart['operaciones']['nombre']}
    for area in chart['areas']:
        personas.add(area['responsable'][1])
        for _, integrantes in area['equipos']:
            personas.update(integrantes)
    return render_template('estructura/index.html', organigrama=chart, areas=areas,
                           busqueda=busqueda, total_personas=len(personas), resultados=len(areas),
                           puede_editar=puede_editar(), actualizado_en=updated_at, editor_ready=ready)


def puede_editar():
    return bool(current_user.rol and current_user.rol.nombre in ('gerencia', 'administrador', 'recursos_humanos'))


@estructura_bp.route('/editar', methods=['GET', 'POST'])
@login_required
def editar():
    if not puede_editar():
        abort(403)
    chart, version, _, ready = load_chart(ORGANIGRAMA)
    if not ready:
        flash('Falta aplicar la migración del organigrama editable. Contactá a Sistemas.', 'warning')
        return redirect(url_for('estructura.index'))
    form = OrganigramaForm()
    status = 200
    if form.validate_on_submit():
        try:
            chart = validate_chart(json.loads(form.organigrama.data))
        except (ValueError, TypeError, RecursionError):
            flash('Revisá los datos: completá cargos, nombres y responsables; cada integrante va en una línea.', 'danger')
            return render_template('estructura/editar.html', form=form, chart=chart), 400
        if form.version.data != version:
            flash('Otra persona publicó cambios mientras editabas. Recargá y revisá la nueva versión antes de publicar.', 'warning')
            status = 409
        else:
            db.session.add(OrganigramaVersion(id=uuid4().hex, anterior=version,
                                             contenido=chart, publicado_por=current_user.id))
            try:
                db.session.commit()
            except IntegrityError:
                db.session.rollback()
                flash('Se publicó otra versión al mismo tiempo. Recargá antes de publicar.', 'warning')
                status = 409
            else:
                flash('Organigrama publicado. Todos los usuarios verán la nueva estructura.', 'success')
                return redirect(url_for('estructura.index'))
    elif request.method == 'POST':
        flash('No se pudieron guardar los cambios. Revisá el formulario o recargá la página si venció la sesión.', 'danger')
        status = 400
    if request.method == 'GET':
        form.version.data = version
        form.organigrama.data = json.dumps(chart, ensure_ascii=False)
    return render_template('estructura/editar.html', form=form, chart=chart), status


@estructura_bp.route('/descargar.pdf')
@login_required
def descargar():
    if not puede_editar():
        abort(403)
    chart, _, updated_at, _ = load_chart(ORGANIGRAMA)
    response = send_file(chart_pdf(chart, updated_at), mimetype='application/pdf', as_attachment=True,
                         download_name='organigrama-talca.pdf')
    response.headers['Cache-Control'] = 'private, no-store'
    return response

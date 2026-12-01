import copy
import json
import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Flask, g
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from sqlalchemy import event

from database.models import Rol, Usuario
from extensions import db, login_manager
from modules.administracion.security import tiene_permiso
from modules.estructura.models import OrganigramaVersion
from modules.estructura.routes import ORGANIGRAMA, estructura_bp
from modules.estructura.services import chart_pdf, validate_chart


@pytest.fixture()
def org_env():
    app = Flask(__name__)
    app.config.update(TESTING=True, SECRET_KEY='synthetic-org-editor',
                      SQLALCHEMY_DATABASE_URI='sqlite:///:memory:', TRILAY_SYNC_ENABLED=False)
    db.init_app(app)
    login_manager.init_app(app)
    previous_view = login_manager.login_view
    login_manager.login_view = None
    app.register_blueprint(estructura_bp)
    app.jinja_loader = ChoiceLoader([
        DictLoader({'base.html': '{% block content %}{% endblock %}{% block scripts %}{% endblock %}'}),
        FileSystemLoader(str(Path(__file__).resolve().parents[1] / 'templates')),
    ])

    @app.before_request
    def refresh_identity():
        g.pop('_login_user', None)

    with app.app_context():
        @event.listens_for(db.engine, 'connect')
        def attach(connection, _):
            connection.execute("ATTACH DATABASE ':memory:' AS rrhh")

        @login_manager.user_loader
        def load(user_id):
            return db.session.get(Usuario, int(user_id))

        db.create_all()
        for index, name in enumerate(['gerencia', 'administrador', 'empleado', 'supervisor', 'recursos_humanos'], 1):
            role = Rol(id=index, nombre=name)
            db.session.add(role)
            db.session.add(Usuario(id=index, usuario=f'synthetic-{index}', rol=role, password_hash='synthetic'))
        db.session.commit()
        client = app.test_client()
        with client.session_transaction() as session:
            session['_user_id'] = '1'
            session['_fresh'] = True
        yield app, client
        db.session.remove()
        db.drop_all()
    login_manager.login_view = previous_view


def form_values(client):
    page = client.get('/estructura/editar')
    assert page.status_code == 200
    text = page.get_data(as_text=True)
    return {key: re.search(r'id="' + key + r'"[^>]*value="([^"]*)"', text).group(1)
            for key in ('csrf_token', 'version')}


def test_management_can_publish_and_preserves_default(org_env):
    _, client = org_env
    values = form_values(client)
    chart = copy.deepcopy(ORGANIGRAMA)
    chart['direccion']['nombre'] = 'Dirección Sintética'
    result = client.post('/estructura/editar', data={**values, 'organigrama': json.dumps(chart)})
    assert result.status_code == 302
    assert OrganigramaVersion.query.count() == 1
    assert OrganigramaVersion.query.one().publicado_por == 1
    assert 'Dirección Sintética' in client.get('/estructura/').get_data(as_text=True)
    assert ORGANIGRAMA['direccion']['nombre'] != 'Dirección Sintética'


@pytest.mark.parametrize('identity', ['3', '4', '5'])
def test_other_roles_cannot_edit_or_export(org_env, identity):
    _, client = org_env
    with client.session_transaction() as session:
        session['_user_id'] = identity
    assert client.get('/estructura/editar').status_code == 403
    assert client.post('/estructura/editar', data={}).status_code == 403
    assert client.get('/estructura/descargar.pdf').status_code == 403
    assert 'Editar estructura' not in client.get('/estructura/').get_data(as_text=True)


def test_admin_can_edit_and_anonymous_is_denied(org_env):
    _, client = org_env
    with client.session_transaction() as session:
        session['_user_id'] = '2'
    assert client.get('/estructura/editar').status_code == 200
    assert client.get('/estructura/descargar.pdf').status_code == 200
    with client.session_transaction() as session:
        session.clear()
    assert client.get('/estructura/editar').status_code == 401
    assert client.get('/estructura/descargar.pdf').status_code == 401


def test_csrf_and_bad_payload_never_publish(org_env):
    _, client = org_env
    assert client.post('/estructura/editar', data={'version': 'initial', 'organigrama': '{}'}).status_code == 400
    values = form_values(client)
    assert client.post('/estructura/editar', data={**values, 'organigrama': '{broken'}).status_code == 400
    assert OrganigramaVersion.query.count() == 0


def test_stale_version_cannot_overwrite_and_history_is_kept(org_env):
    _, client = org_env
    old = form_values(client)
    assert client.post('/estructura/editar', data={**old, 'organigrama': json.dumps(ORGANIGRAMA)}).status_code == 302
    stale = client.post('/estructura/editar', data={**old, 'organigrama': json.dumps(ORGANIGRAMA)})
    assert stale.status_code == 409
    new = form_values(client)
    assert client.post('/estructura/editar', data={**new, 'organigrama': json.dumps(ORGANIGRAMA)}).status_code == 302
    assert OrganigramaVersion.query.count() == 2


def test_pdf_is_downloadable_even_with_search_filter(org_env):
    _, client = org_env
    result = client.get('/estructura/descargar.pdf?q=no-match')
    assert result.status_code == 200
    assert result.mimetype == 'application/pdf'
    assert result.data.startswith(b'%PDF-')
    assert 'attachment' in result.headers['Content-Disposition']
    assert 'no-store' in result.headers['Cache-Control']


@pytest.mark.parametrize('change', ['empty', 'too_many', 'invalid_member', 'bad_responsible'])
def test_chart_validation_rejects_invalid_fields(change):
    chart = copy.deepcopy(ORGANIGRAMA)
    if change == 'empty':
        chart['direccion']['nombre'] = ' '
    elif change == 'too_many':
        chart['areas'] *= 5
    elif change == 'invalid_member':
        chart['areas'][0]['equipos'][0] = ['Equipo', [None]]
    else:
        chart['areas'][0]['responsable'] = []
    with pytest.raises(ValueError):
        validate_chart(chart)


def test_pdf_escapes_markup_and_handles_large_teams():
    chart = copy.deepcopy(ORGANIGRAMA)
    chart['direccion']['nombre'] = '<script>alert("synthetic")</script>'
    chart['areas'][0]['equipos'] = [['Equipo <b>prueba</b>', [f'Persona Sintética {i}' for i in range(180)]]]
    result = chart_pdf(validate_chart(chart)).getvalue()
    assert result.startswith(b'%PDF-')
    assert len(result) > 4000


def test_management_role_has_explicit_edit_and_export_permission():
    user = SimpleNamespace(rol=SimpleNamespace(nombre='gerencia'), permisos=[])
    assert tiene_permiso(user, 'estructura', 'editar')
    assert tiene_permiso(user, 'estructura', 'exportar')
    assert not tiene_permiso(user, 'estructura', 'anular')

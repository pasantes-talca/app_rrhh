from datetime import datetime

from extensions import db


class OrganigramaVersion(db.Model):
    """Versiones inmutables del organigrama publicado, sin alterar fichas de empleados."""
    __tablename__ = 'organigrama_versiones'
    __table_args__ = {'schema': 'rrhh'}
    id = db.Column(db.String(32), primary_key=True)
    anterior = db.Column(db.String(32), nullable=False, unique=True)
    contenido = db.Column(db.JSON, nullable=False)
    publicado_por = db.Column(db.Integer, db.ForeignKey('rrhh.usuarios.id'), nullable=False)
    publicado_en = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

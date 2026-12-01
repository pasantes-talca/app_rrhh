from flask_wtf import FlaskForm
from wtforms import HiddenField, SubmitField
from wtforms.validators import DataRequired, Length


class OrganigramaForm(FlaskForm):
    version = HiddenField(validators=[DataRequired(), Length(max=32)])
    organigrama = HiddenField(validators=[DataRequired(), Length(max=200000)])
    guardar = SubmitField('Publicar cambios')

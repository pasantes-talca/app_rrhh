import hashlib
import json
from datetime import datetime

SOURCE_COLUMNS = {
    "codUsuario": "cod_usuario",
    "telefono": "telefono",
    "telefono1": "telefono_alternativo",
    "telefono2": "telefono_otro",
    "email": "correo",
    "email1": "correo_alternativo",
    "tipoDoc": "tipo_documento",
    "numeroDoc": "numero_documento",
    "sexo": "sexo",
    "idUsuario": "id_usuario",
    "Nivel": "nivel",
    "NumeroNivel": "numero_nivel",
    "nombre": "nombre",
    "apellido": "apellido",
    "codJerarquiaSuperior": "codigo_jerarquia_superior",
    "nroLegajo": "numero_legajo",
    "estadoSalud": "estado_salud",
    "codDatoEmpleado": "codigo_dato_empleado",
    "cuil": "cuil",
    "nroJubilacion": "numero_jubilacion",
    "foto": "foto",
    "estado": "estado",
    "razon": "razon",
    "nacionalidad": "nacionalidad",
    "fechanacimiento": "fecha_nacimiento",
    "fechaingreso": "fecha_ingreso",
    "fechaegreso": "fecha_egreso",
    "codestadocivil": "codigo_estado_civil",
    "calle": "calle",
    "casaNro": "numero_casa",
    "departamentoNro": "numero_departamento",
    "manzana": "manzana",
    "barrio": "barrio",
    "torre": "torre",
    "piso": "piso",
    "pais": "pais",
    "localidad": "localidad",
    "provincia": "provincia",
    "telefonolaboral": "telefono_laboral",
    "horasextras": "horas_extra",
    "horasNormales": "horas_normales",
    "codJerarquia": "codigo_jerarquia",
    "codPais": "codigo_pais",
    "codtipodoc": "codigo_tipo_documento",
    "nombredoc": "nombre_documento",
    "curp": "curp",
    "nrosegurosocial": "numero_seguro_social",
    "fechaefectivo": "fecha_efectivizacion",
    "codLocalidad": "codigo_localidad",
    "codProvincia": "codigo_provincia",
    "JerarquiaPadre": "jerarquia_padre",
}

DATE_FIELDS = {"fecha_nacimiento", "fecha_ingreso", "fecha_egreso", "fecha_efectivizacion"}
EXCLUDED_SOURCE_USER_IDS = {
    313, 325, 328, 329, 330, 331, 1354, 1381, 1382, 1503, 1531, 1532,
}
# Excepciones de acceso definidas localmente. No modifican el usuario en Trilay.
USERNAME_OVERRIDES = {
    1510: "gbonora",
}

def _text(value, maximum=None):
    if value is None:
        return None
    cleaned = " ".join(str(value).strip().split())
    if not cleaned:
        return None
    return cleaned[:maximum] if maximum else cleaned


def _date(value):
    value = _text(value)
    if not value:
        return None
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    return None


def _normalize(row):
    result = {target: row.get(source) for source, target in SOURCE_COLUMNS.items()}
    if result["id_usuario"] is None:
        raise ValueError("Registro sin idUsuario")
    for field in DATE_FIELDS:
        result[field] = _date(result[field])
    for field, value in tuple(result.items()):
        if field not in DATE_FIELDS and isinstance(value, str):
            result[field] = _text(value)
    fingerprint_payload = json.dumps(result, default=str, sort_keys=True, ensure_ascii=False)
    result["huella_origen"] = hashlib.sha256(fingerprint_payload.encode("utf-8")).hexdigest()
    return result


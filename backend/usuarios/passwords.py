"""Contraseñas locales: Argon2id nuevo y lectura compatible con Werkzeug."""
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError
from werkzeug.security import check_password_hash

_hasher = PasswordHasher(type=Type.ID)


def verify_password(stored_hash, password):
    if not isinstance(stored_hash, str) or not isinstance(password, str):
        return False
    if stored_hash.startswith("$argon2"):
        try:
            return _hasher.verify(stored_hash, password)
        except (VerificationError, InvalidHashError):
            return False
    try:
        return check_password_hash(stored_hash, password)
    except (ValueError, TypeError):
        return False


def hash_password(password):
    return _hasher.hash(password)

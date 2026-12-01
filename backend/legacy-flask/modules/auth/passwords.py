"""Compatibilidad transitoria con las contraseñas Argon2id del portal Django."""
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from werkzeug.security import check_password_hash as werkzeug_verify


def check_password_hash(stored, password):
    if not isinstance(stored, str) or not isinstance(password, str):
        return False
    try:
        return PasswordHasher().verify(stored, password) if stored.startswith("$argon2") else werkzeug_verify(stored, password)
    except (VerificationError, InvalidHashError, ValueError, TypeError):
        return False

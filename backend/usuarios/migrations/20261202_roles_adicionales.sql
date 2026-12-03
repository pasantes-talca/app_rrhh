-- Migración aditiva: no cambia el rol principal ni elimina relaciones.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE IF NOT EXISTS rrhh.usuarios_roles (
    id BIGSERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES rrhh.usuarios(id),
    rol_id INTEGER NOT NULL REFERENCES rrhh.roles(id),
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (usuario_id, rol_id)
);
COMMIT;

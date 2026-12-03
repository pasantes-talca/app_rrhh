-- Perfiles propios editables sin modificar la replica de Trilay ni crear fichas.
BEGIN;
CREATE TABLE IF NOT EXISTS rrhh.perfiles_personales (
    usuario_id INTEGER PRIMARY KEY REFERENCES rrhh.usuarios(id),
    datos JSONB NOT NULL DEFAULT '{}'::jsonb,
    actualizado_en TIMESTAMP WITHOUT TIME ZONE NOT NULL
);
COMMIT;

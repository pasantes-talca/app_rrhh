-- Migración aditiva. Respaldar la base antes de aplicarla al ambiente destino.
-- Las versiones anteriores se conservan; no se modifican empleados ni supervisores.
BEGIN;
CREATE TABLE IF NOT EXISTS rrhh.organigrama_versiones (
 id VARCHAR(32) PRIMARY KEY,
 anterior VARCHAR(32) NOT NULL UNIQUE,
 contenido JSON NOT NULL,
 publicado_por INTEGER NOT NULL REFERENCES rrhh.usuarios(id),
 publicado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
COMMIT;

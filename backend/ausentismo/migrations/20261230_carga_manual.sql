-- Extensión aditiva para registrar contra la ficha maestra, no contra Trilay.
-- Requiere respaldo privado verificado antes de aplicar. No modifica históricos.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(724202630);
ALTER TABLE rrhh.ausencias ADD COLUMN IF NOT EXISTS empleado_id BIGINT
    REFERENCES rrhh.empleados(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS ix_ausencias_empleado_id ON rrhh.ausencias(empleado_id);
COMMIT;

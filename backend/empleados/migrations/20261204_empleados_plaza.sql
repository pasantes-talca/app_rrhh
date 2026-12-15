-- Plaza laboral: distinta de la provincia/localidad del domicilio personal.
-- Respaldo previo requerido; no modifica empleados existentes ni sus domicilios.
BEGIN;
ALTER TABLE rrhh.empleados ADD COLUMN IF NOT EXISTS plaza text NULL;
COMMIT;

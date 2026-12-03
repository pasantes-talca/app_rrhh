-- Cambio autorizado de nombre. Respaldar antes de aplicar.
-- Misma tabla, mismos IDs y relaciones. No se modifica rrhh.empleados.
-- Actualizar el código del worker antes de reiniciarlo: ON CONFLICT requiere tabla.
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT pg_advisory_xact_lock(72420262);
DO $$
BEGIN
    IF to_regclass('rrhh.empleados_trilay') IS NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'rrhh' AND c.relname = 'empleados2' AND c.relkind = 'r'
        ) THEN
            RAISE EXCEPTION 'No existe la tabla original rrhh.empleados2';
        END IF;
        ALTER TABLE rrhh.empleados2 RENAME TO empleados_trilay;
    END IF;
    IF to_regclass('rrhh.empleados2') IS NULL THEN
        CREATE VIEW rrhh.empleados2 WITH (security_invoker = true)
            AS SELECT * FROM rrhh.empleados_trilay;
    ELSIF EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'rrhh' AND c.relname = 'empleados2' AND c.relkind <> 'v'
    ) THEN
        RAISE EXCEPTION 'Existen dos tablas físicas; se cancela sin fusionar ni borrar datos';
    END IF;
END $$;
COMMIT;

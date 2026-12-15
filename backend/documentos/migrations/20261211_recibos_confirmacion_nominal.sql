-- Aplicar con respaldo previo y ON_ERROR_STOP=1. No modifica firmas anteriores.
BEGIN;
CREATE TABLE IF NOT EXISTS rrhh.recibo_confirmaciones_nominales (
    id BIGSERIAL PRIMARY KEY,
    recibo_id BIGINT NOT NULL UNIQUE REFERENCES rrhh.recibos_sueldo(id),
    usuario_id BIGINT NOT NULL REFERENCES rrhh.usuarios(id),
    referencia VARCHAR(64) NOT NULL UNIQUE,
    document_hash VARCHAR(64) NOT NULL,
    respuesta VARCHAR(20) NOT NULL CHECK (respuesta IN ('Conforme', 'Disconforme')),
    observacion TEXT,
    evidencia JSONB NOT NULL,
    firmado_en TIMESTAMP WITHOUT TIME ZONE NOT NULL
);
COMMIT;

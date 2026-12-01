-- La columna nullable permite convivir con filas creadas tras 029 por procesos anteriores.
ALTER TABLE entregas_preguntas
  ADD COLUMN huella_sha256 text,
  ADD CONSTRAINT entregas_preguntas_huella_sha256_check
    CHECK (huella_sha256 IS NULL OR huella_sha256 ~ '^[0-9a-f]{64}$');

CREATE TABLE envios_entregas_preguntas (
  entrega_id text PRIMARY KEY REFERENCES entregas_preguntas(id) ON DELETE RESTRICT,
  publicado boolean NOT NULL DEFAULT false,
  intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  actualizado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX envios_entregas_preguntas_pendientes
  ON envios_entregas_preguntas(actualizado_en, entrega_id) WHERE NOT publicado;

INSERT INTO envios_entregas_preguntas (entrega_id)
SELECT id FROM entregas_preguntas WHERE estado = 'RECIBIDA'
ON CONFLICT (entrega_id) DO NOTHING;

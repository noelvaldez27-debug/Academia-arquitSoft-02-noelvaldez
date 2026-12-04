ALTER TABLE entregas_administrativas_pdf
  DROP CONSTRAINT IF EXISTS entregas_administrativas_pdf_estado_check,
  ADD CONSTRAINT entrega_admin_pdf_estado_check
    CHECK (estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_EXTRACCION','PENDIENTE_REVISION','ERROR'));

CREATE TABLE envios_entregas_administrativas_pdf (
  entrega_id uuid PRIMARY KEY REFERENCES entregas_administrativas_pdf(id) ON DELETE RESTRICT,
  publicado boolean NOT NULL DEFAULT false,
  intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  actualizado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX envios_entregas_administrativas_pdf_pendientes
  ON envios_entregas_administrativas_pdf(actualizado_en, entrega_id) WHERE NOT publicado;

-- Reanuda entregas previas aún recibidas que se crearon antes de habilitar el outbox.
INSERT INTO envios_entregas_administrativas_pdf (entrega_id)
SELECT id FROM entregas_administrativas_pdf WHERE estado = 'RECIBIDA'
ON CONFLICT (entrega_id) DO NOTHING;

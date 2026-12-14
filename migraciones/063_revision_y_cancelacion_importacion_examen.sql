-- RF59 / CA-BP28: permitir descartar propuestas y cancelar una importación
-- antes de incorporarla, conservando original, actor y trazabilidad.
ALTER TABLE importaciones_examen_integral_pdf
  DROP CONSTRAINT importaciones_examen_integral_pdf_estado_check,
  ADD CONSTRAINT importaciones_examen_estado_check CHECK
    (estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_REVISION','CONFIRMADA','ERROR','CANCELADA')),
  ADD COLUMN cancelada_por integer REFERENCES usuarios(id) ON DELETE RESTRICT,
  ADD COLUMN cancelada_en timestamptz,
  ADD CONSTRAINT importacion_cancelacion_coherente CHECK
    ((estado = 'CANCELADA') = (cancelada_por IS NOT NULL AND cancelada_en IS NOT NULL));

-- Conserva cada extracción reemplazada para reprocesar el mismo original sin
-- borrar su trazabilidad ni alterar propuestas que ya tuvieron revisión humana.
ALTER TABLE importaciones_examen_integral_pdf
  ADD COLUMN procesado_exitosamente_en timestamptz;

CREATE TABLE historial_reprocesamientos_importacion_examen (
  importacion_id uuid NOT NULL REFERENCES importaciones_examen_integral_pdf(id) ON DELETE RESTRICT,
  generacion integer NOT NULL CHECK (generacion >= 2),
  solicitado_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  sha256_original char(64) NOT NULL CHECK (sha256_original ~ '^[a-f0-9]{64}$'),
  version_extractor text NOT NULL CHECK (length(btrim(version_extractor)) BETWEEN 1 AND 80),
  propuestas_previas jsonb NOT NULL CHECK (jsonb_typeof(propuestas_previas) = 'array'),
  estado text NOT NULL DEFAULT 'EN_COLA' CHECK (estado IN ('EN_COLA','EN_PROCESO','COMPLETADA','ERROR')),
  cantidad_propuestas_nuevas integer CHECK (cantidad_propuestas_nuevas IS NULL OR cantidad_propuestas_nuevas >= 0),
  solicitada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  terminada_en timestamptz,
  PRIMARY KEY (importacion_id,generacion),
  CHECK ((estado IN ('COMPLETADA','ERROR')) = (terminada_en IS NOT NULL)),
  CHECK ((estado = 'COMPLETADA') = (cantidad_propuestas_nuevas IS NOT NULL))
);

CREATE INDEX historial_reprocesamiento_importacion_estado
  ON historial_reprocesamientos_importacion_examen(importacion_id,generacion DESC,estado);

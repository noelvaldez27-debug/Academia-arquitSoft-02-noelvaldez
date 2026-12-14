-- Registra la procedencia real de cada recomendación sin inferir el proveedor
-- utilizado por recomendaciones históricas.
ALTER TABLE recomendaciones_analitica
  ADD COLUMN proveedor text NOT NULL DEFAULT 'DESCONOCIDO'
  CHECK (proveedor IN ('GEMINI', 'SIMULADO', 'LOCAL', 'DESCONOCIDO'));

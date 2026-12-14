-- Registra procedencia verificable para cada extracción exitosa sin atribuir versión
-- retroactivamente a propuestas históricas cuyo ejecutable no puede determinarse.
ALTER TABLE materiales_academicos_semanales
  ADD COLUMN version_extractor text NOT NULL DEFAULT 'desconocida',
  ADD COLUMN procesado_exitosamente_en timestamptz;

COMMENT ON COLUMN materiales_academicos_semanales.version_extractor IS
  'Versión de la tubería que generó el último resultado completado; desconocida para resultados previos a la migración.';
COMMENT ON COLUMN materiales_academicos_semanales.procesado_exitosamente_en IS
  'Instante UTC del último procesamiento finalizado y persistido, incluso si requiere revisión humana.';

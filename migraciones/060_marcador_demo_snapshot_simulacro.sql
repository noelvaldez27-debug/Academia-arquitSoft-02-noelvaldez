-- Congela la clasificación explícita de demostración junto al snapshot publicado.
ALTER TABLE versiones_simulacro
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;

-- El trigger histórico hace inmutable toda la fila. Se permite únicamente este
-- backfill de metadato, derivado de la marca explícita existente del simulacro;
-- las preguntas, claves, orden y demás columnas no se actualizan.
DROP TRIGGER versiones_simulacro_inmutables ON versiones_simulacro;
UPDATE versiones_simulacro v
   SET es_demostracion = true
  FROM configuraciones_simulacro c
 WHERE c.id = v.id AND c.es_demostracion IS TRUE;
CREATE TRIGGER versiones_simulacro_inmutables
  BEFORE UPDATE OR DELETE ON versiones_simulacro
  FOR EACH ROW EXECUTE FUNCTION impedir_mutacion_version_simulacro();

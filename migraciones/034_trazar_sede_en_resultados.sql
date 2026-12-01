-- La sede se conserva desde la instantánea verificable del mismo intento.
-- Registros sin sede explícita permanecen sin clasificar.
ALTER TABLE resultados_examen ADD COLUMN sede_id text;

UPDATE resultados_examen r
SET sede_id = e.sede_inicial
FROM examenes_rendicion e
WHERE e.id = r.examen_id
  AND r.sede_id IS NULL
  AND e.sede_inicial IS NOT NULL;

CREATE INDEX resultados_examen_sede_simulacro
  ON resultados_examen (sede_id, simulacro_id, examen_id);

-- Consolidación segura del temario común. El bloque de prevalidación es primero
-- y aborta la transacción del migrador si las sedes difieren en un ciclo/semana.
DO $$
DECLARE conflicto record;
BEGIN
  WITH elementos AS (
    SELECT DISTINCT p.ciclo_id,p.semana,p.sede_id,t.curso_id,
      lower(btrim(regexp_replace(t.nombre, '[[:space:]]+', ' ', 'g'))) AS nombre
    FROM planificacion_semanal p JOIN temas_planificados t ON t.planificacion_id=p.id AND t.vigente
  ), firmas AS (
    SELECT p.ciclo_id,p.semana,p.sede_id,
      coalesce(jsonb_agg(jsonb_build_array(e.curso_id,e.nombre) ORDER BY e.curso_id,e.nombre)
        FILTER (WHERE e.curso_id IS NOT NULL),'[]'::jsonb) AS firma
    FROM planificacion_semanal p
    LEFT JOIN elementos e ON e.ciclo_id=p.ciclo_id AND e.semana=p.semana AND e.sede_id=p.sede_id
    GROUP BY p.ciclo_id,p.semana,p.sede_id
  ), conflictos AS (
    SELECT ciclo_id,semana FROM firmas GROUP BY ciclo_id,semana
    HAVING count(DISTINCT firma) > 1
  )
  SELECT ciclo_id,semana INTO conflicto FROM conflictos LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Planificación común: conflicto de temarios existentes para ciclo % semana %. No se modificaron datos; requiere revisión académica.',
      conflicto.ciclo_id, conflicto.semana USING ERRCODE = '23514';
  END IF;
END $$;

-- Copias de origen conservan IDs, sede, versión y referencias previas.
CREATE TABLE planificacion_sede_origen_legacy AS
  SELECT id AS planificacion_id_origen, sede_id, ciclo_id, semana, fecha_limite,
    version, actualizado_por, actualizado_en FROM planificacion_semanal WITH NO DATA;
ALTER TABLE planificacion_sede_origen_legacy ADD PRIMARY KEY (planificacion_id_origen);
INSERT INTO planificacion_sede_origen_legacy
  SELECT id,sede_id,ciclo_id,semana,fecha_limite,version,actualizado_por,actualizado_en FROM planificacion_semanal;

CREATE TABLE tema_planificado_sede_origen_legacy (
  tema_id uuid PRIMARY KEY REFERENCES temas_planificados(id) ON DELETE RESTRICT,
  planificacion_id_origen uuid NOT NULL REFERENCES planificacion_sede_origen_legacy(planificacion_id_origen) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT
);
INSERT INTO tema_planificado_sede_origen_legacy(tema_id,planificacion_id_origen,sede_id)
  SELECT t.id,p.id,p.sede_id FROM temas_planificados t JOIN planificacion_semanal p ON p.id=t.planificacion_id;

CREATE TABLE temas_planificados_lineajes_comunes (
  tema_logico_id uuid PRIMARY KEY,
  planificacion_id uuid NOT NULL REFERENCES planificacion_semanal(id) ON DELETE RESTRICT,
  curso_id text NOT NULL REFERENCES cursos_banco(id) ON DELETE RESTRICT,
  clave_nombre text NOT NULL
);
INSERT INTO temas_planificados_lineajes_comunes(tema_logico_id,planificacion_id,curso_id,clave_nombre)
  SELECT DISTINCT ON (t.tema_logico_id) t.tema_logico_id,t.planificacion_id,t.curso_id,
    lower(btrim(regexp_replace(t.nombre,'[[:space:]]+',' ','g')))
  FROM temas_planificados t WHERE t.vigente ORDER BY t.tema_logico_id,t.planificacion_id;

CREATE TABLE limites_entrega_planificacion_sede (
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  ciclo_id uuid NOT NULL REFERENCES ciclos_academicos(id) ON DELETE RESTRICT,
  semana smallint NOT NULL CHECK (semana BETWEEN 1 AND 60),
  fecha_limite timestamptz NOT NULL,
  actualizado_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sede_id,ciclo_id,semana)
);
INSERT INTO limites_entrega_planificacion_sede(sede_id,ciclo_id,semana,fecha_limite,actualizado_por,actualizado_en)
  SELECT sede_id,ciclo_id,semana,fecha_limite,actualizado_por,actualizado_en
  FROM planificacion_semanal WHERE fecha_limite IS NOT NULL;

CREATE TEMP TABLE planificacion_mapa_041 ON COMMIT DROP AS
  SELECT id AS id_origen,
    first_value(id) OVER (PARTITION BY ciclo_id,semana ORDER BY id) AS id_comun
  FROM planificacion_semanal;
DROP INDEX temas_planificados_una_version_actual;
DROP INDEX temas_planificados_nombre_actual;
UPDATE temas_planificados_lineajes_comunes l SET planificacion_id=m.id_comun
  FROM planificacion_mapa_041 m WHERE l.planificacion_id=m.id_origen;
UPDATE temas_planificados t SET planificacion_id=m.id_comun
  FROM planificacion_mapa_041 m WHERE t.planificacion_id=m.id_origen;
WITH estado AS (
  SELECT p.ciclo_id,p.semana,max(p.version) AS version,max(p.actualizado_en) AS actualizado_en,
    (array_agg(p.actualizado_por ORDER BY p.actualizado_en DESC,p.id))[1] AS actualizado_por
  FROM planificacion_semanal p GROUP BY p.ciclo_id,p.semana
)
UPDATE planificacion_semanal p SET version=e.version,actualizado_en=e.actualizado_en,actualizado_por=e.actualizado_por
  FROM estado e WHERE p.ciclo_id=e.ciclo_id AND p.semana=e.semana
    AND p.id=(SELECT m.id_comun FROM planificacion_mapa_041 m WHERE m.id_origen=p.id);

-- No se cambia el contenido ni la vigencia de registros de temas: la consulta común
-- agrupa copias idénticas y el historial de origen queda trazable.
CREATE INDEX temas_planificados_una_version_actual
  ON temas_planificados (planificacion_id,curso_id,tema_logico_id) WHERE vigente;

DELETE FROM planificacion_semanal p USING planificacion_mapa_041 m
  WHERE p.id=m.id_origen AND m.id_origen<>m.id_comun;
ALTER TABLE planificacion_semanal DROP CONSTRAINT planificacion_semanal_sede_id_ciclo_id_semana_key;
ALTER TABLE planificacion_semanal DROP COLUMN sede_id, DROP COLUMN fecha_limite;
ALTER TABLE planificacion_semanal ADD CONSTRAINT planificacion_semanal_ciclo_id_semana_key UNIQUE(ciclo_id,semana);

CREATE INDEX temas_planificados_nombre_actual
  ON temas_planificados (planificacion_id,curso_id,lower(btrim(regexp_replace(nombre, '[[:space:]]+', ' ', 'g')))) WHERE vigente;
CREATE INDEX planificacion_limites_sede_ciclo ON limites_entrega_planificacion_sede(ciclo_id,sede_id,semana);

-- Los snapshots anteriores conservan su sede de origen; los nuevos son globales.
ALTER TABLE previews_planificacion_excel ALTER COLUMN sede_id DROP NOT NULL;

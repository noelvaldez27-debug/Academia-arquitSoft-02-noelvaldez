-- Actualidad es una categoría independiente: no se agrega a cursos_banco ni al catálogo oficial.
-- Los snapshots históricos no se modifican; las tablas solo registran preguntas para nuevos borradores.
CREATE TABLE preguntas_actualidad_banco (
  id text PRIMARY KEY,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  contenido jsonb NOT NULL CHECK (
    jsonb_typeof(contenido) = 'object'
    AND btrim(contenido->>'enunciado') <> ''
    AND jsonb_typeof(contenido->'alternativas') = 'object'
    AND contenido->'alternativas' = jsonb_build_object(
      'A', contenido->'alternativas'->'A', 'B', contenido->'alternativas'->'B',
      'C', contenido->'alternativas'->'C', 'D', contenido->'alternativas'->'D',
      'E', contenido->'alternativas'->'E'
    )
    AND (contenido->'alternativas') ?& ARRAY['A','B','C','D','E']
    AND (contenido->'alternativas'->>'A') <> ''
    AND (contenido->'alternativas'->>'B') <> ''
    AND (contenido->'alternativas'->>'C') <> ''
    AND (contenido->'alternativas'->>'D') <> ''
    AND (contenido->'alternativas'->>'E') <> ''
    AND contenido->>'correcta' IN ('A','B','C','D','E')
  ),
  fuente_url text NOT NULL CHECK (fuente_url ~ '^https?://'),
  publicada_en timestamptz NOT NULL,
  consultada_en timestamptz NOT NULL,
  sustento text NOT NULL CHECK (btrim(sustento) <> '' AND length(sustento) <= 4000),
  estado text NOT NULL DEFAULT 'VALIDADA' CHECK (estado IN ('VALIDADA','RETIRADA')),
  creada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (id, sede_id),
  CHECK (publicada_en <= consultada_en)
);
CREATE INDEX preguntas_actualidad_banco_sede_estado
  ON preguntas_actualidad_banco(sede_id, estado, creada_en DESC);

CREATE TABLE seleccion_preguntas_actualidad_simulacro (
  simulacro_id text NOT NULL,
  sede_id integer NOT NULL,
  pregunta_id text NOT NULL,
  orden smallint NOT NULL CHECK (orden BETWEEN 1 AND 5),
  PRIMARY KEY (simulacro_id, pregunta_id),
  UNIQUE (simulacro_id, orden),
  FOREIGN KEY (simulacro_id, sede_id)
    REFERENCES configuraciones_simulacro(id, sede_id) ON DELETE RESTRICT,
  FOREIGN KEY (pregunta_id, sede_id)
    REFERENCES preguntas_actualidad_banco(id, sede_id) ON DELETE RESTRICT
);
CREATE INDEX seleccion_actualidad_por_simulacro
  ON seleccion_preguntas_actualidad_simulacro(simulacro_id, orden);

CREATE OR REPLACE FUNCTION impedir_mutacion_seleccion_actualidad_publicada()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE simulacro text;
BEGIN
  IF TG_OP = 'DELETE' THEN simulacro := OLD.simulacro_id;
  ELSE simulacro := NEW.simulacro_id;
  END IF;
  PERFORM id FROM configuraciones_simulacro WHERE id = simulacro FOR UPDATE;
  IF EXISTS (SELECT 1 FROM versiones_simulacro WHERE id = simulacro) THEN
    RAISE EXCEPTION 'La selección de Actualidad publicada está congelada';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER seleccion_actualidad_simulacro_inmutable_publicada
  BEFORE INSERT OR UPDATE OR DELETE ON seleccion_preguntas_actualidad_simulacro
  FOR EACH ROW EXECUTE FUNCTION impedir_mutacion_seleccion_actualidad_publicada();

CREATE OR REPLACE FUNCTION impedir_mutacion_pregunta_actualidad_historial()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'No se permite eliminar preguntas históricas de Actualidad';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.sede_id IS DISTINCT FROM OLD.sede_id
     OR NEW.contenido IS DISTINCT FROM OLD.contenido OR NEW.fuente_url IS DISTINCT FROM OLD.fuente_url
     OR NEW.publicada_en IS DISTINCT FROM OLD.publicada_en OR NEW.consultada_en IS DISTINCT FROM OLD.consultada_en
     OR NEW.sustento IS DISTINCT FROM OLD.sustento OR NEW.creada_en IS DISTINCT FROM OLD.creada_en
     OR (OLD.estado = 'RETIRADA' AND NEW.estado <> OLD.estado) THEN
    RAISE EXCEPTION 'El contenido y la procedencia de una pregunta de Actualidad son inmutables';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER preguntas_actualidad_historial_inmutable
  BEFORE UPDATE OR DELETE ON preguntas_actualidad_banco
  FOR EACH ROW EXECUTE FUNCTION impedir_mutacion_pregunta_actualidad_historial();

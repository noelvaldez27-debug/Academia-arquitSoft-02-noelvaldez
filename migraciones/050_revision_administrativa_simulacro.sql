-- Banco 39: versionado administrativo de preguntas en borradores integrales.
-- Migración aditiva: no reescribe versiones ni snapshots existentes.
ALTER TABLE versiones_pregunta_banco ADD COLUMN autor_admin_id text;
ALTER TABLE versiones_pregunta_banco ADD CONSTRAINT versiones_pregunta_autor_exclusivo
  CHECK (autor_docente_id IS NULL OR autor_admin_id IS NULL);

CREATE OR REPLACE FUNCTION impedir_cambio_contenido_version_pregunta()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'No se permite eliminar versiones históricas de preguntas';
  END IF;
  IF NEW.pregunta_id IS DISTINCT FROM OLD.pregunta_id
     OR NEW.numero_version IS DISTINCT FROM OLD.numero_version
     OR NEW.sede_id IS DISTINCT FROM OLD.sede_id
     OR NEW.contenido IS DISTINCT FROM OLD.contenido
     OR NEW.propuesta_id IS DISTINCT FROM OLD.propuesta_id
     OR NEW.autor_docente_id IS DISTINCT FROM OLD.autor_docente_id
     OR NEW.autor_admin_id IS DISTINCT FROM OLD.autor_admin_id
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en THEN
    RAISE EXCEPTION 'El contenido de una versión de pregunta es inmutable';
  END IF;
  RETURN NEW;
END;
$$;

-- Actualidad mantiene cada corrección como una fila inmutable enlazada a su anterior.
ALTER TABLE preguntas_actualidad_banco
  ADD COLUMN numero_version integer NOT NULL DEFAULT 1 CHECK (numero_version > 0),
  ADD COLUMN version_anterior_id text,
  ADD COLUMN autor_admin_id text,
  ADD COLUMN validada_por text,
  ADD COLUMN validada_en timestamptz;
ALTER TABLE preguntas_actualidad_banco DROP CONSTRAINT preguntas_actualidad_banco_estado_check;
ALTER TABLE preguntas_actualidad_banco ADD CONSTRAINT preguntas_actualidad_banco_estado_check
  CHECK (estado IN ('PENDIENTE_VALIDACION','VALIDADA','RETIRADA'));
ALTER TABLE preguntas_actualidad_banco
  ADD CONSTRAINT actualidad_version_anterior_fk FOREIGN KEY (version_anterior_id, sede_id)
    REFERENCES preguntas_actualidad_banco(id, sede_id) ON DELETE RESTRICT,
  ADD CONSTRAINT actualidad_version_parent_coherente CHECK (
    (numero_version = 1 AND version_anterior_id IS NULL) OR
    (numero_version > 1 AND version_anterior_id IS NOT NULL AND version_anterior_id <> id)
  );
ALTER TABLE preguntas_actualidad_banco ADD CONSTRAINT actualidad_validacion_coherente
  CHECK ((validada_por IS NULL) = (validada_en IS NULL));
CREATE TABLE auditoria_reemplazo_pregunta_simulacro (
  id bigserial PRIMARY KEY,
  simulacro_id text NOT NULL REFERENCES configuraciones_simulacro(id) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  tipo_categoria text NOT NULL CHECK (tipo_categoria IN ('ACADEMICA','ACTUALIDAD')),
  categoria_id text NOT NULL,
  pregunta_anterior_id text NOT NULL,
  version_anterior integer NOT NULL CHECK (version_anterior > 0),
  pregunta_nueva_id text NOT NULL,
  version_nueva integer NOT NULL CHECK (version_nueva > 0),
  orden smallint NOT NULL CHECK (orden BETWEEN 1 AND 100),
  actor_id text NOT NULL CHECK (btrim(actor_id) <> ''),
  reemplazada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auditoria_reemplazo_simulacro
  ON auditoria_reemplazo_pregunta_simulacro(simulacro_id,sede_id,reemplazada_en,id);
CREATE OR REPLACE FUNCTION proteger_auditoria_reemplazo_pregunta()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La auditoría de reemplazo es append-only';
END;
$$;
CREATE TRIGGER auditoria_reemplazo_pregunta_inmutable
  BEFORE UPDATE OR DELETE ON auditoria_reemplazo_pregunta_simulacro
  FOR EACH ROW EXECUTE FUNCTION proteger_auditoria_reemplazo_pregunta();
CREATE UNIQUE INDEX preguntas_actualidad_version_lineal
  ON preguntas_actualidad_banco(version_anterior_id) WHERE version_anterior_id IS NOT NULL;
CREATE INDEX preguntas_actualidad_version_actual
  ON preguntas_actualidad_banco(sede_id, creada_en DESC, numero_version DESC);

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
     OR NEW.numero_version IS DISTINCT FROM OLD.numero_version
     OR NEW.version_anterior_id IS DISTINCT FROM OLD.version_anterior_id
     OR NEW.autor_admin_id IS DISTINCT FROM OLD.autor_admin_id
     OR (OLD.estado = 'RETIRADA' AND NEW.estado <> OLD.estado) THEN
    RAISE EXCEPTION 'El contenido y la procedencia de una pregunta de Actualidad son inmutables';
  END IF;
  RETURN NEW;
END;
$$;

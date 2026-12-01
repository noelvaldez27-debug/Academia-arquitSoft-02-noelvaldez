-- Extiende el banco a una sede sin inferir la procedencia de registros previos.
ALTER TABLE preguntas_banco
  ADD COLUMN sede_id integer REFERENCES sedes(id) ON DELETE RESTRICT,
  ADD COLUMN version_actual integer NOT NULL DEFAULT 1 CHECK (version_actual > 0),
  ADD CONSTRAINT preguntas_banco_id_sede_unique UNIQUE (id, sede_id),
  ADD CONSTRAINT preguntas_banco_id_sede_curso_unique UNIQUE (id, sede_id, curso_id);

ALTER TABLE configuraciones_simulacro
  ADD COLUMN sede_id integer REFERENCES sedes(id) ON DELETE RESTRICT,
  ADD CONSTRAINT configuraciones_simulacro_id_sede_unique UNIQUE (id, sede_id);

CREATE TABLE versiones_pregunta_banco (
  pregunta_id text NOT NULL REFERENCES preguntas_banco(id) ON DELETE RESTRICT,
  numero_version integer NOT NULL CHECK (numero_version > 0),
  sede_id integer REFERENCES sedes(id) ON DELETE RESTRICT,
  contenido jsonb NOT NULL,
  propuesta_id text REFERENCES propuestas_banco(id) ON DELETE RESTRICT,
  autor_docente_id text,
  estado text NOT NULL CHECK (estado IN (
    'LEGADO_NO_CLASIFICADO', 'PENDIENTE_VALIDACION', 'VALIDADA', 'RECHAZADA'
  )),
  creada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  validada_por text,
  validada_en timestamptz,
  PRIMARY KEY (pregunta_id, numero_version),
  FOREIGN KEY (pregunta_id, sede_id)
    REFERENCES preguntas_banco(id, sede_id) ON DELETE RESTRICT,
  CHECK (
    (estado = 'LEGADO_NO_CLASIFICADO' AND sede_id IS NULL AND validada_por IS NULL AND validada_en IS NULL)
    OR estado <> 'LEGADO_NO_CLASIFICADO'
  ),
  CHECK ((validada_por IS NULL) = (validada_en IS NULL))
);
CREATE INDEX versiones_pregunta_banco_sede ON versiones_pregunta_banco(sede_id, pregunta_id, numero_version DESC);

-- Copia la versión actual, pero mantiene los registros históricos sin sede ni clasificación inferida.
INSERT INTO versiones_pregunta_banco (
  pregunta_id, numero_version, sede_id, contenido, propuesta_id, estado
)
SELECT id, version_actual, sede_id, contenido, propuesta_id, 'LEGADO_NO_CLASIFICADO'
FROM preguntas_banco;

CREATE TABLE entregas_preguntas (
  id text PRIMARY KEY,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  curso_id text NOT NULL REFERENCES cursos_banco(id) ON DELETE RESTRICT,
  simulacro_id text NOT NULL,
  docente_id text NOT NULL,
  archivo text NOT NULL CHECK (btrim(archivo) <> ''),
  mime text NOT NULL CHECK (mime IN (
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/pdf'
  )),
  clave_idempotencia text NOT NULL CHECK (btrim(clave_idempotencia) <> ''),
  estado text NOT NULL CHECK (estado IN (
    'RECIBIDA', 'EN_PROCESO', 'PENDIENTE_REVISION', 'VALIDADA', 'ERROR'
  )),
  motivo_error text,
  creada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (sede_id, clave_idempotencia),
  UNIQUE (id, sede_id, curso_id),
  FOREIGN KEY (simulacro_id, sede_id)
    REFERENCES configuraciones_simulacro(id, sede_id) ON DELETE RESTRICT
);
CREATE INDEX entregas_preguntas_seguimiento ON entregas_preguntas(sede_id, simulacro_id, curso_id, creada_en DESC);

CREATE TABLE propuestas_entrega_preguntas (
  id text PRIMARY KEY,
  entrega_id text NOT NULL REFERENCES entregas_preguntas(id) ON DELETE RESTRICT,
  contenido jsonb NOT NULL,
  estado text NOT NULL CHECK (estado IN (
    'PENDIENTE_VALIDACION', 'VALIDADA', 'RECHAZADA'
  )),
  creada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (id, entrega_id)
);
CREATE INDEX propuestas_entrega_preguntas_entrega ON propuestas_entrega_preguntas(entrega_id, creada_en);

CREATE TABLE cantidades_curso_simulacro (
  simulacro_id text NOT NULL REFERENCES configuraciones_simulacro(id) ON DELETE RESTRICT,
  curso_id text NOT NULL REFERENCES cursos_banco(id) ON DELETE RESTRICT,
  cantidad integer NOT NULL CHECK (cantidad > 0),
  PRIMARY KEY (simulacro_id, curso_id)
);

CREATE TABLE seleccion_preguntas_simulacro (
  simulacro_id text NOT NULL,
  sede_id integer NOT NULL,
  curso_id text NOT NULL,
  pregunta_id text NOT NULL,
  numero_version integer NOT NULL CHECK (numero_version > 0),
  orden integer NOT NULL CHECK (orden > 0),
  PRIMARY KEY (simulacro_id, pregunta_id),
  UNIQUE (simulacro_id, curso_id, orden),
  FOREIGN KEY (simulacro_id, sede_id)
    REFERENCES configuraciones_simulacro(id, sede_id) ON DELETE RESTRICT,
  FOREIGN KEY (simulacro_id, curso_id)
    REFERENCES cantidades_curso_simulacro(simulacro_id, curso_id) ON DELETE RESTRICT,
  FOREIGN KEY (pregunta_id, sede_id, curso_id)
    REFERENCES preguntas_banco(id, sede_id, curso_id) ON DELETE RESTRICT,
  FOREIGN KEY (pregunta_id, numero_version)
    REFERENCES versiones_pregunta_banco(pregunta_id, numero_version) ON DELETE RESTRICT
);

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
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en THEN
    RAISE EXCEPTION 'El contenido de una versión de pregunta es inmutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER versiones_pregunta_banco_inmutables
  BEFORE UPDATE OR DELETE ON versiones_pregunta_banco
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_contenido_version_pregunta();

CREATE OR REPLACE FUNCTION impedir_cambio_seleccion_publicada()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  simulacro text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    simulacro := OLD.simulacro_id;
  ELSE
    simulacro := NEW.simulacro_id;
  END IF;
  IF EXISTS (SELECT 1 FROM versiones_simulacro WHERE id = simulacro) THEN
    RAISE EXCEPTION 'La selección del simulacro publicado está congelada';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER seleccion_simulacro_inmutable_publicada
  BEFORE INSERT OR UPDATE OR DELETE ON seleccion_preguntas_simulacro
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_seleccion_publicada();

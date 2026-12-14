CREATE TABLE planificacion_semanal (
  id uuid PRIMARY KEY,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  ciclo_id uuid NOT NULL REFERENCES ciclos_academicos(id) ON DELETE RESTRICT,
  semana smallint NOT NULL CHECK (semana BETWEEN 1 AND 60),
  fecha_limite timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  actualizado_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sede_id, ciclo_id, semana)
);

CREATE TABLE temas_planificados (
  id uuid PRIMARY KEY,
  planificacion_id uuid NOT NULL REFERENCES planificacion_semanal(id) ON DELETE RESTRICT,
  tema_logico_id uuid NOT NULL,
  version smallint NOT NULL CHECK (version > 0),
  curso_id text NOT NULL REFERENCES cursos_banco(id) ON DELETE RESTRICT,
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 240),
  vigente boolean NOT NULL DEFAULT true,
  modificado_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tema_logico_id, version)
);
CREATE UNIQUE INDEX temas_planificados_una_version_actual
  ON temas_planificados (planificacion_id, curso_id, tema_logico_id) WHERE vigente;
CREATE UNIQUE INDEX temas_planificados_nombre_actual
  ON temas_planificados (planificacion_id, curso_id, lower(btrim(regexp_replace(nombre, '[[:space:]]+', ' ', 'g')))) WHERE vigente;
CREATE INDEX temas_planificados_semana_curso
  ON temas_planificados (planificacion_id, curso_id) WHERE vigente;

CREATE TABLE previews_planificacion_excel (
  id uuid PRIMARY KEY,
  creado_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  ciclo_id uuid NOT NULL REFERENCES ciclos_academicos(id) ON DELETE RESTRICT,
  datos jsonb NOT NULL,
  huella_version text NOT NULL,
  expira_en timestamptz NOT NULL,
  confirmado_en timestamptz,
  resultado jsonb,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX previews_planificacion_expiracion ON previews_planificacion_excel(expira_en);

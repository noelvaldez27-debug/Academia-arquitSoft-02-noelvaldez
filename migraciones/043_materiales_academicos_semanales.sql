CREATE TABLE materiales_academicos_semanales (
  id uuid PRIMARY KEY,
  material_logico_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  version_anterior_id uuid REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  docente_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  tipo_asignacion text NOT NULL CHECK (tipo_asignacion IN ('TITULAR_TEORIA','SEMINARIO_REFUERZO')),
  curso_id text NOT NULL REFERENCES cursos_banco(id) ON DELETE RESTRICT,
  ciclo_id uuid NOT NULL REFERENCES ciclos_academicos(id) ON DELETE RESTRICT,
  semana smallint NOT NULL CHECK (semana BETWEEN 1 AND 60),
  tema_id uuid NOT NULL REFERENCES temas_planificados(id) ON DELETE RESTRICT,
  nombre_archivo text NOT NULL CHECK (length(btrim(nombre_archivo)) BETWEEN 1 AND 200),
  mime text NOT NULL CHECK (mime IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png')),
  archivo_ruta varchar(512) NOT NULL UNIQUE,
  sha256 char(64) NOT NULL,
  bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 20971520),
  estado text NOT NULL CHECK (estado IN ('PUBLICADO','REEMPLAZADO','OCULTO','RETIRADO')),
  tardio boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE(material_logico_id,version)
);
CREATE INDEX materiales_semanales_busqueda ON materiales_academicos_semanales(sede_id,ciclo_id,semana,curso_id,estado,creado_en DESC);
CREATE INDEX materiales_semanales_docente ON materiales_academicos_semanales(docente_id,sede_id,creado_en DESC);
CREATE UNIQUE INDEX materiales_semanales_sin_duplicado_activo
  ON materiales_academicos_semanales(docente_id,sede_id,sha256)
  WHERE estado IN ('PUBLICADO','OCULTO');

CREATE TABLE auditoria_materiales_academicos (
  id bigserial PRIMARY KEY,
  material_id uuid NOT NULL REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  actor_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  operacion text NOT NULL CHECK (operacion IN ('PUBLICADO','REEMPLAZADO','OCULTO','RETIRADO')),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auditoria_materiales_academicos_material ON auditoria_materiales_academicos(material_id,creado_en);

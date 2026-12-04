CREATE TABLE entregas_administrativas_pdf (
  id uuid PRIMARY KEY,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  -- configuraciones_simulacro.id es text en el esquema vigente (migración 005).
  simulacro_id text NOT NULL REFERENCES configuraciones_simulacro(id) ON DELETE RESTRICT,
  administrador_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  archivo varchar(512) NOT NULL,
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  clave_idempotencia varchar(100) NOT NULL,
  estado varchar(24) NOT NULL DEFAULT 'RECIBIDA'
    CHECK (estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_REVISION','ERROR')),
  motivo_error text,
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entrega_admin_clave_sede UNIQUE (sede_id, clave_idempotencia)
);

CREATE INDEX entregas_admin_pdf_sede_estado ON entregas_administrativas_pdf (sede_id, estado, creada_en DESC);

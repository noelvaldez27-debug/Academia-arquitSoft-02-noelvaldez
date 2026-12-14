-- Etapa 4: extracción asíncrona por versión de material. Aditiva respecto de 043/044.
ALTER TABLE materiales_academicos_semanales
  ADD COLUMN estado_extraccion text NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado_extraccion IN ('PENDIENTE','PROCESANDO','PROCESADO','CON_OBSERVACIONES','ERROR')),
  ADD COLUMN motivo_extraccion text,
  ADD COLUMN intentos_extraccion integer NOT NULL DEFAULT 0 CHECK (intentos_extraccion >= 0),
  ADD COLUMN extraccion_actualizada_en timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN token_extraccion uuid,
  ADD COLUMN extraccion_bloqueada_hasta timestamptz,
  ADD CONSTRAINT materiales_extraccion_lease_estado_ck CHECK (
    (estado_extraccion = 'PROCESANDO') = (token_extraccion IS NOT NULL AND extraccion_bloqueada_hasta IS NOT NULL)
  );

CREATE TABLE envios_extraccion_materiales (
  material_id uuid PRIMARY KEY REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  publicado boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now(),
  publicado_en timestamptz
);
CREATE INDEX envios_extraccion_materiales_pendientes
  ON envios_extraccion_materiales(creado_en, material_id) WHERE NOT publicado;

-- Backfill recuperable para materiales que ya estaban publicados antes de esta etapa.
INSERT INTO envios_extraccion_materiales(material_id)
  SELECT id FROM materiales_academicos_semanales WHERE estado='PUBLICADO'
  ON CONFLICT(material_id) DO NOTHING;

CREATE TABLE candidatas_extraccion_materiales (
  id text PRIMARY KEY,
  material_id uuid NOT NULL REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  numero integer NOT NULL CHECK (numero > 0),
  pagina integer CHECK (pagina IS NULL OR pagina > 0),
  estado text NOT NULL CHECK (estado IN ('COMPLETA','INCOMPLETA','AMBIGUA','SIN_CLAVE')),
  contenido jsonb NOT NULL CHECK (jsonb_typeof(contenido) = 'object'),
  clave_detectada char(1) CHECK (clave_detectada IS NULL OR clave_detectada IN ('A','B','C','D','E')),
  clave_explicita boolean NOT NULL DEFAULT false,
  observaciones text[] NOT NULL DEFAULT '{}',
  creada_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE(material_id, numero)
);
CREATE INDEX candidatas_extraccion_materiales_fuente
  ON candidatas_extraccion_materiales(material_id, numero);

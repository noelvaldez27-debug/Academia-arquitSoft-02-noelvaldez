-- Propuestas derivadas de PDF quedan por sede y sin clave hasta revisión administrativa.
CREATE TABLE propuestas_entregas_administrativas_pdf (
  id text PRIMARY KEY,
  entrega_id uuid NOT NULL REFERENCES entregas_administrativas_pdf(id) ON DELETE RESTRICT,
  numero integer NOT NULL CHECK (numero > 0),
  curso_id text REFERENCES catalogo_oficial_cursos_banco(curso_id) ON DELETE RESTRICT,
  pagina_inicio integer CHECK (pagina_inicio IS NULL OR pagina_inicio > 0),
  contenido jsonb NOT NULL CHECK (jsonb_typeof(contenido) = 'object'),
  estado text NOT NULL DEFAULT 'PENDIENTE_VALIDACION'
    CHECK (estado IN ('PENDIENTE_VALIDACION','VALIDADA','RECHAZADA')),
  clave_correcta char(1) CHECK (clave_correcta IS NULL OR clave_correcta IN ('A','B','C','D','E')),
  pregunta_id text REFERENCES preguntas_banco(id) ON DELETE RESTRICT,
  creada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  validada_por text,
  validada_en timestamptz,
  UNIQUE (entrega_id, numero),
  CHECK ((estado = 'VALIDADA') = (clave_correcta IS NOT NULL AND pregunta_id IS NOT NULL AND validada_por IS NOT NULL AND validada_en IS NOT NULL))
);
CREATE INDEX propuestas_entregas_admin_entrega ON propuestas_entregas_administrativas_pdf(entrega_id, numero);

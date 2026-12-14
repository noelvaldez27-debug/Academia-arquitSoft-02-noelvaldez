-- Banco 51: conserva solicitudes anteriores como selección determinista.
ALTER TABLE solicitudes_seleccion_simulacro
  ADD COLUMN modo text NOT NULL DEFAULT 'DETERMINISTA'
    CHECK (modo IN ('IA', 'DETERMINISTA')),
  ADD COLUMN proveedor text NOT NULL DEFAULT 'REGLAS'
    CHECK (proveedor IN ('SIMULADO', 'REGLAS'));

-- Checkpoint por curso: permite reanudar trabajos y acotar reintentos sin guardar
-- contenido académico del proveedor. Los IDs son solo metadatos de resultado.
CREATE TABLE resultados_seleccion_simulacro_curso (
  solicitud_id uuid NOT NULL REFERENCES solicitudes_seleccion_simulacro(id) ON DELETE RESTRICT,
  curso_id text NOT NULL REFERENCES catalogo_oficial_cursos_banco(curso_id) ON DELETE RESTRICT,
  estado text NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado IN ('PENDIENTE', 'PROCESANDO', 'COMPLETADA', 'SIN_CANDIDATAS', 'ERROR')),
  intentos smallint NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 3),
  cantidad_candidatas integer NOT NULL DEFAULT 0 CHECK (cantidad_candidatas >= 0),
  cantidad_seleccionada integer NOT NULL DEFAULT 0 CHECK (cantidad_seleccionada >= 0),
  codigo_error text,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (solicitud_id, curso_id)
);

CREATE INDEX resultados_seleccion_simulacro_curso_estado
  ON resultados_seleccion_simulacro_curso(solicitud_id, estado);

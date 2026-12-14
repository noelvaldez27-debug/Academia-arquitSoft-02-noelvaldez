-- Banco 52: estado/reintentos de Actualidad separados de los 17 cursos oficiales.
-- No se agrega Actualidad al catálogo ni se modifican preguntas o snapshots.
CREATE TABLE resultados_seleccion_simulacro_actualidad (
  solicitud_id uuid PRIMARY KEY
    REFERENCES solicitudes_seleccion_simulacro(id) ON DELETE RESTRICT,
  estado text NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado IN ('PENDIENTE','PROCESANDO','COMPLETADA','SIN_CANDIDATAS','ERROR')),
  intentos smallint NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 3),
  cantidad_candidatas integer NOT NULL DEFAULT 0 CHECK (cantidad_candidatas >= 0),
  cantidad_seleccionada integer NOT NULL DEFAULT 0 CHECK (cantidad_seleccionada BETWEEN 0 AND 5),
  codigo_error text,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- Compatibilidad para solicitudes anteriores a Banco 52.
INSERT INTO resultados_seleccion_simulacro_actualidad(solicitud_id,estado,cantidad_seleccionada)
SELECT s.id,CASE WHEN COALESCE(a.cantidad,0)=5 THEN 'COMPLETADA' ELSE 'PENDIENTE' END,COALESCE(a.cantidad,0)
FROM solicitudes_seleccion_simulacro s
LEFT JOIN LATERAL (
  SELECT count(*)::integer AS cantidad FROM seleccion_preguntas_actualidad_simulacro a
  WHERE a.simulacro_id=s.simulacro_id AND a.sede_id=s.sede_id
) a ON true
WHERE NOT EXISTS (
  SELECT 1 FROM resultados_seleccion_simulacro_actualidad r WHERE r.solicitud_id=s.id
);

CREATE TABLE IF NOT EXISTS cargas_docentes_excel (
  id uuid PRIMARY KEY,
  administrador_id integer NOT NULL REFERENCES usuarios(id),
  sede_alcance_id integer REFERENCES sedes(id),
  estado varchar(16) NOT NULL CHECK (estado IN ('PREPARADA', 'PENDIENTE', 'PROCESANDO', 'COMPLETADA', 'FALLIDA')),
  total_filas integer NOT NULL CHECK (total_filas >= 0),
  expira_en timestamptz NOT NULL,
  confirmado_en timestamptz,
  lease_hasta timestamptz,
  creado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS filas_carga_docentes_excel (
  carga_id uuid NOT NULL REFERENCES cargas_docentes_excel(id) ON DELETE CASCADE,
  numero_fila integer NOT NULL CHECK (numero_fila > 0),
  nombre varchar(255),
  dni varchar(8),
  curso_id varchar(100),
  curso_nombre varchar(120),
  tipo_asignacion varchar(30),
  sede_id integer REFERENCES sedes(id),
  sede_nombre varchar(120),
  categoria_previa varchar(30) NOT NULL CHECK (categoria_previa IN ('NUEVO', 'VINCULACION', 'EXISTENTE_SIN_CAMBIOS', 'CONFLICTO', 'ERROR')),
  estado varchar(20) NOT NULL CHECK (estado IN ('PREPARADA', 'PENDIENTE', 'PROCESADA', 'CONFLICTO', 'ERROR')),
  resultado varchar(30),
  detalle varchar(500),
  PRIMARY KEY (carga_id, numero_fila)
);

CREATE INDEX IF NOT EXISTS idx_cargas_docentes_excel_actor ON cargas_docentes_excel (administrador_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_cargas_docentes_excel_sede ON cargas_docentes_excel (sede_alcance_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_filas_carga_docentes_excel_pendientes ON filas_carga_docentes_excel (carga_id, numero_fila) WHERE estado = 'PENDIENTE';

CREATE TABLE IF NOT EXISTS envios_cargas_docentes_excel (
  carga_id uuid PRIMARY KEY REFERENCES cargas_docentes_excel(id) ON DELETE CASCADE,
  publicado boolean NOT NULL DEFAULT false
);

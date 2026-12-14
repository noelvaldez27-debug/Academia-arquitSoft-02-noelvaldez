-- Banco 50: conserva procedencia e idempotencia de la promoción humana de candidatas.
-- Aditiva; no clasifica ni modifica preguntas, materiales o snapshots históricos.
CREATE TABLE incorporaciones_candidatas_materiales (
  candidata_id text PRIMARY KEY,
  material_id uuid NOT NULL,
  pregunta_id text NOT NULL UNIQUE,
  numero_version integer NOT NULL CHECK (numero_version > 0),
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  ciclo_id uuid NOT NULL REFERENCES ciclos_academicos(id) ON DELETE RESTRICT,
  semana smallint NOT NULL CHECK (semana BETWEEN 1 AND 60),
  curso_id text NOT NULL REFERENCES cursos_banco(id) ON DELETE RESTRICT,
  tema_id uuid NOT NULL REFERENCES temas_planificados(id) ON DELETE RESTRICT,
  pagina integer CHECK (pagina IS NULL OR pagina > 0),
  clave_confirmada char(1) NOT NULL CHECK (clave_confirmada IN ('A','B','C','D','E')),
  promovida_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  promovida_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- candidata_id conserva el ID de origen como evidencia inmutable. No hay FK a la
  -- fila viva: un reprocesamiento válido reemplaza la lista actual de candidatas.
  FOREIGN KEY (pregunta_id, numero_version)
    REFERENCES versiones_pregunta_banco(pregunta_id, numero_version) ON DELETE RESTRICT,
  FOREIGN KEY (material_id, pregunta_id, numero_version)
    REFERENCES fuentes_versiones_pregunta_material(material_id, pregunta_id, numero_version) ON DELETE RESTRICT
);

CREATE INDEX incorporaciones_candidatas_sede_ciclo
  ON incorporaciones_candidatas_materiales(sede_id, ciclo_id, semana, curso_id);

CREATE OR REPLACE FUNCTION impedir_modificacion_auditoria_incorporacion_candidata()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La auditoría de incorporación de candidatas es inmutable';
END;
$$;

CREATE TRIGGER incorporaciones_candidatas_auditoria_inmutable
  BEFORE UPDATE OR DELETE ON incorporaciones_candidatas_materiales
  FOR EACH ROW EXECUTE FUNCTION impedir_modificacion_auditoria_incorporacion_candidata();

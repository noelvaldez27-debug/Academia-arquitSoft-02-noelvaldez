-- Ámbito semanal explícito solo para borradores nuevos; los simulacros históricos
-- permanecen sin ciclo/semana y no se clasifican por inferencia.
ALTER TABLE configuraciones_simulacro
  ADD COLUMN ciclo_id uuid REFERENCES ciclos_academicos(id) ON DELETE RESTRICT,
  ADD COLUMN semana smallint,
  ADD CONSTRAINT configuracion_simulacro_ciclo_semana_coherentes CHECK (
    (ciclo_id IS NULL AND semana IS NULL) OR
    (ciclo_id IS NOT NULL AND semana BETWEEN 1 AND 60)
  );
CREATE INDEX configuraciones_simulacro_ciclo_semana
  ON configuraciones_simulacro(sede_id,ciclo_id,semana) WHERE ciclo_id IS NOT NULL;

CREATE TABLE solicitudes_seleccion_simulacro (
  id uuid PRIMARY KEY,
  simulacro_id text NOT NULL,
  sede_id integer NOT NULL,
  clave_idempotencia text NOT NULL CHECK (btrim(clave_idempotencia) <> ''),
  estado text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','PROCESANDO','COMPLETADA','ERROR')),
  diagnostico jsonb,
  motivo_error text,
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE(simulacro_id,clave_idempotencia),
  UNIQUE(id,simulacro_id,sede_id),
  FOREIGN KEY(simulacro_id,sede_id)
    REFERENCES configuraciones_simulacro(id,sede_id) ON DELETE RESTRICT
);
CREATE INDEX solicitudes_seleccion_simulacro_estado
  ON solicitudes_seleccion_simulacro(estado,creada_en);

CREATE TABLE envios_seleccion_simulacro (
  solicitud_id uuid PRIMARY KEY REFERENCES solicitudes_seleccion_simulacro(id) ON DELETE RESTRICT,
  publicado boolean NOT NULL DEFAULT false,
  intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION impedir_cambio_ambito_simulacro_publicado()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.ciclo_id IS DISTINCT FROM OLD.ciclo_id OR NEW.semana IS DISTINCT FROM OLD.semana)
     AND EXISTS (SELECT 1 FROM versiones_simulacro WHERE id = OLD.id) THEN
    RAISE EXCEPTION 'El ámbito académico del simulacro publicado está congelado';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER configuracion_simulacro_ambito_inmutable
  BEFORE UPDATE OF ciclo_id, semana ON configuraciones_simulacro
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_ambito_simulacro_publicado();

-- El snapshot publicado (preguntas, claves, contenido y orden) es inmutable.
CREATE OR REPLACE FUNCTION impedir_mutacion_version_simulacro()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La versión publicada del simulacro es inmutable';
  RETURN OLD;
END;
$$;
CREATE TRIGGER versiones_simulacro_inmutables
  BEFORE UPDATE OR DELETE ON versiones_simulacro
  FOR EACH ROW EXECUTE FUNCTION impedir_mutacion_version_simulacro();

-- La procedencia se registra explícitamente; compartir tema no implica compartir fuente.
ALTER TABLE seleccion_preguntas_simulacro
  ADD COLUMN requiere_revision_fuente boolean NOT NULL DEFAULT false;

CREATE TABLE fuentes_versiones_pregunta_material (
  material_id uuid NOT NULL REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  pregunta_id text NOT NULL,
  numero_version integer NOT NULL,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  vinculada_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  vinculada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(material_id,pregunta_id,numero_version),
  FOREIGN KEY(pregunta_id,numero_version) REFERENCES versiones_pregunta_banco(pregunta_id,numero_version) ON DELETE RESTRICT
);
CREATE INDEX fuentes_versiones_pregunta_material_version
  ON fuentes_versiones_pregunta_material(pregunta_id,numero_version,material_id);

CREATE TABLE auditoria_revision_fuente_simulacro (
  id bigserial PRIMARY KEY,
  material_id uuid NOT NULL REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  simulacro_id text NOT NULL,
  pregunta_id text NOT NULL,
  numero_version integer NOT NULL,
  invalidada_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE(material_id,simulacro_id,pregunta_id,numero_version),
  FOREIGN KEY(pregunta_id,numero_version) REFERENCES versiones_pregunta_banco(pregunta_id,numero_version) ON DELETE RESTRICT
);

CREATE OR REPLACE FUNCTION validar_fuente_version_pregunta_material()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  m record;
  v record;
BEGIN
  SELECT sede_id,curso_id,tema_id,estado INTO m
    FROM materiales_academicos_semanales WHERE id=NEW.material_id FOR SHARE;
  SELECT pv.sede_id,p.curso_id,pv.estado,pv.contenido->>'temaId' AS tema_id INTO v
    FROM versiones_pregunta_banco pv JOIN preguntas_banco p ON p.id=pv.pregunta_id
    WHERE pv.pregunta_id=NEW.pregunta_id AND pv.numero_version=NEW.numero_version FOR SHARE OF pv,p;
  IF m IS NULL OR v IS NULL OR m.estado <> 'PUBLICADO' OR v.estado <> 'VALIDADA'
     OR m.sede_id <> NEW.sede_id OR v.sede_id <> NEW.sede_id
     OR m.curso_id <> v.curso_id OR m.tema_id::text IS DISTINCT FROM v.tema_id THEN
    RAISE EXCEPTION 'La fuente y la versión validada deben compartir sede, curso y tema vigentes';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fuente_version_pregunta_material_valida
  BEFORE INSERT OR UPDATE ON fuentes_versiones_pregunta_material
  FOR EACH ROW EXECUTE FUNCTION validar_fuente_version_pregunta_material();

-- La invalidación queda limitada a selecciones en borradores editables.
-- El snapshot y la selección publicada siguen protegidos por sus triggers históricos.
CREATE OR REPLACE FUNCTION invalidar_revision_borradores_por_retiro_fuente()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado='RETIRADO' AND OLD.estado IS DISTINCT FROM 'RETIRADO' THEN
    WITH afectadas AS (
      SELECT s.simulacro_id,s.pregunta_id,s.numero_version
      FROM fuentes_versiones_pregunta_material f
      JOIN seleccion_preguntas_simulacro s
        ON s.pregunta_id=f.pregunta_id AND s.numero_version=f.numero_version AND s.sede_id=f.sede_id
      WHERE f.material_id=NEW.id AND NOT s.requiere_revision_fuente
        AND NOT EXISTS(SELECT 1 FROM versiones_simulacro vs WHERE vs.id=s.simulacro_id)
      FOR UPDATE OF s
    ), marcadas AS (
      UPDATE seleccion_preguntas_simulacro s SET requiere_revision_fuente=true
      FROM afectadas a WHERE s.simulacro_id=a.simulacro_id AND s.pregunta_id=a.pregunta_id
      RETURNING s.simulacro_id,s.pregunta_id,s.numero_version
    )
    INSERT INTO auditoria_revision_fuente_simulacro(material_id,simulacro_id,pregunta_id,numero_version)
      SELECT NEW.id,simulacro_id,pregunta_id,numero_version FROM marcadas
      ON CONFLICT(material_id,simulacro_id,pregunta_id,numero_version) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER material_retirado_invalida_revision_borrador
  AFTER UPDATE OF estado ON materiales_academicos_semanales
  FOR EACH ROW EXECUTE FUNCTION invalidar_revision_borradores_por_retiro_fuente();

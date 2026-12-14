-- Banco 54/55: marca explícita y aislamiento de materiales y preguntas demo.
-- Todas las filas existentes reciben FALSE por DEFAULT; no se reescribe contenido histórico.
ALTER TABLE materiales_academicos_semanales
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false,
  ADD COLUMN origen_carga text NOT NULL DEFAULT 'DOCENTE'
    CHECK (origen_carga IN ('DOCENTE','ADMIN_DEMOSTRACION')),
  ADD COLUMN registrado_por integer REFERENCES usuarios(id) ON DELETE RESTRICT;

ALTER TABLE materiales_academicos_semanales ALTER COLUMN docente_id DROP NOT NULL;
ALTER TABLE materiales_academicos_semanales
  DROP CONSTRAINT materiales_academicos_semanales_tipo_asignacion_check,
  ADD CONSTRAINT materiales_academicos_semanales_tipo_asignacion_check
    CHECK (tipo_asignacion IN ('TITULAR_TEORIA','SEMINARIO_REFUERZO','ADMIN_DEMOSTRACION')),
  ADD CONSTRAINT materiales_academicos_origen_actor_ck CHECK (
    (origen_carga='DOCENTE' AND docente_id IS NOT NULL AND tipo_asignacion IN ('TITULAR_TEORIA','SEMINARIO_REFUERZO'))
    OR (origen_carga='ADMIN_DEMOSTRACION' AND docente_id IS NULL AND registrado_por IS NOT NULL
      AND tipo_asignacion='ADMIN_DEMOSTRACION' AND es_demostracion)
  );

-- Actor y origen no se pueden reescribir después de registrar un material:
-- evita que una carga demostrativa se presente luego como entrega docente.
CREATE OR REPLACE FUNCTION proteger_procedencia_material_demo()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.es_demostracion IS DISTINCT FROM OLD.es_demostracion
     OR NEW.origen_carga IS DISTINCT FROM OLD.origen_carga
     OR NEW.registrado_por IS DISTINCT FROM OLD.registrado_por
     OR NEW.docente_id IS DISTINCT FROM OLD.docente_id THEN
    RAISE EXCEPTION 'La procedencia y clasificación del material son inmutables';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER materiales_procedencia_demo_inmutable
  BEFORE UPDATE ON materiales_academicos_semanales
  FOR EACH ROW EXECUTE FUNCTION proteger_procedencia_material_demo();

-- Los históricos conservan NULL en registrado_por; no se reescriben. Las cargas
-- nuevas exigen el actor en el CHECK de origen_carga.

ALTER TABLE auditoria_materiales_academicos DROP CONSTRAINT auditoria_materiales_academicos_operacion_check;
ALTER TABLE auditoria_materiales_academicos ADD CONSTRAINT auditoria_materiales_academicos_operacion_check
  CHECK (operacion IN ('PUBLICADO','REEMPLAZADO','OCULTO','RETIRADO','DEMO_CARGADO'));

CREATE UNIQUE INDEX materiales_demo_sin_duplicado_activo
  ON materiales_academicos_semanales(sede_id,sha256)
  WHERE es_demostracion AND estado IN ('PUBLICADO','OCULTO');

ALTER TABLE candidatas_extraccion_materiales
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;
ALTER TABLE preguntas_banco
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;
ALTER TABLE versiones_pregunta_banco
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;
ALTER TABLE fuentes_versiones_pregunta_material
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;
ALTER TABLE preguntas_actualidad_banco
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;

CREATE INDEX preguntas_banco_seleccion_demo
  ON preguntas_banco(sede_id,curso_id,es_demostracion,habilitada);
CREATE INDEX actualidad_banco_seleccion_demo
  ON preguntas_actualidad_banco(sede_id,es_demostracion,estado,publicada_en);

CREATE OR REPLACE FUNCTION validar_clasificacion_demo_material()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE demo_fuente boolean;
BEGIN
  SELECT es_demostracion INTO demo_fuente FROM materiales_academicos_semanales WHERE id=NEW.material_id;
  IF demo_fuente IS NULL THEN
    RAISE EXCEPTION 'La candidata debe heredar la clasificación de su material';
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.es_demostracion := demo_fuente;
  ELSIF NEW.es_demostracion IS DISTINCT FROM OLD.es_demostracion THEN
    RAISE EXCEPTION 'La clasificación de una candidata es inmutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER candidatas_demo_coherente
  BEFORE INSERT OR UPDATE ON candidatas_extraccion_materiales
  FOR EACH ROW EXECUTE FUNCTION validar_clasificacion_demo_material();

CREATE OR REPLACE FUNCTION validar_clasificacion_demo_pregunta()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE demo_pregunta boolean;
BEGIN
  SELECT es_demostracion INTO demo_pregunta FROM preguntas_banco WHERE id=NEW.pregunta_id;
  IF demo_pregunta IS NULL OR NEW.es_demostracion IS DISTINCT FROM demo_pregunta THEN
    RAISE EXCEPTION 'La versión debe heredar la clasificación de su pregunta';
  END IF;
  IF TG_OP='UPDATE' AND NEW.es_demostracion IS DISTINCT FROM OLD.es_demostracion THEN
    RAISE EXCEPTION 'La clasificación de una versión es inmutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER versiones_pregunta_demo_coherente
  BEFORE INSERT OR UPDATE ON versiones_pregunta_banco
  FOR EACH ROW EXECUTE FUNCTION validar_clasificacion_demo_pregunta();

CREATE OR REPLACE FUNCTION validar_fuente_demo()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE demo_material boolean; demo_pregunta boolean;
BEGIN
  SELECT es_demostracion INTO demo_material FROM materiales_academicos_semanales WHERE id=NEW.material_id;
  SELECT es_demostracion INTO demo_pregunta FROM preguntas_banco WHERE id=NEW.pregunta_id;
  IF demo_material IS NULL OR demo_pregunta IS NULL OR demo_material IS DISTINCT FROM demo_pregunta THEN
    RAISE EXCEPTION 'La fuente y la pregunta deben compartir clasificación de demostración';
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.es_demostracion := demo_material;
  ELSIF NEW.es_demostracion IS DISTINCT FROM OLD.es_demostracion THEN
    RAISE EXCEPTION 'La clasificación de la fuente es inmutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fuente_version_demo_coherente
  BEFORE INSERT OR UPDATE ON fuentes_versiones_pregunta_material
  FOR EACH ROW EXECUTE FUNCTION validar_fuente_demo();

CREATE OR REPLACE FUNCTION proteger_clasificacion_pregunta_demo()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.es_demostracion IS DISTINCT FROM OLD.es_demostracion THEN
    RAISE EXCEPTION 'La clasificación demo de una pregunta es inmutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER preguntas_banco_demo_inmutable
  BEFORE UPDATE ON preguntas_banco FOR EACH ROW EXECUTE FUNCTION proteger_clasificacion_pregunta_demo();

CREATE OR REPLACE FUNCTION proteger_clasificacion_actualidad_demo()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.es_demostracion IS DISTINCT FROM OLD.es_demostracion THEN
    RAISE EXCEPTION 'La clasificación demo de Actualidad es inmutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER actualidad_demo_inmutable
  BEFORE UPDATE ON preguntas_actualidad_banco FOR EACH ROW EXECUTE FUNCTION proteger_clasificacion_actualidad_demo();

-- Defensa de último nivel: ordinarios no pueden enlazar preguntas demo, aunque un
-- endpoint selector olvide aplicar el filtro. Un simulacro demo puede reutilizar preguntas ordinarias.
CREATE OR REPLACE FUNCTION impedir_pregunta_demo_en_simulacro_ordinario()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE es_demo_simulacro boolean; es_demo_pregunta boolean;
BEGIN
  SELECT es_demostracion INTO es_demo_simulacro FROM configuraciones_simulacro WHERE id=NEW.simulacro_id;
  IF es_demo_simulacro IS NULL THEN RAISE EXCEPTION 'Simulacro no encontrado'; END IF;
  SELECT es_demostracion INTO es_demo_pregunta FROM preguntas_banco WHERE id=NEW.pregunta_id;
  IF es_demo_pregunta AND NOT es_demo_simulacro THEN
    RAISE EXCEPTION 'Un simulacro ordinario no puede seleccionar preguntas de demostración';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER seleccion_academica_demo_aislada
  BEFORE INSERT OR UPDATE ON seleccion_preguntas_simulacro
  FOR EACH ROW EXECUTE FUNCTION impedir_pregunta_demo_en_simulacro_ordinario();

CREATE OR REPLACE FUNCTION impedir_actualidad_demo_en_simulacro_ordinario()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE es_demo_simulacro boolean; es_demo_pregunta boolean;
BEGIN
  SELECT es_demostracion INTO es_demo_simulacro FROM configuraciones_simulacro WHERE id=NEW.simulacro_id;
  IF es_demo_simulacro IS NULL THEN RAISE EXCEPTION 'Simulacro no encontrado'; END IF;
  SELECT es_demostracion INTO es_demo_pregunta FROM preguntas_actualidad_banco WHERE id=NEW.pregunta_id;
  IF es_demo_pregunta AND NOT es_demo_simulacro THEN
    RAISE EXCEPTION 'Un simulacro ordinario no puede seleccionar preguntas de Actualidad de demostración';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER seleccion_actualidad_demo_aislada
  BEFORE INSERT OR UPDATE ON seleccion_preguntas_actualidad_simulacro
  FOR EACH ROW EXECUTE FUNCTION impedir_actualidad_demo_en_simulacro_ordinario();

CREATE TABLE auditoria_clasificacion_simulacro_demo (
  id bigserial PRIMARY KEY,
  simulacro_id text NOT NULL REFERENCES configuraciones_simulacro(id) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  actor_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 10 AND 500),
  creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(simulacro_id)
);

-- La etiqueta de contenido se fija solo a un borrador vacío y no se puede
-- retirar. El ciclo académico no se reclasifica como demostración.
CREATE OR REPLACE FUNCTION proteger_clasificacion_simulacro_demo()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.es_demostracion AND NOT NEW.es_demostracion THEN
    RAISE EXCEPTION 'No se puede retirar la clasificación de demostración';
  END IF;
  IF NOT OLD.es_demostracion AND NEW.es_demostracion AND (
    EXISTS (SELECT 1 FROM seleccion_preguntas_simulacro WHERE simulacro_id=OLD.id)
    OR EXISTS (SELECT 1 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=OLD.id)
    OR EXISTS (SELECT 1 FROM versiones_simulacro WHERE id=OLD.id)
    OR EXISTS (SELECT 1 FROM examenes_rendicion WHERE simulacro_id=OLD.id)
    OR EXISTS (SELECT 1 FROM resultados_examen WHERE simulacro_id=OLD.id)
    OR EXISTS (SELECT 1 FROM solicitudes_seleccion_simulacro
      WHERE simulacro_id=OLD.id AND estado IN ('PENDIENTE','PROCESANDO'))
  ) THEN
    RAISE EXCEPTION 'Solo un borrador sin selecciones ni rendiciones puede clasificarse como demostración';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER simulacro_demo_solo_borrador_vacio
  BEFORE UPDATE OF es_demostracion ON configuraciones_simulacro
  FOR EACH ROW EXECUTE FUNCTION proteger_clasificacion_simulacro_demo();

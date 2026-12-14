-- RF59 / Banco 55: origen de examen integral aislado de materiales semanales.
-- Aditiva: los registros administrativos PDF anteriores no se reclasifican.
CREATE TABLE importaciones_examen_integral_pdf (
  id uuid PRIMARY KEY,
  entrega_id uuid NOT NULL UNIQUE REFERENCES entregas_administrativas_pdf(id) ON DELETE RESTRICT,
  simulacro_id text NOT NULL REFERENCES configuraciones_simulacro(id) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  administrador_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  version_extractor text NOT NULL CHECK (length(btrim(version_extractor)) BETWEEN 1 AND 80),
  estado text NOT NULL DEFAULT 'RECIBIDA' CHECK (estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_REVISION','CONFIRMADA','ERROR')),
  huella_confirmacion char(64) CHECK (huella_confirmacion IS NULL OR huella_confirmacion ~ '^[a-f0-9]{64}$'),
  confirmada_por integer REFERENCES usuarios(id) ON DELETE RESTRICT,
  confirmada_en timestamptz,
  creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (id, simulacro_id, sede_id),
  CHECK ((estado = 'CONFIRMADA') = (huella_confirmacion IS NOT NULL AND confirmada_por IS NOT NULL AND confirmada_en IS NOT NULL))
);
CREATE INDEX importaciones_examen_sede_simulacro ON importaciones_examen_integral_pdf(sede_id, simulacro_id, creada_en DESC);

ALTER TABLE propuestas_entregas_administrativas_pdf
  ADD COLUMN categoria_rf50 text CHECK (categoria_rf50 IS NULL OR categoria_rf50 IN (
    'razonamiento-verbal','lenguaje','literatura','razonamiento-matematico','aritmetica','algebra','geometria',
    'trigonometria','fisica','quimica','biologia','anatomia','historia-universal','historia-del-peru',
    'geografia','economia','civica','actualidad')),
  ADD COLUMN orden_rf50 smallint CHECK (orden_rf50 IS NULL OR orden_rf50 BETWEEN 1 AND 100);
ALTER TABLE propuestas_entregas_administrativas_pdf
  ADD COLUMN clave_confirmacion_borrador char(1) CHECK (clave_confirmacion_borrador IS NULL OR clave_confirmacion_borrador IN ('A','B','C','D','E')),
  ADD COLUMN clave_detectada char(1) CHECK (clave_detectada IS NULL OR clave_detectada IN ('A','B','C','D','E')),
  ADD COLUMN pregunta_actualidad_id text REFERENCES preguntas_actualidad_banco(id) ON DELETE RESTRICT,
  ADD COLUMN revision_explicita_por integer REFERENCES usuarios(id) ON DELETE RESTRICT,
  ADD COLUMN revision_explicita_en timestamptz,
  ADD COLUMN advertencias_resueltas boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT propuesta_revision_explicita_coherente CHECK ((revision_explicita_por IS NULL) = (revision_explicita_en IS NULL)),
  ADD CONSTRAINT propuesta_rf50_par_coherente CHECK ((categoria_rf50 IS NULL) = (orden_rf50 IS NULL)),
  DROP CONSTRAINT propuestas_entregas_administrativas_pdf_check,
  ADD CONSTRAINT propuesta_pregunta_validada_coherente CHECK (
    (estado = 'VALIDADA') = (clave_correcta IS NOT NULL AND
      ((pregunta_id IS NOT NULL) <> (pregunta_actualidad_id IS NOT NULL)) AND validada_por IS NOT NULL AND validada_en IS NOT NULL)
  );

-- Procedencia de cada versión confirmada. No se crea vínculo docente/material semanal.
CREATE TABLE preguntas_importadas_examen_integral (
  importacion_id uuid NOT NULL REFERENCES importaciones_examen_integral_pdf(id) ON DELETE RESTRICT,
  simulacro_id text NOT NULL,
  sede_id integer NOT NULL,
  propuesta_id text NOT NULL REFERENCES propuestas_entregas_administrativas_pdf(id) ON DELETE RESTRICT,
  pregunta_id text NOT NULL,
  tipo_categoria text NOT NULL CHECK (tipo_categoria IN ('ACADEMICA','ACTUALIDAD')),
  categoria_id text NOT NULL,
  orden smallint NOT NULL CHECK (orden BETWEEN 1 AND 100),
  numero_version integer,
  confirmada_por integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  confirmada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (importacion_id, propuesta_id),
  UNIQUE (importacion_id, orden),
  UNIQUE (importacion_id, pregunta_id),
  FOREIGN KEY (importacion_id, simulacro_id, sede_id)
    REFERENCES importaciones_examen_integral_pdf(id, simulacro_id, sede_id) ON DELETE RESTRICT,
  CHECK ((tipo_categoria='ACADEMICA' AND numero_version IS NOT NULL AND categoria_id <> 'actualidad')
      OR (tipo_categoria='ACTUALIDAD' AND numero_version IS NULL AND categoria_id='actualidad'))
);
CREATE INDEX preguntas_importadas_simulacro ON preguntas_importadas_examen_integral(simulacro_id,sede_id,orden);
CREATE OR REPLACE FUNCTION validar_pregunta_importada_examen()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE esperado text;
BEGIN
  esperado := CASE
    WHEN NEW.orden BETWEEN 1 AND 6 THEN 'razonamiento-verbal'
    WHEN NEW.orden BETWEEN 7 AND 12 THEN 'lenguaje'
    WHEN NEW.orden BETWEEN 13 AND 18 THEN 'literatura'
    WHEN NEW.orden BETWEEN 19 AND 24 THEN 'razonamiento-matematico'
    WHEN NEW.orden BETWEEN 25 AND 30 THEN 'aritmetica'
    WHEN NEW.orden BETWEEN 31 AND 34 THEN 'algebra'
    WHEN NEW.orden BETWEEN 35 AND 38 THEN 'geometria'
    WHEN NEW.orden BETWEEN 39 AND 42 THEN 'trigonometria'
    WHEN NEW.orden BETWEEN 43 AND 48 THEN 'fisica'
    WHEN NEW.orden BETWEEN 49 AND 54 THEN 'quimica'
    WHEN NEW.orden BETWEEN 55 AND 60 THEN 'biologia'
    WHEN NEW.orden BETWEEN 61 AND 66 THEN 'anatomia'
    WHEN NEW.orden BETWEEN 67 AND 72 THEN 'historia-universal'
    WHEN NEW.orden BETWEEN 73 AND 78 THEN 'historia-del-peru'
    WHEN NEW.orden BETWEEN 79 AND 84 THEN 'geografia'
    WHEN NEW.orden BETWEEN 85 AND 90 THEN 'economia'
    WHEN NEW.orden BETWEEN 91 AND 95 THEN 'civica'
    ELSE 'actualidad' END;
  IF NEW.categoria_id IS DISTINCT FROM esperado OR
     NEW.tipo_categoria IS DISTINCT FROM (CASE WHEN esperado='actualidad' THEN 'ACTUALIDAD' ELSE 'ACADEMICA' END) THEN
    RAISE EXCEPTION 'La categoría/posición no respeta RF50';
  END IF;
  IF NEW.tipo_categoria='ACADEMICA' AND NOT EXISTS (
    SELECT 1 FROM versiones_pregunta_banco v JOIN preguntas_banco p ON p.id=v.pregunta_id
     WHERE v.pregunta_id=NEW.pregunta_id AND v.numero_version=NEW.numero_version AND v.sede_id=NEW.sede_id
       AND v.estado='VALIDADA' AND p.sede_id=NEW.sede_id AND p.curso_id=NEW.categoria_id AND p.habilitada
  ) THEN RAISE EXCEPTION 'La versión académica importada no coincide con la categoría y sede'; END IF;
  IF NEW.tipo_categoria='ACTUALIDAD' AND NOT EXISTS (
    SELECT 1 FROM preguntas_actualidad_banco p WHERE p.id=NEW.pregunta_id AND p.sede_id=NEW.sede_id AND p.estado='VALIDADA'
  ) THEN RAISE EXCEPTION 'La pregunta de Actualidad importada no pertenece a la sede o no está validada'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pregunta_importada_examen_validada
  BEFORE INSERT ON preguntas_importadas_examen_integral FOR EACH ROW EXECUTE FUNCTION validar_pregunta_importada_examen();
CREATE OR REPLACE FUNCTION proteger_pregunta_importada_examen()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'La procedencia confirmada de importación es inmutable'; END; $$;
CREATE TRIGGER pregunta_importada_examen_inmutable
  BEFORE UPDATE OR DELETE ON preguntas_importadas_examen_integral FOR EACH ROW EXECUTE FUNCTION proteger_pregunta_importada_examen();

CREATE OR REPLACE FUNCTION verificar_confirmacion_importacion_rf50()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total integer;
BEGIN
  IF NEW.estado='CONFIRMADA' AND OLD.estado<>'CONFIRMADA' THEN
    SELECT count(*) INTO total FROM preguntas_importadas_examen_integral WHERE importacion_id=NEW.id;
    IF total<>100 OR (SELECT count(DISTINCT orden) FROM preguntas_importadas_examen_integral WHERE importacion_id=NEW.id)<>100 THEN
      RAISE EXCEPTION 'La importación no contiene exactamente 100 posiciones RF50';
    END IF;
    IF EXISTS (
      SELECT 1 FROM (VALUES ('razonamiento-verbal',6),('lenguaje',6),('literatura',6),('razonamiento-matematico',6),
        ('aritmetica',6),('algebra',4),('geometria',4),('trigonometria',4),('fisica',6),('quimica',6),('biologia',6),
        ('anatomia',6),('historia-universal',6),('historia-del-peru',6),('geografia',6),('economia',6),('civica',5),('actualidad',5)) e(categoria,cantidad)
      LEFT JOIN (SELECT categoria_id AS categoria,count(*)::integer AS cantidad FROM preguntas_importadas_examen_integral
        WHERE importacion_id=NEW.id GROUP BY categoria_id) a USING(categoria)
      WHERE COALESCE(a.cantidad,0)<>e.cantidad
    ) THEN RAISE EXCEPTION 'La importación no cumple las cuotas RF50'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER importacion_examen_rf50_completo
  BEFORE UPDATE OF estado ON importaciones_examen_integral_pdf
  FOR EACH ROW EXECUTE FUNCTION verificar_confirmacion_importacion_rf50();

-- Actualidad de un examen histórico se apoya en el PDF original como fuente;
-- no se inventan URL o fechas de noticia. El esquema URL/fechas existente sigue igual.
ALTER TABLE preguntas_actualidad_banco
  ADD COLUMN fuente_importacion_id uuid REFERENCES importaciones_examen_integral_pdf(id) ON DELETE RESTRICT;
ALTER TABLE preguntas_actualidad_banco ALTER COLUMN fuente_url DROP NOT NULL,
  ALTER COLUMN publicada_en DROP NOT NULL, ALTER COLUMN consultada_en DROP NOT NULL;
ALTER TABLE preguntas_actualidad_banco DROP CONSTRAINT IF EXISTS preguntas_actualidad_banco_fuente_url_check,
  DROP CONSTRAINT IF EXISTS preguntas_actualidad_banco_check;
ALTER TABLE preguntas_actualidad_banco ADD CONSTRAINT actualidad_fuente_coherente CHECK (
  (fuente_importacion_id IS NULL AND fuente_url ~ '^https?://' AND publicada_en IS NOT NULL AND consultada_en IS NOT NULL)
  OR (fuente_importacion_id IS NOT NULL AND fuente_url IS NULL AND publicada_en IS NULL AND consultada_en IS NULL)
);

CREATE TABLE auditoria_confirmacion_importacion_examen (
  id bigserial PRIMARY KEY,
  importacion_id uuid NOT NULL REFERENCES importaciones_examen_integral_pdf(id) ON DELETE RESTRICT,
  simulacro_id text NOT NULL REFERENCES configuraciones_simulacro(id) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  administrador_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  total_preguntas smallint NOT NULL CHECK (total_preguntas=100),
  confirmada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(importacion_id)
);
CREATE OR REPLACE FUNCTION proteger_auditoria_importacion_examen()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'La auditoría de importación es append-only'; END; $$;
CREATE TRIGGER auditoria_importacion_examen_inmutable
  BEFORE UPDATE OR DELETE ON auditoria_confirmacion_importacion_examen FOR EACH ROW EXECUTE FUNCTION proteger_auditoria_importacion_examen();

-- Banco: permitir que las preguntas originadas en materiales semanales usen el
-- identificador UUID de temas_planificados. El identificador anterior de
-- temas_banco sigue siendo válido para las preguntas del flujo legado.
CREATE OR REPLACE FUNCTION validar_tema_banco() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  tema text := NEW.contenido->>'temaId';
  curso text;
BEGIN
  IF tema IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF tema = (OLD.contenido->>'temaId') THEN RETURN NEW; END IF;
  ELSIF TG_TABLE_NAME = 'preguntas_banco' THEN
    IF EXISTS (SELECT 1 FROM preguntas_banco WHERE id = NEW.id AND contenido->>'temaId' = tema) THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'preguntas_banco' THEN
    curso := NEW.curso_id;
  ELSE
    SELECT curso_id INTO curso FROM separatas WHERE id = NEW.separata_id;
  END IF;

  -- Primero conserva el contrato histórico del catálogo de temas del Banco.
  PERFORM 1 FROM temas_banco WHERE id = tema AND curso_id = curso AND activo FOR SHARE;
  IF NOT FOUND THEN
    -- La planificación semanal posee IDs UUID propios; solo se acepta una fila
    -- vigente del mismo curso. No se crean temas espejo ni se relajan los límites.
    PERFORM 1 FROM temas_planificados
      WHERE id::text = tema AND curso_id = curso AND vigente FOR SHARE;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tema no disponible para el curso' USING ERRCODE = '23514', CONSTRAINT = 'tema_banco_disponible';
  END IF;
  RETURN NEW;
END;
$$;

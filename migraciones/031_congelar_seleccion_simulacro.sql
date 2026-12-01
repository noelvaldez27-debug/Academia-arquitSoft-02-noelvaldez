-- Serializa la mutación de selecciones contra la creación del snapshot de publicación/rendición.
CREATE OR REPLACE FUNCTION impedir_cambio_seleccion_publicada()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  simulacro text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    simulacro := OLD.simulacro_id;
  ELSE
    simulacro := NEW.simulacro_id;
  END IF;
  PERFORM id FROM configuraciones_simulacro WHERE id = simulacro FOR UPDATE;
  IF EXISTS (SELECT 1 FROM versiones_simulacro WHERE id = simulacro) THEN
    RAISE EXCEPTION 'La selección del simulacro publicado está congelada';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

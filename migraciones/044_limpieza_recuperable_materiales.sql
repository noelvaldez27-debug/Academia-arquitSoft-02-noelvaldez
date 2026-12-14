-- Aditiva y compatible: no crea trabajos para archivos anteriores.
ALTER TABLE materiales_academicos_semanales
  ADD COLUMN archivo_liberado boolean NOT NULL DEFAULT false;

CREATE TABLE limpieza_archivos_materiales_pendiente (
  id bigserial PRIMARY KEY,
  material_id uuid NOT NULL REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  archivo_ruta varchar(512) NOT NULL UNIQUE,
  motivo text NOT NULL CHECK (motivo IN ('REEMPLAZO','RETIRO')),
  intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  disponible_en timestamptz NOT NULL DEFAULT now(),
  reservado_hasta timestamptz,
  ultimo_error text,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX limpieza_archivos_materiales_disponibles
  ON limpieza_archivos_materiales_pendiente(disponible_en,id);

-- Puerto de referencias para borradores/preguntas derivadas y snapshots históricos.
-- Mientras haya una referencia registrada, el archivo fuente no puede liberarse.
CREATE TABLE referencias_archivos_materiales (
  material_id uuid NOT NULL REFERENCES materiales_academicos_semanales(id) ON DELETE RESTRICT,
  tipo_referencia text NOT NULL CHECK (tipo_referencia IN ('BORRADOR','SIMULACRO_HISTORICO')),
  referencia_id text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(material_id,tipo_referencia,referencia_id)
);
CREATE INDEX referencias_archivos_materiales_material ON referencias_archivos_materiales(material_id);

CREATE FUNCTION validar_referencia_material_vigente() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE estado_material text; binario_liberado boolean;
BEGIN
  SELECT estado,archivo_liberado INTO estado_material,binario_liberado
  FROM materiales_academicos_semanales WHERE id=NEW.material_id FOR UPDATE;
  IF NOT FOUND OR binario_liberado OR estado_material IN ('REEMPLAZADO','RETIRADO') OR
     EXISTS (SELECT 1 FROM limpieza_archivos_materiales_pendiente WHERE material_id=NEW.material_id) THEN
    RAISE EXCEPTION 'El material no admite nuevas referencias de archivo' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER referencias_archivos_materiales_vigente
  BEFORE INSERT ON referencias_archivos_materiales
  FOR EACH ROW EXECUTE FUNCTION validar_referencia_material_vigente();

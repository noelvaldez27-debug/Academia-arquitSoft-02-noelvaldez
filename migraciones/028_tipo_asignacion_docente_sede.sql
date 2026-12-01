-- Cada relación histórica queda sin inferencia hasta su clasificación explícita.
ALTER TABLE docentes_sedes
  ADD COLUMN tipo_asignacion text NOT NULL DEFAULT 'PENDIENTE_CLASIFICACION',
  ADD CONSTRAINT docentes_sedes_tipo_asignacion_check
    CHECK (tipo_asignacion IN ('TITULAR_TEORIA', 'SEMINARIO_REFUERZO', 'PENDIENTE_CLASIFICACION')),
  ADD CONSTRAINT docentes_sedes_id_docente_sede_unique UNIQUE (id, docente_id, sede_id);

CREATE TABLE docentes_titularidades_sede (
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  curso_id text NOT NULL REFERENCES catalogo_oficial_cursos_banco(curso_id) ON DELETE RESTRICT,
  docente_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  docente_sede_id bigint NOT NULL UNIQUE,
  PRIMARY KEY (sede_id, curso_id),
  CONSTRAINT docentes_titularidades_vinculo_fk
    FOREIGN KEY (docente_sede_id, docente_id, sede_id)
    REFERENCES docentes_sedes(id, docente_id, sede_id) ON DELETE RESTRICT
);

CREATE TABLE auditoria_asignaciones_docentes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  docente_sede_id bigint NOT NULL REFERENCES docentes_sedes(id) ON DELETE RESTRICT,
  actor_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  evento text NOT NULL CHECK (evento IN ('VINCULADA', 'TIPO_CAMBIADO', 'LEGADO_CLASIFICADO', 'DESVINCULADA')),
  tipo_anterior text CHECK (tipo_anterior IS NULL OR tipo_anterior IN ('TITULAR_TEORIA', 'SEMINARIO_REFUERZO', 'PENDIENTE_CLASIFICACION')),
  tipo_nuevo text CHECK (tipo_nuevo IS NULL OR tipo_nuevo IN ('TITULAR_TEORIA', 'SEMINARIO_REFUERZO', 'PENDIENTE_CLASIFICACION')),
  creada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX auditoria_asignaciones_docentes_vinculo
  ON auditoria_asignaciones_docentes (docente_sede_id, id DESC);

CREATE FUNCTION sincronizar_titularidad_docente_sede() RETURNS trigger AS $$
DECLARE curso text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.tipo_asignacion = 'TITULAR_TEORIA'
     AND OLD.desvinculado_en IS NULL
     AND (NEW.tipo_asignacion <> 'TITULAR_TEORIA' OR NEW.desvinculado_en IS NOT NULL
          OR NEW.docente_id <> OLD.docente_id OR NEW.sede_id <> OLD.sede_id) THEN
    DELETE FROM docentes_titularidades_sede WHERE docente_sede_id = OLD.id;
  ELSIF TG_OP = 'DELETE' AND OLD.tipo_asignacion = 'TITULAR_TEORIA'
        AND OLD.desvinculado_en IS NULL THEN
    DELETE FROM docentes_titularidades_sede WHERE docente_sede_id = OLD.id;
  END IF;

  IF TG_OP <> 'DELETE' AND NEW.tipo_asignacion = 'TITULAR_TEORIA' AND NEW.desvinculado_en IS NULL
     AND (TG_OP <> 'UPDATE' OR OLD.tipo_asignacion <> 'TITULAR_TEORIA'
          OR OLD.desvinculado_en IS NOT NULL OR OLD.docente_id <> NEW.docente_id OR OLD.sede_id <> NEW.sede_id) THEN
    SELECT curso_principal_id INTO curso FROM usuarios
      WHERE id = NEW.docente_id AND rol = 'DOCENTE' FOR UPDATE;
    IF curso IS NULL THEN
      RAISE EXCEPTION 'La asignación titular requiere un docente con curso principal.'
        USING ERRCODE = '23514', CONSTRAINT = 'docentes_titularidad_curso_requerido';
    END IF;
    INSERT INTO docentes_titularidades_sede (sede_id, curso_id, docente_id, docente_sede_id)
      VALUES (NEW.sede_id, curso, NEW.docente_id, NEW.id);
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER docentes_sedes_titularidad_sync
AFTER INSERT OR UPDATE OR DELETE ON docentes_sedes
FOR EACH ROW EXECUTE FUNCTION sincronizar_titularidad_docente_sede();

CREATE FUNCTION validar_titularidad_docente_sede() RETURNS trigger AS $$
DECLARE vinculo docentes_sedes%ROWTYPE; curso text;
BEGIN
  SELECT * INTO vinculo FROM docentes_sedes WHERE id = NEW.docente_sede_id;
  SELECT curso_principal_id INTO curso FROM usuarios WHERE id = NEW.docente_id AND rol = 'DOCENTE';
  IF vinculo.id IS NULL OR vinculo.docente_id <> NEW.docente_id OR vinculo.sede_id <> NEW.sede_id
     OR vinculo.desvinculado_en IS NOT NULL OR vinculo.tipo_asignacion <> 'TITULAR_TEORIA'
     OR curso IS DISTINCT FROM NEW.curso_id THEN
    RAISE EXCEPTION 'La ocupación no corresponde a una asignación titular vigente.'
      USING ERRCODE = '23514', CONSTRAINT = 'docentes_titularidad_vinculo_consistente';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER docentes_titularidades_validar
BEFORE INSERT OR UPDATE ON docentes_titularidades_sede
FOR EACH ROW EXECUTE FUNCTION validar_titularidad_docente_sede();

CREATE FUNCTION actualizar_curso_titularidades_docente() RETURNS trigger AS $$
BEGIN
  IF NEW.curso_principal_id IS DISTINCT FROM OLD.curso_principal_id THEN
    UPDATE docentes_titularidades_sede SET curso_id = NEW.curso_principal_id
      WHERE docente_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER usuarios_curso_titularidades_sync
AFTER UPDATE OF curso_principal_id ON usuarios
FOR EACH ROW EXECUTE FUNCTION actualizar_curso_titularidades_docente();

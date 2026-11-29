-- Verificación previa antes de cualquier cambio de esquema o datos.
DO $$
DECLARE docente text;
BEGIN
  SELECT u.id::text INTO docente
  FROM usuarios u LEFT JOIN asignaciones_docentes_banco a ON a.docente_id = u.id::text
  WHERE u.rol = 'DOCENTE'
  GROUP BY u.id HAVING count(a.curso_id) <> 1 LIMIT 1;
  IF docente IS NOT NULL THEN
    RAISE EXCEPTION 'Modelo docente: la cuenta % no tiene exactamente un curso asignado; no se aplicó la migración.', docente;
  END IF;

  SELECT a.docente_id INTO docente
  FROM asignaciones_docentes_banco a
  LEFT JOIN usuarios u ON u.id::text = a.docente_id AND u.rol = 'DOCENTE'
  WHERE u.id IS NULL LIMIT 1;
  IF docente IS NOT NULL THEN
    RAISE EXCEPTION 'Modelo docente: existe una asignación para una cuenta inexistente o no docente (%); no se aplicó la migración.', docente;
  END IF;

  SELECT a.docente_id INTO docente
  FROM asignaciones_docentes_banco a
  LEFT JOIN catalogo_oficial_cursos_banco c ON c.curso_id = a.curso_id
  WHERE c.curso_id IS NULL LIMIT 1;
  IF docente IS NOT NULL THEN
    RAISE EXCEPTION 'Modelo docente: la asignación de % referencia un curso no mapeado; no se aplicó la migración.', docente;
  END IF;
END $$;

ALTER TABLE usuarios ADD COLUMN curso_principal_id text;
UPDATE usuarios u SET curso_principal_id = a.curso_id
FROM asignaciones_docentes_banco a
WHERE u.rol = 'DOCENTE' AND a.docente_id = u.id::text;

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS chk_docente_datos;
ALTER TABLE usuarios
  ADD CONSTRAINT usuarios_curso_principal_fk
    FOREIGN KEY (curso_principal_id) REFERENCES catalogo_oficial_cursos_banco(curso_id) ON DELETE RESTRICT,
  ADD CONSTRAINT usuarios_curso_principal_por_rol_check CHECK (
    (rol = 'DOCENTE' AND curso_principal_id IS NOT NULL AND sede_id IS NULL AND carrera IS NULL)
    OR (rol <> 'DOCENTE' AND curso_principal_id IS NULL)
  );

CREATE TABLE docentes_sedes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  docente_id integer NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  sede_id integer NOT NULL REFERENCES sedes(id) ON DELETE RESTRICT,
  vinculado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  desvinculado_en timestamptz
);
CREATE UNIQUE INDEX docentes_sedes_vigente ON docentes_sedes (docente_id, sede_id) WHERE desvinculado_en IS NULL;
CREATE INDEX docentes_sedes_por_sede ON docentes_sedes (sede_id, docente_id) WHERE desvinculado_en IS NULL;

-- Se conserva asignaciones_docentes_banco íntegra como historial/compatibilidad.

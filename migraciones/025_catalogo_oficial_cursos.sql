-- Catálogo oficial compartido. Solo se canonicalizan coincidencias inequívocas;
-- nunca se cambia el ID de cursos existentes ni se eliminan referencias.
CREATE TEMP TABLE catalogo_oficial_cursos_seed (
  nombre text PRIMARY KEY,
  id text NOT NULL UNIQUE,
  orden smallint NOT NULL UNIQUE
) ON COMMIT DROP;

INSERT INTO catalogo_oficial_cursos_seed (nombre, id, orden) VALUES
  ('Álgebra', 'algebra', 1), ('Anatomía', 'anatomia', 2), ('Aritmética', 'aritmetica', 3),
  ('Biología', 'biologia', 4), ('Cívica', 'civica', 5), ('Economía', 'economia', 6),
  ('Física', 'fisica', 7), ('Geografía', 'geografia', 8), ('Geometría', 'geometria', 9),
  ('Historia del Perú', 'historia-del-peru', 10), ('Historia Universal', 'historia-universal', 11),
  ('Lenguaje', 'lenguaje', 12), ('Literatura', 'literatura', 13), ('Química', 'quimica', 14),
  ('Razonamiento Matemático', 'razonamiento-matematico', 15),
  ('Razonamiento Verbal', 'razonamiento-verbal', 16), ('Trigonometría', 'trigonometria', 17);

DO $$
DECLARE conflicto text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM cursos_banco c
    JOIN catalogo_oficial_cursos_seed s
      ON translate(lower(btrim(regexp_replace(c.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
       = translate(lower(btrim(regexp_replace(s.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
    GROUP BY s.nombre HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Catálogo oficial: más de un curso existente coincide con el mismo nombre normalizado.';
  END IF;

  SELECT s.nombre INTO conflicto
  FROM catalogo_oficial_cursos_seed s JOIN cursos_banco c ON c.id = s.id
  WHERE translate(lower(btrim(regexp_replace(c.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
     <> translate(lower(btrim(regexp_replace(s.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
    AND NOT EXISTS (
      SELECT 1 FROM cursos_banco existente
      WHERE translate(lower(btrim(regexp_replace(existente.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
          = translate(lower(btrim(regexp_replace(s.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
    ) LIMIT 1;
  IF conflicto IS NOT NULL THEN
    RAISE EXCEPTION 'Catálogo oficial: el ID determinista de % ya pertenece a otro curso.', conflicto;
  END IF;

  SELECT c.nombre INTO conflicto
  FROM cursos_banco c
  WHERE NOT EXISTS (
    SELECT 1 FROM catalogo_oficial_cursos_seed s
    WHERE translate(lower(btrim(regexp_replace(c.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
        = translate(lower(btrim(regexp_replace(s.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
  ) AND (
    EXISTS (SELECT 1 FROM preguntas_banco p WHERE p.curso_id = c.id)
    OR EXISTS (SELECT 1 FROM temas_banco t WHERE t.curso_id = c.id)
    OR EXISTS (SELECT 1 FROM separatas x WHERE x.curso_id = c.id)
    OR EXISTS (SELECT 1 FROM asignaciones_docentes_banco a WHERE a.curso_id = c.id)
  ) LIMIT 1;
  IF conflicto IS NOT NULL THEN
    RAISE EXCEPTION 'Catálogo oficial: el curso existente "%" tiene referencias y requiere un mapeo aprobado.', conflicto;
  END IF;
END $$;

INSERT INTO cursos_banco (id, nombre)
SELECT s.id, s.nombre FROM catalogo_oficial_cursos_seed s
WHERE NOT EXISTS (
  SELECT 1 FROM cursos_banco c
  WHERE translate(lower(btrim(regexp_replace(c.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
      = translate(lower(btrim(regexp_replace(s.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
);

UPDATE cursos_banco c SET nombre = s.nombre
FROM catalogo_oficial_cursos_seed s
WHERE lower(regexp_replace(translate(btrim(c.nombre), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[[:space:]]+', ' ', 'g'))
    = lower(regexp_replace(translate(btrim(s.nombre), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[[:space:]]+', ' ', 'g'))
  AND c.nombre <> s.nombre;

CREATE TABLE catalogo_oficial_cursos_banco (
  curso_id text PRIMARY KEY REFERENCES cursos_banco(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  nombre text NOT NULL UNIQUE,
  orden smallint NOT NULL UNIQUE CHECK (orden BETWEEN 1 AND 17)
);

INSERT INTO catalogo_oficial_cursos_banco (curso_id, nombre, orden)
SELECT c.id, s.nombre, s.orden
FROM catalogo_oficial_cursos_seed s
JOIN cursos_banco c
  ON translate(lower(btrim(regexp_replace(c.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun')
   = translate(lower(btrim(regexp_replace(s.nombre, '[[:space:]]+', ' ', 'g'))), 'áéíóúüñ', 'aeiouun');

ALTER TABLE configuraciones_simulacro ADD COLUMN nombre text;
UPDATE configuraciones_simulacro
SET nombre = 'Simulacro anterior — ' || id;
ALTER TABLE configuraciones_simulacro
  ALTER COLUMN nombre SET NOT NULL,
  ADD CONSTRAINT configuraciones_simulacro_nombre_check CHECK (btrim(nombre) <> '');

ALTER TABLE versiones_simulacro ADD COLUMN nombre text;
UPDATE versiones_simulacro v
SET nombre = c.nombre
FROM configuraciones_simulacro c
WHERE c.id = v.id;
ALTER TABLE versiones_simulacro
  ALTER COLUMN nombre SET NOT NULL,
  ADD CONSTRAINT versiones_simulacro_nombre_check CHECK (btrim(nombre) <> '');

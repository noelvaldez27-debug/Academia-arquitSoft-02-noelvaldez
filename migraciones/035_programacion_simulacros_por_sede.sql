-- Conserva configuraciones legadas sin ventana; no habilita simulacros por inferencia.
ALTER TABLE configuraciones_simulacro
  ADD COLUMN inicio_programado timestamptz,
  ADD COLUMN fin_programado timestamptz,
  ADD CONSTRAINT configuraciones_simulacro_ventana_coherente
    CHECK ((inicio_programado IS NULL AND fin_programado IS NULL)
      OR (inicio_programado IS NOT NULL AND fin_programado IS NOT NULL AND inicio_programado < fin_programado));

ALTER TABLE versiones_simulacro
  ADD COLUMN sede_id integer REFERENCES sedes(id) ON DELETE RESTRICT,
  ADD COLUMN inicio_programado timestamptz,
  ADD COLUMN fin_programado timestamptz,
  ADD CONSTRAINT versiones_simulacro_ventana_coherente
    CHECK ((inicio_programado IS NULL AND fin_programado IS NULL)
      OR (inicio_programado IS NOT NULL AND fin_programado IS NOT NULL AND inicio_programado < fin_programado));

CREATE INDEX configuraciones_simulacro_ventana_sede
  ON configuraciones_simulacro (sede_id, inicio_programado, fin_programado);

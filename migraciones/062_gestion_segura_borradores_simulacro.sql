-- RF62 / CA-BP29: retiro lógico de borradores. No modifica filas existentes.
ALTER TABLE configuraciones_simulacro
  ADD COLUMN eliminado_en timestamptz,
  ADD COLUMN eliminado_por integer REFERENCES usuarios(id) ON DELETE RESTRICT,
  ADD CONSTRAINT configuracion_simulacro_retiro_coherente
    CHECK ((eliminado_en IS NULL) = (eliminado_por IS NULL));

CREATE INDEX configuraciones_simulacro_vigentes_sede
  ON configuraciones_simulacro (sede_id, id) WHERE eliminado_en IS NULL;

-- Banco 40: registra ausentes al cierre global sin crear intentos ni resultados ficticios.
-- La marca se escribe únicamente al cerrar un simulacro cuyo periodo ya terminó.
ALTER TABLE habilitados_simulacro_rendicion
  ADD COLUMN ausente_en timestamptz;

CREATE INDEX habilitados_simulacro_ausentes
  ON habilitados_simulacro_rendicion (simulacro_id, ausente_en)
  WHERE ausente_en IS NOT NULL;

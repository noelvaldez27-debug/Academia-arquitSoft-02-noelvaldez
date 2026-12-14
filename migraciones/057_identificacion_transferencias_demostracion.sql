-- Identifica datos pedagógicos de demostración sin inferirlo desde el nombre.
ALTER TABLE ciclos_academicos
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;

ALTER TABLE configuraciones_simulacro
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;

ALTER TABLE examenes_rendicion
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;

ALTER TABLE resultados_examen
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;

ALTER TABLE padrones_simulacro_rendicion
  ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false;

-- Manifiesto idempotente. OCULTA revierte la disponibilidad lógica sin borrar
-- snapshots, respuestas, notas ni auditoría.
CREATE TABLE transferencias_simulacro_demostracion (
  id text PRIMARY KEY,
  origen_simulacro_id text NOT NULL,
  origen_examen_id text NOT NULL,
  destino_simulacro_id text NOT NULL UNIQUE REFERENCES configuraciones_simulacro(id) ON DELETE RESTRICT,
  destino_examen_id text NOT NULL UNIQUE REFERENCES examenes_rendicion(id) ON DELETE RESTRICT,
  destino_postulante_id text NOT NULL,
  sha256_contenido char(64) NOT NULL CHECK (sha256_contenido ~ '^[0-9a-f]{64}$'),
  actor_transferencia text NOT NULL,
  estado text NOT NULL DEFAULT 'ACTIVA' CHECK (estado IN ('ACTIVA', 'OCULTA')),
  transferido_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  ocultado_en timestamptz,
  UNIQUE (origen_simulacro_id, origen_examen_id),
  CHECK ((estado = 'OCULTA') = (ocultado_en IS NOT NULL))
);

CREATE INDEX transferencias_demo_destino_estado
  ON transferencias_simulacro_demostracion (destino_simulacro_id, estado);

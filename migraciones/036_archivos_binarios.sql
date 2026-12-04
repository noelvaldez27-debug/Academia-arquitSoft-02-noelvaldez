CREATE TABLE archivos_binarios (
  ruta varchar(512) PRIMARY KEY,
  contenido bytea NOT NULL,
  sha256 char(64) NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT archivos_binarios_longitud CHECK (octet_length(contenido) = bytes)
);

CREATE INDEX archivos_binarios_sha256_idx ON archivos_binarios (sha256);

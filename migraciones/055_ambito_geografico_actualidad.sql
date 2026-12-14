-- Banco 52: metadato opcional de cobertura; filas existentes se conservan en NULL.
ALTER TABLE preguntas_actualidad_banco
  ADD COLUMN ambito text NULL
  CHECK (ambito IS NULL OR ambito IN ('REGIONAL', 'NACIONAL', 'INTERNACIONAL'));

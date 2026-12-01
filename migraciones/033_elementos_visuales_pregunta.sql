-- La representación visual vive dentro del JSON de cada versión/propuesta.
-- Se mantiene compatible con filas históricas sin esta propiedad.
ALTER TABLE versiones_pregunta_banco
  ADD CONSTRAINT versiones_pregunta_banco_visuales_objeto
    CHECK (NOT (contenido ? 'visuales') OR jsonb_typeof(contenido->'visuales') = 'object');

ALTER TABLE propuestas_entrega_preguntas
  ADD CONSTRAINT propuestas_entrega_preguntas_visuales_objeto
    CHECK (NOT (contenido ? 'visuales') OR jsonb_typeof(contenido->'visuales') = 'object');

ALTER TABLE preguntas_banco
  ADD CONSTRAINT preguntas_banco_visuales_objeto
    CHECK (NOT (contenido ? 'visuales') OR jsonb_typeof(contenido->'visuales') = 'object');

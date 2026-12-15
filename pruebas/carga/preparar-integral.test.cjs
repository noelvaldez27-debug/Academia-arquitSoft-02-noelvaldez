const { test } = require('node:test');
const assert = require('node:assert/strict');
const { categorias, crearPreguntas, fechasCiclo } = require('./preparar-integral.cjs');

test('el lote respeta RF50, temas, alternativas y distribución de claves', () => {
  const temas = Object.fromEntries(categorias.slice(0, 17).map(([id]) => [id, 'tema-' + id]));
  const lote = crearPreguntas(temas, 'prueba');
  assert.equal(lote.length, 100);
  assert.equal(new Set(lote.map(p => p.contenido.enunciado)).size, 100);
  assert.deepEqual(lote.map(p => p.orden), Array.from({ length: 100 }, (_, i) => i + 1));
  let inicio = 0;
  for (const [id, cuota] of categorias) {
    const grupo = lote.slice(inicio, inicio + cuota);
    assert.ok(grupo.every(p => p.categoriaId === id && p.revisionExplicita));
    for (const p of grupo) {
      assert.equal(new Set(Object.values(p.contenido.alternativas)).size, 5);
      assert.equal(p.contenido.temaId, id === 'actualidad' ? undefined : temas[id]);
      assert.equal(Boolean(p.actualidad), id === 'actualidad');
    }
    inicio += cuota;
  }
  for (const clave of 'ABCDE') assert.equal(lote.filter(p => p.contenido.correcta === clave).length, 20);
  assert.deepEqual(lote.slice(95).map(p => p.categoriaId), Array(5).fill('actualidad'));
});

test('el ciclo sintético abarca una semana de lunes a sábado', () => {
  const fechas = fechasCiclo(new Date('2026-12-15T12:00:00Z'));
  assert.deepEqual(fechas, { iniciaEl: '2026-12-14', terminaEl: '2026-12-19' });
});

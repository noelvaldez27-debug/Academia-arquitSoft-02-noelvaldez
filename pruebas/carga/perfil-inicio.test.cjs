const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { crearPerfilInicio, clasificarConsulta } = require('./perfil-inicio.cjs');

test('clasifica bloqueos sin guardar SQL ni parámetros', () => {
  assert.equal(clasificarConsulta('SELECT id FROM configuraciones_simulacro WHERE id=$1 FOR UPDATE'),
    'pg_bloqueo_configuracion');
  assert.equal(clasificarConsulta('SELECT id FROM examenes_rendicion FOR UPDATE'), 'pg_bloqueo_examen');
  assert.equal(clasificarConsulta('SELECT pg_advisory_xact_lock_shared($1)'), 'pg_bloqueo_advisory');
  assert.equal(clasificarConsulta('SELECT * FROM versiones_simulacro WHERE id=$1'), 'pg_consulta_versiones_simulacro');
});

test('el contexto de inicio es asíncrono, aislado y registra una sola terminación', async () => {
  const registros = [];
  const perfil = crearPerfilInicio((...args) => registros.push(args));
  const estados = [];
  const servidor = http.createServer(async (req, res) => {
    const antes = perfil.esInicio();
    await new Promise(resolve => setTimeout(resolve, req.method === 'POST' ? 15 : 1));
    estados.push([req.method, antes, perfil.esInicio()]);
    res.statusCode = req.method === 'POST' ? 409 : 200;
    res.end();
  });
  perfil.instalar(servidor);
  await new Promise(resolve => servidor.listen(0, '127.0.0.1', resolve));
  const puerto = servidor.address().port;
  const solicitar = method => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, method, path: '/api/v1/examenes/iniciar' },
      res => { res.resume(); res.on('end', resolve); });
    req.on('error', reject);
    req.end();
  });
  try {
    await Promise.all([solicitar('POST'), solicitar('GET')]);
    assert.deepEqual(estados.sort(), [['GET', false, false], ['POST', true, true]]);
    assert.equal(registros.length, 1);
    assert.equal(registros[0][0], 'inicio_http');
    assert.equal(registros[0][2], true);
    assert.equal(perfil.esInicio(), false);
  } finally {
    await new Promise(resolve => servidor.close(resolve));
  }
});

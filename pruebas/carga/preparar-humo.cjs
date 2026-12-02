const assert = require('node:assert/strict');
const { randomInt, randomUUID } = require('node:crypto');
const ExcelJS = require('/app/node_modules/exceljs');
const base = 'http://127.0.0.1:3000';
const cantidad = Number(process.env.VUS);
const sedeId = process.env.SEDE_ID || '';
const simulacroId = process.env.SIMULACRO_ID || '';
const escalones = [50, 100, 250, 500, 1000, 1500, 2000];
assert.ok(Number.isInteger(cantidad) && (process.env.MODO_CAMPANA === 'si'
  ? escalones.includes(cantidad)
  : cantidad >= 1 && cantidad <= 10));
assert.match(sedeId, /^[1-9]\d*$/, 'Indica la sede sintética del simulacro.');
assert.match(simulacroId, /^[A-Za-z0-9_-]{1,120}$/, 'Indica un simulacro sintético preconfigurado.');
async function api(ruta, esperado, datos, token, metodo = 'POST') {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(base + ruta, { method: metodo, headers, body: datos && JSON.stringify(datos),
      redirect: 'error', signal: AbortSignal.timeout(10000) });
  } catch (error) {
    throw new Error('Falló HTTP local al preparar ' + metodo + ' ' + ruta + ' (' + (error.cause?.code ?? error.name) + ').');
  }
  assert.equal(res.status, esperado, ruta);
  return res.headers.get('content-type').includes('spreadsheetml') ? res.arrayBuffer() : res.json();
}
async function preparar() {
  const usuarios = '/api/usuarios';
  const banco = '/api/banco-preguntas';
  const { token } = await api(usuarios + '/login', 200, {
    correo: process.env.ADMIN_GENERAL_CORREO, password: process.env.ADMIN_GENERAL_PASSWORD,
  });
  const ciclo = await api(usuarios + '/ciclos', 201, {
    nombre: 'Ciclo k6 sintético ' + randomUUID(), iniciaEl: '2026-01-01', terminaEl: '2027-12-31',
  }, token);
  const sedes = await api(usuarios + '/sedes', 200, undefined, token, 'GET');
  assert.ok(sedes.some(sede => String(sede.id) === sedeId), 'La sede del simulacro debe existir.');
  const simulacro = await api(banco + '/simulacros/' + encodeURIComponent(simulacroId), 200, undefined, token, 'GET');
  const ahora = Date.now();
  assert.equal(String(simulacro.sedeId), sedeId, 'El simulacro debe pertenecer a la sede indicada.');
  assert.ok(Array.isArray(simulacro.preguntas) && simulacro.preguntas.length > 0,
    'Preconfigura el simulacro por el flujo oficial, con preguntas validadas y seleccionadas.');
  assert.ok(Date.parse(simulacro.inicioProgramado) <= ahora && ahora < Date.parse(simulacro.finProgramado),
    'La ventana del simulacro debe estar abierta durante la campaña.');
  const cuentas = [];
  const dniUsados = new Set();
  for (let i = 0; i < cantidad; i++) {
    let dni;
    do { dni = String(randomInt(10000000, 100000000)); } while (dniUsados.has(dni));
    dniUsados.add(dni);
    const alta = await api(usuarios + '/estudiantes', 201, {
      dni, nombre: 'Postulante sintético ' + (i + 1), sedeId,
      carrera: 'Medicina', cicloId: ciclo.id,
    }, token);
    const excel = await api(usuarios + '/estudiantes/' + alta.id + '/credenciales', 200, undefined, token);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(Buffer.from(excel));
    const hoja = libro.getWorksheet(1);
    const correo = hoja.getCell('A2').value;
    const provisional = hoja.getCell('B2').value;
    const sesion = await api(usuarios + '/login', 200, { correo, password: provisional });
    assert.equal(sesion.cambioPasswordRequerido, true);
    const password = randomUUID();
    await api(usuarios + '/password', 200, { passwordActual: provisional, passwordNueva: password }, sesion.token, 'PATCH');
    cuentas.push({ correo, password });
  }
  process.stdout.write(JSON.stringify({ cicloId: ciclo.id, simulacroId, cuentas }));
}
preparar().catch(error => { console.error(error.name, error.message); process.exitCode = 1; });

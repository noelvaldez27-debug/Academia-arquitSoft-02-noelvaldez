const assert = require('node:assert/strict');
const { randomInt, randomUUID } = require('node:crypto');
const base = 'http://127.0.0.1:3000';
const cantidad = Number(process.env.VUS);
const sedeId = process.env.SEDE_ID || '';
const simulacroId = process.env.SIMULACRO_ID || '';
const escalonesCampana = [50, 100, 200, 250, 300, 350, 400, 450, 500, 600, 650, 700, 750, 800, 1000, 1300, 1500, 1600, 2000];
assert.ok(Number.isInteger(cantidad) && (process.env.MODO_CAMPANA === 'si'
  ? escalonesCampana.includes(cantidad)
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
  const ExcelJS = require('/app/node_modules/exceljs');
  const usuarios = '/api/usuarios';
  const banco = '/api/banco-preguntas';
  const credenciales = credencialesAdminSintetico(process.env);
  const { token } = await api(usuarios + '/login', 200, {
    correo: credenciales.correo, password: credenciales.password,
  });
  const ciclo = process.env.CICLO_EXISTENTE_ID ? { id: process.env.CICLO_EXISTENTE_ID } : await api(usuarios + '/ciclos', 201, crearCicloSintetico(randomUUID()), token);
  const sedes = await api(usuarios + '/sedes', 200, undefined, token, 'GET');
  assert.ok(sedes.some(sede => String(sede.id) === sedeId), 'La sede del simulacro debe existir.');
  const simulacro = await api(banco + '/simulacros/' + encodeURIComponent(simulacroId), 200, undefined, token, 'GET');
  validarSimulacro(simulacro, sedeId);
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
    assert.ok(typeof sesion.token === "string" && sesion.token.length > 0);
    const password = randomUUID();
    await api(usuarios + '/password', 200, { passwordActual: provisional, passwordNueva: password }, sesion.token, 'PATCH');
    cuentas.push({ correo, password });
  }
  process.stdout.write(JSON.stringify({ cicloId: ciclo.id, simulacroId, cuentas }));
}

function crearCicloSintetico(id, ahora = new Date()) {
  const iniciaEl = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()));
  const terminaEl = new Date(iniciaEl);
  terminaEl.setUTCDate(terminaEl.getUTCDate() + 365);
  return { nombre: 'Ciclo k6 sintético ' + id, iniciaEl: iniciaEl.toISOString().slice(0, 10),
    terminaEl: terminaEl.toISOString().slice(0, 10) };
}

function credencialesAdminSintetico(entorno) {
  const correo = entorno.ADMIN_SINTETICO_CORREO || '';
  const password = entorno.ADMIN_SINTETICO_PASSWORD || '';
  if (!correo.endsWith('.invalid') || !password) throw new Error('Se requieren credenciales sintéticas con dominio .invalid.');
  return { correo, password };
}

function validarSimulacro(simulacro, sedeId, ahora = Date.now()) {
  if (String(simulacro.sedeId) !== String(sedeId)) throw new Error('El simulacro debe pertenecer a la sede sintética indicada.');
  if (!Array.isArray(simulacro.preguntas) || simulacro.preguntas.length === 0) {
    throw new Error('Preconfigura el simulacro por el flujo oficial, con preguntas validadas y seleccionadas.');
  }
  const inicio = Date.parse(simulacro.inicioProgramado);
  const fin = Date.parse(simulacro.finProgramado);
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || inicio > ahora || ahora >= fin) {
    throw new Error('La ventana del simulacro sintético debe estar abierta durante la campaña.');
  }
}

module.exports = { crearCicloSintetico, credencialesAdminSintetico, validarSimulacro, escalonesCampana };
if (process.env.MODO_PRUEBA_PREPARADOR !== 'si') {
  preparar().catch(error => { console.error(error.name, error.message); process.exitCode = 1; });
}

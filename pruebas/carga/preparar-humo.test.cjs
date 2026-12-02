const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.MODO_PRUEBA_PREPARADOR = 'si';
process.env.VUS = '1';
process.env.SEDE_ID = '1';
process.env.SIMULACRO_ID = 'simulacro-ficticio';
const { crearCicloSintetico, credencialesAdminSintetico, validarSimulacro } = require('./preparar-humo.cjs');
delete process.env.MODO_PRUEBA_PREPARADOR;
delete process.env.VUS;
delete process.env.SEDE_ID;
delete process.env.SIMULACRO_ID;

test('el ciclo sintético usa fecha actual y una vigencia de 365 días', () => {
  const ahora = new Date('2026-12-01T15:00:00.000Z');
  assert.deepEqual(crearCicloSintetico('identificador-ficticio', ahora), {
    nombre: 'Ciclo k6 sintético identificador-ficticio', iniciaEl: '2026-12-01', terminaEl: '2027-12-01',
  });
});

test('el preparador usa las credenciales sintéticas del motor k6 y rechaza las no ficticias', () => {
  assert.deepEqual(credencialesAdminSintetico({ ADMIN_SINTETICO_CORREO: 'admin@pruebas.invalid',
    ADMIN_SINTETICO_PASSWORD: 'clave-ficticia' }), { correo: 'admin@pruebas.invalid', password: 'clave-ficticia' });
  assert.throws(() => credencialesAdminSintetico({ ADMIN_GENERAL_CORREO: 'admin@sofia.edu',
    ADMIN_GENERAL_PASSWORD: 'valor-real-no-usado' }), /credenciales sintéticas/);
});

test('se exige el simulacro abierto, preguntas configuradas y sede de campaña coincidente', () => {
  const ahora = Date.parse('2026-12-01T15:00:00.000Z');
  const simulacro = { sedeId: '7', preguntas: [{ id: 'pregunta-ficticia' }],
    inicioProgramado: '2026-12-01T14:00:00.000Z', finProgramado: '2026-12-01T16:00:00.000Z' };
  assert.doesNotThrow(() => validarSimulacro(simulacro, '7', ahora));
  assert.throws(() => validarSimulacro({ ...simulacro, sedeId: '8' }, '7', ahora), /pertenecer a la sede/);
  assert.throws(() => validarSimulacro({ ...simulacro, preguntas: [] }, '7', ahora), /preguntas validadas/);
  assert.throws(() => validarSimulacro({ ...simulacro, finProgramado: '2026-12-01T15:00:00.000Z' }, '7', ahora), /ventana/);
});

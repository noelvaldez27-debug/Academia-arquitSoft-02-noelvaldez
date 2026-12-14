const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
process.env.MODO_PRUEBA_PREPARADOR = 'si';
process.env.VUS = '1';
process.env.SEDE_ID = '1';
process.env.SIMULACRO_ID = 'simulacro-ficticio';
const { crearCicloSintetico, credencialesAdminSintetico, validarSimulacro, escalonesCampana,
  esColisionDni, registrarEstudianteConDniUnico } = require('./preparar-humo.cjs');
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

test('la lista de pasos coincide con los escalones aprobados de la campaña', () => {
  assert.deepEqual(escalonesCampana, [50, 100, 200, 250, 300, 350, 400, 450, 500, 600, 650, 700, 750, 800, 1000, 1300, 1500, 1600, 2000]);
});

test('el archivo de criterios fija la versión y límites aprobados sin alterar invariantes', () => {
  const criterios = JSON.parse(readFileSync(join(__dirname, 'criterios-rendimiento.json'), 'utf8'));
  assert.equal(criterios.version, 'rendimiento-v2-2026-12-03');
  assert.deepEqual(criterios.limitesMs, { habitualP95: 4000, respuestaP95: 3000, cierreANotaP95: 10000, rankingP95: 5000 });
  assert.deepEqual(criterios.invariantes, { usuariosVirtualesMaximos: 2000, erroresTecnicosMenorA: 0.01, checksIgualA: 1, conciliacionIgualA: 1 });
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

test('el preparador reintenta únicamente el conflicto de DNI y reserva valores únicos durante el lote', async () => {
  const usados = new Set();
  const dni = ['12345678', '12345678', '87654321'];
  const solicitudes = [];
  const resultado = await registrarEstudianteConDniUnico(async datos => {
    solicitudes.push(datos.dni);
    if (solicitudes.length === 1) {
      const conflicto = Object.assign(new Error('DNI duplicado'), { status: 409,
        respuesta: { error: 'El DNI ya se encuentra registrado.' } });
      throw conflicto;
    }
    return { id: 'estudiante-sintetico' };
  }, { nombre: 'Postulante sintético' }, usados, () => dni.shift());
  assert.deepEqual(solicitudes, ['12345678', '87654321']);
  assert.equal(usados.size, 2);
  assert.deepEqual(resultado, { id: 'estudiante-sintetico' });
});

test('el preparador no reintenta conflictos distintos ni respuestas con otro formato', async () => {
  const usados = new Set();
  let intentos = 0;
  await assert.rejects(registrarEstudianteConDniUnico(async () => {
    intentos++;
    throw Object.assign(new Error('ciclo cerrado'), { status: 409, respuesta: { error: 'El ciclo académico está cerrado.' } });
  }, {}, usados, () => '12345678'), /ciclo cerrado/);
  assert.equal(intentos, 1);
  assert.equal(esColisionDni({ status: 409, respuesta: { error: 'El DNI ya se encuentra registrado.' } }), true);
  assert.equal(esColisionDni({ status: 409, respuesta: { error: 'El ciclo académico está cerrado.' } }), false);
});

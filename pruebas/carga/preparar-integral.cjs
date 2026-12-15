const assert = require('node:assert/strict');
const { randomInt, randomUUID } = require('node:crypto');

const categorias = [
  ['razonamiento-verbal', 6], ['lenguaje', 6], ['literatura', 6],
  ['razonamiento-matematico', 6], ['aritmetica', 6], ['algebra', 4],
  ['geometria', 4], ['trigonometria', 4], ['fisica', 6], ['quimica', 6],
  ['biologia', 6], ['anatomia', 6], ['historia-universal', 6],
  ['historia-del-peru', 6], ['geografia', 6], ['economia', 6], ['civica', 5], ['actualidad', 5],
];
const letras = ['A', 'B', 'C', 'D', 'E'];
function crearPreguntas(temas, marca) {
  let orden = 0;
  return categorias.flatMap(([categoriaId, cantidad]) => Array.from({ length: cantidad }, () => {
    orden++;
    const correcta = letras[(orden - 1) % 5];
    const contenido = {
      enunciado: 'Pregunta sintética de rendimiento ' + marca + ' número ' + orden,
      alternativas: Object.fromEntries(letras.map((letra, i) => [letra, 'Opción sintética ' + (i + 1)])),
      correcta,
      ...(categoriaId !== 'actualidad' && { temaId: temas[categoriaId] }),
    };
    return { orden, categoriaId, revisionExplicita: true, contenido,
      ...(categoriaId === 'actualidad' && { actualidad: {
        fuenteUrl: 'https://fuente.invalid/pruebas/' + orden,
        publicadaEn: '2020-01-01T00:00:00.000Z', sustento: 'Dato sintético para pruebas aisladas',
      } }),
    };
  }));
}

async function api(ruta, esperado, datos, token, metodo = 'POST') {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch('http://127.0.0.1:3000' + ruta, {
      method: metodo, headers, body: datos === undefined ? undefined : JSON.stringify(datos),
      redirect: 'error', signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    throw new Error('Falló HTTP aislado ' + metodo + ' ' + ruta + ' (' + error.name + ').');
  }
  const tipo = res.headers.get('content-type') || '';
  const cuerpo = tipo.includes('spreadsheetml') ? await res.arrayBuffer() :
    await res.json().catch(() => null);
  if (res.status !== esperado) {
    throw new Error('HTTP ' + res.status + ' en ' + metodo + ' ' + ruta + ': ' + (cuerpo?.error || 'respuesta inesperada'));
  }
  return cuerpo;
}

function fechasCiclo(ahora = new Date()) {
  const lunes = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()));
  lunes.setUTCDate(lunes.getUTCDate() - (lunes.getUTCDay() + 6) % 7);
  const sabado = new Date(lunes);
  sabado.setUTCDate(sabado.getUTCDate() + 5);
  return { iniciaEl: lunes.toISOString().slice(0, 10), terminaEl: sabado.toISOString().slice(0, 10) };
}
async function registrarEstudiante(datos, token, usados) {
  for (let i = 0; i < 30; i++) {
    const dni = String(randomInt(10000000, 100000000));
    if (usados.has(dni)) continue;
    usados.add(dni);
    try { return await api('/api/usuarios/estudiantes', 201, { ...datos, dni }, token); }
    catch (error) {
      if (!error.message.includes('HTTP 409') || !error.message.includes('DNI')) throw error;
    }
  }
  throw new Error('No se pudo reservar un DNI sintético.');
}
async function preparar() {
  assert.equal(process.env.EVALUA_PROYECTO_K6, 'evalua-campana-k6-demo');
  const cantidad = Number(process.env.VUS);
  assert.ok([3, 400, 500, 600, 800, 900, 1000, 1250, 1500].includes(cantidad), 'Solo se permiten humo 3 y escalones 400, 500, 600, 800, 900, 1000, 1250, 1500.');
  const correo = process.env.ADMIN_GENERAL_CORREO || '';
  const password = process.env.ADMIN_GENERAL_PASSWORD || '';
  assert.ok(correo.endsWith('.invalid') && password, 'Se exige un AG sintético .invalid en el contenedor aislado.');
  assert.equal(process.env.ANALITICA_IA, 'simulada');
  const { token: general } = await api('/api/usuarios/login', 200, { correo, password });
  const marca = randomUUID();
  const sede = await api('/api/usuarios/sedes', 201, { nombre: 'Sede k6 ' + marca }, general);
  const sedeId = String(sede.id);
  const ciclo = await api('/api/usuarios/ciclos', 201, { nombre: 'Ciclo k6 ' + marca, ...fechasCiclo() }, general);
  const correoSede = 'as-' + marca + '@pruebas.invalid';
  const passwordSede = randomUUID();
  await api('/api/usuarios/administradores-sede', 201, {
    nombre: 'Administrador sintético k6', correo: correoSede, passwordInicial: passwordSede, sedeId,
  }, general);
  const { token: sedeToken } = await api('/api/usuarios/login', 200, { correo: correoSede, password: passwordSede });
  const temas = {};
  for (const [cursoId] of categorias.slice(0, 17)) {
    const tema = await api('/api/banco-preguntas/planificacion/temas', 201, {
      cicloId: ciclo.id, semana: 1, cursoId, nombre: 'Tema sintético k6 ' + cursoId,
    }, general);
    assert.ok(tema.id && tema.cursoId === cursoId);
    temas[cursoId] = tema.id;
  }
  const banco = '/api/banco-preguntas/simulacros';
  const sim = await api(banco, 201, {
    nombre: 'Simulacro k6 ' + marca, duracionMinutos: 1440, preguntas: [], sedeId,
  }, sedeToken);
  const ruta = banco + '/' + encodeURIComponent(sim.id);
  await api(ruta + '/ambito-academico', 200, { sedeId, cicloId: ciclo.id, semana: 1 }, sedeToken, 'PUT');
  await api(ruta + '/preguntas-texto', 201, { preguntas: crearPreguntas(temas, marca) }, sedeToken);
  const diagnostico = await api(ruta + '/borrador?sedeId=' + sedeId, 200, undefined, sedeToken, 'GET');
  assert.equal(diagnostico.publicable, true, 'El borrador debe ser publicable antes de programar.');
  const cuentas = new Array(cantidad);
  const usados = new Set();
  const ExcelJS = require('/app/node_modules/exceljs');
  let siguiente = 0;
  async function prepararCuenta(i) {
    const alta = await registrarEstudiante({ nombre: 'Postulante sintético ' + (i + 1), sedeId,
      carrera: 'Medicina', cicloId: ciclo.id }, sedeToken, usados);
    const excel = await api('/api/usuarios/estudiantes/' + alta.id + '/credenciales', 200, undefined, sedeToken);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(Buffer.from(excel));
    const hoja = libro.getWorksheet(1);
    const correoEstudiante = String(hoja.getCell('A2').value);
    const provisional = String(hoja.getCell('B2').value);
    const sesion = await api('/api/usuarios/login', 200, { correo: correoEstudiante, password: provisional });
    const clave = randomUUID();
    await api('/api/usuarios/password', 200, { passwordActual: provisional, passwordNueva: clave }, sesion.token, 'PATCH');
    cuentas[i] = { correo: correoEstudiante, password: clave };
  }
  const preparadores = Array.from({ length: Math.min(8, cantidad) }, async () => {
    while (siguiente < cantidad) await prepararCuenta(siguiente++);
  });
  const resultados = await Promise.allSettled(preparadores);
  const fallo = resultados.find(r => r.status === 'rejected');
  if (fallo) throw fallo.reason;
  const inicio = new Date(Date.now() + 10000);
  // El cierre global solo se admite al terminar la ventana. El margen cubre maxDuration=12m.
  const fin = new Date(inicio.getTime() + (cantidad === 3 ? 60000 : 13 * 60000));
  await api(ruta + '/programacion', 200, { sedeId, inicio: inicio.toISOString(), fin: fin.toISOString() }, sedeToken, 'PUT');
  await api(ruta + '/publicar', 200, {}, sedeToken);
  const reporte = await api('/api/v1/rankings/' + sim.id + '/reportes/participacion', 200, undefined, sedeToken, 'GET');
  assert.equal(reporte.resumen.inscritos, cantidad, 'La publicación debe consolidar el padrón activo.');
  assert.equal(reporte.resumen.participantes, 0);
  await new Promise(resolve => setTimeout(resolve, Math.max(0, inicio.getTime() - Date.now() + 1000)));
  // Solo el proceso llamador recibe estas credenciales sintéticas por stdout.
  return { simulacroId: sim.id, sedeId, cicloId: ciclo.id, fin: fin.toISOString(), finEpoch: fin.getTime(),
    adminCorreo: correoSede, adminPassword: passwordSede, cuentas };
}

async function cerrar() {
  assert.equal(process.env.EVALUA_PROYECTO_K6, 'evalua-campana-k6-demo');
  assert.ok((process.env.ADMIN_GENERAL_CORREO || '').endsWith('.invalid'));
  assert.match(process.env.SIMULACRO_ID || '', /^[0-9a-f-]{36}$/i);
  const sesion = await api('/api/usuarios/login', 200, {
    correo: process.env.ADMIN_GENERAL_CORREO, password: process.env.ADMIN_GENERAL_PASSWORD,
  });
  const espera = Number(process.env.FIN_PROGRAMADO);
  assert.ok(Number.isFinite(espera) && espera > 0 && espera - Date.now() < 15 * 60000,
    'La fecha de cierre sintética debe ser un timestamp válido.');
  await new Promise(resolve => setTimeout(resolve, Math.max(0, espera - Date.now() + 1000)));
  const id = process.env.SIMULACRO_ID;
  const respuesta = await api('/api/v1/examenes/simulacros/' + id + '/cierre', 202, {}, sesion.token)
    .catch(async error => {
      if (!error.message.startsWith('HTTP 200 ')) throw error;
    });
  for (let i = 0; i < 120; i++) {
    const reporte = await api('/api/v1/rankings/' + id + '/reportes/participacion', 200, undefined, sesion.token, 'GET');
    if (reporte.estado === 'DEFINITIVO') {
      const r = reporte.resumen;
      const cantidad = Number(process.env.VUS);
        const valida = r.inscritos === cantidad && r.participantes === cantidad &&
          r.finalizados === cantidad && r.calificados === cantidad && r.noParticipantes === 0;
        return { estado: reporte.estado, resumen: r, valida };
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('El cierre global no alcanzó estado definitivo.');
}

module.exports = { categorias, crearPreguntas, fechasCiclo };
if (require.main === module || process.argv[1] === '-') {
  (process.env.ACCION_K6 === 'cerrar' ? cerrar() : preparar())
    .then(resultado => process.stdout.write(JSON.stringify(resultado)))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}

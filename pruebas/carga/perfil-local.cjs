const { monitorEventLoopDelay, performance } = require('node:perf_hooks');
const { createRequire } = require('node:module');
const desdeApp = createRequire('/app/package.json');
const instrumentar = process.env.EVALUA_PERF_INSTRUMENTACION === '1';
if (instrumentar) {
const { crearPerfilInicio, clasificarConsulta } = require('./perfil-inicio.cjs');
const perfil = crearPerfilInicio(guardar);
perfil.instalar(require('node:http').Server.prototype);
const muestras = new Map();
let poolPico;
let cpuAnterior = process.cpuUsage();
let tiempoCpuAnterior = performance.now();
const demora = monitorEventLoopDelay({ resolution: 20 });
demora.enable();
function guardar(nombre, inicio, fallo, esInicio = perfil.esInicio()) {
  const valores = muestras.get(nombre) || [];
  const muestra = [performance.now() - inicio, fallo ? 1 : 0];
  valores.push(muestra);
  muestras.set(nombre, valores);
  if (esInicio && nombre !== 'inicio_http') {
    const etiqueta = 'inicio_' + nombre;
    const contextual = muestras.get(etiqueta) || [];
    contextual.push(muestra);
    muestras.set(etiqueta, contextual);
  }
}
function observarPool(pool) {
  const { totalCount, idleCount, waitingCount } = pool;
  poolPico ??= { total: 0, ocupadas: 0, enEspera: 0 };
  poolPico.total = Math.max(poolPico.total, totalCount);
  poolPico.ocupadas = Math.max(poolPico.ocupadas, totalCount - idleCount);
  poolPico.enEspera = Math.max(poolPico.enEspera, waitingCount);
}
function medir(objeto, metodo, clasificar) {
  const original = objeto[metodo];
  objeto[metodo] = function (...args) {
    const nombre = clasificar(args);
    if (nombre === 'pg_pool_adquisicion') {
      observarPool(this);
    }
    const enCola = nombre === 'pg_pool_adquisicion' &&
      (this.waitingCount > 0 || (this.idleCount === 0 && this.totalCount >= this.options.max));
    const esInicio = perfil.esInicio();
    const inicio = performance.now();
    const registrar = error => {
      guardar(nombre, inicio, error, esInicio);
      if (enCola) guardar('pg_pool_en_cola', inicio, error, esInicio);
    };
    const i = args.length - 1;
    if (typeof args[i] === 'function') {
      const callback = args[i];
      args[i] = function (error, ...resto) {
        registrar(error);
        return callback.call(this, error, ...resto);
      };
    }
    const resultado = original.apply(this, args);
    if (nombre === 'pg_pool_adquisicion') observarPool(this);
    if (resultado && typeof resultado.then === 'function') return resultado.then(
      valor => { registrar(false); return valor; },
      error => { registrar(true); throw error; },
    );
    return resultado;
  };
}
const { Pool, Client } = desdeApp('pg');
medir(Pool.prototype, 'connect', () => 'pg_pool_adquisicion');
medir(Client.prototype, 'query', args => {
  const sql = typeof args[0] === 'string' ? args[0] : args[0]?.text || '';
  return clasificarConsulta(sql);
});
const queryMedida = Client.prototype.query;
const inicioTransaccion = new WeakMap();
Client.prototype.query = function (...args) {
  const sql = typeof args[0] === 'string' ? args[0] : args[0]?.text || '';
  const accion = /^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK)\b/i.exec(sql)?.[1]?.toUpperCase();
  const esInicio = perfil.esInicio();
  const inicio = performance.now();
  const resultado = queryMedida.apply(this, args);
  if (!resultado || typeof resultado.then !== 'function' || !accion) return resultado;
  if (accion === 'BEGIN' || accion === 'START TRANSACTION') {
    return resultado.then(valor => { inicioTransaccion.set(this, inicio); return valor; });
  }
  const abierta = inicioTransaccion.get(this);
  return resultado.then(valor => {
    if (abierta !== undefined) {
      guardar('pg_transaccion', abierta, false, esInicio);
      inicioTransaccion.delete(this);
    }
    return valor;
  }, error => {
    if (abierta !== undefined) {
      guardar('pg_transaccion', abierta, true, esInicio);
      inicioTransaccion.delete(this);
    }
    throw error;
  });
};
medir(desdeApp('bcrypt'), 'compare', () => 'bcrypt');
const { JsonWebTokenAdapter } = desdeApp('/app/dist/modules/usuarios/infraestructura/jsonwebtoken-token.adapter');
const { PostgresUsuarioRepository } = desdeApp('/app/dist/modules/usuarios/infraestructura/postgres-usuario-repository');
medir(JsonWebTokenAdapter.prototype, 'generarToken', () => 'jwt_generar');
medir(JsonWebTokenAdapter.prototype, 'verificarToken', () => 'jwt_verificar');
medir(PostgresUsuarioRepository.prototype, 'buscarPorCorreo', () => 'usuario_por_correo');
medir(PostgresUsuarioRepository.prototype, 'buscarPorId', () => 'usuario_por_id');
medir(desdeApp('amqplib'), 'connect', () => 'rabbit_conexion');
const Redis = desdeApp('ioredis').Redis;
medir(Redis.prototype, 'sendCommand', () => 'redis');
const cpuPorNucleo = () => {
  const ahora = performance.now();
  const cpu = process.cpuUsage(cpuAnterior);
  const nucleoMs = (cpu.user + cpu.system) / 1000;
  const cpuPct = 100 * nucleoMs / Math.max(1, ahora - tiempoCpuAnterior);
  cpuAnterior = process.cpuUsage();
  tiempoCpuAnterior = ahora;
  return +cpuPct.toFixed(1);
};
setInterval(() => {
  if (!muestras.size) { demora.reset(); return; }
  const datos = {};
  for (const [nombre, valores] of muestras) {
    valores.sort((a,b) => a[0]-b[0]);
    datos[nombre] = { n: valores.length, p95: +valores[Math.ceil(valores.length * 0.95)-1][0].toFixed(2),
      max: +valores[valores.length - 1][0].toFixed(2), errores: valores.reduce((n,v)=>n+v[1],0) };
  }
  console.log('PERFIL_K6 ' + JSON.stringify({ instante: new Date().toISOString(),
    eventLoopP95: +(demora.percentile(95)/1e6).toFixed(2), eventLoopMax: +(demora.max/1e6).toFixed(2),
    cpuProcesoPct: cpuPorNucleo(), rssMiB: +(process.memoryUsage.rss()/1048576).toFixed(2),
    heapUsadoMiB: +(process.memoryUsage().heapUsed/1048576).toFixed(2), poolPico, datos }));
  demora.reset();
  muestras.clear();
  poolPico = undefined;
}, 1000).unref();
}

const { AsyncLocalStorage } = require('node:async_hooks');
const { performance } = require('node:perf_hooks');

// El contexto solo contiene una marca. No conserva identidades ni contenido HTTP.
function crearPerfilInicio(registrar) {
  const contexto = new AsyncLocalStorage();
  return {
    esInicio: () => contexto.getStore() === true,
    instalar(servidor) {
      const emitir = servidor.emit;
      servidor.emit = function (evento, ...args) {
        const [peticion, respuesta] = args;
        if (evento !== 'request' || peticion?.method !== 'POST' ||
            peticion.url?.split('?')[0] !== '/api/v1/examenes/iniciar') {
          return emitir.call(this, evento, ...args);
        }
        const inicio = performance.now();
        let registrado = false;
        const terminar = () => {
          if (registrado) return;
          registrado = true;
          registrar('inicio_http', inicio, !respuesta.writableFinished || respuesta.statusCode >= 400);
        };
        respuesta.once('finish', terminar);
        respuesta.once('close', terminar);
        return contexto.run(true, () => emitir.call(this, evento, ...args));
      };
    },
  };
}

function clasificarConsulta(sql) {
  if (/\bFOR\s+UPDATE\b/i.test(sql) && /\bconfiguraciones_simulacro\b/i.test(sql)) {
    return 'pg_bloqueo_configuracion';
  }
  if (/\bFOR\s+UPDATE\b/i.test(sql) && /\bexamenes_rendicion\b/i.test(sql)) {
    return 'pg_bloqueo_examen';
  }
  if (/\bpg_advisory_xact_lock/i.test(sql)) return 'pg_bloqueo_advisory';
  const tabla = /\b(?:FROM|INTO|UPDATE)\s+([a-z_]+)/i.exec(sql)?.[1]?.toLowerCase() ?? 'otra';
  return 'pg_consulta_' + tabla;
}

module.exports = { crearPerfilInicio, clasificarConsulta };

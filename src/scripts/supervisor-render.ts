import type { ChildProcess } from 'node:child_process';

export interface ProcesoRender {
  nombre: string;
  comando: string;
  argumentos: string[];
}

interface HijoSupervisado extends Pick<ChildProcess, 'pid' | 'once' | 'kill'> {}

interface ProcesoPrincipal {
  exitCode?: number;
  on(evento: 'SIGTERM' | 'SIGINT', listener: () => void): unknown;
  removeListener(evento: 'SIGTERM' | 'SIGINT', listener: () => void): unknown;
}

interface DependenciasSupervisor {
  iniciar(proceso: ProcesoRender): HijoSupervisado;
  principal: ProcesoPrincipal;
  informar(mensaje: string): void;
  plazoApagadoMs: number;
  temporizador(callback: () => void, ms: number): ReturnType<typeof setTimeout>;
  cancelarTemporizador(id: ReturnType<typeof setTimeout>): void;
}

const plazoPorDefectoMs = 10_000;

export function supervisarProcesosRender(
  procesos: ProcesoRender[],
  dependencias: Partial<DependenciasSupervisor> = {},
): Promise<void> {
  const iniciar = dependencias.iniciar ?? (proceso => {
    const { spawn } = require('node:child_process') as typeof import('node:child_process');
    return spawn(proceso.comando, proceso.argumentos, {
      stdio: 'inherit',
      env: process.env,
    }) as HijoSupervisado;
  });
  const principal = dependencias.principal ?? process;
  const informar = dependencias.informar ?? (mensaje => console.error(mensaje));
  const plazoApagadoMs = dependencias.plazoApagadoMs ?? plazoPorDefectoMs;
  const temporizador = dependencias.temporizador ?? setTimeout;
  const cancelarTemporizador = dependencias.cancelarTemporizador ?? clearTimeout;

  return new Promise(resolve => {
    const hijos: Array<{ nombre: string; hijo: HijoSupervisado; detenido: boolean }> = [];
    let cerrando = false;
    let temporizadorTerm: ReturnType<typeof setTimeout> | undefined;
    let temporizadorKill: ReturnType<typeof setTimeout> | undefined;

    const limpiar = () => {
      principal.removeListener('SIGTERM', alRecibirSenal);
      principal.removeListener('SIGINT', alRecibirSenal);
      if (temporizadorTerm) cancelarTemporizador(temporizadorTerm);
      if (temporizadorKill) cancelarTemporizador(temporizadorKill);
    };

    const resolverSiTerminaron = () => {
      if (!cerrando || hijos.some(({ detenido }) => !detenido)) return;
      limpiar();
      resolve();
    };

    const iniciarApagado = (codigo: number) => {
      if (codigo !== 0) principal.exitCode = codigo;
      if (cerrando) return;
      cerrando = true;
      for (const proceso of hijos) {
        if (proceso.detenido) continue;
        try {
          proceso.hijo.kill('SIGTERM');
        } catch {
          // El plazo de apagado aplicará SIGKILL si el proceso no termina.
        }
      }
      temporizadorTerm = temporizador(() => {
        for (const proceso of hijos) {
          if (proceso.detenido) continue;
          try {
            proceso.hijo.kill('SIGKILL');
          } catch {
            proceso.detenido = true;
          }
        }
        temporizadorKill = temporizador(() => {
          // SIGKILL ya fue enviado; el supervisor no debe quedar bloqueado.
          for (const proceso of hijos) proceso.detenido = true;
          resolverSiTerminaron();
        }, 1000);
      }, plazoApagadoMs);
      resolverSiTerminaron();
    };

    function alRecibirSenal() {
      iniciarApagado(0);
    }

    principal.on('SIGTERM', alRecibirSenal);
    principal.on('SIGINT', alRecibirSenal);

    for (const proceso of procesos) {
      try {
        const hijo = iniciar(proceso);
        const registro = { nombre: proceso.nombre, hijo, detenido: false };
        hijos.push(registro);
        hijo.once('error', () => {
          informar(`No se pudo iniciar o supervisar el proceso ${proceso.nombre}.`);
          if (hijo.pid === undefined) registro.detenido = true;
          iniciarApagado(1);
          resolverSiTerminaron();
        });
        hijo.once('exit', (codigo, senal) => {
          registro.detenido = true;
          if (!cerrando) {
            informar(`El proceso ${proceso.nombre} terminó inesperadamente (código ${codigo ?? 'nulo'}, señal ${senal ?? 'ninguna'}).`);
            iniciarApagado(codigo && codigo !== 0 ? codigo : 1);
          }
          resolverSiTerminaron();
        });
      } catch {
        informar(`No se pudo iniciar el proceso ${proceso.nombre}.`);
        iniciarApagado(1);
        break;
      }
    }
    resolverSiTerminaron();
  });
}

import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { ProcesoRender, supervisarProcesosRender } from './supervisor-render';

class HijoFalso extends EventEmitter {
  readonly senales: string[] = [];
  readonly pid = 123;

  kill(senal = 'SIGTERM'): boolean {
    this.senales.push(senal);
    return true;
  }
}

const procesos: ProcesoRender[] = ['api', 'worker-separatas', 'worker-resultados'].map(nombre => ({
  nombre,
  comando: 'node',
  argumentos: [`${nombre}.js`],
}));

describe('supervisor de procesos para Render', () => {
  it('inicia todos los procesos y propaga SIGTERM antes de resolver', async () => {
    const principal = new EventEmitter() as EventEmitter & { exitCode?: number };
    const hijos = procesos.map(() => new HijoFalso());
    let indice = 0;
    const iniciar = jest.fn().mockImplementation(() => hijos[indice++]);
    const informar = jest.fn();
    const pendiente = supervisarProcesosRender(procesos, { iniciar, informar, principal, plazoApagadoMs: 100 });

    expect(iniciar).toHaveBeenCalledTimes(3);
    principal.emit('SIGTERM');
    expect(hijos.map(hijo => hijo.senales)).toEqual([['SIGTERM'], ['SIGTERM'], ['SIGTERM']]);
    hijos.forEach(hijo => hijo.emit('exit', null, 'SIGTERM'));
    await pendiente;
    expect(principal.exitCode).toBeUndefined();
  });

  it('detiene los procesos hermanos y marca error si un hijo termina inesperadamente', async () => {
    const principal = new EventEmitter() as EventEmitter & { exitCode?: number };
    const hijos = procesos.map(() => new HijoFalso());
    let indice = 0;
    const iniciar = jest.fn().mockImplementation(() => hijos[indice++] as unknown as ChildProcess);
    const informar = jest.fn();
    const pendiente = supervisarProcesosRender(procesos, { iniciar, informar, principal, plazoApagadoMs: 100 });

    hijos[1].emit('exit', 1, null);
    expect(principal.exitCode).toBe(1);
    expect(hijos[0].senales).toEqual(['SIGTERM']);
    expect(hijos[2].senales).toEqual(['SIGTERM']);
    hijos[0].emit('exit', null, 'SIGTERM');
    hijos[2].emit('exit', null, 'SIGTERM');
    await pendiente;
  });

  it('fuerza el cierre al vencer el plazo de apagado', async () => {
    const principal = new EventEmitter() as EventEmitter & { exitCode?: number };
    const hijos = procesos.map(() => new HijoFalso());
    let indice = 0;
    const iniciar = jest.fn().mockImplementation(() => hijos[indice++] as unknown as ChildProcess);
    const pendiente = supervisarProcesosRender(procesos, { iniciar, informar: jest.fn(), principal, plazoApagadoMs: 5 });

    principal.emit('SIGTERM');
    await pendiente;
    expect(hijos.every(hijo => hijo.senales.includes('SIGKILL'))).toBe(true);
  });

  it('detiene los hermanos si no se puede crear un proceso', async () => {
    const principal = new EventEmitter() as EventEmitter & { exitCode?: number };
    const hijo = new HijoFalso();
    let inicio = 0;
    const lanzar = jest.fn(() => {
      inicio += 1;
      if (inicio === 2) throw new Error('fallo sintético de spawn');
      return hijo as unknown as ChildProcess;
    });
    const pendiente = supervisarProcesosRender(procesos, {
      iniciar: lanzar,
      informar: jest.fn(),
      principal,
      plazoApagadoMs: 100,
    });

    expect(principal.exitCode).toBe(1);
    expect(hijo.senales).toEqual(['SIGTERM']);
    hijo.emit('exit', null, 'SIGTERM');
    await pendiente;
  });
});

import { join } from 'node:path';
import { supervisarProcesosRender } from './supervisor-render';

const procesos = [
  { nombre: 'api', archivo: join(__dirname, '../index.js') },
  { nombre: 'worker-separatas', archivo: join(__dirname, '../worker-separatas.js') },
  { nombre: 'worker-resultados', archivo: join(__dirname, '../worker-resultados.js') },
].map(({ nombre, archivo }) => ({ nombre, comando: process.execPath, argumentos: [archivo] }));

void supervisarProcesosRender(procesos).catch(() => {
  console.error('No fue posible supervisar los procesos de EVALUA-NET.');
  process.exitCode = 1;
});

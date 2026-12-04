import { createReadStream } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { contieneCredenciales } from './evidencia-segura.mjs';

const [directorio] = process.argv.slice(2);
if (!directorio) throw new Error('Indica el directorio de evidencias.');

for (const archivo of await readdir(directorio, { withFileTypes: true })) {
  if (!archivo.isFile()) continue;
  const entrada = createInterface({ input: createReadStream(join(directorio, archivo.name)), crlfDelay: Infinity });
  for await (const linea of entrada) {
    if (contieneCredenciales(linea)) {
      throw new Error('Posible credencial en la evidencia. La ejecución no se incorporó al repositorio.');
    }
  }
}

const resumenPath = join(directorio, 'resumen.json');
let resumen;
try {
  resumen = JSON.parse(await readFile(resumenPath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (resumen?.criteriaVersion) {
  const entorno = await readFile(join(directorio, 'entorno.txt'), 'utf8');
  if (!entorno.split(/\r?\n/).includes(`RENDIMIENTO_CRITERIOS_VERSION=${resumen.criteriaVersion}`)) {
    throw new Error('La versión de criterios no coincide entre resumen y entorno.');
  }
}

import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const argumentos = process.argv.slice(2);
const salidaIndex = argumentos.indexOf('--salida');
const salida = salidaIndex >= 0 ? resolve(argumentos[salidaIndex + 1]) : null;
if (salidaIndex >= 0) argumentos.splice(salidaIndex, 2);
const directorios = argumentos.map(directorio => resolve(directorio));
if (!directorios.length) throw new Error('Indica uno o más directorios de evidencia k6.');

const informes = await Promise.all(directorios.map(async directorio => {
  const nombre = basename(directorio);
  if (!/^vu-\d+-\d{8}-\d{6}$/.test(nombre)) throw new Error('El directorio no identifica una ejecución k6 válida.');
  const resumen = JSON.parse(await readFile(resolve(directorio, 'resumen.json'), 'utf8'));
  const recursos = await readFile(resolve(directorio, 'recursos.txt'), 'utf8').catch(() => '');
  const rutas = ['habitual', 'respuesta', 'ranking'].map(familia => ({
    nombre: familia,
    p95: resumen.metrics?.[`http_req_duration{familia:${familia}}`]?.values?.['p(95)'],
  })).filter(x => Number.isFinite(x.p95));
  const cpu = new Map();
  for (const linea of recursos.split(/\r?\n/)) {
    const [, contenedor, porcentaje] = linea.match(/^\S+\|([^|]+)\|([\d.]+)%\|/) ?? [];
    if (!contenedor || !porcentaje) continue;
    const servicio = contenedor.replace(/^.+?-(?=(?:backend|postgres|redis|rabbitmq|worker-))/, '');
    cpu.set(servicio, Math.max(cpu.get(servicio) ?? 0, Number(porcentaje)));
  }
  return {
    nombre, vus: resumen.metrics?.vus_max?.values?.max ?? 0,
    versionCriterios: resumen.criteriaVersion ?? 'Histórica · versión de criterio no registrada',
    checks: resumen.metrics?.checks?.values?.rate,
    tecnicos: resumen.metrics?.errores_tecnicos?.values?.rate,
    rutas, cpu: [...cpu].map(([servicio, valor]) => ({ servicio, valor })),
  };
}));

function barras(datos, valor, formato, color) {
  if (!datos.length) return '<p>Esta ejecución no contiene la métrica requerida.</p>';
  const maximo = Math.max(...datos.map(valor), 1);
  return `<svg viewBox="0 0 720 ${datos.length * 42 + 12}" role="img" aria-label="Gráfico de barras">
    ${datos.map((fila, i) => {
      const y = i * 42 + 6;
      const ancho = Math.max(1, valor(fila) / maximo * 400);
      return `<text x="0" y="${y + 20}">${escapar(fila.nombre ?? fila.servicio)}</text><rect x="180" y="${y}" width="${ancho}" height="26" fill="${color}"/><text x="590" y="${y + 20}">${escapar(formato(valor(fila)))}</text>`;
    }).join('')}
  </svg>`;
}

function escapar(valor) {
  return String(valor).replace(/[&<>"']/g, letra => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letra]);
}

const tarjetas = informes.map(informe => `<article><h2>${escapar(informe.nombre)} · ${informe.vus} VU</h2>
  <p>Criterios: ${escapar(informe.versionCriterios)}</p>
  <p>Checks: ${Number.isFinite(informe.checks) ? (informe.checks * 100).toFixed(1) + '%' : 'sin dato'} · Errores técnicos: ${Number.isFinite(informe.tecnicos) ? (informe.tecnicos * 100).toFixed(2) + '%' : 'sin dato'}</p>
  <h3>Latencia p95 por flujo (ms)</h3>${barras(informe.rutas, x => x.p95, x => x.toFixed(1) + ' ms', '#1d4ed8')}
  <h3>CPU máxima observada por contenedor</h3>${barras(informe.cpu.map(x => ({ ...x, nombre: x.servicio })), x => x.valor, x => x.toFixed(1) + '%', '#166534')}
  </article>`).join('');
const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Resultados k6 EVALUA-NET</title>
<style>body{font:16px system-ui,sans-serif;background:#f8fafc;color:#0f172a;margin:2rem}main{max-width:1000px;margin:auto}article{background:white;border:1px solid #cbd5e1;border-radius:12px;padding:1rem 1.5rem;margin:1.5rem 0}svg{width:100%;height:auto}svg text{font:14px system-ui,sans-serif;fill:#0f172a}h1{color:#14243a}</style>
<main><h1>EVALUA-NET · métricas observadas de k6</h1><p>Reporte generado únicamente desde resumen.json y recursos.txt de las ejecuciones indicadas; no crea ni estima mediciones.</p>${tarjetas}</main></html>`;
const destino = salida ?? resolve(directorios[0], 'dashboard.html');
await writeFile(destino, html, { encoding: 'utf8', flag: 'wx' });
console.log(`Dashboard creado: ${destino}`);

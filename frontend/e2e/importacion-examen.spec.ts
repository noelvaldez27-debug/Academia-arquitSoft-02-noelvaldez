import { expect, test } from '@playwright/test';

const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url') + '.firma';
const base = '/api/banco-preguntas';
const cuotas = [
  ['razonamiento-verbal', 1, 6], ['lenguaje', 7, 12], ['literatura', 13, 18], ['razonamiento-matematico', 19, 24],
  ['aritmetica', 25, 30], ['algebra', 31, 34], ['geometria', 35, 38], ['trigonometria', 39, 42],
  ['fisica', 43, 48], ['quimica', 49, 54], ['biologia', 55, 60], ['anatomia', 61, 66],
  ['historia-universal', 67, 72], ['historia-del-peru', 73, 78], ['geografia', 79, 84],
  ['economia', 85, 90], ['civica', 91, 95], ['actualidad', 96, 100],
] as const;
const alternativas = { A: 'A sintética', B: 'B sintética', C: 'C sintética', D: 'D sintética', E: 'E sintética' };
const simulacro = { id: 'sim-import-test', nombre: 'Examen sintético importado', duracionMinutos: 120,
  preguntas: [], cantidadPreguntas: 0, sedeId: '2', inicioProgramado: null, finProgramado: null };
const propuestas = cuotas.flatMap(([categoria, desde, hasta]) => Array.from({ length: hasta - desde + 1 }, (_, indice) => {
  const orden = desde + indice;
  return { id: `propuesta-${orden}`, numero: orden, paginaInicio: Math.ceil(orden / 20), cursoId: categoria === 'actualidad' ? null : categoria,
    categoriaId: categoria, ordenRf50: orden, estado: 'PENDIENTE_VALIDACION', claveDetectada: 'C',
    claveConfirmadaBorrador: 'C', revisionExplicitaPor: 11, revisionExplicita: true, advertenciasResueltas: true,
    contenido: { enunciado: `Pregunta sintética ${orden}`, alternativas } };
}));

test('CA-BP28: AS carga, recupera, revisa en grupo e incorpora un examen integral RF50', async ({ page }, testInfo) => {
  const llamadas: string[] = [];
  const importacionId = 'importacion-sintetica-055';
  let importacionConfirmada = false;
  await page.route('**/api/**', async route => {
    const req = route.request(); const url = new URL(req.url()); const ruta = url.pathname; const metodo = req.method();
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: '11', nombre: 'AS sintético', rol: 'ADMINISTRADOR', sedeId: '2' } } });
    if (ruta === `${base}/simulacros/opciones`) return route.fulfill({ json: { datos: [simulacro], pagina: 1, hayMas: false } });
    if (ruta === `${base}/materiales/sede-asignada`) return route.fulfill({ json: { id: '2', nombre: 'Sede de prueba' } });
    if (ruta === `${base}/simulacros/${simulacro.id}/borrador`) return route.fulfill({ json: {
      simulacroId: simulacro.id, sedeId: '2', cicloId: 'ciclo-test', semana: 1, ambitoConfigurado: true,
      cuotasConfiguradas: true, seleccionadas: 0, requeridas: 100, faltantes: 100, excedentes: 0,
      duplicadas: [], ordenValido: true, publicable: false, avancePorcentaje: 0,
      categorias: cuotas.map(([categoriaId, , hasta], index) => ({ categoriaId, nombre: String(index),
        requerida: hasta - cuotas[index][1] + 1, seleccionada: 0, faltante: hasta - cuotas[index][1] + 1, excedente: 0 })) } });
    if (ruta.endsWith('/borrador/revision')) return route.fulfill({ json: { simulacroId: simulacro.id, sedeId: '2', publicado: false, preguntas: [] } });
    if (ruta.includes('/candidatas')) return route.fulfill({ json: { cantidad: 0, seleccion: [], preguntas: [] } });
    if (ruta.endsWith('/actualidad/preguntas')) return route.fulfill({ json: { categoriaId: 'actualidad', preguntas: [] } });
    if (ruta === `${base}/simulacros/${simulacro.id}/importaciones-examen-pdf` && metodo === 'POST') {
      expect(req.headers()['idempotency-key']).toBeTruthy();
      expect(req.headers()['content-type']).toContain('multipart/form-data');
      llamadas.push(`${metodo} carga`);
      return route.fulfill({ status: 202, json: { id: importacionId, estado: 'PENDIENTE_REVISION', duplicada: false } });
    }
    if (ruta === `${base}/importaciones-examen-pdf/${importacionId}` && metodo === 'GET') return route.fulfill({ json: {
      id: importacionId, simulacroId: simulacro.id, sedeId: '2', sha256: 'a'.repeat(64),
      versionExtractor: 'pdf-spatial-2', estado: importacionConfirmada ? 'CONFIRMADA' : 'PENDIENTE_REVISION', propuestas } });
    if (ruta === `${base}/importaciones-examen-pdf/${importacionId}/revision` && metodo === 'PUT') {
      const body = req.postDataJSON(); expect(body.preguntas).toHaveLength(100); llamadas.push(`${metodo} revisión agrupada`);
      return route.fulfill({ json: { guardadas: 100 } });
    }
    if (ruta === `${base}/importaciones-examen-pdf/${importacionId}/confirmar` && metodo === 'POST') {
      const body = req.postDataJSON(); expect(body.preguntas).toHaveLength(100);
      expect(body.preguntas.filter((p: { categoriaId: string }) => p.categoriaId === 'actualidad')).toHaveLength(5);
      llamadas.push(`${metodo} confirmar`); importacionConfirmada = true;
      return route.fulfill({ status: 201, json: { total: 100, duplicada: false } });
    }
    return route.fulfill({ status: 404, json: { error: `Ruta de prueba no configurada: ${metodo} ${ruta}` } });
  });

  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('as@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave sintética');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/panel\/sede\//);
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Rendición de examen' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Rendición de examen' }).getByRole('link', { name: 'Simulacros' }).click();
  await page.getByRole('button', { name: 'Seleccionar preguntas' }).click();
  const region = page.getByRole('region', { name: 'Selección manual de preguntas RF50' });
  await expect(region.getByText('Preguntas seleccionadas: 0 / 100')).toBeVisible();
  await region.getByRole('button', { name: 'Importar examen PDF' }).click();
  const panelImportacion = page.getByRole('region', { name: 'Importar examen PDF' });
  await expect(panelImportacion).toBeVisible();
  await expect(region.getByRole('region', { name: 'Selección de Razonamiento Verbal' })).toHaveCount(0);
  await page.getByLabel('Examen integral PDF (máx. 20 MiB)').setInputFiles({ name: 'examen-sintetico.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') });
  await page.getByRole('button', { name: 'Cargar examen' }).click();
  await expect(panelImportacion.getByText('Detectadas: 100')).toBeVisible();
  await expect(panelImportacion.getByRole('progressbar', { name: 'Preguntas revisadas' })).toHaveAttribute('aria-valuenow', '100');
  await expect(panelImportacion.getByRole('button', { name: 'Importar examen PDF' })).toHaveCount(0);
  await panelImportacion.getByText('Detalles técnicos').click();
  await expect(panelImportacion.getByText(new RegExp(`Importación: ${importacionId}`))).toBeVisible();
  await panelImportacion.getByText('Razonamiento Verbal · cuota 6', { exact: false }).click();
  await expect(panelImportacion.getByRole('article', { name: 'Propuesta 1' }).getByText(/Clave detectada por el extractor: C/)).toBeVisible();
  await panelImportacion.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await panelImportacion.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await panelImportacion.getByText(/Actualidad · cuota 5/).click();
  await expect(panelImportacion.getByText(/Actualidad · cuota 5/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await panelImportacion.getByRole('button', { name: 'Guardar revisión' }).click();
  await expect(panelImportacion.getByText('Revisión guardada: 100 propuestas. Puedes continuar después.')).toBeVisible();
  await panelImportacion.getByRole('button', { name: 'Incorporar las 100 preguntas RF50' }).click();
  await expect(panelImportacion.getByText('Las 100 preguntas quedaron incorporadas y seleccionadas en el borrador.')).toBeVisible();
  expect(llamadas).toEqual(['POST carga', 'PUT revisión agrupada', 'PUT revisión agrupada', 'POST confirmar']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('importacion-examen.png'), fullPage: true });
});

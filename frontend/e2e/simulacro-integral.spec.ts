import { expect, test } from '@playwright/test';

const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url') + '.firma';
const base = '/api/banco-preguntas/simulacros';
const rf50 = [
  ['razonamiento-verbal', 'Razonamiento Verbal', 6], ['lenguaje', 'Lenguaje', 6], ['literatura', 'Literatura', 6],
  ['razonamiento-matematico', 'Razonamiento Matemático', 6], ['aritmetica', 'Aritmética', 6], ['algebra', 'Álgebra', 4],
  ['geometria', 'Geometría', 4], ['trigonometria', 'Trigonometría', 4], ['fisica', 'Física', 6], ['quimica', 'Química', 6],
  ['biologia', 'Biología', 6], ['anatomia', 'Anatomía', 6], ['historia-universal', 'Historia Universal', 6],
  ['historia-del-peru', 'Historia del Perú', 6], ['geografia', 'Geografía', 6], ['economia', 'Economía', 6],
  ['civica', 'Cívica', 5], ['actualidad', 'Actualidad', 5],
] as const;
const alternativas = { A: 'Alternativa sintética A', B: 'Alternativa sintética B', C: 'Alternativa sintética C', D: 'Alternativa sintética D', E: 'Alternativa sintética E' };

function diagnostico(publicable = false) {
  return { simulacroId: 'simulacro-integral-sintetico', sedeId: '2', cicloId: 'ciclo-sintetico', semana: 2,
    ambitoConfigurado: true, cuotasConfiguradas: true, seleccionesFueraDeSemana: 0, seleccionadas: publicable ? 100 : 0,
    requeridas: 100, faltantes: publicable ? 0 : 100, excedentes: 0, duplicadas: [], ordenValido: true,
    publicable, avancePorcentaje: publicable ? 100 : 0,
    categorias: rf50.map(([categoriaId, nombre, requerida]) => ({ categoriaId, nombre, requerida,
      seleccionada: publicable ? requerida : 0, faltante: publicable ? 0 : requerida, excedente: 0 })) };
}

async function iniciarSesion(page: import('@playwright/test').Page, perfil: string) {
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('cuenta-sintetica@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave exclusivamente sintética');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/${perfil}/`));
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function abrirSimulacros(page: import('@playwright/test').Page, perfil: 'general' | 'sede') {
  await page.getByRole('navigation', { name: 'Navegación principal' })
    .getByRole('link', { name: 'Rendición de examen' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Rendición de examen' })
    .getByRole('link', { name: 'Simulacros' }).click();
  await expect(page).toHaveURL(`/panel/${perfil}/rendicion/simulacros`);
}

test('F7.10b: AS crea un borrador, gestiona RF50 por páginas, Actualidad y selección asíncrona', async ({ page }) => {
  const borrador = { id: 'simulacro-integral-sintetico', nombre: 'Simulacro Integral Sintético', duracionMinutos: 90,
    preguntas: [], cantidadPreguntas: 0, sedeId: '2', inicioProgramado: null, finProgramado: null };
  const seleccionadas: Record<string, string[]> = {};
  let creado = false;
  let actualidadRegistrada = false;
  let automaticas = 0;
  const preguntaActualidad = { id: 'actualidad-sintetica', sedeId: '2', enunciado: 'Hecho ficticio de evaluación cívica',
    alternativas, correcta: 'B', fuenteUrl: 'https://example.test/fuente', publicadaEn: '2026-12-01T00:00:00.000Z',
    consultadaEn: '2026-12-02T00:00:00.000Z', sustento: 'Sustento de prueba sintético', ambito:'NACIONAL' };

  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const ruta = url.pathname;
    const method = request.method();
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: 'as-sintetico', nombre: 'Administradora de sede sintética', rol: 'ADMINISTRADOR', sedeId: '2' } } });
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return route.fulfill({ json: { id: '2', nombre: 'Sede Hana sintética' } });
    if (ruta === '/api/usuarios/ciclos') return route.fulfill({ json: [{ id: 'ciclo-sintetico', nombre: 'Ciclo ficticio', cerradoEn: null }] });
    if (ruta === `${base}/opciones` && url.searchParams.get('pagina') === '1') return route.fulfill({ json: { datos: creado ? [borrador] : [], pagina: 1, hayMas: false } });
    if (ruta === base && method === 'POST') {
      expect(request.postDataJSON()).toEqual({ nombre: 'Simulacro Integral Sintético', duracionMinutos: 90, preguntas: [] });
      creado = true;
      return route.fulfill({ status: 201, json: borrador });
    }
    if (ruta.endsWith('/ambito-academico') && method === 'PUT') {
      expect(request.postDataJSON()).toEqual({ sedeId: '2', cicloId: 'ciclo-sintetico', semana: 2 });
      return route.fulfill({ json: {} });
    }
    if (ruta.endsWith('/borrador/revision')) return route.fulfill({ json: { simulacroId: borrador.id, sedeId: '2', publicado: false, preguntas: [] } });
    if (ruta.endsWith('/borrador')) return route.fulfill({ json: diagnostico() });
    if (ruta.endsWith('/candidatas')) {
      const categoria = ruta.split('/').at(-2)!;
      return route.fulfill({ json: { cantidad: rf50.find(([id]) => id === categoria)?.[2] ?? 0,
        seleccion: (seleccionadas[categoria] ?? []).map((preguntaId, index) => ({ preguntaId, numeroVersion: 1, orden: index + 1 })),
        preguntas: [{ preguntaId: `pregunta-${categoria}-1`, numeroVersion: 1, sedeId: '2', cursoId: categoria,
          habilitada: true, estado: 'VALIDADA', enunciado: `Pregunta sintética de ${categoria}`, alternativas }] } });
    }
    if (ruta.endsWith('/seleccion-automatica') && method === 'POST') {
      expect(request.headers()['idempotency-key']).toBeTruthy();
      expect(request.postDataJSON()).toMatchObject({sedeId:'2',modo:'DETERMINISTA'});
      automaticas++;
      return route.fulfill({ status: 202, json: { solicitudId: 'solicitud-automatica-sintetica', estado: 'PENDIENTE',modo:'DETERMINISTA',proveedor:'REGLAS' } });
    }
    if (ruta.endsWith('/seleccion-automatica/solicitud-automatica-sintetica')) return route.fulfill({ json: { solicitudId: 'solicitud-automatica-sintetica', estado: 'COMPLETADA',modo:'DETERMINISTA',proveedor:'REGLAS',cursos:[{cursoId:'razonamiento-verbal',estado:'COMPLETADA',intentos:1,cantidadCandidatas:6,cantidadSeleccionada:2}],actualidad:{estado:'SIN_CANDIDATAS',intentos:0,cantidadCandidatas:0,cantidadSeleccionada:0} } });
    if (ruta.endsWith('/actualidad/preguntas') && method === 'POST') {
      const body = request.postDataJSON();
      expect(body).not.toHaveProperty('consultadaEn');
      actualidadRegistrada = true;
      return route.fulfill({ status: 201, json: { id: preguntaActualidad.id } });
    }
    if (ruta.endsWith('/actualidad/preguntas')) return route.fulfill({ json: { categoriaId: 'actualidad', preguntas: actualidadRegistrada ? [preguntaActualidad] : [] } });
    if (ruta.endsWith('/actualidad/seleccion') && method === 'PUT') return route.fulfill({ json: request.postDataJSON() });
    if (ruta.endsWith('/seleccion') && method === 'PUT') {
      const categoria = ruta.split('/').at(-2)!;
      seleccionadas[categoria] = request.postDataJSON().preguntaIds;
      return route.fulfill({ json: request.postDataJSON() });
    }
    return route.fulfill({ status: 404, json: { error: 'Ruta sintética no configurada' } });
  });

  await iniciarSesion(page, 'sede');
  await abrirSimulacros(page, 'sede');
  const abrirCreacion = page.getByRole('button', { name: 'Crear simulacro integral' });
  await abrirCreacion.focus();
  await page.keyboard.press('Enter');
  const nombre = page.getByLabel('Nombre del simulacro');
  const duracion = page.getByLabel('Duración en minutos');
  await nombre.focus();
  await page.keyboard.press('Tab');
  await expect(duracion).toBeFocused();
  const focoVisible = await duracion.evaluate(elemento => elemento.matches(':focus-visible'));
  expect(focoVisible).toBe(true);
  await page.keyboard.press('Shift+Tab');
  await expect(nombre).toBeFocused();
  await nombre.fill(borrador.nombre);
  await duracion.fill('90');
  await page.getByLabel('Ciclo académico').selectOption('ciclo-sintetico');
  const semana = page.getByLabel('Semana académica');
  await semana.fill('2');
  await page.keyboard.press('Enter');
  await expect(page.getByText(borrador.nombre)).toBeVisible();
  await page.getByRole('button', { name: 'Seleccionar preguntas' }).click();
  const region = page.getByRole('region', { name: 'Selección manual de preguntas RF50' });
  await expect(region.getByText('Preguntas seleccionadas: 0 / 100')).toBeVisible();
  const seleccionRv = region.getByRole('group', { name: 'Selección de Razonamiento Verbal' });
  await expect(region.getByRole('group', { name: /^Selección de / })).toHaveCount(6);
  await expect(seleccionRv).not.toHaveAttribute('open');
  await expect(seleccionRv).toContainText('Requeridas: 6');
  await seleccionRv.locator('summary').click();
  await region.getByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' }).check();
  await seleccionRv.getByRole('button', { name: 'Guardar selección de Razonamiento Verbal' }).click();
  await expect(region.getByText(/Selección de Razonamiento Verbal guardada/)).toBeVisible();
  await region.getByLabel('Modo de selección automática').selectOption('DETERMINISTA');
  await region.getByRole('button', { name: 'Completar déficits' }).click();
  await expect(region.getByText('Selección automática finalizada: 0 / 100 preguntas seleccionadas.')).toBeVisible();
  await expect(region.getByRole('alert').filter({ hasText: '100 preguntas faltantes' })).toBeVisible();
  const detalles = region.getByRole('group', { name: 'Detalles del procesamiento' });
  await expect(detalles).not.toHaveAttribute('open');
  await detalles.locator('summary').click();
  await expect(detalles.getByText(/Modo: Determinista · Proveedor: reglas del servidor/)).toBeVisible();
  expect(automaticas).toBe(1);
  const siguiente = region.getByRole('button', { name: 'Siguiente' });
  await siguiente.focus();
  await page.keyboard.press('Enter');
  await expect(region.getByRole('group', { name: 'Selección de Geometría' })).toContainText('Posiciones 35–38');
  await expect(region.getByText('Preguntas seleccionadas: 0 / 100')).toBeVisible();
  await siguiente.focus();
  await page.keyboard.press('Enter');
  const actualidad = region.getByRole('group', { name: 'Selección de Actualidad' });
  await actualidad.locator('summary').click();
  await expect(actualidad.getByText('Posiciones 96–100', { exact: true })).toBeVisible();
  await page.getByLabel('Enunciado').fill(preguntaActualidad.enunciado);
  for (const letra of ['A', 'B', 'C', 'D', 'E']) await page.getByLabel(`Alternativa ${letra}`).fill(alternativas[letra as keyof typeof alternativas]);
  await page.getByLabel('Clave correcta').selectOption('B');
  await page.getByLabel('URL de la fuente').fill(preguntaActualidad.fuenteUrl);
  await page.getByLabel('Fecha de publicación').fill('2026-12-01');
  await actualidad.getByLabel('Ámbito geográfico (opcional)').selectOption('NACIONAL');
  await page.getByLabel('Sustento').fill(preguntaActualidad.sustento);
  await page.getByRole('button', { name: 'Registrar pregunta' }).click();
  await expect(page.getByText(/fecha de consulta fue asignada por el servidor/)).toBeVisible();
  await actualidad.getByRole('checkbox', { name: `Seleccionar pregunta de Actualidad ${preguntaActualidad.id}` }).check();
  await actualidad.getByRole('button', { name: 'Guardar selección de Actualidad' }).click();
  await expect(page.getByText(/Selección de Actualidad guardada/)).toBeVisible();
});

test('F7.10b: AG supervisa globalmente en lectura y respeta la bandera PDF', async ({ page }) => {
  let mutaciones = 0;
  await page.route('**/api/**', async route => {
    const req = route.request();
    const ruta = new URL(req.url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: 'ag-sintetico', nombre: 'Administradora general sintética', rol: 'ADMINISTRADOR', sedeId: null } } });
    if (req.method() !== 'GET') mutaciones++;
    if (ruta === base) return route.fulfill({ json: { datos: [{ id: 'simulacro-integral-sintetico', nombre: 'Simulacro de otra sede',
      duracionMinutos: 90, cantidadPreguntas: 100, sedeId: '3', inicioProgramado: null, finProgramado: null }], pagina: 1, hayMas: false } });
    if (ruta.endsWith('/borrador')) return route.fulfill({ json: diagnostico() });
    if (ruta.endsWith('/borrador/revision')) return route.fulfill({ json: { simulacroId: 'simulacro-integral-sintetico', sedeId: '3', publicado: false, preguntas: [] } });
    if (ruta.endsWith('/candidatas')) return route.fulfill({ json: { cantidad: 0, seleccion: [], preguntas: [] } });
    if (ruta.endsWith('/sedes')) return route.fulfill({ json: [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }] });
    if (ruta.endsWith('/ciclos')) return route.fulfill({ json: [] });
    if (ruta.endsWith('/estudiantes/opciones')) return route.fulfill({ json: { carreras: [], ciclos: [] } });
    if (ruta === '/api/usuarios') return route.fulfill({ json: { usuarios: [], pagina: 1, limite: 15, total: 0 } });
    if (ruta.endsWith('/cursos')) return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
    if (ruta.endsWith('/temas')) return route.fulfill({ json: [] });
    if (ruta.endsWith('/preguntas')) return route.fulfill({ json: [] });
    return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
  });
  await iniciarSesion(page, 'general');
  await abrirSimulacros(page, 'general');
  await page.getByRole('button', { name: 'Consultar selección' }).click();
  const region = page.getByRole('region', { name: 'Selección manual de preguntas RF50' });
  await expect(region.getByText('Consulta del simulacro')).toBeVisible();
  await expect(region.getByText(/modo de solo lectura/)).toBeVisible();
  await expect(region.getByRole('button', { name: 'Completar déficits' })).toHaveCount(0);
  await expect(region.getByRole('button', { name: 'Publicar simulacro integral' })).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' }).click();
  const tabs = page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' });
  const pdfHabilitado = process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true';
  await expect(tabs.getByRole('link')).toHaveCount(pdfHabilitado ? 5 : 4);
  await expect(tabs.getByRole('link', { name: 'Entregas de docentes' })).toHaveCount(pdfHabilitado ? 1 : 0);
  expect(mutaciones).toBe(0);
});

test('F7.10b: AS revisa, aprueba, programa y publica solo con el borrador confirmado por el servidor', async ({ page }) => {
  const simulacro = { id: 'simulacro-integral-sintetico', nombre: 'Borrador listo sintético', duracionMinutos: 90,
    cantidadPreguntas: 100, preguntas: [], sedeId: '2', inicioProgramado: null, finProgramado: null };
  const original = { categoriaId: 'razonamiento-verbal', preguntaId: 'pregunta-rv-1', numeroVersion: 2, orden: 1,
    estado: 'PENDIENTE_VALIDACION', contenido: { enunciado: 'Pregunta revisada sintética', alternativas, correcta: 'C',
      visuales: { enunciado: [{ tipo: 'formula', texto: 'x² + 1' }] } } };
  let pregunta = { ...original };
  let publicada = false;
  let programada: { inicio: string; fin: string; sedeId: string } | undefined;
  await page.route('**/api/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const ruta = url.pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: 'as-sintetico', nombre: 'Administradora de sede sintética', rol: 'ADMINISTRADOR', sedeId: '2' } } });
    if (ruta === `${base}/opciones`) return route.fulfill({ json: { datos: [simulacro], pagina: 1, hayMas: false } });
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return route.fulfill({ json: { id: '2', nombre: 'Sede Hana sintética' } });
    if (ruta.endsWith('/borrador') && req.method() === 'GET') return route.fulfill({ json: diagnostico(true) });
    if (ruta.endsWith('/borrador/revision')) return route.fulfill({ json: { simulacroId: simulacro.id, sedeId: '2', publicado: publicada, preguntas: [pregunta] } });
    if (ruta.endsWith('/candidatas')) return route.fulfill({ json: { cantidad: 6,
      seleccion: [{ preguntaId: pregunta.preguntaId, numeroVersion: pregunta.numeroVersion, orden: 1 }],
      preguntas: [
        { preguntaId: pregunta.preguntaId, numeroVersion: pregunta.numeroVersion, sedeId: '2', cursoId: 'razonamiento-verbal', habilitada: true,
          estado: 'VALIDADA', enunciado: pregunta.contenido.enunciado, alternativas },
        { preguntaId: 'reemplazo-rv-1', numeroVersion: 1, sedeId: '2', cursoId: 'razonamiento-verbal', habilitada: true,
          estado: 'VALIDADA', enunciado: 'Reemplazo sintético', alternativas },
      ] } });
    if (ruta.endsWith('/versiones/2/aprobar') && req.method() === 'POST') {
      pregunta = { ...pregunta, estado: 'VALIDADA' };
      return route.fulfill({ json: {} });
    }
    if (ruta.endsWith('/programacion') && req.method() === 'PUT') {
      programada = req.postDataJSON();
      expect(programada?.sedeId).toBe('2');
      expect(new Date(programada!.inicio).getTime()).toBeLessThan(new Date(programada!.fin).getTime());
      return route.fulfill({ json: programada });
    }
    if (ruta.endsWith('/publicar') && req.method() === 'POST') { publicada = true; return route.fulfill({ json: { publicado: true } }); }
    return route.fulfill({ status: 404, json: { error: 'Ruta sintética no configurada' } });
  });
  await iniciarSesion(page, 'sede');
  await abrirSimulacros(page, 'sede');
  await page.getByRole('button', { name: 'Seleccionar preguntas' }).click();
  const region = page.getByRole('region', { name: 'Selección manual de preguntas RF50' });
  const revisionRv = region.getByRole('group', { name: 'Revisión de Razonamiento Verbal' });
  await revisionRv.locator('summary').click();
  const item = revisionRv.getByRole('article', { name: /Posición 1 · Razonamiento Verbal/ });
  await item.click();
  await expect(region.getByLabel('Fórmula')).toHaveText('x² + 1');
  await expect(region.getByText('Clave correcta: C')).toBeVisible();
  await region.getByRole('button', { name: 'Aprobar versión V2' }).click();
  await expect(region.getByText('La versión 2 de la posición 1 fue aprobada.')).toBeVisible();
  const inicio = new Date(Date.now() + 60 * 60_000);
  const fin = new Date(inicio.getTime() + 60 * 60_000);
  const local = (fecha: Date) => new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await page.getByLabel('Inicio de rendición').fill(local(inicio));
  await page.getByLabel('Fin de rendición').fill(local(fin));
  await region.getByRole('button', { name: 'Programar ventana' }).click();
  await expect(region.getByText(/Ventana:/)).toBeVisible();
  expect(programada).toBeTruthy();
  const publicar = region.getByRole('button', { name: 'Publicar simulacro integral' });
  await publicar.focus();
  await page.keyboard.press('Enter');
  const dialogo = page.getByRole('dialog', { name: 'Confirmar publicación del simulacro' });
  const cerrar = dialogo.getByRole('button', { name: 'Cerrar Confirmar publicación del simulacro' });
  const cancelar = dialogo.getByRole('button', { name: 'Cancelar' });
  const confirmar = dialogo.getByRole('button', { name: 'Confirmar publicación', exact: true });
  await cancelar.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(cerrar).toBeFocused();
  expect(await cerrar.evaluate(elemento => elemento.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Tab');
  await expect(cancelar).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialogo).toBeHidden();
  await expect(publicar).toBeFocused();
  await page.keyboard.press('Enter');
  await cancelar.focus();
  await page.keyboard.press('Tab');
  await expect(confirmar).toBeFocused();
  expect(await confirmar.evaluate(elemento => elemento.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Enter');
  await expect(region.getByText('Simulacro publicado. Las preguntas y su orden quedan congelados.')).toBeVisible();
  await expect(region.getByRole('button', { name: 'Publicar simulacro integral' })).toHaveCount(0);
  expect(publicada).toBe(true);
});

test('Banco 54: AS incorpora una candidata y continúa hasta revisar y publicar RF50', async ({ page }) => {
  const simulacro = { id: 'simulacro-integral-sintetico', nombre: 'Banco 54 Continuidad', duracionMinutos: 90,
    preguntas: [], cantidadPreguntas: 0, sedeId: '2', inicioProgramado: null, finProgramado: null };
  const idPregunta = 'pregunta-promovida-sintetica';
  const idMaterial = 'material-semanal-sintetico';
  const idCandidata = 'candidata-semanal-sintetica';
  const candidata = { id: idCandidata, numero: 1, pagina: 2, estado: 'SIN_CLAVE', claveDetectada: null,
    claveExplicita: false, observaciones: [], incorporada: false,
    contenido: { enunciado: '¿Cuál es el resultado sintético de 2 + 2?',
      alternativas: { A: '3', B: '4', C: '5', D: '6', E: '7' }, visuales: {} } };
  const pregunta = { categoriaId: 'razonamiento-verbal', preguntaId: idPregunta, numeroVersion: 1, orden: 1,
    estado: 'PENDIENTE_VALIDACION', contenido: { enunciado: candidata.contenido.enunciado,
      alternativas: candidata.contenido.alternativas, correcta: 'B', visuales: {} } };
  const seleccionadas: Record<string, string[]> = {};
  let creada = false, incorporada = false, automatica = false, aprobada = false, publicada = false;
  let vioManualAntesDeSeleccionar = false, guardoProgramacion = false, confirmoPublicacion = false;
  const sendasApi = new Set<string>();

  await page.route('**/api/**', async route => {
    const req = route.request();
    const { pathname: ruta, searchParams } = new URL(req.url());
    const metodo = req.method();
    sendasApi.add(`${metodo} ${ruta}`);
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: 'as-banco54-sintetico', nombre: 'Administradora de sede sintética', rol: 'ADMINISTRADOR', sedeId: '2' } } });
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return route.fulfill({ json: { id: '2', nombre: 'Sede Hana sintética' } });
    if (ruta === '/api/banco-preguntas/planificacion/ciclos' || ruta === '/api/usuarios/ciclos')
      return route.fulfill({ json: [{ id: 'ciclo-sintetico', nombre: 'Ciclo de prueba', cerradoEn: null }] });
    if (ruta === '/api/banco-preguntas/cursos') return route.fulfill({ json: { datos: [{ id: 'razonamiento-verbal', nombre: 'Razonamiento Verbal' }] } });
    if (ruta === '/api/banco-preguntas/materiales/extracciones') return route.fulfill({ json: [{ id: idMaterial,
      sedeId: '2', cicloId: 'ciclo-sintetico', semana: 2, cursoId: 'razonamiento-verbal', cursoNombre: 'Razonamiento Verbal',
      tema: 'Tema sintético', docenteNombre: 'Docente sintético', tipoAsignacion: 'TITULAR_TEORIA', nombreArchivo: 'material-sintetico.pdf',
      estadoExtraccion: 'PROCESADO', motivoExtraccion: null, intentosExtraccion: 1, cantidadCandidatas: 1, creadoEn: '2026-12-01T00:00:00Z' }] });
    if (ruta.endsWith(`/materiales/${idMaterial}/extraccion`) && metodo === 'GET')
      return route.fulfill({ json: { material: { id: idMaterial, nombreArchivo: 'material-sintetico.pdf', cursoNombre: 'Razonamiento Verbal',
        tema: 'Tema sintético', semana: 2, estadoExtraccion: 'PROCESADO', versionExtractor: 'sintetico-1' },
        candidatas: [{ ...candidata, incorporada }] } });
    if (ruta.endsWith(`/candidatas/${idCandidata}/incorporar`) && metodo === 'POST') {
      expect(req.postDataJSON()).toEqual({ claveConfirmada: 'B' }); incorporada = true;
      return route.fulfill({ status: 201, json: { preguntaId: idPregunta, duplicada: false } });
    }
    if (ruta === '/api/banco-preguntas/materiales' && searchParams.has('cicloId')) return route.fulfill({ json: [] });
    if (ruta === '/api/banco-preguntas/simulacros/opciones') return route.fulfill({ json: { datos: creada ? [simulacro] : [], pagina: 1, hayMas: false } });
    if (ruta === '/api/banco-preguntas/simulacros' && metodo === 'POST') {
      expect(req.postDataJSON()).toEqual({ nombre: simulacro.nombre, duracionMinutos: 90, preguntas: [] });
      creada = true; return route.fulfill({ status: 201, json: simulacro });
    }
    if (ruta.endsWith('/ambito-academico') && metodo === 'PUT') return route.fulfill({ json: {} });
    if (ruta.endsWith('/borrador') && metodo === 'GET') {
      if (automatica) return route.fulfill({ json: diagnostico(true) });
      const parcial = diagnostico();
      parcial.seleccionadas = incorporada && Object.values(seleccionadas).some(ids => ids.includes(idPregunta)) ? 1 : 0;
      parcial.faltantes = 100 - parcial.seleccionadas;
      parcial.categorias[0].seleccionada = parcial.seleccionadas;
      parcial.categorias[0].faltante = parcial.categorias[0].requerida - parcial.categorias[0].seleccionada;
      return route.fulfill({ json: parcial });
    }
    if (ruta.endsWith('/borrador/revision') && metodo === 'GET')
      return route.fulfill({ json: { simulacroId: simulacro.id, sedeId: '2', publicado: publicada,
        preguntas: automatica ? [{ ...pregunta, estado: aprobada ? 'VALIDADA' : pregunta.estado }] : [] } });
    if (ruta.endsWith('/actualidad/preguntas') && metodo === 'GET') return route.fulfill({ json: { categoriaId: 'actualidad', preguntas: [] } });
    if (ruta.endsWith('/seleccion') && metodo === 'PUT') {
      const categoria = ruta.split('/').at(-2)!;
      seleccionadas[categoria] = req.postDataJSON().preguntaIds;
      if (categoria === 'razonamiento-verbal') vioManualAntesDeSeleccionar = seleccionadas[categoria].includes(idPregunta);
      return route.fulfill({ json: req.postDataJSON() });
    }
    if (ruta.endsWith('/candidatas') && metodo === 'GET') {
      const categoria = ruta.split('/').at(-2)!;
      return route.fulfill({ json: { cantidad: rf50.find(([id]) => id === categoria)?.[2] ?? 0,
        seleccion: (seleccionadas[categoria] ?? []).map((preguntaId, index) => ({ preguntaId, numeroVersion: 1, orden: index + 1 })),
        preguntas: categoria === 'razonamiento-verbal' && incorporada ? [{ preguntaId: idPregunta, numeroVersion: 1,
          sedeId: '2', cursoId: categoria, habilitada: true, estado: 'VALIDADA', enunciado: candidata.contenido.enunciado,
          alternativas: candidata.contenido.alternativas }] : [] } });
    }
    if (ruta.endsWith('/seleccion-automatica') && metodo === 'POST') {
      expect(req.headers()['idempotency-key']).toBeTruthy();
      expect(req.postDataJSON()).toMatchObject({ sedeId: '2', modo: 'IA' });
      expect(vioManualAntesDeSeleccionar).toBe(true); automatica = true;
      return route.fulfill({ status: 202, json: { solicitudId: 'solicitud-banco54', estado: 'PENDIENTE', modo: 'IA', proveedor: 'SIMULADO' } });
    }
    if (ruta.endsWith('/seleccion-automatica/solicitud-banco54')) return route.fulfill({ json: {
      solicitudId: 'solicitud-banco54', estado: 'COMPLETADA', modo: 'IA', proveedor: 'SIMULADO',
      cursos: rf50.filter(([id]) => id !== 'actualidad').map(([cursoId, , requerida]) => ({ cursoId, estado: 'COMPLETADA',
        intentos: 1, cantidadCandidatas: requerida, cantidadSeleccionada: requerida })),
      actualidad: { estado: 'COMPLETADA', intentos: 1, cantidadCandidatas: 5, cantidadSeleccionada: 5 } } });
    if (ruta.endsWith('/versiones/1/aprobar') && metodo === 'POST') { aprobada = true; return route.fulfill({ json: {} }); }
    if (ruta.endsWith('/programacion') && metodo === 'PUT') { guardoProgramacion = true; return route.fulfill({ json: req.postDataJSON() }); }
    if (ruta.endsWith('/publicar') && metodo === 'POST') { expect(guardoProgramacion).toBe(true); confirmoPublicacion = true; publicada = true; return route.fulfill({ json: { publicado: true } }); }
    return route.fulfill({ status: 404, json: { error: `Ruta sintética no configurada: ${metodo} ${ruta}` } });
  });

  await iniciarSesion(page, 'sede');
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' }).getByRole('link', { name: 'Material académico' }).click();
  const fila = page.getByRole('row', { name: /material-sintetico\.pdf/ });
  await fila.getByRole('button', { name: 'Ver detalle' }).click();
  await page.getByLabel('Confirma la clave correcta').selectOption('B');
  await page.getByRole('button', { name: 'Confirmar clave e incorporar' }).click();
  await expect(page.getByText('Pregunta incorporada al banco con procedencia y clave confirmada.')).toBeVisible();
  await expect(page.getByText('Ya incorporada al banco; no se volverá a crear.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /Cerrar Extracción/ }).click();

  await abrirSimulacros(page, 'sede');
  await page.getByRole('button', { name: 'Crear simulacro integral' }).click();
  await page.getByLabel('Nombre del simulacro').fill(simulacro.nombre);
  await page.getByLabel('Duración en minutos').fill('90');
  await page.getByLabel('Ciclo académico').selectOption('ciclo-sintetico');
  await page.getByLabel('Semana académica').fill('2');
  await page.getByRole('button', { name: 'Crear borrador integral' }).click();
  await expect(page.getByText(simulacro.nombre)).toBeVisible();
  await page.getByRole('button', { name: 'Seleccionar preguntas' }).click();
  const region = page.getByRole('region', { name: 'Selección manual de preguntas RF50' });
  await expect(region.getByText('Preguntas seleccionadas: 0 / 100')).toBeVisible();
  const seleccionRv = region.getByRole('group', { name: 'Selección de Razonamiento Verbal' });
  await expect(seleccionRv).not.toHaveAttribute('open');
  await expect(seleccionRv).toContainText('Requeridas: 6');
  await expect(seleccionRv).toContainText('Seleccionadas: 0');
  await expect(seleccionRv).toContainText('Faltantes: 6');
  await expect(seleccionRv).toContainText('Excedentes: 0');
  await seleccionRv.locator('summary').click();
  await seleccionRv.getByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' }).check();
  await seleccionRv.getByRole('button', { name: 'Guardar selección de Razonamiento Verbal' }).click();
  await expect(region.getByText(/Selección de Razonamiento Verbal guardada/)).toBeVisible();
  await region.getByLabel('Modo de selección automática').selectOption('IA');
  await region.getByRole('button', { name: 'Completar déficits' }).click();
  await expect(region.getByText('Selección automática finalizada: 100 / 100 preguntas seleccionadas.')).toBeVisible();
  const detallesProcesamiento = region.getByRole('group', { name: 'Detalles del procesamiento' });
  await expect(detallesProcesamiento).not.toHaveAttribute('open');
  await expect(detallesProcesamiento.getByText(/Razonamiento Verbal: COMPLETADA/)).not.toBeVisible();
  await detallesProcesamiento.locator('summary').click();
  await expect(detallesProcesamiento.getByText(/Modo: IA simulada · Proveedor: simulado; Gemini real no invocado/)).toBeVisible();
  await expect(detallesProcesamiento.getByText(/Razonamiento Verbal: COMPLETADA/)).toBeVisible();
  await detallesProcesamiento.locator('summary').click();
  await expect(region.getByRole('heading', { name: 'Revisión administrativa' })).toBeVisible();
  await expect(region.getByText('Preguntas seleccionadas: 100 / 100')).toBeVisible();
  const revisionRv = region.getByRole('group', { name: 'Revisión de Razonamiento Verbal' });
  await expect(revisionRv).not.toHaveAttribute('open');
  await revisionRv.locator('summary').click();
  const preguntaRv = revisionRv.getByRole('article', { name: 'Posición 1 · Razonamiento Verbal' });
  await expect(preguntaRv).toBeVisible();
  await preguntaRv.getByRole('button', { name: 'Aprobar versión V1' }).click();
  await expect(region.getByText(/La versión 1 de la posición 1 fue aprobada/)).toBeVisible();
  const inicio = new Date(Date.now() + 60 * 60_000); const fin = new Date(inicio.getTime() + 60 * 60_000);
  const local = (fecha: Date) => new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await page.getByLabel('Inicio de rendición').fill(local(inicio)); await page.getByLabel('Fin de rendición').fill(local(fin));
  await region.getByRole('button', { name: 'Programar ventana' }).click();
  await expect(region.getByText(/Ventana:/)).toBeVisible();
  await region.getByRole('button', { name: 'Publicar simulacro integral' }).click();
  await page.getByRole('dialog', { name: 'Confirmar publicación del simulacro' }).getByRole('button', { name: 'Confirmar publicación', exact: true }).click();
  await expect(region.getByText('Simulacro publicado. Las preguntas y su orden quedan congelados.')).toBeVisible();
  await expect(preguntaRv.getByRole('button', { name: 'Aprobar versión V1' })).toHaveCount(0);
  await expect(region.getByRole('button', { name: 'Corregir pregunta' })).toHaveCount(0);
  expect(incorporada && automatica && publicada && confirmoPublicacion &&
    [...sendasApi].some(ruta => ruta.startsWith('POST /api/banco-preguntas/materiales/') && ruta.endsWith('/incorporar')) &&
    sendasApi.has('POST /api/banco-preguntas/simulacros')).toBe(true);
});

test('F7.10b: docente no recibe la ruta de administración del simulacro', async ({ page }) => {
  let operacionesAdmin = 0;
  await page.route('**/api/**', async route => {
    const req = route.request();
    const ruta = new URL(req.url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: 'docente-sintetico', nombre: 'Docente sintético', rol: 'DOCENTE', sedeId: null } } });
    if (ruta.includes('/simulacros')) operacionesAdmin++;
    if (ruta === '/api/banco-preguntas/mi-curso') return route.fulfill({ json: { id: 'algebra', nombre: 'Álgebra' } });
    return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
  });
  await iniciarSesion(page, 'docente');
  await expect(page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Rendición de examen' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Resultados' })).toHaveCount(0);
  expect(operacionesAdmin).toBe(0);
});

test('solucionario del participante: conserva el nombre y descarga PDF sin mostrar claves en la web', async ({ page }) => {
  const intentoId = 'intento-sintetico';
  const simulacroId = 'simulacro-integral-sintetico';
  let consultoSolucionario = false;
  let clavesEnExamen = false;
  let iniciado = false;
  let finalizado = false;
  await page.route('**/api/**', async route => {
    const req = route.request();
    const ruta = new URL(req.url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: 'postulante-sintetico', nombre: 'Estudiante participante sintético', rol: 'POSTULANTE', sedeId: '2' } } });
    if (ruta === '/api/v1/examenes/simulacros') return route.fulfill({ json: [{ simulacroId, simulacroNombre: 'Simulacro congelado',
      intentoId: iniciado ? intentoId : null, habilitadoEn: null, estado: finalizado ? 'FINALIZADO' : 'DISPONIBLE' }] });
    if (ruta === `/api/v1/resultados/${intentoId}`) return route.fulfill({ json: { estado: 'PROCESADO', examenId: intentoId,
      simulacroId, puntaje: 800, correctas: 80, incorrectas: 20, omitidas: 0, porCurso: [] } });
    if (ruta === `/api/v1/examenes/${intentoId}`) return route.fulfill({ json: { inicio: '2026-12-10T10:00:00Z' } });
    if (ruta === '/api/v1/examenes/iniciar' && req.method() === 'POST') {
      iniciado = true;
      const cuerpo = { id: intentoId, simulacroId, inicio: '2026-12-10T10:00:00Z', vence: '2026-12-10T11:00:00Z',
        cierre: null, estado: 'ACTIVO', tiempoRestanteMs: 60000, respuestas: [],
        preguntas: [{ id: 'pregunta-examen-1', enunciado: 'Pregunta sin clave para estudiante', alternativas }] };
      clavesEnExamen = JSON.stringify(cuerpo).includes('correcta');
      return route.fulfill({ json: cuerpo });
    }
    if (ruta === `/api/v1/examenes/${intentoId}/finalizar`) {
      finalizado = true;
      return route.fulfill({ json: { id: intentoId, estado: 'FINALIZADO', cierre: '2026-12-10T11:00:00Z' } });
    }
    if (ruta.endsWith('/solucionario/pdf')) {
      consultoSolucionario = true;
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-sintético' });
    }
    return route.fulfill({ json: [] });
  });
  await iniciarSesion(page, 'postulante');
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Rendición de examen' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Rendición de examen' }).getByRole('link', { name: 'Rendir examen' }).click();
  await expect(page.getByText('Simulacro congelado')).toBeVisible();
  await page.getByRole('button', { name: 'Ver instrucciones' }).click();
  await page.getByRole('button', { name: 'Comenzar simulacro' }).click();
  await expect(page.getByText('Pregunta sin clave para estudiante')).toBeVisible();
  await expect(page.getByText(/Clave correcta/)).toHaveCount(0);
  expect(clavesEnExamen).toBe(false);
  // El solucionario solo se pide tras la acción explícita en Mi Nota.
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Finalizar intento' }).click();
  await expect(page.getByRole('link', { name: 'Ir a Mi nota' })).toBeVisible();
  await page.getByRole('link', { name: 'Ir a Mi nota' }).click();
  await page.getByLabel('Simulacro realizado').selectOption(intentoId);
  const solucionario = page.getByRole('region', { name: 'Solucionario del simulacro' });
  await expect(solucionario.getByText('Simulacro:')).toBeVisible();
  await expect(solucionario.getByText('Simulacro congelado')).toBeVisible();
  await expect(solucionario.getByRole('button', { name: 'Descargar solucionario PDF' })).toBeVisible();
  expect(consultoSolucionario).toBe(false);
  const descarga = page.waitForEvent('download');
  await solucionario.getByRole('button', { name: 'Descargar solucionario PDF' }).click();
  await expect((await descarga).suggestedFilename()).toBe(`solucionario-${simulacroId}.pdf`);
  await expect(page.getByText(/Pregunta \d+ de 100|Clave correcta:/)).toHaveCount(0);
  expect(consultoSolucionario).toBe(true);
});

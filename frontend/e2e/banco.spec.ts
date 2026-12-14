import { expect, test } from '@playwright/test';

test('el administrador registra una pregunta con cinco alternativas en el banco', async ({ page }, info) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
  const alternativas = { A: 'Opción uno', B: 'Opción dos', C: 'Opción tres', D: 'Opción cuatro', E: 'Opción cinco' };
  const pregunta = { id: 'p1', cursoId: 'c1', enunciado: 'Pregunta sintética existente', alternativas, correcta: 'A', habilitada: true, propuestaId: null };
  const preguntas = [pregunta];
  await page.route('**/api/**', async route => {
    const ruta = new URL(route.request().url()).pathname;
    const metodo = route.request().method();
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token,
      usuario: { id: '1', nombre: 'Administración sintética', rol: 'ADMINISTRADOR', sedeId: null } } });
    if (ruta.endsWith('/sedes')) return route.fulfill({ json: [{ id: '4', nombre: 'Sede sintética' }] });
    if (ruta.endsWith('/cursos')) return route.fulfill({ json: { datos: [{ id: 'c1', nombre: 'Matemática' }], pagina: 1, hayMas: false } });
    if (ruta.endsWith('/temas')) return route.fulfill({ json: [{ id: 'tema1', nombre: 'Álgebra', cursoId: 'c1' }] });
    if (ruta.endsWith('/preguntas') && metodo === 'POST') {
      const datos = route.request().postDataJSON();
      expect(datos).toMatchObject({ alternativas, correcta: 'D', temaId: 'tema1' });
      preguntas.push({ ...pregunta, ...datos, id: 'p2' });
      return route.fulfill({ status: 201, json: preguntas[1] });
    }
    if (ruta.endsWith('/preguntas')) return route.fulfill({ json: {
      datos: preguntas, pagina: 1, limite: 20, total: preguntas.length, hayMas: false,
    } });
    return route.fulfill({ status: 404 });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('admin@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave de prueba');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const menu = page.getByRole('navigation', { name: 'Navegación principal' });
  await menu.getByRole('link', { name: 'Banco de preguntas' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' }).getByRole('link', { name: 'Preguntas' }).click();
  await page.getByRole('combobox', { name: 'Curso', exact: true }).selectOption('c1');
  await page.getByRole('button', { name: 'Nueva pregunta' }).click();
  await page.getByLabel('Enunciado').fill('Pregunta sintética nueva');
  for (const [letra, opcion] of Object.entries(alternativas)) await page.getByLabel('Alternativa ' + letra).fill(opcion);
  await page.getByRole('radio', { name: 'Correcta D' }).check();
  await page.getByRole('combobox', { name: 'Tema', exact: true }).last().selectOption('tema1');
  await page.getByRole('button', { name: 'Guardar pregunta' }).click();
  await expect(page.getByText('Pregunta guardada.')).toBeVisible();
  await expect(page.getByText('Pregunta sintética nueva')).toBeVisible();
  await page.screenshot({ path: info.outputPath('banco.png'), fullPage: true });
});

test('el docente publica material semanal dentro de su curso, sede y planificación asignados', async ({ page }, info) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
  let publicada = false;
  const ciclo = { id: 'ciclo1', nombre: 'Ciclo sintético', iniciaEl: '2026-12-01', terminaEl: '2027-03-01', cerradoEn: null };
  await page.route('**/api/**', async route => {
    const ruta = new URL(route.request().url()).pathname;
    const metodo = route.request().method();
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token,
      usuario: { id: '2', nombre: 'Docente sintético', rol: 'DOCENTE', sedeId: null } } });
    if (ruta.endsWith('/planificacion/ciclos')) return route.fulfill({ json: [ciclo] });
    if (ruta.endsWith('/mis-sedes')) return route.fulfill({ json: [{ id: 's1', nombre: 'Sede sintética', tipoAsignacion: 'TITULAR_TEORIA' }] });
    if (ruta.endsWith('/mi-curso')) return route.fulfill({ json: { id: 'c1', nombre: 'Matemática' } });
    if (ruta.endsWith('/cursos')) return route.fulfill({ json: { datos: [{ id: 'c1', nombre: 'Matemática' }], pagina: 1, hayMas: false } });
    if (ruta.endsWith('/planificacion')) return route.fulfill({ json: [{ id: 'tema1', cursoId: 'c1', tema: 'Funciones', versionTema: 1,
      semana: 1, fechaLimite: null }] });
    if (ruta.endsWith('/materiales') && metodo === 'POST') {
      const cuerpo = route.request().postDataBuffer()?.toString('latin1') ?? '';
      expect(cuerpo).toContain('material-sintetico.pdf');
      expect(cuerpo).toContain('tema1');
      publicada = true;
      return route.fulfill({ status: 201, json: { id: 'material1' } });
    }
    if (ruta.endsWith('/materiales')) return route.fulfill({ json: [] });
    return route.fulfill({ status: 404 });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('docente@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave de prueba');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' }).getByRole('link', { name: 'Material semanal' }).click();
  await expect(page.getByRole('heading', { name: 'Publicar material semanal' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Curso', exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Sede', exact: true }).selectOption('s1');
  await page.getByLabel('Semana').last().selectOption('1');
  await page.getByLabel('Archivo PDF, DOCX, JPG o PNG').setInputFiles({
    name: 'material-sintetico.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-sintetico'),
  });
  await page.getByRole('combobox', { name: 'Tema y versión' }).selectOption('tema1');
  await page.getByRole('button', { name: 'Publicar material' }).click();
  await expect(page.getByText('Material publicado para estudio.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Carga administrativa de material DEMO' })).toHaveCount(0);
  expect(publicada).toBe(true);
  await page.screenshot({ path: info.outputPath('material-semanal.png'), fullPage: true });
});

test('el administrador de sede descarga el cuadernillo de su alcance', async ({ page }) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
  const pdf = Buffer.from('%PDF-1.4 contenido sintetico sin claves');
  let rutaCuadernillo = '';
  await page.route('**/api/**', async route => {
    const ruta = new URL(route.request().url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token,
      usuario: { id: '3', nombre: 'Administración de sede sintética', rol: 'ADMINISTRADOR', sedeId: '4' } } });
    if (ruta.endsWith('/simulacros/opciones')) return route.fulfill({ json: { datos: [
      { id: 'sede-sintetica', nombre: 'Simulacro de sede sintético', duracionMinutos: 30,
        cantidadPreguntas: 1, sedeId: '4' },
    ], pagina: 1, hayMas: false } });
    if (ruta.endsWith('/sede-sintetica/entregas')) return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
    if (ruta.endsWith('/sede-sintetica/cuadernillo.pdf')) {
      rutaCuadernillo = ruta;
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: pdf });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('administracion-sede@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave sintetica');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' }).getByRole('link', { name: 'Entregas de docentes' }).click();
  await page.getByRole('radio', { name: 'Seleccionar preguntas del banco' }).check();
  await page.getByRole('combobox', { name: 'Simulacro', exact: true }).selectOption('sede-sintetica');
  await expect(page.getByRole('button', { name: 'Descargar cuadernillo PDF' })).toBeVisible();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar cuadernillo PDF' }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toBe('cuadernillo.pdf');
  expect(rutaCuadernillo).toBe('/api/banco-preguntas/simulacros/sede-sintetica/cuadernillo.pdf');
  await expect(page.getByText('Cuadernillo descargado.')).toBeVisible();
});

test('mantiene separada la carga administrativa PDF del catálogo de preguntas', async ({ page }) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
  await page.route('**/api/**', async route => {
    const ruta = new URL(route.request().url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token,
      usuario: { id: '1', nombre: 'Administración sintética', rol: 'ADMINISTRADOR', sedeId: null } } });
    if (ruta.endsWith('/sedes')) return route.fulfill({ json: [] });
    if (ruta.endsWith('/ciclos')) return route.fulfill({ json: [] });
    if (ruta.endsWith('/estudiantes/opciones')) return route.fulfill({ json: { carreras: [], ciclos: [] } });
    if (ruta.endsWith('/usuarios')) return route.fulfill({ json: { usuarios: [], total: 0, pagina: 1, limite: 15 } });
    if (ruta.endsWith('/cursos')) return route.fulfill({ json: { datos: [], pagina: 1, limite: 100, total: 0, hayMas: false } });
    if (ruta.endsWith('/simulacros/opciones')) return route.fulfill({ json: { datos: [], pagina: 1, limite: 100, total: 0, hayMas: false } });
    return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('admin@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave sintetica');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' }).getByRole('link', { name: 'Preguntas' }).click();
  await expect(page.getByRole('radio', { name: 'Cargar PDF administrativo' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Catálogo de cursos' })).toBeVisible();
});

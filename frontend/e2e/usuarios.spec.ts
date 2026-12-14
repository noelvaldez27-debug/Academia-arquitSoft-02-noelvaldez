import { expect, test } from '@playwright/test';

async function abrirEstudiantes(page: import('@playwright/test').Page) {
  await expect(page).toHaveURL(/\/panel\/general\/usuarios\/estudiantes$/);
  const ruta = new URL(page.url()).pathname;
  if (!ruta.endsWith('/panel/general/usuarios/estudiantes')) {
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Gestión de usuarios' }).click();
    await page.getByRole('navigation', { name: 'Secciones de Gestión de usuarios' }).getByRole('link', { name: 'Estudiantes' }).click();
  }
}

async function abrirCargasExcel(page: import('@playwright/test').Page) {
  await abrirEstudiantes(page);
  await page.getByRole('navigation', { name: 'Acciones de estudiantes' }).getByRole('link', { name: 'Importar Excel e historial' }).click();
}

test('consulta credenciales y restablece la clave una sola vez con identidad confirmada', async ({ page }) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 90 })).toString('base64url') + '.firma';
  const estudiante = { id: '21', nombre: 'Estudiante Sintético', dni: '12345678', correo: '12345678@sofia.edu',
    rol: 'POSTULANTE', activo: true, sedeId: '2', carrera: 'MEDICINA' };
  let restablecida = false;
  let restablecimientos = 0;
  let consultasHistorial = 0;
  await page.route('**/api/usuarios**', async route => {
    const url = new URL(route.request().url());
    const recurso = url.pathname.replace('/api/usuarios', '');
    if (recurso === '/login') return route.fulfill({ json: { token, usuario: {
      id: '8', nombre: 'Administración sintética', correo: 'admin@example.test', rol: 'ADMINISTRADOR', sedeId: '2',
    } } });
    if (recurso === '/sedes') return route.fulfill({ json: [{ id: '2', nombre: 'Sede sintética' }] });
    if (recurso === '/ciclos') return route.fulfill({ json: [] });
    if (recurso === '/estudiantes/opciones') return route.fulfill({ json: { carreras: ['MEDICINA'], ciclos: [] } });
    if (recurso.startsWith('/estudiantes/21/credenciales/historial')) {
      consultasHistorial++;
      return route.fulfill({ json: { estado: { cambioObligatorio: restablecida, venceEn: restablecida ? '2030-01-02T03:04:05Z' : null },
        eventos: restablecida ? [{ id: '1', evento: 'RESTABLECIMIENTO_ADMINISTRATIVO', creadoEn: '2030-01-01T00:00:00Z',
          actor: { id: '8', nombre: 'Administración sintética' } }] : [], paginacion: { pagina: 1, limite: 20, total: restablecida ? 1 : 0 } } });
    }
    if (recurso === '/estudiantes/21/password/restablecer' && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ identidadVerificada: true });
      restablecimientos++;
      restablecida = true;
      return route.fulfill({ headers: { 'Cache-Control': 'private, no-store' }, json: {
        passwordTemporal: 'clave-temporal-ficticia', venceEn: '2030-01-02T03:04:05Z',
      } });
    }
    if (route.request().method() === 'GET') return route.fulfill({ json: { usuarios: [estudiante], total: 1, pagina: 1, limite: 15 } });
    return route.fulfill({ status: 204 });
  });

  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('admin@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave ficticia');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await abrirEstudiantes(page);
  await page.getByRole('button', { name: 'Detalles' }).click();
  const detalle = page.getByRole('dialog', { name: 'Detalles del estudiante' });
  const abrirHistorial = detalle.getByRole('button', { name: 'Historial de credenciales' });
  await abrirHistorial.click();
  const historial = page.getByRole('dialog', { name: 'Historial de credenciales de Estudiante Sintético' });
  await expect(page.getByText('Sin registro disponible.')).toBeVisible();
  await historial.getByRole('button', { name: 'Cerrar Historial de credenciales de Estudiante Sintético' }).click();
  await expect(abrirHistorial).toBeFocused();
  await detalle.getByRole('button', { name: 'Restablecer contraseña' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Restablecer contraseña de Estudiante Sintético' });
  const confirmar = dialogo.getByRole('checkbox');
  await expect(dialogo.getByRole('button', { name: 'Restablecer y mostrar clave temporal' })).toBeDisabled();
  await confirmar.check();
  await dialogo.getByRole('button', { name: 'Restablecer y mostrar clave temporal' }).click();
  const secreto = page.getByRole('dialog', { name: 'Contraseña temporal de Estudiante Sintético' });
  const salidaTemporal = secreto.getByRole('status', { name: 'Contraseña temporal', exact: true });
  await expect(salidaTemporal).toHaveText('••••••••');
  await secreto.getByRole('button', { name: 'Mostrar contraseña temporal', exact: true }).click();
  await expect(salidaTemporal).toHaveText('clave-temporal-ficticia');
  await secreto.getByRole('button', { name: 'Ocultar contraseña temporal', exact: true }).click();
  await expect(salidaTemporal).toHaveText('••••••••');
  await expect(page.getByText('clave-temporal-ficticia', { exact: true })).toHaveCount(0);
  await secreto.getByRole('button', { name: 'Cerrar y borrar' }).click();
  await expect(secreto).toHaveCount(0);
  expect(restablecimientos).toBe(1);
  await detalle.getByRole('button', { name: 'Historial de credenciales' }).click();
  await expect(page.getByText('RESTABLECIMIENTO ADMINISTRATIVO')).toBeVisible();
  expect(consultasHistorial).toBeGreaterThanOrEqual(2);
});

test('el administrador de sede registra, cambia condición y archiva en su sede', async ({ page }, info) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 90 })).toString('base64url') + '.firma';
  const cicloId = 'ciclo-sintetico';
  const alumno = { id: '20', nombre: 'Estudiante sintético', dni: '87654321', correo: 'cuenta@example.test',
    rol: 'POSTULANTE', activo: true, sedeId: '2', carrera: 'Ingeniería', condicion: 'MATRICULADO',
    ciclos: [{ id: cicloId, nombre: 'Ciclo sintético', vinculado: true }] };
  let registrado = false;
  let archivado = false;
  await page.route('**/api/usuarios**', async route => {
    const url = new URL(route.request().url());
    const recurso = url.pathname.replace('/api/usuarios', '');
    if (recurso === '/login') return route.fulfill({ json: { token, usuario: { id: '10', nombre: 'Sede sintética',
      correo: 'sede@example.test', rol: 'ADMINISTRADOR', sedeId: '2' } } });
    if (recurso === '/sedes') return route.fulfill({ json: [{ id: '2', nombre: 'Sede de prueba' }, { id: '3', nombre: 'Otra sede' }] });
    if (recurso === '/ciclos') return route.fulfill({ json: [{ id: cicloId, nombre: 'Ciclo sintético', cerradoEn: null }] });
    if (recurso === '/estudiantes/opciones') return route.fulfill({ json: { carreras: ['INGENIERÍA'], ciclos: [{ id: cicloId, nombre: 'Ciclo sintético' }] } });
    if (recurso === '/estudiantes') {
      expect(route.request().postDataJSON()).toMatchObject({ sedeId: '2', dni: alumno.dni, cicloId });
      registrado = true;
      return route.fulfill({ status: 201, json: { id: alumno.id, cicloResultado: 'creada' } });
    }
    if (recurso === '/estudiantes/archivar') {
      expect(route.request().postDataJSON()).toEqual({ ids: [alumno.id] });
      archivado = true;
      return route.fulfill({ json: { archivados: 1 } });
    }
    expect(url.searchParams.get('rol')).toBe('POSTULANTE');
    const mostrar = registrado && (archivado === (url.searchParams.get('estado') === 'ARCHIVADO'));
    return route.fulfill({ json: { usuarios: mostrar ? [{ ...alumno, activo: !archivado, estado: archivado ? 'ARCHIVADO' : 'ACTIVO' }] : [], total: mostrar ? 1 : 0, pagina: 1, limite: 15 } });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('sede@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave de prueba');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await abrirEstudiantes(page);
  await expect(page.getByLabel('Tipo de usuario')).toHaveCount(0);
  await page.getByRole('button', { name: 'Registrar estudiante' }).click();
  const registro = page.getByRole('dialog', { name: 'Registrar o recuperar estudiante' });
  await registro.getByLabel('Nombre', { exact: true }).fill(alumno.nombre);
  await registro.getByLabel('DNI', { exact: true }).fill(alumno.dni);
  await registro.getByLabel('Carrera', { exact: true }).fill(alumno.carrera);
  await registro.getByRole('combobox', { name: 'Ciclo académico', exact: true }).selectOption(cicloId);
  await registro.getByRole('button', { name: 'Guardar registro' }).click();
  await expect(page.getByRole('cell', { name: /^Estudiante sintético/ })).toBeVisible();
  const fila = page.getByRole('row', { name: /Estudiante sintético/ });
  await fila.getByRole('button', { name: 'Detalles' }).click();
  const detalle = page.getByRole('dialog', { name: 'Detalles del estudiante' });
  await expect(detalle.getByText('Condición académica: MATRICULADO', { exact: true })).toBeVisible();
  await expect(detalle.getByText('Ciclo sintético · Vinculado', { exact: true })).toBeVisible();
  await expect(detalle.getByLabel('Condición académica')).toHaveCount(0);
  await expect(fila).toBeVisible();
  await page.screenshot({ path: info.outputPath('estudiantes.png'), fullPage: true });
  await detalle.getByRole('button', { name: 'Archivar estudiante' }).click();
  await page.getByRole('dialog', { name: 'Confirmar archivado' }).getByRole('button', { name: 'Confirmar archivado', exact: true }).click();
  await page.getByLabel('Solo archivados').check();
  const filaArchivada = page.getByRole('row', { name: /Estudiante sintético/ });
  await expect(filaArchivada).toContainText('Archivado');
  await filaArchivada.getByRole('button', { name: 'Detalles' }).click();
  const detallesArchivado = page.getByRole('dialog', { name: 'Detalles del estudiante' });
  await expect(detallesArchivado.getByText('ARCHIVADO', { exact: true })).toBeVisible();
  await detallesArchivado.getByRole('button', { name: 'Recuperar por DNI', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Registrar o recuperar estudiante' }).getByLabel('DNI', { exact: true })).toHaveValue(alumno.dni);
});

test('la carga Excel muestra progreso real y permite elegir el historial', async ({ page }, info) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 90 })).toString('base64url') + '.firma';
  const id = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
  let subida = false;
  let consultas = 0;
  let liberarCompletada!: () => void;
  const finalizacionLiberada = new Promise<void>(resolve => { liberarCompletada = resolve; });
  await page.route('**/api/usuarios**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/login')) return route.fulfill({ json: { token, usuario: { id: '1', nombre: 'Administración de prueba', rol: 'ADMINISTRADOR', sedeId: null } } });
    if (url.pathname.endsWith('/sedes')) return route.fulfill({ json: [] });
    if (url.pathname.endsWith('/ciclos')) return route.fulfill({ json: [{ id: 'ciclo', nombre: 'Ciclo sintético', cerradoEn: null }] });
    if (url.pathname.endsWith('/estudiantes/opciones')) return route.fulfill({ json: { carreras: [], ciclos: [] } });
    if (url.pathname === '/api/usuarios') return route.fulfill({ json: { usuarios: [], total: 0, pagina: 1, limite: 15 } });
    if (url.pathname === '/api/usuarios/cargas-masivas' && route.request().method() === 'GET') return route.fulfill({ json: { cargas: subida ? [{ id, creadaEl: '2026-11-26T12:00:00Z', estado: 'PENDIENTE', propia: true }] : [], pagina: 1, hayMas: false } });
    if (route.request().method() === 'POST') {
      expect(url.searchParams.get('cicloId')).toBe('ciclo');
      subida = true;
      return route.fulfill({ status: 202, json: { id } });
    }
    if (url.pathname.endsWith(id)) {
      consultas++;
      if (consultas > 1) await finalizacionLiberada;
      return route.fulfill({ json: {
        id, estado: consultas === 1 ? 'PROCESANDO' : 'COMPLETADA', totalFilas: 3, creadas: 1, recuperadas: 1,
        yaExistian: 0, rechazadas: 1, errores: [{ fila: 3, motivo: 'DNI inválido' }], avisos: [],
      } });
    }
    return route.fulfill({ json: { cargas: subida ? [{ id, creadaEl: '2026-11-26T12:00:00Z', estado: 'PENDIENTE', propia: true }] : [], pagina: 1, hayMas: false } });
  });
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('admin@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave de prueba');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await abrirCargasExcel(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'sintetico.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('respuesta simulada'),
  });
  await expect(page.getByLabel('Ciclo académico destino')).toHaveValue('ciclo');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Enviar archivo' }).click();
  const detalle = page.getByRole('region', { name: 'Detalle de carga' });
  await expect(detalle.getByText('Procesando', { exact: true })).toBeVisible();
  liberarCompletada();
  await expect(detalle.getByText('Completada', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(detalle.getByText('Fila 3 · DNI inválido')).toBeVisible();
  expect(consultas).toBe(2);
  await expect(page.getByRole('region', { name: 'Historial de cargas' }).getByRole('button', { name: /Pendiente/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath('cargas.png'), fullPage: true });
});

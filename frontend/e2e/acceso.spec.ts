import { expect, test } from '@playwright/test';

test('protege rutas, muestra el panel del rol y deja una captura local', async ({ page }, info) => {
  const exp = Math.floor(Date.now() / 1000) + 60;
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp })).toString('base64url') + '.firma';
  await page.route('**/api/**', route => {
    const ruta = new URL(route.request().url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: {
      token,
      usuario: { id: '1', nombre: 'Docente de ejemplo', correo: 'docente@example.test', rol: 'DOCENTE', sedeId: null },
    } });
    if (ruta.endsWith('/mi-curso')) return route.fulfill({ json: { id: 'c1', nombre: 'Matemática' } });
    if (ruta.endsWith('/mis-sedes')) return route.fulfill({ json: [{ id: 's1', nombre: 'Sede sintética', tipoAsignacion: 'TITULAR_TEORIA' }] });
    if (ruta.endsWith('/planificacion/ciclos')) return route.fulfill({ json: [] });
    return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
  });
  await page.goto('/panel/general/usuarios');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('acceso.png'), fullPage: true });
  await page.getByLabel('Correo institucional').fill('docente@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave local de prueba');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/panel\/docente\/banco\/planificacion$/);
  await expect(page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('panel.png'), fullPage: true });
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' }).click();
  const secciones = page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' });
  await expect(secciones.getByRole('link', { name: 'Planificación académica' })).toBeVisible();
  await secciones.getByRole('link', { name: 'Material semanal' }).click();
  await expect(page.getByRole('heading', { name: 'Material semanal', level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Publicar material semanal' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

test('ofrece un error recuperable si la API falla', async ({ page }) => {
  await page.route('**/api/usuarios/login', route => route.fulfill({ status: 503 }));
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('docente@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave local de prueba');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('alert')).toContainText('servicio no está disponible');
});

import { expect, test } from '@playwright/test';

const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url') + '.firma';
const base = '/api/banco-preguntas';
const borrador = { id: 'borrador-rf62-sintetico', nombre: 'Borrador RF62 sintético', duracionMinutos: 60,
  preguntas: ['pregunta-seleccionada-sintetica'], cantidadPreguntas: 1, sedeId: '2', cicloId: 'ciclo-sintetico',
  semana: 1, inicioProgramado: null, finProgramado: null, puedeEditar: true, puedeEliminar: true };

async function iniciarSesion(page: import('@playwright/test').Page, rol: 'sede' | 'general') {
  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('cuenta-sintetica@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave sintética');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/${rol}/`));
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Rendición de examen' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Rendición de examen' }).getByRole('link', { name: 'Simulacros' }).click();
}

test('RF62: AS edita su borrador, preserva la selección y confirma su retiro lógico', async ({ page }) => {
  let retirado = false;
  let actualizacion: unknown;
  let retiroConfirmado = false;
  await page.route('**/api/**', async route => {
    const request = route.request();
    const ruta = new URL(request.url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: '11', nombre: 'AS sintético', rol: 'ADMINISTRADOR', sedeId: '2' } } });
    if (ruta === `${base}/materiales/sede-asignada`) return route.fulfill({ json: { id: '2', nombre: 'Central sintética' } });
    if (ruta === '/api/usuarios/ciclos') return route.fulfill({ json: [{ id: 'ciclo-sintetico', nombre: 'Ciclo sintético', cerradoEn: null }] });
    if (ruta === `${base}/simulacros/opciones`) return route.fulfill({ json: {
      datos: retirado ? [] : [borrador], pagina: 1, hayMas: false } });
    if (ruta === `${base}/simulacros/${borrador.id}` && request.method() === 'GET') return route.fulfill({ json: borrador });
    if (ruta === `${base}/simulacros/${borrador.id}` && request.method() === 'PUT') {
      actualizacion = request.postDataJSON();
      return route.fulfill({ json: { ...borrador, nombre: 'Borrador editado', duracionMinutos: 90 } });
    }
    if (ruta === `${base}/simulacros/${borrador.id}` && request.method() === 'DELETE') {
      retiroConfirmado = true; retirado = true;
      return route.fulfill({ json: { id: borrador.id, eliminado: true } });
    }
    return route.fulfill({ status: 404, json: { error: 'Ruta sintética no prevista' } });
  });

  await iniciarSesion(page, 'sede');
  await expect(page.getByText('Borrador RF62 sintético')).toBeVisible();
  await page.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Nombre del simulacro').fill('Borrador editado');
  await page.getByLabel('Duración en minutos').fill('90');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect.poll(() => actualizacion).toEqual({ nombre: 'Borrador editado', duracionMinutos: 90,
    sedeId: '2', preguntas: ['pregunta-seleccionada-sintetica'] });

  await page.getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByRole('dialog', { name: 'Confirmar eliminación del borrador' })).toBeVisible();
  expect(retiroConfirmado).toBe(false);
  await page.getByRole('button', { name: 'Confirmar eliminación', exact: true }).click();
  await expect(page.getByText('El borrador se retiró de la lista. Sus relaciones e historial se conservaron.')).toBeVisible();
  expect(retiroConfirmado).toBe(true);
});

test('RF52/CA-BP29: AG supervisa globalmente sin controles de edición ni retiro', async ({ page }) => {
  await page.route('**/api/**', async route => {
    const request = route.request();
    const ruta = new URL(request.url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
      id: '1', nombre: 'AG sintético', rol: 'ADMINISTRADOR', sedeId: null } } });
    if (ruta === `${base}/simulacros`) return route.fulfill({ json: { datos: [{ ...borrador,
      puedeEditar: false, puedeEliminar: false }], pagina: 1, hayMas: false } });
    return route.fulfill({ status: 404, json: { error: 'Ruta sintética no prevista' } });
  });
  await iniciarSesion(page, 'general');
  await expect(page.getByText('Borrador RF62 sintético')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Eliminar' })).toHaveCount(0);
});

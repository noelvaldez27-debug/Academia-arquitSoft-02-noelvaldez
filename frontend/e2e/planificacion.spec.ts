import { expect, test } from '@playwright/test';

const cicloId = '11111111-1111-4111-8111-111111111111';
const ciclo = { id: cicloId, nombre: 'Ciclo sintético', iniciaEl: '2026-12-07', terminaEl: '2026-12-19', cerradoEn: null };
const cursos = ['Álgebra','Aritmética','Geometría','Trigonometría','Física','Química','Biología','Anatomía','Lenguaje','Literatura','Historia','Geografía','Economía','Filosofía','Psicología','Educación Cívica','Actualidad']
  .map((nombre, i) => ({ id: `curso-${i + 1}`, nombre }));

test('AG importa planificación común con preview y confirmación explícita', async ({ page }) => {
  const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
  let multipart = false; let confirmada = false;
  await page.route('**/api/**', async route => {
    const request = route.request(); const ruta = new URL(request.url()).pathname;
    if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: { id: '10', nombre: 'Admin sintético', rol: 'ADMINISTRADOR', sedeId: null } } });
    if (ruta === '/api/usuarios/sedes') return route.fulfill({ json: [] });
    if (ruta === '/api/usuarios') return route.fulfill({ json: { usuarios: [], total: 0, pagina: 1, limite: 15 } });
    if (ruta === '/api/usuarios/estudiantes/opciones') return route.fulfill({ json: { carreras: [], ciclos: [] } });
    if (ruta === '/api/banco-preguntas/cursos') return route.fulfill({ json: { datos: cursos } });
    if (ruta.endsWith('/planificacion/ciclos')) return route.fulfill({ json: [ciclo] });
    if (ruta.endsWith('/planificacion/excel/previsualizar')) {
      multipart = request.headers()['content-type']?.startsWith('multipart/form-data; boundary=') ?? false;
      return route.fulfill({ json: { id: 'preview-sintetico', expiraEn: '2026-12-07T22:00:00Z', semanas: [1,2], errores: [],
        filas: [{ fila: 2, celdaOrigen: 'B2', semana: 1, cursoNombre: 'Álgebra', tema: 'Funciones', estado: 'NUEVO' }] } });
    }
    if (ruta.endsWith('/preview-sintetico/confirmar')) { confirmada = true; return route.fulfill({ json: { creadas: 1, sinCambios: 0 } }); }
    if (ruta.endsWith('/planificacion')) return route.fulfill({ json: [] });
    return route.fulfill({ json: [] });
  });

  await page.goto('/acceso');
  await page.getByLabel('Correo institucional').fill('admin@sintetico.invalid');
  await page.getByLabel('Contraseña', { exact: true }).fill('clave sintética');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/panel\/general\/usuarios\/estudiantes$/);
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas' }).click();
  await page.getByRole('navigation', { name: 'Secciones de Banco de preguntas' }).getByRole('link', { name: 'Planificación académica' }).click();
  await page.getByRole('button', { name: 'Importar planificación Excel' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Importar planificación Excel' });
  await expect(dialogo.getByRole('button', { name: 'Validar y previsualizar' })).toBeDisabled();
  await dialogo.locator('input[type="file"]').setInputFiles({ name: 'plan-sintetico.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('solo fixture sintético') });
  await expect(dialogo.getByText(/plan-sintetico\.xlsx/)).toBeVisible();
  await dialogo.getByRole('button', { name: 'Validar y previsualizar' }).click();
  await expect(dialogo.getByRole('region', { name: 'Filas de la vista previa' })).toContainText('B2');
  await expect(dialogo.getByLabel('Resumen de validación')).toContainText('Nuevos: 1');
  await dialogo.getByRole('button', { name: 'Confirmar importación' }).click();
  await expect(page.getByRole('status')).toContainText('Importación aplicada: 1 temas nuevos');
  expect(multipart).toBe(true);
  expect(confirmada).toBe(true);
});

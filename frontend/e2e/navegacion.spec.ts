import { expect, test } from '@playwright/test';

const perfiles = [
  { ruta: 'general', rol: 'ADMINISTRADOR', sedeId: null, destinos: [
    ['usuarios', 'Usuarios'], ['docentes', 'Docentes'], ['cargas', 'Cargas Excel'], ['sedes', 'Sedes'],
    ['ciclos', 'Ciclos académicos'], ['banco', 'Banco de preguntas'], ['separatas', 'Separatas'],
    ['simulacros', 'Simulacros'], ['reportes', 'Reportes'], ['analitica', 'Analítica'],
  ], denegados: [] },
  { ruta: 'sede', rol: 'ADMINISTRADOR', sedeId: '1', destinos: [
    ['estudiantes', 'Estudiantes'], ['docentes', 'Docentes'], ['cargas', 'Cargas Excel'], ['sedes', 'Sedes'],
    ['ciclos', 'Ciclos académicos'], ['banco', 'Banco de preguntas'], ['simulacros', 'Simulacros'],
    ['reportes', 'Reportes'], ['analitica', 'Analítica'],
  ], denegados: ['usuarios'] },
  { ruta: 'docente', rol: 'DOCENTE', sedeId: null, destinos: [
    ['banco', 'Banco de preguntas'], ['separatas', 'Separatas'], ['desempeno', 'Desempeño del grupo'],
  ],
    denegados: ['usuarios', 'ciclos', 'simulacros'] },
  { ruta: 'postulante', rol: 'POSTULANTE', sedeId: '1', destinos: [
    ['simulacros', 'Simulacros'], ['nota', 'Mi nota'], ['ranking', 'Mi posición'], ['historial', 'Mi historial'],
    ['recomendacion', 'Recomendación'],
  ], denegados: ['usuarios', 'reportes', 'analitica'] },
];

for (const perfil of perfiles) {
  test('abre los destinos del perfil ' + perfil.ruta, async ({ page }) => {
    const errores: string[] = [];
    page.on('pageerror', error => errores.push(error.message));
    const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
    await page.route('**/api/**', route => {
      const ruta = new URL(route.request().url()).pathname;
      if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
        id: 'demo', nombre: 'Cuenta sintética', rol: perfil.rol, sedeId: perfil.sedeId,
      } } });
      if (ruta.endsWith('/estadisticas')) return route.fulfill({ json: {
        intentosSinSedeHistorica: 0, porCurso: [], porTema: [], porPregunta: [],
      } });
      if (ruta.endsWith('/mi-historial')) return route.fulfill({ json: { historial: [], porCurso: [] } });
      if (ruta === '/api/usuarios/docentes/mis-sedes') return route.fulfill({ json: [] });
      if (ruta === '/api/banco-preguntas/mi-curso') return route.fulfill({ json: { id: 'algebra-sintetica', nombre: 'Álgebra sintética' } });
      if (ruta.startsWith('/api/banco-preguntas/mi-curso/temas') ||
          ruta.startsWith('/api/banco-preguntas/mi-curso/preguntas') ||
          ruta.startsWith('/api/banco-preguntas/mi-curso/sedes') ||
          ruta.startsWith('/api/banco-preguntas/mi-curso/simulacros')) return route.fulfill({ json: [] });
      if (ruta === '/api/usuarios') return route.fulfill({ json: { usuarios: [], pagina: 1, limite: 20, total: 0 } });
      if (ruta.endsWith('/cargas-masivas')) return route.fulfill({ json: { cargas: [], pagina: 1, hayMas: false } });
      if (ruta.endsWith('/sedes') || ruta.endsWith('/ciclos') || ruta.startsWith('/api/v1/examenes')) {
        return route.fulfill({ json: [] });
      }
      return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
    });
    await page.goto('/acceso');
    await page.getByLabel('Correo institucional').fill('cuenta@example.test');
    await page.getByLabel('Contraseña', { exact: true }).fill('clave local de prueba');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(new RegExp('/panel/' + perfil.ruta + '$'));
    const menu = page.getByRole('navigation');
    await expect(menu.getByRole('link')).toHaveCount(perfil.destinos.length + 2);
    await expect(menu.getByRole('link', { name: 'Inicio', exact: true })).toHaveAttribute('href', '/panel/' + perfil.ruta);
    await expect(menu.getByRole('link', { name: 'Mi cuenta', exact: true })).toHaveAttribute('href', '/panel/' + perfil.ruta + '/cuenta');
    await expect(menu.getByRole('link', { name: 'Usuarios', exact: true })).toHaveCount(perfil.ruta === 'general' ? 1 : 0);
    for (const [ruta, titulo] of perfil.destinos) {
      const enlace = menu.getByRole('link', { name: titulo, exact: true });
      await expect(enlace).toHaveAttribute('href', '/panel/' + perfil.ruta + '/' + ruta);
      await enlace.click();
      await expect(page.getByRole('heading', { level: 1, name: titulo, exact: true })).toBeVisible();
      await expect(page.getByText('Esta sección se habilitará en su fase de desarrollo.')).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    for (const ruta of perfil.denegados) {
      await page.evaluate(destino => {
        window.history.pushState({}, '', destino);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, '/panel/' + perfil.ruta + '/' + ruta);
      await expect(page.getByRole('heading', { name: 'Página no disponible' })).toBeVisible();
    }
    expect(errores).toEqual([]);
  });
}

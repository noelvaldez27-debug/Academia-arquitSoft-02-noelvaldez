import { expect, test } from '@playwright/test';

const perfiles = [
  { ruta: 'general', rol: 'ADMINISTRADOR', sedeId: null, modulos: [
    ['usuarios', 'Gestión de usuarios', [['estudiantes', 'Estudiantes'], ['docentes', 'Docentes'], ['administradores', 'Administradores'], ['sedes', 'Sedes'], ['ciclos', 'Ciclos académicos']]],
    ['banco', 'Banco de preguntas', [['preguntas', 'Preguntas'], ['planificacion', 'Planificación académica'], ['materiales', 'Material académico'], ['seguimiento', 'Seguimiento semanal'], ['entregas', 'Entregas de docentes']]],
    ['rendicion', 'Rendición de examen', [['simulacros', 'Simulacros']]],
    ['resultados', 'Resultados', [['resultados', 'Resultados']]],
    ['ranking-reportes', 'Ranking y reportes', [['ranking', 'Ranking']]],
    ['analitica', 'Analítica', [['estadisticas', 'Estadísticas']]],
  ] },
  { ruta: 'sede', rol: 'ADMINISTRADOR', sedeId: '1', modulos: [
    ['usuarios', 'Gestión de usuarios', [['estudiantes', 'Estudiantes'], ['docentes', 'Docentes'], ['ciclos', 'Ciclos académicos']]],
    ['banco', 'Banco de preguntas', [['preguntas', 'Preguntas'], ['planificacion', 'Planificación académica'], ['materiales', 'Material académico'], ['seguimiento', 'Seguimiento semanal'], ['entregas', 'Entregas de docentes']]],
    ['rendicion', 'Rendición de examen', [['simulacros', 'Simulacros']]],
    ['resultados', 'Resultados', [['resultados', 'Resultados']]],
    ['ranking-reportes', 'Ranking y reportes', [['ranking', 'Ranking']]],
    ['analitica', 'Analítica', [['estadisticas', 'Estadísticas']]],
  ] },
  { ruta: 'docente', rol: 'DOCENTE', sedeId: null, modulos: [
    ['banco', 'Banco de preguntas', [['planificacion', 'Planificación académica'], ['materiales', 'Material semanal']]],
    ['analitica', 'Analítica', [['desempeno', 'Desempeño del grupo']]],
  ] },
  { ruta: 'postulante', rol: 'POSTULANTE', sedeId: '1', modulos: [
    ['banco', 'Banco de preguntas', [['materiales', 'Materiales de estudio']]],
    ['rendicion', 'Rendición de examen', [['rendir', 'Rendir examen']]],
    ['resultados', 'Resultados', [['mi-nota', 'Mi nota']]],
    ['ranking-reportes', 'Ranking y reportes', [['posicion', 'Mi posición']]],
    ['analitica', 'Analítica', [['historial', 'Historial académico'], ['recomendacion', 'Recomendación']]],
  ] },
] as const;

for (const perfil of perfiles) {
  test(`muestra la navegación agrupada y autorizada para ${perfil.ruta}`, async ({ page }) => {
    const errores: string[] = [];
    page.on('pageerror', error => errores.push(error.message));
    const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
    await page.route('**/api/**', route => {
      const ruta = new URL(route.request().url()).pathname;
      if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
        id: 'demo', nombre: 'Cuenta sintética', rol: perfil.rol, sedeId: perfil.sedeId,
      } } });
      if (ruta.endsWith('/estadisticas')) return route.fulfill({ json: { intentosSinSedeHistorica: 0, porCurso: [], porTema: [], porPregunta: [] } });
      if (ruta.endsWith('/mi-historial')) return route.fulfill({ json: { historial: [], porCurso: [] } });
      if (ruta === '/api/usuarios/docentes/mis-sedes') return route.fulfill({ json: [] });
      if (ruta === '/api/banco-preguntas/mi-curso') return route.fulfill({ json: { id: 'curso-sintetico', nombre: 'Álgebra sintética' } });
      if (ruta.startsWith('/api/banco-preguntas/mi-curso/')) return route.fulfill({ json: [] });
      if (ruta === '/api/usuarios') return route.fulfill({ json: { usuarios: [], pagina: 1, limite: 15, total: 0 } });
      if (ruta.endsWith('/cargas-masivas')) return route.fulfill({ json: { cargas: [], pagina: 1, hayMas: false } });
      if (ruta.endsWith('/sedes') || ruta.endsWith('/ciclos') || ruta.startsWith('/api/v1/examenes')) return route.fulfill({ json: [] });
      return route.fulfill({ json: { datos: [], pagina: 1, hayMas: false } });
    });

    await page.goto('/acceso');
    await page.getByLabel('Correo institucional').fill('cuenta@example.test');
    await page.getByLabel('Contraseña', { exact: true }).fill('clave local de prueba');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(new RegExp(`/panel/${perfil.ruta}/`));

    const principal = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(principal.getByRole('link')).toHaveCount(perfil.modulos.length + 1);
    await expect(principal.getByRole('link', { name: 'Mi cuenta', exact: true })).toHaveAttribute('href', `/panel/${perfil.ruta}/cuenta`);
    await expect(principal.getByRole('link', { name: 'Inicio', exact: true })).toHaveCount(0);
    for (const [ruta, titulo, secciones] of perfil.modulos) {
      const modulo = principal.getByRole('link', { name: titulo, exact: true });
      await expect(modulo).toHaveAttribute('href', `/panel/${perfil.ruta}/${ruta}`);
      await modulo.click();
      await expect(page.getByRole('heading', { level: 1, name: titulo, exact: true })).toBeVisible();
      const submenu = page.getByRole('navigation', { name: `Secciones de ${titulo}` });
      await expect(submenu.getByRole('link')).toHaveCount(secciones.length);
      for (const [seccion, nombre] of secciones) {
        const enlace = submenu.getByRole('link', { name: nombre, exact: true });
        await expect(enlace).toHaveAttribute('href', `/panel/${perfil.ruta}/${ruta}/${seccion}`);
        await enlace.click();
        await expect(page.getByRole('heading', { level: 1, name: titulo, exact: true })).toBeVisible();
      }
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }

    if (perfil.ruta === 'sede') {
      const submenu = page.getByRole('navigation', { name: 'Secciones de Gestión de usuarios' });
      await expect(submenu.getByRole('link', { name: 'Administradores', exact: true })).toHaveCount(0);
      await expect(submenu.getByRole('link', { name: 'Sedes', exact: true })).toHaveCount(0);
    }
    if (perfil.ruta === 'docente' || perfil.ruta === 'postulante')
      await expect(principal.getByRole('link', { name: 'Gestión de usuarios', exact: true })).toHaveCount(0);
    if (perfil.ruta === 'general' || perfil.ruta === 'sede') {
      await page.evaluate(destino => { window.history.pushState({}, '', destino); window.dispatchEvent(new PopStateEvent('popstate')); },
        `/panel/${perfil.ruta}/usuarios?cicloId=ciclo-sintetico`);
      await expect(page).toHaveURL(`/panel/${perfil.ruta}/usuarios/estudiantes?cicloId=ciclo-sintetico`);
    }
    expect(errores).toEqual([]);
  });
}

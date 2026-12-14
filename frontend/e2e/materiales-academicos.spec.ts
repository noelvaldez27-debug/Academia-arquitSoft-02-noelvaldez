import { expect, test } from '@playwright/test';

const roles = [
  { perfil: 'docente', rol: 'DOCENTE', sedeId: '2', descripcion: 'Consulta tu planificación y gestiona tus materiales académicos.' },
  { perfil: 'sede', rol: 'ADMINISTRADOR', sedeId: '2', descripcion: 'Gestiona los materiales académicos y supervisa las entregas de tu sede.' },
  { perfil: 'general', rol: 'ADMINISTRADOR', sedeId: null, descripcion: 'Supervisa los materiales académicos y las entregas de todas las sedes.' },
  { perfil: 'postulante', rol: 'POSTULANTE', sedeId: '2', descripcion: 'Consulta los materiales de estudio de tu sede y ciclo académico.' },
] as const;

for (const cuenta of roles) {
  test(`materiales semanales: interfaz y alcance de ${cuenta.perfil}`, async ({ page }) => {
    const token = 'cabecera.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url') + '.firma';
    let candidataPromovida=false;
    const material=(id:string,nombreArchivo:string,estado:string,version:number)=>({id,materialLogicoId:'material-logico-sintetico',version,versionAnteriorId:null,docenteId:'20',docenteNombre:'Cuenta sintética',sedeId:'2',sedeNombre:'Hana',tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cursoNombre:'Álgebra',cicloId:'ciclo-sintetico',cicloNombre:'Ciclo sintético',semana:1,temaId:'tema-sintetico',tema:'Funciones',versionTema:1,nombreArchivo,mime:'application/pdf',bytes:20,estado,tardio:false,creadoEn:'2026-12-09T10:00:00Z'});
    let materialActual=material('material-v1','guia-v1.pdf','PUBLICADO',1);
    let retiroConfirmado=false;
    await page.route('**/api/**', route => {
      const url = new URL(route.request().url());
      const ruta = url.pathname;
      if (ruta.endsWith('/login')) return route.fulfill({ json: { token, usuario: {
        id: '20', nombre: 'Cuenta sintética', rol: cuenta.rol, sedeId: cuenta.sedeId,
      } } });
      if (ruta === '/api/usuarios') return route.fulfill({ json: { usuarios: [], pagina: 1, limite: 15, total: 0 } });
      if (ruta === '/api/usuarios/estudiantes/opciones') return route.fulfill({ json: { carreras: [], ciclos: [] } });
      if (ruta === '/api/usuarios/sedes') return route.fulfill({ json: [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }] });
      if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return route.fulfill({ json: { id: '2', nombre: 'Hana' } });
      if (ruta === '/api/usuarios/docentes/mis-sedes') return route.fulfill({ json: [{ id: '2', nombre: 'Hana', tipoAsignacion: 'TITULAR_TEORIA' }] });
      if (ruta.endsWith('/planificacion/ciclos')) return route.fulfill({ json: [{ id: 'ciclo-sintetico', nombre: 'Ciclo sintético', cerradoEn: null }] });
      if (ruta.endsWith('/cursos')) return route.fulfill({ json: { datos: [{ id: 'algebra', nombre: 'Álgebra' }], pagina: 1, hayMas: false } });
      if (ruta.endsWith('/mi-curso')) return route.fulfill({ json: { id: 'algebra', nombre: 'Álgebra' } });
      if (ruta.endsWith('/planificacion')) return route.fulfill({ json: [] });
      if (cuenta.perfil==='docente' && ruta==='/api/banco-preguntas/materiales' && route.request().method()==='GET') {
        return route.fulfill({json:retiroConfirmado?[]:[materialActual,material('material-v0','guia-v0.pdf','REEMPLAZADO',0),material('material-retirado','guia-retirada.pdf','RETIRADO',0)]});
      }
      if (cuenta.perfil==='docente' && ruta.endsWith('/material-v1/reemplazo') && route.request().method()==='POST') {
        materialActual=material('material-v2','guia-v2.pdf','PUBLICADO',2);
        return route.fulfill({status:201,json:materialActual});
      }
      if (cuenta.perfil==='docente' && ruta.endsWith('/material-v2') && route.request().method()==='DELETE') {
        retiroConfirmado=true;
        return route.fulfill({json:{id:'material-v2',estado:'RETIRADO',preguntasAfectadas:[]}});
      }
      if (ruta.startsWith('/api/banco-preguntas/materiales/extracciones')) {
        if (cuenta.perfil === 'general' || cuenta.perfil === 'sede') return route.fulfill({ json: [{
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', sedeId: cuenta.sedeId ?? '2', sedeNombre: 'Hana',
          cicloId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', semana: 3, cursoId: 'algebra', cursoNombre: 'Álgebra',
          tema: 'Funciones', docenteNombre: 'Docente sintético', tipoAsignacion: 'TITULAR_TEORIA', nombreArchivo: 'guia-sintetica.pdf',
          estadoExtraccion: 'CON_OBSERVACIONES', motivoExtraccion: 'Revisar las alternativas contra el original.',
          intentosExtraccion: 1, cantidadCandidatas: 1, creadoEn: '2026-12-09T10:00:00Z',
        }] });
        return route.fulfill({ json: [] });
      }
      if (ruta.endsWith('/candidatas/candidata-sintetica/incorporar') && route.request().method()==='POST') {
        expect(route.request().postDataJSON()).toEqual({claveConfirmada:'C'});candidataPromovida=true;
        return route.fulfill({status:201,json:{candidataId:'candidata-sintetica',duplicada:false}});
      }
      if (ruta.endsWith('/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/extraccion')) return route.fulfill({ json: {
        material: { nombreArchivo: 'guia-sintetica.pdf', cursoNombre: 'Álgebra', tema: 'Funciones', semana: 3, estadoExtraccion: 'CON_OBSERVACIONES' },
        candidatas: [{ id: 'candidata-sintetica', numero: 1, pagina: 2, estado: 'COMPLETA', claveDetectada: 'B', incorporada:candidataPromovida,
          claveExplicita: true, observaciones: [], contenido: { enunciado: '¿Pregunta sintética?', alternativas: { A: 'uno', B: 'dos', C: 'tres',D:'cuatro',E:'cinco' } } }],
      } });
      if (ruta.endsWith('/materiales') || ruta.includes('/materiales?')) return route.fulfill({ json: [] });
      return route.fulfill({ json: [] });
    });

    await page.goto('/acceso');
    await page.getByLabel('Correo institucional').fill('sintetico@example.test');
    await page.getByLabel('Contraseña', { exact: true }).fill('clave sintética');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(new RegExp(`/panel/${cuenta.perfil}/`));
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Banco de preguntas', exact: true }).click();
    await page.locator(`a[href="/panel/${cuenta.perfil}/banco/materiales"]`).click();
    await expect(page).toHaveURL(new RegExp(`/panel/${cuenta.perfil}/banco/materiales$`));
    await expect(page.getByText(cuenta.descripcion, { exact: true })).toBeVisible();
    if (cuenta.perfil === 'postulante') {
      await expect(page.getByLabel('Semana')).toBeVisible();
      await expect(page.getByLabel('Curso')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Publicar material' })).toHaveCount(0);
    }
    if (cuenta.perfil === 'docente') {
      await page.getByLabel('Ciclo académico').selectOption('ciclo-sintetico');
      // Chrome conserva enfocado el selector nativo en el proyecto móvil; ciérralo antes de tocar la tabla.
      if (test.info().project.name === 'movil') {
        await page.keyboard.press('Escape');
        await page.getByLabel('Ciclo académico').evaluate(element => (element as HTMLSelectElement).blur());
      }
      await expect(page.getByText('guia-v1.pdf')).toBeVisible();
      await expect(page.getByText('guia-v0.pdf')).toHaveCount(0);
      await expect(page.getByText('guia-retirada.pdf')).toHaveCount(0);
      await page.getByLabel('Reemplazar guia-v1.pdf').setInputFiles({name:'guia-v2.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 sintético')});
      const filaNueva=page.getByRole('row',{name:/guia-v2\.pdf/});
      await expect(filaNueva).toBeVisible();
      const eliminar=filaNueva.getByRole('button',{name:'Eliminar'});
      await eliminar.scrollIntoViewIfNeeded();
      if (test.info().project.name === 'movil') {
        const caja = await eliminar.boundingBox();
        expect(caja).not.toBeNull();
        const puntoAccesible = await eliminar.evaluate(el => { const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); });
        expect(puntoAccesible).toBe(true);
        await page.touchscreen.tap(caja!.x+caja!.width/2,caja!.y+caja!.height/2);
      } else await eliminar.click();
      const dialogo=page.getByRole('dialog');
      await expect(dialogo).toContainText('El material dejará de aparecer como vigente');
      expect(retiroConfirmado).toBe(false);
      const confirmar = dialogo.getByRole('button',{name:'Confirmar'});
      await confirmar.scrollIntoViewIfNeeded();
      if (test.info().project.name === 'movil') {
        const caja = await confirmar.boundingBox();
        expect(caja).not.toBeNull();
        const puntoAccesible = await confirmar.evaluate(el => { const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); });
        expect(puntoAccesible).toBe(true);
        await page.touchscreen.tap(caja!.x+caja!.width/2,caja!.y+caja!.height/2);
      } else await confirmar.click();
      await expect(page.getByText('No hay materiales vigentes para los filtros seleccionados.')).toBeVisible();
      expect(retiroConfirmado).toBe(true);
    }
    if (cuenta.perfil === 'sede') await expect(page.getByText('Sede asignada: Hana')).toBeVisible();
    if (cuenta.perfil === 'general' || cuenta.perfil === 'sede') {
      await expect(page.getByRole('heading', { name: 'Extracción de materiales' })).toBeVisible();
      const fila = page.getByRole('row', { name: /guia-sintetica\.pdf/ });
      await expect(fila).toContainText('CON_OBSERVACIONES');
      await fila.getByRole('button', { name: 'Ver detalle' }).click();
      await expect(page.getByText('Clave detectada: B (pendiente de validación).')).toBeVisible();
      if(cuenta.perfil==='sede'){
        const confirmar=page.getByRole('button',{name:'Confirmar clave e incorporar'});await expect(confirmar).toBeDisabled();
        await page.getByLabel('Confirma la clave correcta').selectOption('C');await confirmar.click();
        await expect(page.getByText('Pregunta incorporada al banco con procedencia y clave confirmada.')).toBeVisible();
        await expect(page.getByText('Ya incorporada al banco; no se volverá a crear.')).toBeVisible();
      }else{
        await expect(page.getByText('El administrador general puede revisar la candidata, pero no incorporarla.')).toBeVisible();
        await expect(page.getByRole('button',{name:'Confirmar clave e incorporar'})).toHaveCount(0);
      }
    } else {
      await expect(page.getByRole('heading', { name: 'Extracción de materiales' })).toHaveCount(0);
      expect(await page.evaluate(() => window.performance.getEntriesByType('resource').some(e => e.name.includes('/materiales/extracciones')))).toBe(false);
    }
  });
}

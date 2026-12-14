import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Aplicacion } from './aplicacion';

jest.setTimeout(15000);

function montar(ruta: string) {
  render(<MemoryRouter initialEntries={[ruta]}><Aplicacion /></MemoryRouter>);
}

function simularAcceso(cambioPasswordRequerido = false, estado = 200) {
  const token = 'cabecera.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 60 })) + '.firma';
  const api = jest.fn().mockResolvedValue({
    status: estado, ok: estado === 200,
    json: async () => ({ token, cambioPasswordRequerido, usuario: {
      id: 'u1', nombre: 'Docente sintético', correo: 'docente@example.test', rol: 'DOCENTE', sedeId: null,
    } }),
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: api });
  return api;
}

async function ingresar() {
  const usuario = userEvent.setup();
  await usuario.type(screen.getByLabelText('Correo institucional'), 'docente@example.test');
  await usuario.type(screen.getByLabelText('Contraseña'), 'clave local de prueba');
  await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));
  return usuario;
}

async function abrirPestana(usuario: ReturnType<typeof userEvent.setup>, modulo: string, pestana: string) {
  const principal = within(await screen.findByRole('navigation', { name: 'Navegación principal' }));
  await usuario.click(principal.getByRole('link', { name: new RegExp(`^${modulo}$`) }));
  await usuario.click(within(await screen.findByRole('navigation', { name: `Secciones de ${modulo}` }))
    .getByRole('link', { name: new RegExp(`^${pestana}$`) }));
}

async function abrirCargasExcel(usuario: ReturnType<typeof userEvent.setup>) {
  await abrirPestana(usuario, 'Gestión de usuarios', 'Estudiantes');
  await usuario.click(within(screen.getByRole('navigation', { name: 'Acciones de estudiantes' }))
    .getByRole('link', { name: 'Importar Excel e historial' }));
}

it('protege una URL directa sin sesión', async () => {
  montar('/panel/general/usuarios');
  expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

it('inicia, muestra el menú docente y limpia la sesión al salir', async () => {
  const api = simularAcceso();
  montar('/acceso');
  const usuario = await ingresar();
  expect(await screen.findByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/api/usuarios/login', expect.objectContaining({ method: 'POST' }));
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
  await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

it('mantiene oculta por defecto la contraseña en el login y ofrece alternancia con teclado', async () => {
  simularAcceso();
  montar('/acceso');
  const usuario = userEvent.setup();
  const campo = await screen.findByLabelText('Contraseña');
  expect(campo).toHaveAttribute('type', 'password');
  await usuario.tab();
  await usuario.tab();
  await usuario.tab();
  const mostrar = screen.getByRole('button', { name: 'Mostrar contraseña: Contraseña' });
  expect(mostrar).toHaveFocus();
  await usuario.keyboard(' ');
  expect(campo).toHaveAttribute('type', 'text');
  await usuario.keyboard('{Enter}');
  expect(campo).toHaveAttribute('type', 'password');
});

it('separa la credencial provisional de las rutas del panel', async () => {
  simularAcceso(true);
  montar('/acceso');
  await ingresar();
  expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña provisional' })).toBeVisible();
  for (const etiqueta of ['Contraseña provisional', 'Nueva contraseña', 'Confirmar nueva contraseña']) {
    expect(screen.getByLabelText(etiqueta)).toHaveAttribute('type', 'password');
  }
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
});

it('muestra un error comprensible ante credenciales rechazadas', async () => {
  simularAcceso(false, 401);
  montar('/acceso');
  await ingresar();
  expect(await screen.findByRole('alert')).toHaveTextContent('Verifica tu correo');
});

it('cambia la contraseña provisional y vuelve al acceso', async () => {
  const api = simularAcceso(true);
  api.mockResolvedValueOnce(await api()).mockResolvedValue({ status: 204, ok: true });
  montar('/acceso');
  const usuario = await ingresar();
  await usuario.type(await screen.findByLabelText('Contraseña provisional'), 'clave local de prueba');
  await usuario.type(screen.getByLabelText('Nueva contraseña', { exact: true }), 'otra clave de prueba');
  await usuario.type(screen.getByLabelText('Confirmar nueva contraseña'), 'otra clave de prueba');
  await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
  expect(await screen.findByText('Contraseña actualizada. Vuelve a ingresar.')).toBeVisible();
  expect(api).toHaveBeenLastCalledWith('/api/usuarios/password', expect.objectContaining({ method: 'PATCH' }));
});

function apiAdministrativa(sedeId: string | null, responder: (ruta: string, opciones?: RequestInit) => unknown, rol = 'ADMINISTRADOR') {
  const token = 'cabecera.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 60 })) + '.firma';
  const api = jest.fn(async (ruta: string, opciones?: RequestInit) => {
    const json = ruta.endsWith('/login') ? { token, usuario: {
      id: '1', nombre: rol === 'DOCENTE' ? 'Docente sintético' : 'Administración de prueba', rol, sedeId,
    } } : responder(ruta, opciones);
    return { status: json === undefined ? 403 : 200, ok: json !== undefined, json: async () => json };
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: api });
  return api;
}

it('muestra el detalle de una carga histórica sin permitir descargar una entrega ajena', async () => {
  const api = apiAdministrativa('2', ruta => {
    if (ruta.endsWith('/ciclos')) return [];
    if (ruta.endsWith('?pagina=1')) return { cargas: [{ id: 'carga', estado: 'COMPLETADA', creadaEl: '2026-11-26T00:00:00Z', propia: false }], pagina: 1, hayMas: false };
    if (ruta.endsWith('/carga')) return { id: 'carga', estado: 'COMPLETADA', totalFilas: 3, creadas: 1,
      yaExistian: 1, rechazadas: 1, errores: [{ fila: 4, motivo: 'Dato inválido' }], avisos: [] };
  });
  montar('/acceso');
  const usuario = await ingresar();
  await abrirCargasExcel(usuario);
  await usuario.click(await screen.findByRole('button', { name: /Completada/ }));
  expect(await screen.findByText('Fila 4 · Dato inválido')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Descargar credenciales/ })).not.toBeInTheDocument();
  expect(api.mock.calls.filter(([ruta]) => ruta.endsWith('/carga'))).toHaveLength(1);
});

it('permite consultar ciclos de sede y reserva su cierre al administrador general', async () => {
  const api = apiAdministrativa('2', ruta => {
    if (ruta.endsWith('/ciclos')) return [{ id: '1', nombre: 'Ciclo sintético', iniciaEl: '2026-01-01', terminaEl: '2026-12-31', cerradoEn: null }];
    if (ruta.endsWith('/sedes')) return [{ id: '2', nombre: 'Sede de prueba' }];
  });
  montar('/acceso');
  const usuario = await ingresar();
  const principal = within(await screen.findByRole('navigation', { name: 'Navegación principal' }));
  await usuario.click(principal.getByRole('link', { name: 'Gestión de usuarios' }));
  const consultasPadrónPrevias = api.mock.calls.filter(([ruta]) => ruta.endsWith('/estudiantes/opciones')).length;
  await usuario.click(within(await screen.findByRole('navigation', { name: 'Secciones de Gestión de usuarios' }))
    .getByRole('link', { name: 'Ciclos académicos' }));
  const ciclos = await screen.findAllByText('Ciclo sintético');
  expect(ciclos.length).toBeGreaterThanOrEqual(1);
  expect(ciclos[ciclos.length - 1]).toBeVisible();
  expect(api.mock.calls.filter(([ruta]) => ruta.endsWith('/estudiantes/opciones'))).toHaveLength(consultasPadrónPrevias);
  expect(screen.queryByRole('button', { name: 'Cerrar ciclo' })).not.toBeInTheDocument();
});

it('busca en el servidor y archiva únicamente la selección confirmada', async () => {
  const alumno = { id: '20', nombre: 'Alumno sintético', dni: '12345678', correo: 'alumno@example.test',
    rol: 'POSTULANTE', activo: true, sedeId: '2', carrera: 'Ingeniería' };
  let archivado = false;
  const api = apiAdministrativa('2', ruta => {
    if (ruta.endsWith('/sedes')) return [{ id: '2', nombre: 'Sede de prueba' }];
    if (ruta.endsWith('/ciclos')) return [];
    if (ruta.endsWith('/estudiantes/opciones')) return { carreras: ['INGENIERÍA'], ciclos: [] };
    if (ruta.endsWith('/archivar')) { archivado = true; return { archivados: 1 }; }
    const encontrados = ruta.includes('q=Alumno') && !archivado ? [alumno] : [];
    return { usuarios: encontrados, pagina: 1, limite: 15, total: encontrados.length };
  });
  montar('/acceso');
  const usuario = await ingresar();
  await abrirPestana(usuario, 'Gestión de usuarios', 'Estudiantes');
  expect(await screen.findByText('No hay usuarios para estos filtros.')).toBeVisible();
  const limite = screen.getByLabelText('Registros por página') as HTMLSelectElement;
  expect(limite).toHaveValue('15');
  expect(Array.from(limite.options, opcion => opcion.value)).toEqual(['10', '15', '25', '50', '100']);
  await usuario.type(screen.getByLabelText('Buscar por nombre, DNI o correo'), 'Alumno');
  expect(await screen.findByText(alumno.nombre)).toBeVisible();
  const consultas = api.mock.calls.filter(([ruta]) => ruta.includes('q='));
  expect(consultas).toEqual([['/api/usuarios?rol=POSTULANTE&pagina=1&limite=15&q=Alumno', expect.anything()]]);
  await usuario.click(screen.getByRole('checkbox', { name: 'Seleccionar a Alumno sintético' }));
  await usuario.click(screen.getByRole('button', { name: /Archivar seleccionados/ }));
  expect(archivado).toBe(false);
  const dialogo = screen.getByRole('dialog', { name: 'Confirmar archivado' });
  await usuario.click(within(dialogo).getByRole('button', { name: 'Confirmar archivado' }));
  expect(await screen.findByText('Archivo completado.')).toBeVisible();
  expect(archivado).toBe(true);
});

it('rechaza un token vencido y mantiene el panel cerrado', async () => {
  const api = simularAcceso();
  const { usuario } = await (await api()).json();
  const token = 'cabecera.' + btoa(JSON.stringify({ exp: 1 })) + '.firma';
  api.mockResolvedValue({ status: 200, ok: true, json: async () => ({ token, usuario }) });
  montar('/acceso');
  await ingresar();
  expect(await screen.findByRole('alert')).toHaveTextContent('Vuelve a ingresar');
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
});

it('mantiene la sesión ante un 403 pero regresa al acceso ante un 401 privado', async () => {
  const api = apiAdministrativa('2', () => undefined);
  montar('/acceso');
  const usuario = await ingresar();
  await abrirPestana(usuario, 'Gestión de usuarios', 'Estudiantes');
  expect(await screen.findByRole('alert')).toHaveTextContent('no tiene acceso');
  expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  api.mockResolvedValue({ status: 401, ok: false, json: async () => ({}) });
  await usuario.click(screen.getByRole('button', { name: 'Actualizar datos' }));
  expect(await screen.findByText('Tu sesión terminó. Vuelve a ingresar.')).toBeVisible();
});

it('evita enviar una confirmación de contraseña distinta a la nueva', async () => {
  const api = simularAcceso(true);
  montar('/acceso');
  const usuario = await ingresar();
  await usuario.type(await screen.findByLabelText('Contraseña provisional'), 'provisional de prueba');
  await usuario.type(screen.getByLabelText('Nueva contraseña', { exact: true }), 'nueva de prueba');
  await usuario.type(screen.getByLabelText('Confirmar nueva contraseña'), 'otra de prueba');
  await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('deben coincidir');
  expect(api).toHaveBeenCalledTimes(1);
});

it('permite cambiar voluntariamente la contraseña desde Mi cuenta', async () => {
  const api = apiAdministrativa('2', ruta => ruta === '/api/usuarios/password' ? { actualizado: true } : undefined);
  montar('/acceso');
  const usuario = await ingresar();
  await usuario.click(within(await screen.findByRole('navigation', { name: 'Navegación principal' })).getByRole('link', { name: 'Mi cuenta' }));
  const actual = (await screen.findAllByLabelText('Contraseña actual'))[0];
  const nueva = screen.getByLabelText('Nueva contraseña', { exact: true });
  const confirmacion = screen.getByLabelText('Confirmar nueva contraseña');
  for (const campo of [actual, nueva, confirmacion]) expect(campo).toHaveAttribute('type', 'password');
  await usuario.type(actual, 'clave actual sintética');
  await usuario.type(nueva, 'clave nueva sintética');
  await usuario.type(confirmacion, 'clave nueva sintética');
  await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
  expect(await screen.findByText('Contraseña actualizada. Vuelve a ingresar.')).toBeVisible();
  expect(api).toHaveBeenCalledWith('/api/usuarios/password', expect.objectContaining({ method: 'PATCH',
    body: JSON.stringify({ passwordActual: 'clave actual sintética', passwordNueva: 'clave nueva sintética' }) }));
});

it('integra Material semanal del docente con su sede y curso asignados', async () => {
  const ciclo = { id: 'ciclo-sintetico', nombre: 'Ciclo sintético', cerradoEn: null };
  let solicitudPublicacion: RequestInit | undefined;
  const api = apiAdministrativa('2', (ruta, opciones) => {
    if (ruta.endsWith('/planificacion/ciclos')) return [ciclo];
    if (ruta.endsWith('/mis-sedes')) return [{ id: '2', nombre: 'Sede propia', tipoAsignacion: 'TITULAR_TEORIA' }];
    if (ruta.endsWith('/mi-curso')) return { id: 'biologia', nombre: 'Biología' };
    if (ruta.includes('/planificacion?')) return [{ id: 'tema-sintetico', cursoId: 'biologia', tema: 'Tema de prueba',
      versionTema: 1, semana: 2, fechaLimite: null }];
    if (ruta.includes('/materiales?')) return [];
    if (ruta === '/api/banco-preguntas/materiales' && opciones?.method === 'POST') {
      solicitudPublicacion = opciones;
      return { id: 'material-sintetico' };
    }
    return undefined;
  }, 'DOCENTE');
  montar('/acceso');
  const usuario = await ingresar();
  await abrirPestana(usuario, 'Banco de preguntas', 'Material semanal');
  expect(await screen.findByText('Publicar material semanal')).toBeVisible();
  await usuario.selectOptions(screen.getByLabelText('Ciclo académico'), ciclo.id);
  await usuario.selectOptions(screen.getByLabelText('Sede'), '2');
  await usuario.selectOptions(screen.getByLabelText('Semana'), '2');
  await usuario.selectOptions(await screen.findByLabelText('Tema y versión'), 'tema-sintetico');
  await usuario.upload(screen.getByLabelText('Archivo PDF, DOCX, JPG o PNG'),
    new File(['%PDF sintético'], 'tema.pdf', { type: 'application/pdf' }));
  await usuario.click(screen.getByRole('button', { name: 'Publicar material' }));
  expect(await screen.findByText('Material publicado para estudio.')).toBeVisible();
  expect(solicitudPublicacion?.body).toBeInstanceOf(FormData);
  const datos = solicitudPublicacion?.body as FormData;
  expect(datos.get('sedeId')).toBe('2');
  expect(datos.get('cicloId')).toBe(ciclo.id);
  expect(datos.get('semana')).toBe('2');
  expect(datos.get('temaId')).toBe('tema-sintetico');
  expect(api.mock.calls.some(([ruta]) => ruta.includes('/separatas?'))).toBe(false);
});

it('mantiene el flujo administrativo PDF oculto en la navegación aprobada', async () => {
  const api = apiAdministrativa(null, (ruta) => {
    if (ruta.endsWith('/cursos?pagina=1')) return { datos: [], pagina: 1, hayMas: false };
    if (ruta.includes('/materiales?')) return [];
    if (ruta.includes('/materiales/extracciones')) return [];
    return undefined;
  });
  montar('/acceso');
  const usuario = await ingresar();
  const principal = within(await screen.findByRole('navigation', { name: 'Navegación principal' }));
  await usuario.click(principal.getByRole('link', { name: 'Banco de preguntas' }));
  const secciones = within(await screen.findByRole('navigation', { name: 'Secciones de Banco de preguntas' }));
  expect(secciones.getByRole('link', { name: 'Material académico' })).toBeVisible();
  expect(secciones.queryByRole('link', { name: 'Separatas' })).not.toBeInTheDocument();
  expect(secciones.queryByRole('link', { name: 'Entregas de docentes' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Revisar separata|Corregir|Descartar/ })).not.toBeInTheDocument();
  expect(api.mock.calls.some(([ruta]) => ruta.includes('/separatas'))).toBe(false);
});
it('limita la gestión a su sede y conserva el historial ante un archivado rechazado', async () => {
  const api = apiAdministrativa('2', ruta => {
    if (ruta.endsWith('/sedes')) return [{ id: '2', nombre: 'Sede propia' }, { id: '3', nombre: 'Sede ajena' }];
    if (ruta.endsWith('/ciclos')) return [];
    if (ruta.endsWith('/estudiantes/opciones')) return { carreras: ['INGENIERÍA'], ciclos: [] };
    if (ruta.includes('/api/usuarios?')) return { usuarios: [{ id: 'p1', nombre: 'Estudiante sintético', dni: null,
      correo: 'estudiante@example.test', rol: 'POSTULANTE', activo: true, sedeId: '2', carrera: 'Ingeniería' }],
    total: 1, pagina: 1, limite: 15 };
  });
  montar('/acceso');
  const usuario = await ingresar();
  await abrirPestana(usuario, 'Gestión de usuarios', 'Estudiantes');
  const fila = await screen.findByRole('row', { name: /Estudiante sintético/ });
  await usuario.click(within(fila).getByRole('button', { name: 'Detalles' }));
  const detalle = screen.getByRole('dialog', { name: 'Detalles del estudiante' });
  expect(within(detalle).getByText('Sede')).toBeVisible();
  expect(within(detalle).getByText('Sede propia')).toBeVisible();
  expect(screen.queryByText('Sede ajena')).not.toBeInTheDocument();
  const archivar = within(detalle).getByRole('button', { name: 'Archivar estudiante' });
  await usuario.click(archivar);
  expect(api.mock.calls.filter(([ruta]) => ruta.endsWith('/archivar'))).toHaveLength(0);
  const confirmarArchivo = screen.getByRole('dialog', { name: 'Confirmar archivado' });
  await usuario.click(within(confirmarArchivo).getByRole('button', { name: 'Confirmar archivado' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/no tiene acceso/);
  expect(fila).toHaveTextContent('Activo');
  expect(api.mock.calls.filter(([ruta]) => ruta.endsWith('/archivar'))).toHaveLength(1);
});

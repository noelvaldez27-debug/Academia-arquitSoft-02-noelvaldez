import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usarSesion } from '../../app/sesion';
import { GestionUsuarios } from './gestion';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();
const estudiante = { id: '21', nombre: 'Estudiante Sintético', dni: '12345678', correo: '12345678@sofia.edu',
  rol: 'POSTULANTE', activo: true, sedeId: '2', carrera: 'MEDICINA' };

beforeEach(() => {
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  solicitar.mockReset();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '8', sedeId: '2', perfil: 'sede', nombre: 'Administración sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Sede sintética' }];
    if (ruta === '/api/usuarios/ciclos') return [];
    if (ruta.startsWith('/api/banco-preguntas/cursos')) return { datos: [{ id: 'curso-sintetico', nombre: 'Álgebra' }], pagina: 1, hayMas: false };
    if (ruta.startsWith('/api/usuarios/estudiantes/opciones')) return { carreras: ['MEDICINA'], ciclos: [] };
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [{ ...estudiante, condicion: 'MATRICULADO', estado: 'ACTIVO', ciclos: [] }], total: 1, pagina: 1, limite: 15 };
    if (ruta.startsWith('/api/usuarios/estudiantes/21/credenciales/historial')) return {
      estado: { cambioObligatorio: false, venceEn: null }, eventos: [], paginacion: { pagina: 1, limite: 20, total: 0 },
    };
    if (ruta === '/api/usuarios/estudiantes/21/password/restablecer' && opciones?.method === 'POST') {
      return { passwordTemporal: 'temporal-sintetica-una-vez', venceEn: '2030-01-02T03:04:05Z' };
    }
    return undefined;
  });
});

afterEach(() => { jest.restoreAllMocks(); });

it('consulta historial vacío y muestra una sola vez el secreto tras confirmar identidad', async () => {
  const usuario = userEvent.setup();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  const respuestaNormal = solicitar.getMockImplementation();
  let completarHistorial!: (historial: { estado: { cambioObligatorio: boolean; venceEn: null }; eventos: never[]; paginacion: { pagina: number; limite: number; total: number } }) => void;
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta.startsWith('/api/usuarios/estudiantes/21/credenciales/historial')) {
      return await new Promise(resolve => { completarHistorial = resolve; });
    }
    return respuestaNormal?.(ruta, opciones);
  });
  render(<GestionUsuarios seccion="usuarios" />);
  const tabla = await screen.findByRole('region', { name: 'Listado de usuarios' });
  const limite = screen.getByLabelText('Registros por página') as HTMLSelectElement;
  expect(limite).toHaveValue('15');
  expect(Array.from(limite.options, opcion => opcion.value)).toEqual(['10', '15', '25', '50', '100']);
  expect(tabla).toHaveClass('max-h-[min(65vh,42rem)]', 'overflow-auto');
  expect(tabla.querySelector('thead')).toHaveClass('sticky', 'top-0');
  expect(tabla.nextElementSibling).toContainElement(screen.getByText(/Mostrando 1–1 de 1 registros/));
  await usuario.click(await screen.findByRole('button', { name: 'Detalles' }));
  const detalle = screen.getByRole('dialog', { name: 'Detalles del estudiante' });
  const abrirHistorial = within(detalle).getByRole('button', { name: 'Historial de credenciales' });
  await usuario.click(abrirHistorial);
  const dialogoHistorial = await screen.findByRole('dialog', { name: 'Historial de credenciales' });
  expect(within(dialogoHistorial).getByText('Consultando credenciales…')).toBeVisible();
  await act(async () => completarHistorial({ estado: { cambioObligatorio: false, venceEn: null }, eventos: [], paginacion: { pagina: 1, limite: 20, total: 0 } }));
  const historial = await screen.findByRole('dialog', { name: 'Historial de credenciales de Estudiante Sintético' });
  expect(historial).toBe(dialogoHistorial);
  expect(within(historial).getByText('Sin registro disponible.')).toBeVisible();
  expect(within(historial).getByText(/Sin cambio obligatorio/)).toBeVisible();
  await usuario.click(within(historial).getByRole('button', { name: 'Cerrar Historial de credenciales de Estudiante Sintético' }));
  expect(abrirHistorial).toHaveFocus();

  expect(within(detalle).queryByLabelText('Condición académica')).not.toBeInTheDocument();
  expect(within(detalle).queryByRole('button', { name: 'Guardar condición' })).not.toBeInTheDocument();
  expect(within(detalle).getByText('Condición académica: MATRICULADO')).toBeVisible();
  expect(solicitar).not.toHaveBeenCalledWith('/api/usuarios/estudiantes/21/condicion', expect.anything());

  await usuario.click(within(detalle).getByRole('button', { name: 'Restablecer contraseña' }));
  const dialogo = screen.getByRole('dialog', { name: 'Restablecer contraseña de Estudiante Sintético' });
  const confirmar = within(dialogo).getByRole('checkbox');
  expect(within(dialogo).getByRole('button', { name: 'Restablecer y mostrar clave temporal' })).toBeDisabled();
  await usuario.click(confirmar);
  await usuario.click(within(dialogo).getByRole('button', { name: 'Restablecer y mostrar clave temporal' }));

  const secreto = await screen.findByRole('dialog', { name: 'Contraseña temporal de Estudiante Sintético' });
  expect(within(secreto).getByLabelText('Contraseña temporal')).toHaveTextContent('••••••••');
  await usuario.click(within(secreto).getByRole('button', { name: 'Mostrar contraseña temporal' }));
  expect(within(secreto).getByLabelText('Contraseña temporal')).toHaveTextContent('temporal-sintetica-una-vez');
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/estudiantes/21/password/restablecer', {
    method: 'POST', datos: { identidadVerificada: true },
  });
  await usuario.selectOptions(screen.getByLabelText('Tipo de usuario'), 'DOCENTE');
  expect(screen.queryByText('temporal-sintetica-una-vez')).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Contraseña temporal de Estudiante Sintético' })).not.toBeInTheDocument();
  expect(screen.queryByText('Contraseña temporal generada. Entrégala al estudiante en privado.')).not.toBeInTheDocument();
  await usuario.click(await screen.findByRole('button', { name: 'Registrar docente' }));
  expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/cursos?pagina=1&limite=100', expect.anything());
  const formDocente = screen.getByRole('dialog', { name: 'Registrar docente' });
  const registroDocente = within(formDocente);
  await usuario.type(registroDocente.getByLabelText('Nombre'), 'Docente Sintético');
  await usuario.type(registroDocente.getByLabelText('DNI'), '87654321');
  await usuario.selectOptions(registroDocente.getByLabelText('Curso principal'), 'curso-sintetico');
  await usuario.click(registroDocente.getByRole('checkbox', { name: 'Sede sintética' }));
  await usuario.selectOptions(registroDocente.getByLabelText('Tipo en Sede sintética'), 'TITULAR_TEORIA');
  await usuario.click(registroDocente.getByRole('button', { name: 'Guardar docente' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes', {
    method: 'POST', datos: { nombre: 'Docente Sintético', dni: '87654321', cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: [{ sedeId: '2', tipoAsignacion: 'TITULAR_TEORIA' }] },
    mensajeValidacionSeguro: true, mensajeConflictoSeguro: true,
  });
});

it('deriva MATRICULADO al mostrar una membresía y no ofrece condición al registrar', async () => {
  const usuario = userEvent.setup();
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Sede sintética' }];
    if (ruta === '/api/usuarios/ciclos') return [{ id: 'ciclo-sintetico', nombre: 'Ciclo sintético', iniciaEl: '2026-01-01', terminaEl: '2026-12-31', cerradoEn: null }];
    if (ruta.startsWith('/api/usuarios/estudiantes/opciones')) return { carreras: ['MEDICINA'], ciclos: [{ id: 'ciclo-sintetico', nombre: 'Ciclo sintético' }] };
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [{ ...estudiante, condicion: null, estado: 'ACTIVO', ciclos: [{ id: 'ciclo-sintetico', nombre: 'Ciclo sintético', vinculado: true }] }], total: 1, pagina: 1, limite: 15 };
    return undefined;
  });
  render(<GestionUsuarios seccion="estudiantes" />);
  await usuario.click(await screen.findByRole('button', { name: 'Detalles' }));
  const detalle = screen.getByRole('dialog', { name: 'Detalles del estudiante' });
  expect(within(detalle).getByText('Condición académica: MATRICULADO')).toBeVisible();
  await usuario.click(within(detalle).getByRole('button', { name: 'Cerrar Detalles del estudiante' }));
  await usuario.click(await screen.findByRole('button', { name: 'Registrar estudiante' }));
  const registro = screen.getByRole('dialog', { name: 'Registrar o recuperar estudiante' });
  expect(within(registro).queryByLabelText('Condición opcional')).not.toBeInTheDocument();
  expect(within(registro).getByLabelText('Ciclo académico')).toBeRequired();
});

it('lista administradores con filtros, sede y acciones dentro de Detalles', async () => {
  const usuario = userEvent.setup();
  const administrador = { id: '22', nombre: 'Administradora Sintética', dni: null,
    correo: 'admin.sintetica@sofia.edu', rol: 'ADMINISTRADOR', activo: true, sedeId: '3', carrera: null, estado: 'ACTIVO' };
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }, { id: '4', nombre: 'Central' }];
    if (ruta === '/api/usuarios/ciclos') return [];
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [administrador], total: 1, pagina: 1, limite: 15 };
    return undefined;
  });

  render(<GestionUsuarios seccion="usuarios" />);
  await screen.findByRole('region', { name: 'Listado de usuarios' });
  await usuario.selectOptions(screen.getByLabelText('Tipo de usuario'), 'ADMINISTRADOR');
  expect(await screen.findByText('Administradora Sintética')).toBeVisible();
  expect(screen.getByRole('columnheader', { name: 'Sede' })).toBeVisible();
  expect(screen.getByRole('cell', { name: 'Urin' })).toBeVisible();
  const limite = screen.getByLabelText('Registros por página') as HTMLSelectElement;
  expect(limite).toHaveValue('15');
  expect(Array.from(limite.options, opcion => opcion.value)).toEqual(['10', '15', '25', '50', '100']);
  for (const sedeId of ['2', '3', '4']) {
    await usuario.selectOptions(screen.getByLabelText('Sede'), sedeId);
    expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('sedeId=' + sedeId), expect.anything());
  }
  await usuario.selectOptions(limite, '50');
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('limite=50'), expect.anything());
  await usuario.selectOptions(screen.getByLabelText('Estado'), 'INACTIVO');
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('estado=INACTIVO'), expect.anything());

  await usuario.click(screen.getByRole('button', { name: 'Detalles' }));
  const detalle = screen.getByRole('dialog', { name: 'Detalles del administrador de sede' });
  expect(within(detalle).getByText('Urin')).toBeVisible();
  const desactivar = within(detalle).getByRole('button', { name: 'Desactivar administrador' });
  solicitar.mockImplementationOnce(async (ruta: string) => {
    if (ruta.endsWith('/desactivar')) throw new Error('No se pudo cambiar el estado.');
  });
  await usuario.click(desactivar);
  expect(await within(detalle).findByRole('alert')).toHaveTextContent('No se pudo cambiar el estado.');
  expect(within(detalle).getByText('Activo')).toBeVisible();
  await usuario.click(desactivar);
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/22/desactivar', { method: 'PATCH' });
  expect(within(detalle).getByText('Inactivo')).toBeVisible();
  expect(within(detalle).queryByRole('alert')).not.toBeInTheDocument();
  expect(within(detalle).getByRole('button', { name: 'Reactivar administrador' })).toBeVisible();
});

it('ofrece accesos a importación Excel e historial desde Estudiantes de sede', async () => {
  const usuario = userEvent.setup();
  const navegar = jest.fn();
  render(<GestionUsuarios seccion="estudiantes" navegar={navegar} />);
  await screen.findByRole('region', { name: 'Listado de usuarios' });
  await usuario.click(screen.getByRole('button', { name: 'Importar Excel' }));
  expect(navegar).toHaveBeenCalledWith('/panel/sede/cargas#importar-estudiantes');
  await usuario.click(screen.getByRole('button', { name: 'Historial de cargas' }));
  expect(navegar).toHaveBeenCalledWith('/panel/sede/cargas#historial-cargas');
});

it('registra administradores de sede desde la ventana dedicada', async () => {
  const usuario = userEvent.setup();
  const datosAlta = { nombre: 'Administradora Sintética', correo: 'admin.nueva@sofia.edu', passwordInicial: 'Clave-Sintetica-123', sedeId: '4' };
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }, { id: '4', nombre: 'Central' }];
    if (ruta === '/api/usuarios/ciclos') return [];
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [], total: 0, pagina: 1, limite: 15 };
    if (ruta === '/api/usuarios/administradores-sede' && opciones?.method === 'POST') return { id: '23' };
    return undefined;
  });

  render(<GestionUsuarios seccion="usuarios" />);
  await usuario.selectOptions(await screen.findByLabelText('Tipo de usuario'), 'ADMINISTRADOR');
  await usuario.click(await screen.findByRole('button', { name: 'Registrar administrador de sede' }));
  const alta = screen.getByRole('dialog', { name: 'Registrar administrador de sede' });
  await usuario.type(within(alta).getByLabelText('Nombre'), datosAlta.nombre);
  await usuario.type(within(alta).getByLabelText('Correo'), datosAlta.correo);
  await usuario.type(within(alta).getByLabelText('Contraseña inicial'), datosAlta.passwordInicial);
  await usuario.selectOptions(within(alta).getByLabelText('Sede del usuario'), datosAlta.sedeId);
  await usuario.click(within(alta).getByRole('button', { name: 'Guardar administrador' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/administradores-sede', { method: 'POST', datos: datosAlta });
  expect(screen.queryByRole('dialog', { name: 'Registrar administrador de sede' })).not.toBeInTheDocument();
});

it('permite al administrador de sede registrar, consultar y vincular docentes solo a su sede', async () => {
  const usuario = userEvent.setup();
  const docente = { id: '71', nombre: 'Docente Sintético', dni: '70000001', correo: '70000001@sofia.edu',
    rol: 'DOCENTE', activo: true, sedeId: null, carrera: null, cursoPrincipalId: 'curso-sintetico', sedes: [] };
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }];
    if (ruta.startsWith('/api/banco-preguntas/cursos')) return { datos: [{ id: 'curso-sintetico', nombre: 'Álgebra' }], pagina: 1, hayMas: false };
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [docente], total: 1, pagina: 1, limite: 15 };
    if (ruta === '/api/usuarios/docentes' && opciones?.method === 'POST') return { id: '72', sedeVinculadaId: '2' };
    return undefined;
  });
  render(<GestionUsuarios seccion="docentes" />);
  await usuario.click(await screen.findByRole('button', { name: 'Registrar docente' }));
  const registro = screen.getByRole('dialog', { name: 'Registrar docente' });
  expect(within(registro).getByText('Se asignará exclusivamente a tu sede: Hana.')).toBeVisible();
  expect(within(registro).queryByRole('checkbox')).not.toBeInTheDocument();
  await usuario.type(within(registro).getByLabelText('Nombre'), 'Docente Nuevo Sintético');
  await usuario.type(within(registro).getByLabelText('DNI'), '70000002');
  await usuario.selectOptions(within(registro).getByLabelText('Curso principal'), 'curso-sintetico');
  await usuario.selectOptions(within(registro).getByLabelText('Tipo de asignación'), 'SEMINARIO_REFUERZO');
  await usuario.click(within(registro).getByRole('button', { name: 'Guardar docente' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes', { method: 'POST', datos: {
    nombre: 'Docente Nuevo Sintético', dni: '70000002', cursoPrincipalId: 'curso-sintetico',
    asignacionesSede: [{ tipoAsignacion: 'SEMINARIO_REFUERZO' }],
  }, mensajeValidacionSeguro: true, mensajeConflictoSeguro: true });
  expect(await screen.findByRole('button', { name: 'Detalles' })).toBeVisible();
  await usuario.click(screen.getByRole('button', { name: 'Detalles' }));
  const detalle = screen.getByRole('dialog', { name: 'Detalles del docente' });
  expect(within(detalle).getByText('Álgebra')).toBeVisible();
  expect(within(detalle).getByRole('button', { name: 'Vincular a mi sede' })).toBeVisible();
  expect(within(detalle).queryByRole('button', { name: 'Desactivar docente' })).not.toBeInTheDocument();
  await usuario.selectOptions(within(detalle).getByLabelText('Tipo en mi sede'), 'TITULAR_TEORIA');
  await usuario.click(within(detalle).getByRole('button', { name: 'Vincular a mi sede' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes/71/sedes', { method: 'PUT', datos: { tipoAsignacion: 'TITULAR_TEORIA' } });
  expect(await within(detalle).findByText('Hana')).toBeVisible();
  await usuario.click(within(detalle).getByRole('button', { name: 'Retirar vínculo de mi sede' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes/71/sedes/2', { method: 'DELETE' });
});

it('CA-U30 exige una o más sedes AG y conserva el formulario ante un conflicto seguro', async () => {
  const usuario = userEvent.setup();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Central' }, { id: '3', nombre: 'Hana' }];
    if (ruta === '/api/usuarios/ciclos') return [];
    if (ruta.startsWith('/api/banco-preguntas/cursos')) return { datos: [{ id: 'curso-sintetico', nombre: 'Álgebra' }], pagina: 1, hayMas: false };
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [], total: 0, pagina: 1, limite: 15 };
    if (ruta === '/api/usuarios/docentes' && opciones?.method === 'POST') throw new Error('El DNI ya pertenece a otro curso principal.');
    return undefined;
  });
  render(<GestionUsuarios seccion="docentes" />);
  await usuario.click(await screen.findByRole('button', { name: 'Registrar docente' }));
  const registro = screen.getByRole('dialog', { name: 'Registrar docente' });
  await usuario.type(within(registro).getByLabelText('Nombre'), 'Docente Sintético');
  await usuario.type(within(registro).getByLabelText('DNI'), '70000003');
  await usuario.selectOptions(within(registro).getByLabelText('Curso principal'), 'curso-sintetico');
  await usuario.click(within(registro).getByRole('button', { name: 'Guardar docente' }));
  expect(await within(registro).findByRole('alert')).toHaveTextContent('Selecciona al menos una sede');
  expect(solicitar).not.toHaveBeenCalledWith('/api/usuarios/docentes', expect.anything());
  await usuario.click(within(registro).getByRole('checkbox', { name: 'Central' }));
  await usuario.click(within(registro).getByRole('checkbox', { name: 'Hana' }));
  await usuario.selectOptions(within(registro).getByLabelText('Tipo en Central'), 'TITULAR_TEORIA');
  await usuario.selectOptions(within(registro).getByLabelText('Tipo en Hana'), 'SEMINARIO_REFUERZO');
  await usuario.click(within(registro).getByRole('button', { name: 'Guardar docente' }));
  expect(await within(registro).findByRole('alert')).toHaveTextContent('El DNI ya pertenece a otro curso principal.');
  expect(within(registro).getByLabelText('Nombre')).toHaveValue('Docente Sintético');
  expect(within(registro).getByLabelText('DNI')).toHaveValue('70000003');
  expect(within(registro).getByLabelText('Curso principal')).toHaveValue('curso-sintetico');
  expect(within(registro).getByRole('checkbox', { name: 'Central' })).toBeChecked();
  expect(within(registro).getByRole('checkbox', { name: 'Hana' })).toBeChecked();
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes', expect.objectContaining({ method: 'POST',
    datos: { nombre: 'Docente Sintético', dni: '70000003', cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: [{ sedeId: '2', tipoAsignacion: 'TITULAR_TEORIA' }, { sedeId: '3', tipoAsignacion: 'SEMINARIO_REFUERZO' }] },
    mensajeValidacionSeguro: true, mensajeConflictoSeguro: true,
  }));
});

it('reserva al administrador general el cambio de curso y la gestión del estado global docente', async () => {
  const usuario = userEvent.setup();
  const docente = { id: '71', nombre: 'Docente Sintético', dni: '70000001', correo: '70000001@sofia.edu',
    rol: 'DOCENTE', activo: true, sedeId: null, carrera: null, cursoPrincipalId: 'curso-sintetico',
    sedes: [{ id: '2', nombre: 'Hana', tipoAsignacion: 'TITULAR_TEORIA' }] };
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }];
    if (ruta.startsWith('/api/banco-preguntas/cursos')) return { datos: [{ id: 'curso-sintetico', nombre: 'Álgebra' }, { id: 'curso-fisica', nombre: 'Física' }], pagina: 1, hayMas: false };
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [docente], total: 1, pagina: 1, limite: 15 };
    return undefined;
  });
  render(<GestionUsuarios seccion="docentes" />);
  await usuario.click(await screen.findByRole('button', { name: 'Detalles' }));
  const detalle = screen.getByRole('dialog', { name: 'Detalles del docente' });
  await usuario.selectOptions(within(detalle).getByLabelText('Cambiar curso principal'), 'curso-fisica');
  await usuario.click(within(detalle).getByRole('button', { name: 'Guardar curso' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes/71/curso-principal', { method: 'PATCH', datos: { cursoPrincipalId: 'curso-fisica' } });
  expect(within(detalle).getAllByText('Física').some(element => element.tagName === 'DD')).toBe(true);
  await usuario.selectOptions(within(detalle).getByLabelText('Vincular a otra sede'), '3');
  await usuario.selectOptions(within(detalle).getByLabelText('Tipo en sede seleccionada'), 'SEMINARIO_REFUERZO');
  await usuario.click(within(detalle).getByRole('button', { name: 'Vincular sede' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes/71/sedes', { method: 'PUT', datos: { sedeId: '3', tipoAsignacion: 'SEMINARIO_REFUERZO' } });
  expect(await within(detalle).findByText('Urin')).toBeVisible();
  await usuario.click(within(detalle).getAllByRole('button', { name: 'Retirar vínculo' })[0]);
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes/71/sedes/2', { method: 'DELETE' });
  expect(within(screen.getByRole('region', { name: 'Listado de usuarios' })).queryByRole('button', { name: 'Desactivar docente' })).not.toBeInTheDocument();
  await usuario.click(within(detalle).getByRole('button', { name: 'Desactivar docente' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/71/desactivar', { method: 'PATCH' });
  expect(within(detalle).getByText('Inactivo')).toBeVisible();
});

it('filtra docentes por curso y estado y muestra una fila compacta sin datos personales', async () => {
  const usuario = userEvent.setup();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  const docente = { id: '71', nombre: 'Profesor Ficticio', dni: '70000001', correo: '70000001@sofia.edu',
    rol: 'DOCENTE', activo: true, sedeId: null, carrera: null, cursoPrincipalId: 'curso-sintetico',
    sedes: [{ id: '2', nombre: 'Hana', tipoAsignacion: 'TITULAR_TEORIA' }, { id: '3', nombre: 'Urin', tipoAsignacion: 'SEMINARIO_REFUERZO' }] };
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }];
    if (ruta.startsWith('/api/banco-preguntas/cursos')) return { datos: [{ id: 'curso-sintetico', nombre: 'Biología' }], pagina: 1, hayMas: false };
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [docente], total: 1, pagina: 1, limite: 15 };
    return undefined;
  });
  render(<GestionUsuarios seccion="docentes" />);
  const tabla = await screen.findByRole('region', { name: 'Listado de usuarios' });
  const fila = within(tabla).getByRole('row', { name: /Profesor Ficticio/ });
  expect(within(fila).getAllByRole('cell')).toHaveLength(6);
  expect(within(fila).getByText('Biología')).toBeVisible();
  expect(within(fila).getByText('Hana, Urin')).toBeVisible();
  expect(within(fila).queryByText('70000001@sofia.edu')).not.toBeInTheDocument();
  expect(within(fila).queryByText('DNI 70000001')).not.toBeInTheDocument();
  expect(within(fila).queryByRole('button', { name: /Desactivar/ })).not.toBeInTheDocument();
  await usuario.selectOptions(screen.getByLabelText('Curso'), 'curso-sintetico');
  await usuario.selectOptions(screen.getByLabelText('Tipo de asignación'), 'SEMINARIO_REFUERZO');
  await usuario.selectOptions(screen.getByLabelText('Estado de cuenta'), 'ACTIVO');
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/usuarios?rol=DOCENTE&pagina=1&limite=15&cursoPrincipalId=curso-sintetico&tipoAsignacion=SEMINARIO_REFUERZO&estado=ACTIVO', expect.anything(),
  ));
});

it('clasifica explícitamente un vínculo docente legado desde Detalles y refleja el tipo guardado', async () => {
  const usuario = userEvent.setup();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  const docente = { id: '73', nombre: 'Docente Legado Sintético', dni: '70000073', correo: '70000073@example.test',
    rol: 'DOCENTE', activo: true, sedeId: null, carrera: null, cursoPrincipalId: 'curso-sintetico',
    sedes: [{ id: '2', nombre: 'Hana', tipoAsignacion: 'PENDIENTE_CLASIFICACION' }] };
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }];
    if (ruta.startsWith('/api/banco-preguntas/cursos')) return { datos: [{ id: 'curso-sintetico', nombre: 'Álgebra' }], pagina: 1, hayMas: false };
    if (ruta.startsWith('/api/usuarios?')) return { usuarios: [docente], total: 1, pagina: 1, limite: 15 };
    return undefined;
  });
  render(<GestionUsuarios seccion="docentes" />);
  await usuario.click(await screen.findByRole('button', { name: 'Detalles' }));
  const detalle = screen.getByRole('dialog', { name: 'Detalles del docente' });
  expect(within(detalle).getByText('Pendiente de clasificación')).toBeVisible();
  await usuario.selectOptions(within(detalle).getByLabelText('Clasificar asignación'), 'SEMINARIO_REFUERZO');
  await usuario.click(within(detalle).getByRole('button', { name: 'Clasificar' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/usuarios/docentes/73/sedes/2/clasificar', {
    method: 'PATCH', datos: { tipoAsignacion: 'SEMINARIO_REFUERZO' },
  }));
  expect(within(detalle).getByText('Reforzamiento', { selector: 'span' })).toBeVisible();
});

const cicloSintetico = { id: '11111111-1111-4111-8111-111111111111', nombre: 'Ciclo de prueba',
  iniciaEl: '2026-01-01', terminaEl: '2026-06-30', cerradoEn: null };
const detalleCicloSintetico = {
  ...cicloSintetico,
  matricula: { total: 8, activos: 5, archivados: 2 },
  porSede: [
    { sedeId: '2', sedeNombre: 'Hana', total: 5, activos: 3, archivados: 1 },
    { sedeId: '3', sedeNombre: 'Urin', total: 3, activos: 2, archivados: 1 },
  ],
  porCarrera: [{ carrera: 'MEDICINA', total: 8, activos: 5, archivados: 2 }],
};

it('muestra detalle accesible de ciclo, filtra por sede y navega al padrón con los filtros', async () => {
  const usuario = userEvent.setup();
  const navegar = jest.fn();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }, { id: '3', nombre: 'Urin' }, { id: '4', nombre: 'Central' }];
    if (ruta === '/api/usuarios/ciclos') return [cicloSintetico];
    if (ruta === '/api/usuarios/ciclos/' + cicloSintetico.id + '/detalle?sedeId=3') return {
      ...detalleCicloSintetico, matricula: { total: 3, activos: 2, archivados: 1 }, porSede: [detalleCicloSintetico.porSede[1]],
    };
    if (ruta === '/api/usuarios/ciclos/' + cicloSintetico.id + '/detalle') return detalleCicloSintetico;
    return undefined;
  });

  render(<GestionUsuarios seccion="ciclos" navegar={navegar} />);
  await usuario.click(await screen.findByRole('button', { name: 'Ver detalle del ciclo' }));
  const dialogo = await screen.findByRole('dialog', { name: 'Detalle del ciclo académico' });
  expect(within(dialogo).getByText('Ciclo de prueba')).toBeVisible();
  expect(within(dialogo).getByText('8', { selector: 'dd' })).toBeVisible();
  expect(within(dialogo).getAllByRole('table')).toHaveLength(2);
  expect(within(dialogo).getByRole('row', { name: 'Hana 5 3 1' })).toBeVisible();
  expect(within(dialogo).getByRole('row', { name: 'MEDICINA 8 5 2' })).toBeVisible();
  expect(within(dialogo).getByText('Cómo se calculan las métricas').closest('details')).not.toHaveAttribute('open');
  expect(within(dialogo).queryByRole('button', { name: 'Cerrar detalle' })).not.toBeInTheDocument();
  expect(within(dialogo).getByRole('button', { name: 'Abrir padrón de estudiantes' }).parentElement).toHaveClass('sticky');
  expect(dialogo.querySelector('.overflow-y-auto')).toBeInTheDocument();
  await usuario.click(within(dialogo).getByText('Cómo se calculan las métricas'));
  expect(within(dialogo).getByText(/Matrículas históricas cuenta una vez cada estudiante/)).toBeVisible();
  await usuario.selectOptions(within(dialogo).getByLabelText('Sede para consultar'), '3');
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/usuarios/ciclos/' + cicloSintetico.id + '/detalle?sedeId=3', expect.anything()));
  expect(within(dialogo).queryByRole('heading', { name: 'Distribución por sede' })).not.toBeInTheDocument();
  await usuario.click(within(dialogo).getByRole('button', { name: 'Abrir padrón de estudiantes' }));
  expect(navegar).toHaveBeenCalledWith('/panel/general/usuarios?cicloId=' + cicloSintetico.id + '&sedeId=3&rol=POSTULANTE');
  expect(screen.queryByRole('dialog', { name: 'Detalle del ciclo académico' })).not.toBeInTheDocument();
});

it('limita el detalle de ciclos al administrador de sede y oculta las mutaciones', async () => {
  const usuario = userEvent.setup();
  const navegar = jest.fn();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '8', sedeId: '2', perfil: 'sede', nombre: 'Administración sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Hana' }];
    if (ruta === '/api/usuarios/ciclos') return [cicloSintetico];
    if (ruta === '/api/usuarios/ciclos/' + cicloSintetico.id + '/detalle') return {
      ...detalleCicloSintetico, matricula: { total: 5, activos: 3, archivados: 1 }, porSede: [detalleCicloSintetico.porSede[0]],
    };
    return undefined;
  });

  render(<GestionUsuarios seccion="ciclos" navegar={navegar} />);
  expect(await screen.findByRole('button', { name: 'Ver detalle del ciclo' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Cerrar ciclo' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Fecha de inicio')).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Ver detalle del ciclo' }));
  const dialogo = await screen.findByRole('dialog', { name: 'Detalle del ciclo académico' });
  expect(within(dialogo).queryByLabelText('Sede para consultar')).not.toBeInTheDocument();
  expect(within(dialogo).queryByRole('heading', { name: 'Distribución por sede' })).not.toBeInTheDocument();
  expect(within(dialogo).getAllByRole('table')).toHaveLength(1);
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/ciclos/' + cicloSintetico.id + '/detalle', expect.anything());
  await usuario.click(within(dialogo).getByRole('button', { name: 'Abrir padrón de estudiantes' }));
  expect(navegar).toHaveBeenCalledWith('/panel/sede/estudiantes?cicloId=' + cicloSintetico.id);
});

it('aplica ciclo y sede recibidos al abrir Usuarios como administrador general', async () => {
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  const rutaAnterior = window.location.href;
  window.history.replaceState({}, '', '/panel/general/usuarios?cicloId=' + cicloSintetico.id + '&sedeId=3&rol=POSTULANTE');
  try {
    render(<GestionUsuarios seccion="usuarios" />);
    await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
      '/api/usuarios?rol=POSTULANTE&pagina=1&limite=15&sedeId=3&cicloId=' + cicloSintetico.id, expect.anything(),
    ));
  } finally {
    const ruta = new URL(rutaAnterior);
    window.history.replaceState({}, '', ruta.pathname + ruta.search);
  }
});

it('permite al administrador general registrar un ciclo aunque no existan ciclos abiertos', async () => {
  const usuario = userEvent.setup();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '9', sedeId: null, perfil: 'general', nombre: 'Administración general sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Sede sintética' }];
    if (ruta === '/api/usuarios/ciclos' && opciones?.method === 'POST') return { id: 'ciclo-nuevo-sintetico' };
    if (ruta === '/api/usuarios/ciclos') return [];
    return undefined;
  });

  render(<GestionUsuarios seccion="ciclos" />);
  const fechaInicio = await screen.findByLabelText('Fecha de inicio');
  const formulario = fechaInicio.closest('form');
  expect(formulario).not.toBeNull();
  const dentroDelFormulario = within(formulario as HTMLFormElement);
  const nombre = dentroDelFormulario.getByRole('textbox');
  const fechaFin = dentroDelFormulario.getByLabelText('Fecha de fin');
  await usuario.type(nombre, 'Ciclo Intensivo 2026-II');
  fireEvent.change(fechaInicio, { target: { value: '2026-12-07' } });
  fireEvent.change(fechaFin, { target: { value: '2026-12-31' } });

  const guardar = dentroDelFormulario.getByRole('button', { name: 'Guardar registro' });
  expect(guardar).toBeEnabled();
  expect(fechaInicio).toHaveValue('2026-12-07');
  expect(fechaFin).toHaveValue('2026-12-31');
  await usuario.click(guardar);

  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/usuarios/ciclos', expect.objectContaining({
    method: 'POST',
    datos: { nombre: 'Ciclo Intensivo 2026-II', iniciaEl: '2026-12-07', terminaEl: '2026-12-31' },
  })));
  expect(await screen.findByText('Registro guardado.')).toBeVisible();
});

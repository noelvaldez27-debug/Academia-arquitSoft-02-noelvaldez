import '@testing-library/jest-dom';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usarSesion } from '../../app/sesion';
import { GestionUsuarios } from './gestion';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();
const estudiante = { id: '21', nombre: 'Estudiante Sintético', dni: '12345678', correo: '12345678@sofia.edu',
  rol: 'POSTULANTE', activo: true, sedeId: '2', carrera: 'MEDICINA' };

beforeEach(() => {
  solicitar.mockReset();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: '8', sedeId: '2', perfil: 'sede', nombre: 'Administración sintética', token: 'token', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Sede sintética' }];
    if (ruta === '/api/usuarios/ciclos') return [];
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

  const selectorCondicion = within(detalle).getByLabelText('Condición académica');
  await usuario.selectOptions(selectorCondicion, 'LIBRE');
  expect(selectorCondicion).toHaveValue('LIBRE');
  await usuario.click(within(detalle).getByRole('button', { name: 'Guardar condición' }));
  const confirmarCambio = screen.getByRole('dialog', { name: 'Confirmar cambio de condición' });
  await usuario.click(within(confirmarCambio).getByRole('button', { name: 'Confirmar cambio' }));
  expect(solicitar).toHaveBeenCalledWith('/api/usuarios/estudiantes/21/condicion', {
    method: 'PATCH', datos: { condicion: 'LIBRE' },
  });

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
});

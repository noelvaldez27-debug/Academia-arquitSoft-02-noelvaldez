import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { usarSesion } from '../../app/sesion';
import { GestionSimulacros } from './simulacros';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();

beforeEach(() => {
  solicitar.mockReset();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar,
    sesion: { id: '1', sedeId: null, perfil: 'general', nombre: 'Admin sintético', token: 'token-sintético',
      cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros?pagina=1') return {
      datos: [{ id: 'id-interno-sintetico', nombre: 'Primer simulacro — Verano 2027', duracionMinutos: 60,
        preguntas: ['p1'], sedeId: '2', inicioProgramado: null, finProgramado: null }],
      pagina: 1, hayMas: false,
    };
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Sede sintética' }];
    if (ruta.startsWith('/api/banco-preguntas/cursos?')) return {
      datos: [{ id: 'curso-sintetico', nombre: 'Álgebra' }], pagina: 1, hayMas: false,
    };
    if (ruta === '/api/banco-preguntas/cursos/curso-sintetico/preguntas') return [{
      id: 'pregunta-sintetica', cursoId: 'curso-sintetico', habilitada: true, propuestaId: null,
      enunciado: 'Pregunta ficticia', correcta: 'A', alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' },
    }];
    if (ruta === '/api/banco-preguntas/simulacros' && opciones?.method === 'POST') return {
      id: 'id-nuevo-sintetico', nombre: 'Primer simulacro — Verano 2027', duracionMinutos: 60, preguntas: ['pregunta-sintetica'],
      sedeId: '2', inicioProgramado: null, finProgramado: null,
    };
    return undefined;
  });
});

it('CA-BP09 lista el nombre descriptivo y conserva visible el ID interno', async () => {
  render(<GestionSimulacros />);
  expect(await screen.findByText('Primer simulacro — Verano 2027')).toBeVisible();
  expect(screen.getByText('ID interno: id-interno-sintetico')).toBeVisible();
});

it('CA-BP09 solicita un nombre obligatorio y lo envía al crear el simulacro', async () => {
  render(<GestionSimulacros />);
  const nombre = await screen.findByLabelText('Nombre del simulacro');
  expect(nombre).toBeRequired();
  fireEvent.change(await screen.findByLabelText('Curso'), { target: { value: 'curso-sintetico' } });
  await screen.findByText('Pregunta ficticia');
  fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
  fireEvent.change(nombre, { target: { value: 'Primer simulacro — Verano 2027' } });
  fireEvent.change(screen.getByLabelText('Duración en minutos'), { target: { value: '60' } });
  fireEvent.change(screen.getByLabelText('Sede del simulacro'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/simulacros', {
    method: 'POST', datos: { nombre: 'Primer simulacro — Verano 2027', duracionMinutos: 60,
      sedeId: '2', preguntas: ['pregunta-sintetica'] },
  }));
});

it('CA-RE09 permite al administrador de sede programar solo su propia sede', async () => {
  jest.mocked(usarSesion).mockReturnValue({
    solicitar,
    sesion: { id: 'as-sintetico', sedeId: '2', perfil: 'sede', nombre: 'Admin sede sintético', token: 'token-sintético',
      cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [
      { id: 'simulacro-sintetico', nombre: 'Simulacro de sede', sedeId: '2', duracionMinutos: 60,
        cantidadPreguntas: 8, inicioProgramado: null, finProgramado: null },
    ], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/simulacros/simulacro-sintetico/programacion' && opciones?.method === 'PUT') return {};
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Programar ventana' }));
  expect(screen.queryByLabelText('Sede')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: '2027-01-01T10:00' } });
  fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2027-01-01T11:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar programación' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/simulacros/simulacro-sintetico/programacion', {
      method: 'PUT', datos: { sedeId: '2', inicio: new Date('2027-01-01T10:00').toISOString(),
        fin: new Date('2027-01-01T11:00').toISOString() },
    }));
});

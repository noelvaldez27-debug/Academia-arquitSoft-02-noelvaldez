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
      datos: [{ id: 'id-interno-sintetico', nombre: 'Primer simulacro — Verano 2027', duracionMinutos: 60, preguntas: ['p1'] }],
      pagina: 1, hayMas: false,
    };
    if (ruta.startsWith('/api/banco-preguntas/cursos?')) return {
      datos: [{ id: 'curso-sintetico', nombre: 'Álgebra' }], pagina: 1, hayMas: false,
    };
    if (ruta === '/api/banco-preguntas/cursos/curso-sintetico/preguntas') return [{
      id: 'pregunta-sintetica', cursoId: 'curso-sintetico', habilitada: true, propuestaId: null,
      enunciado: 'Pregunta ficticia', correcta: 'A', alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' },
    }];
    if (ruta === '/api/banco-preguntas/simulacros' && opciones?.method === 'POST') return {
      id: 'id-nuevo-sintetico', nombre: 'Primer simulacro — Verano 2027', duracionMinutos: 60, preguntas: ['pregunta-sintetica'],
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
  fireEvent.click(screen.getByRole('button', { name: 'Guardar configuración' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/simulacros', {
    method: 'POST', datos: { nombre: 'Primer simulacro — Verano 2027', duracionMinutos: 60, preguntas: ['pregunta-sintetica'] },
  }));
});

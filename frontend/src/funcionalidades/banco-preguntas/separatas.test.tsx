import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usarSesion } from '../../app/sesion';
import { GestionSeparatas } from './separatas';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();

function usarPerfil(perfil: 'docente' | 'general') {
  jest.mocked(usarSesion).mockReturnValue({
    solicitar,
    sesion: { id: '7', sedeId: perfil === 'docente' ? '2' : null, perfil,
      nombre: 'Cuenta sintética', token: 'token-sintetico', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
}

beforeEach(() => {
  solicitar.mockReset();
  usarPerfil('docente');
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/mi-curso') return { id: 'biologia', nombre: 'Biología' };
    if (ruta.startsWith('/api/banco-preguntas/separatas?')) return { datos: [], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/cursos/biologia/separatas' && opciones?.method === 'POST') return { id: 'separata-sintetica' };
    if (ruta === '/api/banco-preguntas/separatas/separata-sintetica') return {
      id: 'separata-sintetica', cursoId: 'biologia', estado: 'SUBIDA', motivo: null, propuestas: [], autorizacion: null,
    };
    if (ruta === '/api/banco-preguntas/cursos/biologia/temas') return [];
    if (ruta.startsWith('/api/banco-preguntas/cursos?')) return {
      datos: [{ id: 'algebra', nombre: 'Álgebra' }, { id: 'biologia', nombre: 'Biología' }], pagina: 1, hayMas: false,
    };
    return undefined;
  });
});

it('CA-BP08 muestra el curso vigente sin selector para docentes y filtra el historial', async () => {
  render(<GestionSeparatas />);

  const asignado = await screen.findByRole('region', { name: 'Curso asignado' });
  expect(await within(asignado).findByText(/Biología/)).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Catálogo de cursos' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Buscar curso')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Curso')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ver separatas de todos los cursos' })).not.toBeInTheDocument();
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    expect.stringContaining('/api/banco-preguntas/separatas?pagina=1&cursoId=biologia'), expect.anything(),
  ));
});

it('CA-BP02 mantiene el catálogo y la selección de curso para administrador general', async () => {
  usarPerfil('general');
  const usuario = userEvent.setup();
  render(<GestionSeparatas />);
  expect(await screen.findByRole('region', { name: 'Catálogo de cursos' })).toBeVisible();
  expect(await screen.findByLabelText('Buscar curso')).toBeVisible();
  expect(screen.getByLabelText('Curso')).toBeVisible();
  expect(solicitar).not.toHaveBeenCalledWith('/api/banco-preguntas/mi-curso', expect.anything());
  await usuario.selectOptions(screen.getByLabelText('Curso'), 'algebra');
  expect(await screen.findByText('Curso seleccionado:')).toBeVisible();
});

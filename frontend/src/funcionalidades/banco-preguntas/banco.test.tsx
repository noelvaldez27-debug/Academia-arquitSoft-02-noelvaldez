import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usarSesion } from '../../app/sesion';
import { GestionBanco } from './banco';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();

function iniciar(perfil: 'general' | 'sede') {
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: 'admin-sintetico', nombre: 'Admin ficticio', perfil,
      sedeId: perfil === 'sede' ? '4' : null, token: 'token-sintetico', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
}

beforeEach(() => {
  solicitar.mockReset();
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta.startsWith('/api/banco-preguntas/cursos?')) {
      return { datos: [{ id: 'aritmetica', nombre: 'Aritmética' }], pagina: 1, limite: 20, total: 1, hayMas: false };
    }
    if (ruta === '/api/banco-preguntas/cursos/aritmetica/temas') return [{ id: 'tema-1', nombre: 'Tema común' }];
    if (ruta.startsWith('/api/banco-preguntas/cursos/aritmetica/preguntas?')) {
      return { datos: [{ id: 'pregunta-1', cursoId: 'aritmetica', enunciado: 'Pregunta sintética de Central',
        alternativas: { A:'1', B:'2', C:'3', D:'4', E:'5' }, correcta:'C', habilitada:true, propuestaId:null }],
        pagina: 1, limite: 20, total: 21, hayMas: true };
    }
    return { datos: [], pagina: 1, limite: 20, total: 0, hayMas: false };
  });
});

it('RF41/CA-BP10 permite al AS consultar preguntas y temas comunes, en modo de solo lectura', async () => {
  iniciar('sede');
  const user = userEvent.setup();
  render(<GestionBanco />);
  await user.selectOptions(await screen.findByLabelText('Curso'), 'aritmetica');
  expect(await screen.findByText('Pregunta sintética de Central')).toBeVisible();
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('/cursos/aritmetica/preguntas?pagina=1&limite=20&q='), expect.anything());
  expect(screen.queryByRole('button', { name: 'Crear curso' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Nueva pregunta' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Docentes' })).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Temas' }));
  expect(await screen.findByText('Tema común')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Crear tema' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Renombrar' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Desactivar' })).not.toBeInTheDocument();
});

it('mantiene búsqueda, filtros, paginación y total dentro de la lista autorizada', async () => {
  iniciar('sede');
  const user = userEvent.setup();
  render(<GestionBanco />);
  await user.selectOptions(await screen.findByLabelText('Curso'), 'aritmetica');
  expect(await screen.findByText('Total en el alcance autorizado: 21')).toBeVisible();
  const gestion = screen.getByRole('region', { name: 'Gestión del curso' });
  const rutaLista = '/api/banco-preguntas/cursos/aritmetica/preguntas?pagina=1&limite=20&q=';
  expect(solicitar).toHaveBeenCalledWith(rutaLista, expect.anything());
  expect(rutaLista).not.toContain('sedeId');

  await user.click(within(gestion).getByRole('button', { name: 'Siguiente' }));
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('/preguntas?pagina=2&limite=20&q='), expect.anything());
  await user.selectOptions(screen.getByLabelText('Tema'), 'tema-1');
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('/preguntas?pagina=1&limite=20&q=&temaId=tema-1'), expect.anything());
  await user.selectOptions(screen.getByLabelText('Estado'), 'habilitada');
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('temaId=tema-1&habilitada=true'), expect.anything());

  const formulario = screen.getByLabelText('Buscar pregunta').closest('form')!;
  await user.type(screen.getByLabelText('Buscar pregunta'), 'sintética');
  await user.click(within(formulario).getByRole('button', { name: 'Buscar' }));
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('q=sint%C3%A9tica&temaId=tema-1&habilitada=true'), expect.anything());
});

it('mantiene las operaciones heredadas disponibles solo para el AG', async () => {
  iniciar('general');
  const user = userEvent.setup();
  render(<GestionBanco />);
  await user.selectOptions(await screen.findByLabelText('Curso'), 'aritmetica');
  await screen.findByText('Pregunta sintética de Central');
  expect(screen.getByRole('button', { name: 'Crear curso' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Nueva pregunta' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Editar' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Docentes' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Temas' }));
  expect(await screen.findByRole('button', { name: 'Crear tema' })).toBeVisible();
});

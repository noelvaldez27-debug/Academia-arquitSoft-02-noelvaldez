import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { usarSesion } from '../../app/sesion';
import { ErrorApi } from '../../compartido/cliente-rest';
import { PanelRanking } from './reportes';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();
const simulacro = { id: 'simulacro-sintetico', nombre: 'Simulacro ficticio', duracionMinutos: 60, cantidadPreguntas: 100 };
function iniciarSesion(perfil: 'general' | 'sede') {
  jest.mocked(usarSesion).mockReturnValue({ solicitar, sesion: {
    id: `admin-${perfil}-sintetico`, sedeId: perfil === 'sede' ? '2' : null, perfil, nombre: 'Administrador ficticio',
    token: 'token-sintetico', cambioInicial: false, vence: Date.now() + 60_000,
  }, vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn() });
}

async function abrirPanel(general: boolean) {
  render(<PanelRanking general={general} vistaInicial="resultados" />);
  fireEvent.change(await screen.findByLabelText('Simulacro'), { target: { value: simulacro.id } });
  expect(await screen.findByRole('heading', { name: 'Solucionario' })).toBeVisible();
}

beforeEach(() => {
  solicitar.mockReset();
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/v1/rankings/simulacro-sintetico/reportes/resultados') return { estado: 'DEFINITIVO' };
    return undefined;
  });
});

it.each([['Administrador general', 'general'], ['Administrador de sede', 'sede']] as const)(
  '%s accede al solucionario desde el panel de Resultados y la API decide el alcance', async (_nombre, perfil) => {
    iniciarSesion(perfil);
    solicitar.mockImplementation(async (ruta: string) => {
      if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
      if (ruta === '/api/v1/rankings/simulacro-sintetico/reportes/resultados') return { estado: 'DEFINITIVO' };
      if (ruta === `/api/v1/resultados/simulacros/${simulacro.id}/solucionario/pdf`) return new Blob(['%PDF-sintético'], { type: 'application/pdf' });
      return undefined;
    });
    await abrirPanel(perfil === 'general');
    const solucionario = within(screen.getByRole('region', { name: 'Solucionario del simulacro' }));
    expect(solucionario.getByText('Simulacro:').parentElement).toHaveTextContent(simulacro.nombre);
    expect(solucionario.getByRole('button', { name: 'Descargar solucionario PDF' })).toBeVisible();
    expect(screen.queryByText(/Pregunta \d+ de 100|Clave correcta:/)).not.toBeInTheDocument();
    expect(solicitar.mock.calls.some(([ruta]) => String(ruta).includes('/solucionario'))).toBe(false);
  },
);

it('mantiene la respuesta del servidor cuando AS intenta consultar un simulacro ajeno', async () => {
  iniciarSesion('sede');
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/v1/rankings/simulacro-sintetico/reportes/resultados') return { estado: 'DEFINITIVO' };
    if (ruta === `/api/v1/resultados/simulacros/${simulacro.id}/solucionario/pdf`) throw new ErrorApi(403, 'Tu cuenta no tiene acceso a esta operación.');
    return undefined;
  });
  await abrirPanel(false);
  fireEvent.click(screen.getByRole('button', { name: 'Descargar solucionario PDF' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Tu cuenta no tiene acceso a esta operación.');
  expect(screen.queryByText(/Clave correcta:/)).not.toBeInTheDocument();
});

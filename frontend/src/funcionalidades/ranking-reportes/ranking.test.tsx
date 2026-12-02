import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { usarSesion } from '../../app/sesion';
import { MiPosicion } from './ranking';
import { DesempenoDocente, PanelRanking } from './reportes';
import { descargar } from '../../compartido/descargar';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));
jest.mock('../../compartido/descargar', () => ({ descargar: jest.fn() }));
const solicitar = jest.fn();
const simulacro = { id: 'SIM', nombre: 'Simulacro sintético', duracionMinutos: 60, cantidadPreguntas: 15 };
beforeEach(() => {
  solicitar.mockReset();
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: null, vencida: false, aviso: '', salir: jest.fn(),
    completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
});

it('consulta solo el puesto propio y muestra el nombre, el cero definitivo y los ámbitos', async () => {
  solicitar.mockImplementation(async ruta => ruta.endsWith('/simulacros')
    ? [{ simulacroId: 'SIM', simulacroNombre: simulacro.nombre, intentoId: 'propio' }, { simulacroId: 'OTRO', intentoId: null }]
    : { definitiva: true, puntaje: 0, general: { puesto: 2, participantes: 4 },
      carrera: { puesto: 1, participantes: 2 }, sede: null, filas: [{ postulanteId: 'privado' }] });
  render(<MiPosicion />);
  await screen.findByRole('option', { name: simulacro.nombre });
  fireEvent.change(screen.getByLabelText('Simulacro'), { target: { value: 'SIM' } });
  expect(await screen.findByText('Publicación definitiva')).toBeVisible();
  expect(screen.getByText('0.00 / 1000 puntos')).toBeVisible();
  expect(screen.getByText('Puesto 2')).toBeVisible();
  expect(screen.getByText('2 participantes')).toBeVisible();
  expect(screen.queryByText('privado')).toBeNull();
  expect(screen.queryByRole('option', { name: 'OTRO' })).toBeNull();
  expect(solicitar).toHaveBeenLastCalledWith('/api/v1/rankings/SIM/propio', expect.anything());
});

it('muestra opciones descriptivas en ranking administrativo y combina carrera y sede', async () => {
  solicitar.mockImplementation(async ruta => {
    if (ruta.includes('banco-preguntas')) return { datos: [simulacro] };
    if (ruta.endsWith('/sedes')) return [{ id: 's1', nombre: 'Sede Norte' }];
    return { definitiva: false, participantes: 21, filas: Array.from({ length: 21 }, (_, i) => ({
      postulanteId: 'referencia-' + (i + 1), puesto: i === 2 ? 2 : i + 1, puntaje: 900,
    })) };
  });
  render(<PanelRanking general />);
  fireEvent.change(await screen.findByLabelText('Simulacro'), { target: { value: 'SIM' } });
  expect(await screen.findByText(simulacro.nombre)).toBeVisible();
  expect(await screen.findByText('Publicación provisional')).toBeVisible();
  const tabla = screen.getByRole('table', { name: 'Posiciones' });
  expect(within(tabla).getAllByRole('row')).toHaveLength(21);
  expect(within(tabla).getAllByRole('cell', { name: '2' })).toHaveLength(2);
  const paginador = within(screen.getByRole('region', { name: 'Ranking administrativo' }));
  fireEvent.click(paginador.getByRole('button', { name: 'Siguiente' }));
  expect(screen.getByRole('rowheader', { name: 'referencia-21' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Carrera'), { target: { value: 'Ingeniería' } });
  fireEvent.change(screen.getByLabelText('Sede'), { target: { value: 's1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
  expect(await screen.findByRole('rowheader', { name: 'referencia-1' })).toBeVisible();
  expect(solicitar).toHaveBeenLastCalledWith('/api/v1/rankings/SIM?carrera=Ingenier%C3%ADa&sedeId=s1', expect.anything());
});

it('la sede elige simulacro por nombre y el servidor conserva la autorización del ámbito', async () => {
  solicitar.mockImplementation(async ruta => {
    if (ruta.includes('banco-preguntas')) return { datos: [simulacro] };
    throw new Error('Ámbito no autorizado');
  });
  render(<PanelRanking general={false} />);
  fireEvent.change(await screen.findByLabelText('Simulacro'), { target: { value: 'SIM' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Ámbito no autorizado');
  expect(screen.queryByLabelText('Sede')).toBeNull();
  expect(solicitar).toHaveBeenCalledWith('/api/v1/rankings/SIM', expect.anything());
});

it('el docente usa el curso y sedes vigentes propios y filtra desempeño por nombre', async () => {
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta.includes('simulacros/mi-curso')) return { datos: [simulacro] };
    if (ruta.endsWith('/mi-curso')) return { id: 'c1', nombre: 'Álgebra asignada' };
    if (ruta.endsWith('/docentes/mis-sedes')) return [{ id: 's1', nombre: 'Hana sintética' }];
    if (ruta.includes('/reportes/cursos/c1')) return { definitiva: false,
      resumen: { calificados: 3, correctas: 2, incorrectas: 1, omitidas: 0 } };
    throw new Error('Ruta no esperada: ' + ruta);
  });
  render(<DesempenoDocente />);
  fireEvent.change(await screen.findByLabelText('Simulacro'), { target: { value: 'SIM' } });
  expect(await screen.findByText('Simulacro:')).toHaveTextContent(simulacro.nombre);
  expect(screen.getByText('Curso principal:')).toHaveTextContent('Álgebra asignada');
  expect(screen.queryByLabelText('Curso')).toBeNull();
  fireEvent.change(screen.getByLabelText('Sede'), { target: { value: 's1' } });
  expect(await screen.findByRole('region', { name: 'Agregados del curso' })).toHaveTextContent('Calificados3');
  expect(solicitar).toHaveBeenLastCalledWith('/api/v1/rankings/SIM/reportes/cursos/c1?sedeId=s1', expect.anything());
  expect(screen.queryByRole('button', { name: 'Exportar Excel' })).toBeNull();
});

it('conserva los filtros autorizados del reporte al exportar el Excel', async () => {
  const archivo = new Blob(['reporte sintetico'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  solicitar.mockImplementation(async (ruta: string, opciones?: { formato?: string }) => {
    if (ruta.includes('banco-preguntas')) return { datos: [simulacro] };
    if (ruta.endsWith('/sedes')) return [{ id: 's1', nombre: 'Sede sintética' }];
    if (opciones?.formato === 'archivo') return archivo;
    if (ruta.includes('/reportes/resultados')) return { estado: 'PROVISIONAL', resumen: {
      inscritos: 2, participantes: 1, noParticipantes: 1, enCurso: 0, finalizados: 1,
      calificados: 1, porcentajeParticipacion: 50,
    }, filas: [] };
    throw new Error('Ruta no esperada: ' + ruta);
  });
  render(<PanelRanking general />);
  fireEvent.change(await screen.findByLabelText('Simulacro'), { target: { value: 'SIM' } });
  fireEvent.click(within(screen.getByRole('group', { name: 'Vista de reportes' })).getByRole('button', { name: 'Resultados' }));
  fireEvent.change(screen.getByLabelText('Carrera'), { target: { value: 'Ciencia sintética' } });
  await screen.findByRole('option', { name: 'Sede sintética' });
  fireEvent.change(screen.getByLabelText('Sede'), { target: { value: 's1' } });
  fireEvent.change(screen.getByLabelText('Condición histórica'), { target: { value: 'MATRICULADO' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
  expect(await screen.findByRole('region', { name: 'Informe del simulacro' })).toHaveTextContent('2');
  fireEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }));
  const fechaEsperada = new URLSearchParams({ carrera: 'Ciencia sintética', sedeId: 's1', condicion: 'MATRICULADO' }).toString();
  await waitFor(() => expect(solicitar).toHaveBeenLastCalledWith(
    `/api/v1/rankings/SIM/reportes/resultados?${fechaEsperada}&formato=xlsx`,
    expect.objectContaining({ formato: 'archivo', signal: expect.any(AbortSignal) }),
  ));
  expect(descargar).toHaveBeenCalledWith(archivo, 'resultados.xlsx');
});

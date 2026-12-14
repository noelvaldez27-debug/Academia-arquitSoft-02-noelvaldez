import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usarSesion } from '../../app/sesion';
import { PlanificacionSemanal } from './planificacion';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));
const solicitar = jest.fn();
const ciclo = { id: '11111111-1111-4111-8111-111111111111', nombre: 'Ciclo sintético', iniciaEl: '2026-12-07', terminaEl: '2026-12-19', cerradoEn: null };
const ciclo2 = { ...ciclo, id: '22222222-2222-4222-8222-222222222222', nombre: 'Segundo ciclo sintético' };
let previewSimulado: unknown;
let filasPlanificacion: Record<string, unknown>[] = [];
const cursos = ['Álgebra', 'Aritmética', 'Geometría', 'Trigonometría', 'Física', 'Química', 'Biología', 'Anatomía', 'Lenguaje', 'Literatura', 'Historia', 'Geografía', 'Economía', 'Filosofía', 'Psicología', 'Educación Cívica', 'Actualidad']
  .map((nombre, i) => ({ id: i === 0 ? 'algebra' : `curso-${i + 1}`, nombre }));
const sedes = [{ id: '3', nombre: 'Hana' }, { id: '4', nombre: 'Urin' }];

function perfil(perfil: 'sede' | 'general' | 'docente' = 'sede', sedeId: string | null = '3') {
  jest.mocked(usarSesion).mockReturnValue({ solicitar, sesion: { id: '10', sedeId, perfil, nombre: 'Cuenta sintética', token: 'test', vence: Date.now() + 60_000, cambioInicial: false },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn() });
}

beforeEach(() => {
  solicitar.mockReset(); perfil(); filasPlanificacion = [];
  previewSimulado = { id: 'preview-sintetico', expiraEn: '2026-12-06T20:00:00Z', semanas: [1, 2], errores: [], filas: [
    { fila: 2, celdaOrigen: 'B2', semana: 1, cursoNombre: 'Álgebra', tema: 'Funciones', estado: 'NUEVO' },
  ] };
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta.endsWith('/planificacion/ciclos')) return [ciclo, ciclo2];
    if (ruta === '/api/usuarios/sedes') return sedes;
    if (ruta === '/api/usuarios/docentes/mis-sedes') return [{ id: '3', nombre: 'Hana', tipoAsignacion: 'TITULAR_TEORIA' }];
    if (ruta === '/api/banco-preguntas/mi-curso') return cursos[0];
    if (ruta.startsWith('/api/banco-preguntas/cursos?')) return { datos: cursos };
    if (ruta.includes('/planificacion/excel/previsualizar')) return previewSimulado;
    if (ruta.includes('/excel/preview-sintetico/confirmar')) return { creadas: 1, sinCambios: 0 };
    if (ruta.endsWith('/planificacion/temas') && opciones?.method === 'POST') return { id: 'tema-sintetico' };
    if (ruta.startsWith('/api/banco-preguntas/planificacion/temas/') && ruta.endsWith('/historial')) return [{ version: 1, nombre: 'Tema histórico', vigente: false }];
    if (ruta.startsWith('/api/banco-preguntas/planificacion?')) return filasPlanificacion;
    return [];
  });
});

it('CA-BP15 muestra ciclo/semana y una fila por curso, y permite a AG agregar temas desde un diálogo', async () => {
  perfil('general', null); const user = userEvent.setup(); render(<PlanificacionSemanal />);
  expect(await screen.findByText('Temario común')).toBeVisible();
  expect(await screen.findByText(/Semana 1: 07\/12\/2026–12\/12\/2026/)).toBeVisible();
  const tabla = screen.getByRole('region', { name: 'Cursos y temas de la semana' });
  await user.selectOptions(screen.getByLabelText('Cursos por página'), '25');
  expect(within(tabla).getAllByText('Pendiente')).toHaveLength(17);
  expect(within(tabla).getByRole('row', { name: /Actualidad/ })).toHaveTextContent('Pendiente');
  expect(screen.getByLabelText('Filtrar por curso')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Agregar tema' }));
  const dialogo = screen.getByRole('dialog', { name: 'Agregar tema' });
  const form = within(dialogo);
  expect(form.getByLabelText('Curso para el tema')).toBeRequired();
  expect(form.queryByLabelText('Filtrar por curso')).not.toBeInTheDocument();
  await user.selectOptions(form.getByLabelText('Curso para el tema'), 'algebra');
  await user.type(form.getByLabelText('Tema'), 'Funciones');
  await user.click(form.getByRole('button', { name: 'Agregar tema' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/planificacion/temas', expect.objectContaining({
    method: 'POST', datos: { cicloId: ciclo.id, semana: 1, cursoId: 'algebra', nombre: 'Funciones' },
  })));
  expect(solicitar.mock.calls.some(([ruta, opciones]) => ruta.endsWith('/planificacion/temas') && opciones?.datos?.sedeId)).toBe(false);
});

it('CA-BP15 permite previsualizar y confirmar Excel sin sobrescribir temas', async () => {
  perfil('general', null); const user = userEvent.setup(); render(<PlanificacionSemanal />);
  expect(await screen.findByText('Temario común')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Cursos por página'), '25');
  await waitFor(() => expect(within(screen.getByRole('region', { name: 'Cursos y temas de la semana' })).getAllByText('Pendiente')).toHaveLength(17));
  await user.click(screen.getByRole('button', { name: 'Importar planificación Excel' }));
  const dialogo = screen.getByRole('dialog', { name: 'Importar planificación Excel' });
  const file = new File(['synthetic'], 'plan.xls', { type: 'application/vnd.ms-excel' });
  const entrada = within(dialogo).getByLabelText('Archivo Excel (.xlsx o .xls)') as HTMLInputElement;
  expect(entrada.accept).toBe('.xlsx,.xls');
  expect(within(dialogo).getByRole('button', { name: 'Seleccionar archivo' })).toBeVisible();
  await user.upload(entrada, file);
  expect(within(dialogo).getByText(/plan\.xls/)).toBeVisible();
  expect(within(dialogo).getByRole('button', { name: 'Reemplazar archivo' })).toBeVisible();
  await user.click(within(dialogo).getByRole('button', { name: 'Validar y previsualizar' }));
  expect(await within(dialogo).findByText(/Vista previa/)).toBeVisible();
  expect(within(dialogo).getByText(/no se reemplazan versiones existentes/i)).toBeVisible();
  expect(within(dialogo).getByRole('region', { name: 'Filas de la vista previa' })).toHaveTextContent('B2');
  expect(within(dialogo).getByLabelText('Resumen de validación')).toHaveTextContent('Nuevos: 1');
  await user.click(within(dialogo).getByRole('button', { name: 'Confirmar importación' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('/excel/preview-sintetico/confirmar'), expect.objectContaining({ method: 'POST' })));
  expect(await screen.findByText(/Importación aplicada: 1 temas nuevos/)).toBeVisible();
});

it('CA-BP15 no permite confirmar una vista previa con errores y filtra sus filas', async () => {
  perfil('general', null); previewSimulado = { id: 'preview-invalido', expiraEn: '2026-12-06T20:00:00Z', semanas: [1, 2], errores: [
    { fila: 4, celdaOrigen: 'A4', curso: '', mensaje: 'Falta el nombre del curso.' },
  ], filas: [{ fila: 2, celdaOrigen: 'B2', semana: 1, cursoNombre: 'Álgebra', tema: 'Funciones', estado: 'NUEVO' }] };
  const user = userEvent.setup(); render(<PlanificacionSemanal />);
  await user.click(await screen.findByRole('button', { name: 'Importar planificación Excel' }));
  const dialogo = screen.getByRole('dialog', { name: 'Importar planificación Excel' });
  await user.upload(within(dialogo).getByLabelText('Archivo Excel (.xlsx o .xls)'), new File(['sintético'], 'plan.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  await user.click(within(dialogo).getByRole('button', { name: 'Validar y previsualizar' }));
  const confirmar = await within(dialogo).findByRole('button', { name: 'Confirmar importación' });
  expect(confirmar).toBeDisabled();
  expect(within(dialogo).getByLabelText('Resumen de validación')).toHaveTextContent('Errores: 1');
  await user.selectOptions(within(dialogo).getByLabelText('Filtrar resultado'), 'INVALIDO');
  expect(within(dialogo).getByRole('region', { name: 'Filas de la vista previa' })).toHaveTextContent('Falta el nombre del curso.');
  expect(solicitar).not.toHaveBeenCalledWith(expect.stringContaining('/confirmar'), expect.anything());
});

it('CA-BP15 solicita una plantilla vinculada al ciclo seleccionado', async () => {
  perfil('general', null); const user = userEvent.setup(); render(<PlanificacionSemanal />);
  await user.click(await screen.findByRole('button', { name: 'Descargar plantilla Excel' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(`${'/api/banco-preguntas/planificacion/plantilla.xlsx'}?cicloId=${ciclo.id}`, expect.objectContaining({ formato: 'archivo' })));
});

it('CA-BP15 mantiene obligatorio el archivo antes de solicitar la previsualización', async () => {
  perfil('general', null); const user = userEvent.setup(); render(<PlanificacionSemanal />);
  expect(await screen.findByText('Temario común')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Cursos por página'), '25');
  await waitFor(() => expect(within(screen.getByRole('region', { name: 'Cursos y temas de la semana' })).getAllByText('Pendiente')).toHaveLength(17));
  await user.click(screen.getByRole('button', { name: 'Importar planificación Excel' }));
  const dialogo = screen.getByRole('dialog', { name: 'Importar planificación Excel' });
  expect(within(dialogo).getByRole('button', { name: 'Validar y previsualizar' })).toBeDisabled();
  expect(solicitar).not.toHaveBeenCalledWith(expect.stringContaining('/excel/previsualizar'), expect.anything());
});

it('CA-BP15 muestra una sola fila por curso y habilita al administrador general a gestionar el temario común', async () => {
  perfil('general', null); const user = userEvent.setup(); render(<PlanificacionSemanal />);
  const tabla = screen.getByRole('region', { name: 'Cursos y temas de la semana' });
  await user.selectOptions(await screen.findByLabelText('Cursos por página'), '25');
  await waitFor(() => expect(within(tabla).getAllByText('Pendiente')).toHaveLength(17));
  expect(within(tabla).queryByRole('columnheader', { name: 'Sede' })).not.toBeInTheDocument();
  expect(within(tabla).getAllByRole('row')).toHaveLength(18);
  expect(screen.getByText('Temario común')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Agregar tema' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Importar planificación Excel' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Configurar límite de entrega' })).not.toBeInTheDocument();
});

it('CA-BP15 permite a sede consultar los 17 cursos y configurar su propia fecha límite, sin editar temas', async () => {
  perfil('sede', '3'); const user = userEvent.setup(); render(<PlanificacionSemanal />);
  const tabla = screen.getByRole('region', { name: 'Cursos y temas de la semana' });
  await user.selectOptions(await screen.findByLabelText('Cursos por página'), '25');
  await waitFor(() => expect(within(tabla).getAllByText('Pendiente')).toHaveLength(17));
  expect(screen.getByRole('button', { name: 'Configurar límite de entrega' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: /Agregar tema|Importar planificación|Descargar plantilla/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Configurar límite de entrega' }));
  expect(screen.getByRole('dialog', { name: 'Configurar límite de entrega' })).toBeVisible();
});

it('CA-BP15 limita al docente a su curso/sede asignados y mantiene la consulta de solo lectura', async () => {
  perfil('docente'); render(<PlanificacionSemanal />);
  expect(await screen.findByText(/Titular de teoría/)).toBeVisible();
  const tabla = screen.getByRole('region', { name: 'Cursos y temas de la semana' });
  expect(within(tabla).getAllByText('Pendiente')).toHaveLength(1);
  expect(within(tabla).getByText('Álgebra')).toBeVisible();
  expect(screen.queryByText('Sede ajena')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Agregar tema|Importar planificación|Configurar límite|Descargar plantilla/ })).not.toBeInTheDocument();
});

it('pagina los cursos ordenados y reinicia al cambiar ciclo, semana, curso y búsqueda', async () => {
  perfil('general', null); const user = userEvent.setup();
  filasPlanificacion = [{ id: 'tema-a', cicloId: ciclo.id, semana: 1, cursoId: 'algebra', cursoNombre: 'Álgebra', tema: 'Funciones', versionTema: 1 }];
  render(<PlanificacionSemanal />);
  const tabla = screen.getByRole('region', { name: 'Cursos y temas de la semana' });
  await waitFor(() => expect(within(tabla).getAllByRole('row')).toHaveLength(11));
  expect(screen.getByLabelText('Cursos por página')).toHaveValue('10');
  expect(screen.getByText('Mostrando 1–10 de 17 cursos')).toBeVisible();
  const ordenEsperado = cursos.map(c => c.nombre).sort((a, b) => a.localeCompare(b, 'es')).slice(0, 10);
  expect(within(tabla).getAllByRole('row').slice(1).map(f => within(f).getByRole('rowheader').textContent)).toEqual(ordenEsperado);
  await user.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(screen.getByText('Mostrando 11–17 de 17 cursos')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Ciclo académico'), ciclo2.id);
  await waitFor(() => expect(screen.getByText('Página 1 de 2')).toBeVisible());
  await user.click(screen.getByRole('button', { name: 'Siguiente' }));
  await user.selectOptions(screen.getByLabelText('Semana académica'), '2');
  await waitFor(() => expect(screen.getByText('Página 1 de 2')).toBeVisible());
  await user.click(screen.getByRole('button', { name: 'Siguiente' }));
  await user.selectOptions(screen.getByLabelText('Filtrar por curso'), 'algebra');
  await waitFor(() => expect(screen.getByText('Página 1 de 1')).toBeVisible());
  await user.selectOptions(screen.getByLabelText('Filtrar por curso'), '');
  await user.click(screen.getByRole('button', { name: 'Siguiente' }));
  await user.type(screen.getByLabelText('Buscar tema'), 'Funciones');
  await waitFor(() => expect(screen.getByText('Página 1 de 1')).toBeVisible());
});

it('muestra una acción Editar e Historial por curso y permite elegir el tema individual', async () => {
  perfil('general', null); const user = userEvent.setup();
  filasPlanificacion = [
    { id: 'tema-1', cicloId: ciclo.id, semana: 1, cursoId: 'algebra', cursoNombre: 'Álgebra', tema: 'Funciones', versionTema: 1 },
    { id: 'tema-2', cicloId: ciclo.id, semana: 1, cursoId: 'algebra', cursoNombre: 'Álgebra', tema: 'Trigonometría', versionTema: 2 },
  ];
  render(<PlanificacionSemanal />);
  expect(await screen.findByText('Trigonometría')).toBeVisible();
  const tabla = screen.getByRole('region', { name: 'Cursos y temas de la semana' });
  const fila = await within(tabla).findByRole('row', { name: /Álgebra/ });
  expect(within(fila).getAllByRole('button', { name: 'Editar' })).toHaveLength(1);
  expect(within(fila).getAllByRole('button', { name: 'Historial' })).toHaveLength(1);
  await user.click(within(fila).getByRole('button', { name: 'Editar' }));
  const edicion = screen.getByRole('dialog', { name: 'Editar tema planificado' });
  await user.selectOptions(within(edicion).getByLabelText('Tema que deseas editar'), 'tema-2');
  const campoTema = within(edicion).getByLabelText('Tema');
  expect(campoTema).toHaveValue('Trigonometría');
  await user.clear(campoTema); await user.type(campoTema, 'Identidades trigonométricas');
  await user.click(within(edicion).getByRole('button', { name: 'Guardar versión nueva' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/planificacion/temas/tema-2', expect.objectContaining({ method: 'PUT', datos: { nombre: 'Identidades trigonométricas' } })));
  await user.click(within(fila).getByRole('button', { name: 'Historial' }));
  const historial = screen.getByRole('dialog', { name: 'Historial de versiones del tema' });
  await user.selectOptions(within(historial).getByLabelText('Historial de temas de Álgebra'), 'tema-2');
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/planificacion/temas/tema-2/historial'));
  expect(await within(historial).findByText(/Tema histórico/)).toBeVisible();
});

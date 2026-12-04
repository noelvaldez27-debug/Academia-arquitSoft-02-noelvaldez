import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usarSesion } from '../../app/sesion';
import { GestionEntregas } from './entregas';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();
const sim = { id: 'simulacro-sintetico', nombre: 'Primer simulacro — Verano 2027',
  duracionMinutos: 45, cantidadPreguntas: 1, sedeId: '4' };
const pregunta = { preguntaId: 'pregunta-sintetica', enunciado: '¿Cuánto es 2 + 2?', estado: 'VALIDADA', habilitada: true };
let idsSeleccionados: string[] = [];

function iniciar(perfil: 'docente' | 'sede' | 'general') {
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: { id: 'actor-sintetico', sedeId: perfil === 'sede' ? '4' : null, perfil,
      nombre: 'Actor sintético', token: 'token-sintetico', cambioInicial: false, vence: Date.now() + 60_000 },
    vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(), ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
}

beforeEach(() => {
  idsSeleccionados = [];
  solicitar.mockReset();
  window.confirm = jest.fn(() => true);
  URL.createObjectURL = jest.fn(() => 'blob:cuadernillo-sintetico');
  URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = jest.fn();
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/mi-curso') return { id: 'algebra', nombre: 'Álgebra' };
    if (ruta === '/api/banco-preguntas/mi-curso/sedes') return [{ id: '4', nombre: 'Sede sintética' }];
    if (ruta === '/api/banco-preguntas/mi-curso/simulacros?sedeId=4') return [sim];
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1&limite=100') return { datos: [sim], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/simulacros/simulacro-sintetico/cuadernillo.pdf') return new Blob(['%PDF-sintetico']);
    if (ruta === '/api/banco-preguntas/cursos?pagina=1&limite=100') return { datos: [{ id: 'algebra', nombre: 'Álgebra' }], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/simulacros/simulacro-sintetico/cursos/algebra/candidatas') return {
      cantidad: 1, seleccion: idsSeleccionados.map(preguntaId => ({ preguntaId })), preguntas: [pregunta],
    };
    if (ruta === '/api/banco-preguntas/simulacros/simulacro-sintetico/cursos/algebra/seleccion' && opciones?.method === 'PUT') {
      idsSeleccionados = (opciones.datos as { preguntaIds: string[] }).preguntaIds;
      return undefined;
    }
    if (ruta === '/api/banco-preguntas/simulacros/simulacro-sintetico/entregas') return { datos: [], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/entregas' && opciones?.method === 'POST') return { id: 'entrega-sintetica' };
    if (ruta === '/api/banco-preguntas/simulacros/simulacro-sintetico/entregas-administrativas-pdf' && opciones?.method === 'POST') return { id: 'entrega-admin-sintetica' };
    if (ruta === '/api/banco-preguntas/entregas-administrativas-pdf/entrega-admin-sintetica') return {
      id: 'entrega-admin-sintetica', sedeId: '4', simulacroId: sim.id, estado: 'PENDIENTE_REVISION', propuestas: [{
        id: 'propuesta-admin-sintetica', numero: 1, cursoId: null, paginaInicio: 1, estado: 'PENDIENTE_VALIDACION', contenido: {
          enunciado: 'Pregunta administrativa sintética', correcta: null,
          alternativas: { A: 'uno', B: 'dos', C: 'tres', D: 'cuatro', E: 'cinco' },
          visuales: { enunciado: [{ tipo: 'formula', texto: 'x + 1' }] },
        },
      }],
    };
    if (ruta === '/api/banco-preguntas/entregas-administrativas-pdf/entrega-admin-sintetica/archivo') return new Blob(['%PDF-original-sintetico']);
    if (ruta.includes('/entregas-administrativas-pdf/entrega-admin-sintetica/propuestas/') && opciones?.method === 'PUT') return { estado: 'VALIDADA' };
    if (ruta === '/api/banco-preguntas/entregas/entrega-sintetica') return {
      id: 'entrega-sintetica', sedeId: '4', cursoId: 'algebra', simulacroId: sim.id,
      docenteId: 'actor-sintetico', mime: 'application/pdf', estado: 'PENDIENTE_REVISION', motivoError: null,
      propuestas: [{ id: 'propuesta-sintetica', estado: 'PENDIENTE_VALIDACION', contenido: {
        enunciado: '¿Cuánto es 2 + 2?', alternativas: { A: '3', B: '4', C: '5', D: '6', E: '7' },
        visuales: { enunciado: [{ tipo: 'formula', texto: 'x² + y² = z²' }] },
        avisosExtraccion: ['Imagen de página sintética sin asociación inequívoca; consultar el original.'],
      } }],
    };
    return undefined;
  });
});

it('docente envía un documento y aporta explícitamente la clave al validar una propuesta', async () => {
  const user = userEvent.setup();
  iniciar('docente');
  render(<GestionEntregas />);
  expect(await screen.findByText('Curso principal:')).toBeVisible();
  await user.selectOptions(await screen.findByLabelText('Sede titular'), '4');
  await screen.findByRole('option', { name: /Primer simulacro/ });
  await user.selectOptions(await screen.findByLabelText('Simulacro'), sim.id);
  expect(screen.getByRole('button', { name: 'Enviar documento' })).toBeDisabled();
  expect((screen.getByLabelText('Simulacro') as HTMLSelectElement).value).toBe(sim.id);
  const archivo = new window.File(['%PDF-1.7 documento sintético'], 'preguntas-sinteticas.pdf', { type: 'application/pdf' });
  const entradaArchivo = screen.getByLabelText('Documento DOCX o PDF') as HTMLInputElement;
  await user.upload(entradaArchivo, archivo);
  expect(entradaArchivo.files).toHaveLength(1);
  expect(entradaArchivo.files?.[0].size).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Enviar documento' })).toBeEnabled();
  fireEvent.submit(entradaArchivo.form!);
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/entregas', expect.objectContaining({
    method: 'POST', datos: expect.any(FormData), headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
  })));
  await screen.findByText('Pregunta propuesta');
  expect(screen.getByRole('note')).toHaveTextContent('consultar el original');
  expect(screen.getByText('x² + y² = z²')).toBeVisible();
  const campoVisual = screen.getByLabelText('Fórmulas, tablas o descripciones de diagramas (JSON)');
  await user.clear(campoVisual);
  fireEvent.change(campoVisual, { target: { value: '{"enunciado":[{"tipo":"tabla","filas":[["Dato","Valor"]]}]}' } });
  const imagen = new window.File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=', 'base64')],
    'archivo-privado-sintetico.png', { type: 'image/png' });
  const entradaImagen = screen.getByLabelText('Adjuntar imágenes o diagramas de esta pregunta') as HTMLInputElement;
  await user.upload(entradaImagen, imagen);
  expect(entradaImagen.files).toHaveLength(1);
  expect(new window.FormData(entradaImagen.form!).getAll('imagenes')).toHaveLength(1);
  await user.type(screen.getByLabelText('Descripción accesible de las imágenes'), 'Gráfico sintético de la pregunta');
  await user.selectOptions(screen.getByLabelText('Clave correcta (la proporciona el docente)'), 'B');
  await user.click(screen.getByRole('button', { name: 'Validar pregunta' }));
  await waitFor(() => {
    const llamada = solicitar.mock.calls.find(([ruta]) => ruta ===
      '/api/banco-preguntas/entregas/entrega-sintetica/propuestas/propuesta-sintetica/validar');
    expect(llamada).toBeDefined();
    expect(llamada?.[1]).toEqual(expect.objectContaining({ method: 'POST', datos: expect.objectContaining({
      correcta: 'B', enunciado: '¿Cuánto es 2 + 2?',
      visuales: { enunciado: [{ tipo: 'tabla', filas: [['Dato', 'Valor']] },
        { tipo: 'imagen', mime: 'image/png', datos: expect.any(String),
          textoAlternativo: 'Gráfico sintético de la pregunta' }] },
    }) }));
  });
});

it('explica cuando no hay simulacros con cupo configurado para el titular y su sede', async () => {
  iniciar('docente');
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/mi-curso') return { id: 'algebra', nombre: 'Álgebra' };
    if (ruta === '/api/banco-preguntas/mi-curso/sedes') return [{ id: '4', nombre: 'Sede sintética' }];
    if (ruta === '/api/banco-preguntas/mi-curso/simulacros?sedeId=4') return [];
    return undefined;
  });
  const user = userEvent.setup();
  render(<GestionEntregas />);
  await screen.findByRole('option', { name: 'Sede sintética' });
  await user.selectOptions(await screen.findByLabelText('Sede titular'), '4');
  expect(await screen.findByText(/configure una cantidad requerida para tu curso/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Enviar documento' })).toBeDisabled();
  expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/mi-curso/simulacros?sedeId=4', expect.anything());
});

it('administra un PDF sintético: carga, seguimiento, revisión mult curso, clave manual y original protegido', async () => {
  const user = userEvent.setup(); iniciar('general'); render(<GestionEntregas cargaPdfAdministrativaHabilitada />);
  await user.click(screen.getByLabelText('Cargar PDF administrativo'));
  await user.selectOptions(await screen.findByLabelText('Simulacro no publicado'), sim.id);
  const archivo = new window.File(['%PDF-1.7 sintético'], 'examen-sintetico.pdf', { type: 'application/pdf' });
  await user.upload(screen.getByLabelText('PDF del examen'), archivo);
  fireEvent.submit(screen.getByLabelText('PDF del examen').closest('form')!);
  expect(await screen.findAllByText('Pregunta administrativa sintética')).toHaveLength(2);
  expect(screen.getByText('Revisión administrativa pendiente')).toBeVisible();
  expect(screen.getByText('x + 1')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Curso asignado'), 'algebra');
  await user.selectOptions(screen.getByLabelText('Clave correcta proporcionada por el administrador'), 'C');
  await user.click(screen.getByRole('button', { name: 'Validar y agregar al banco' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/entregas-administrativas-pdf/entrega-admin-sintetica/propuestas/propuesta-admin-sintetica',
    expect.objectContaining({ method: 'PUT', datos: expect.objectContaining({ cursoId: 'algebra', correcta: 'C',
      enunciado: 'Pregunta administrativa sintética', alternativas: { A:'uno', B:'dos', C:'tres', D:'cuatro', E:'cinco' } }) }),
  ));
  await user.click(screen.getByRole('button', { name: 'Abrir PDF original para revisión' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/entregas-administrativas-pdf/entrega-admin-sintetica/archivo', { formato: 'archivo' },
  ));
});

it('mantiene oculta por defecto la carga administrativa PDF en la versión estable', () => {
  iniciar('general'); render(<GestionEntregas />);
  expect(screen.queryByRole('radio', { name: 'Cargar PDF administrativo' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Administrar selección de preguntas' })).toBeInTheDocument();
});

it('distingue el error de consulta y permite reintentar la lista docente', async () => {
  iniciar('docente');
  let falloInicial = true;
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/mi-curso') return { id: 'algebra', nombre: 'Álgebra' };
    if (ruta === '/api/banco-preguntas/mi-curso/sedes') return [{ id: '4', nombre: 'Sede sintética' }];
    if (ruta === '/api/banco-preguntas/mi-curso/simulacros?sedeId=4') {
      if (falloInicial) { falloInicial = false; throw new Error('interno-sintetico-no-visible'); }
      return [sim];
    }
    return undefined;
  });
  const user = userEvent.setup();
  render(<GestionEntregas />);
  await screen.findByRole('option', { name: 'Sede sintética' });
  await user.selectOptions(await screen.findByLabelText('Sede titular'), '4');
  expect(await screen.findByText(/No se pudo consultar la lista de simulacros/)).toBeVisible();
  expect(screen.queryByText('interno-sintetico-no-visible')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Reintentar simulacros' }));
  expect(await screen.findByRole('option', { name: /Primer simulacro/ })).toBeVisible();
});

it('administrador de sede configura el cupo, selecciona exactamente una candidata y publica', async () => {
  const user = userEvent.setup();
  iniciar('sede');
  render(<GestionEntregas />);
  await screen.findByRole('option', { name: /Primer simulacro/ });
  await user.selectOptions(await screen.findByLabelText('Simulacro'), sim.id);
  await user.click(screen.getByRole('button', { name: 'Descargar cuadernillo PDF' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/simulacros/simulacro-sintetico/cuadernillo.pdf', { formato: 'archivo' },
  ));
  await screen.findByRole('option', { name: 'Álgebra' });
  await user.selectOptions(await screen.findByLabelText('Curso'), 'algebra');
  expect(await screen.findByText('¿Cuánto es 2 + 2?')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Guardar cantidad' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/simulacros/simulacro-sintetico/cursos/algebra/cantidad',
    { method: 'PUT', datos: { sedeId: '4', cantidad: 1 } },
  ));
  await user.click(screen.getByLabelText(/¿Cuánto es 2 \+ 2\?/));
  await user.click(screen.getByRole('button', { name: 'Guardar selección exacta' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/simulacros/simulacro-sintetico/cursos/algebra/seleccion',
    { method: 'PUT', datos: { preguntaIds: ['pregunta-sintetica'] } },
  ));
  await user.click(screen.getByRole('button', { name: 'Publicar simulacro' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/simulacros/simulacro-sintetico/publicar', { method: 'POST' },
  ));
});

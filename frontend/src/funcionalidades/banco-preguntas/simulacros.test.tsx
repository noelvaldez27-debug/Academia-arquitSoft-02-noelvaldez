import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { usarSesion } from '../../app/sesion';
import { GestionSimulacros } from './simulacros';

jest.mock('../../app/sesion', () => ({ usarSesion: jest.fn() }));

const solicitar = jest.fn();
const general = {
  id: 'ag-sintetico', sedeId: null, perfil: 'general' as const, nombre: 'Admin sintético', token: 'token-sintético',
  cambioInicial: false, vence: Date.now() + 60_000,
};
const sede = {
  id: 'as-sintetico', sedeId: '2', perfil: 'sede' as const, nombre: 'Admin sede sintético', token: 'token-sintético',
  cambioInicial: false, vence: Date.now() + 60_000,
};
const simulacro = {
  id: 'sim-integral-sintetico', nombre: 'Simulacro integral ficticio', duracionMinutos: 60,
  preguntas: [], sedeId: '2', inicioProgramado: null, finProgramado: null,
};
const rf50 = [
  ['razonamiento-verbal', 'Razonamiento Verbal', 6], ['lenguaje', 'Lenguaje', 6], ['literatura', 'Literatura', 6],
  ['razonamiento-matematico', 'Razonamiento Matemático', 6], ['aritmetica', 'Aritmética', 6], ['algebra', 'Álgebra', 4],
  ['geometria', 'Geometría', 4], ['trigonometria', 'Trigonometría', 4], ['fisica', 'Física', 6], ['quimica', 'Química', 6],
  ['biologia', 'Biología', 6], ['anatomia', 'Anatomía', 6], ['historia-universal', 'Historia Universal', 6],
  ['historia-del-peru', 'Historia del Perú', 6], ['geografia', 'Geografía', 6], ['economia', 'Economía', 6],
  ['civica', 'Cívica', 5], ['actualidad', 'Actualidad', 5],
] as const;

function preguntasJsonSinteticas() {
  const claves = ['A', 'B', 'C', 'D', 'E'] as const;
  return Array.from({ length: 100 }, (_, indice) => {
    const orden = indice + 1;
    const categoria = rf50.find(([, , cantidad], posicion) => {
      const inicio = rf50.slice(0, posicion).reduce((total, item) => total + item[2], 0) + 1;
      return orden >= inicio && orden < inicio + cantidad;
    })!;
    const clave = claves[indice % claves.length];
    return { orden, categoriaId: categoria[0], revisionExplicita: true,
      contenido: { enunciado: `Pregunta de práctica ${orden}: enunciado único de prueba`, correcta: clave,
        alternativas: { A: `Alternativa A de ${orden}`, B: `Alternativa B de ${orden}`, C: `Alternativa C de ${orden}`,
          D: `Alternativa D de ${orden}`, E: `Alternativa E de ${orden}` } },
      ...(categoria[0] === 'actualidad' && { actualidad: { fuenteUrl: 'https://example.org/fuente-prueba',
        publicadaEn: '2026-12-10T00:00:00.000Z', sustento: `Sustento verificable de la prueba ${orden}.` } }),
    };
  });
}

function diagnosticoSintetico(total = 2) {
  return { simulacroId: simulacro.id, sedeId: '2', cicloId: 'ciclo-sintetico', semana: 2, ambitoConfigurado: true,
    cuotasConfiguradas: true, seleccionesFueraDeSemana: 0, categorias: rf50.map(([categoriaId, nombre, requerida]) => ({
      categoriaId, nombre, requerida, seleccionada: categoriaId === 'razonamiento-verbal' ? total : 0,
      faltante: Math.max(requerida - (categoriaId === 'razonamiento-verbal' ? total : 0), 0),
      excedente: Math.max((categoriaId === 'razonamiento-verbal' ? total : 0) - requerida, 0),
    })), seleccionadas: total, requeridas: 100, faltantes: 100 - total, excedentes: 0, duplicadas: [], ordenValido: true,
    publicable: false, avancePorcentaje: total };
}

function candidatasSinteticas(cursoId: string, seleccion: string[] = []) {
  return { cantidad: rf50.find(([id]) => id === cursoId)?.[2] ?? 0,
    seleccion: seleccion.map((preguntaId, orden) => ({ preguntaId, numeroVersion: 1, orden: orden + 1 })),
    preguntas: [{ preguntaId: `pregunta-${cursoId}-1`, numeroVersion: 1, sedeId: '2', cursoId, habilitada: true,
      estado: 'VALIDADA', enunciado: `Enunciado sintético de ${cursoId}`, alternativas: { A: 'A1', B: 'B1', C: 'C1', D: 'D1', E: 'E1' } }] };
}

function configurarSesion(rol: typeof general | typeof sede) {
  jest.mocked(usarSesion).mockReturnValue({
    solicitar, sesion: rol, vencida: false, aviso: '', salir: jest.fn(), completarCambio: jest.fn(),
    ingresar: jest.fn(), configurarSalida: jest.fn(),
  });
}

async function abrirSeccionCurso(tipo: 'Selección' | 'Revisión', nombre: string) {
  const seccion = await screen.findByRole('group', { name: `${tipo} de ${nombre}` });
  if (!seccion.hasAttribute('open')) fireEvent.click(within(seccion).getByText(nombre, { exact: true }));
  return seccion;
}

beforeEach(() => {
  window.localStorage.clear();
  solicitar.mockReset();
  configurarSesion(general);
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros?pagina=1') return {
      datos: [{ ...simulacro, preguntas: ['p1'], sedeId: '2' }], pagina: 1, hayMas: false,
    };
    if (ruta === '/api/usuarios/sedes') return [{ id: '2', nombre: 'Sede sintética' }];
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === '/api/usuarios/ciclos') return [{ id: 'ciclo-sintetico', nombre: 'Ciclo ficticio', cerradoEn: null }];
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return {
      datos: [], pagina: 1, hayMas: false,
    };
    if (ruta === '/api/banco-preguntas/simulacros' && opciones?.method === 'POST') return simulacro;
    if (ruta === '/api/banco-preguntas/simulacros/sim-integral-sintetico/ambito-academico' && opciones?.method === 'PUT') return {};
    if (ruta === '/api/banco-preguntas/simulacros/sim-integral-sintetico' && opciones?.method === 'PUT') return simulacro;
    return undefined;
  });
});

beforeAll(() => {
  jest.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  jest.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

afterAll(() => jest.restoreAllMocks());

it('RF50 deja al administrador general en consulta global, sin acciones de escritura', async () => {
  render(<GestionSimulacros />);
  expect(await screen.findByText('Simulacro integral ficticio')).toBeVisible();
  expect(screen.getByText('Consulta global de simulacros. La administración de borradores corresponde a cada sede.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Crear simulacro integral' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Programar ventana' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Editar configuración' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument();
  expect(solicitar.mock.calls.some(([, opciones]) => opciones?.method === 'POST' || opciones?.method === 'PUT')).toBe(false);
});

it('permite solo a AG consolidar el padrón del simulacro vigente usando el cliente autenticado', async () => {
  const inicioProgramado = new Date(Date.now() - 60_000).toISOString();
  const finProgramado = new Date(Date.now() + 60 * 60_000).toISOString();
  const vigente = { ...simulacro, inicioProgramado, finProgramado, sedeId: '3' };
  const rutaLista = '/api/banco-preguntas/simulacros?pagina=1';
  const rutaConfiguracion = `/api/banco-preguntas/simulacros/${vigente.id}`;
  const rutaHabilitar = `/api/v1/examenes/simulacros/${vigente.id}/habilitar`;
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === rutaLista) return { datos: [vigente], pagina: 1, hayMas: false };
    if (ruta === rutaConfiguracion && !opciones?.method) return { ...vigente, cicloId: 'ciclo-central' };
    if (ruta === rutaHabilitar && opciones?.method === 'POST') return { simulacroId: vigente.id, cicloId: 'ciclo-central' };
    return undefined;
  });

  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Habilitar estudiantes para rendir' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(rutaHabilitar, {
    method: 'POST', datos: { cicloId: 'ciclo-central' }, mensajeValidacionSeguro: true, mensajeConflictoSeguro: true,
  }));
  expect(await screen.findByText('Padrón de rendición consolidado para la sede y el ciclo del simulacro.')).toBeVisible();
});

it('RF62 permite a AS editar nombre y duración de su borrador, conservando sede y selección', async () => {
  configurarSesion(sede);
  const existente = { ...simulacro, preguntas: ['pregunta-manual'], cicloId: 'ciclo-sintetico', semana: 1,
    puedeEditar: true, puedeEliminar: true };
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [existente], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === '/api/usuarios/ciclos') return [{ id: 'ciclo-sintetico', nombre: 'Ciclo ficticio', cerradoEn: null }];
    if (ruta === `/api/banco-preguntas/simulacros/${existente.id}` && !opciones?.method) return existente;
    if (ruta === `/api/banco-preguntas/simulacros/${existente.id}` && opciones?.method === 'PUT') return { ...existente,
      nombre: 'Nombre editado', duracionMinutos: 90 };
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
  fireEvent.change(await screen.findByLabelText('Nombre del simulacro'), { target: { value: 'Nombre editado' } });
  fireEvent.change(screen.getByLabelText('Duración en minutos'), { target: { value: '90' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(`/api/banco-preguntas/simulacros/${existente.id}`, {
    method: 'PUT', datos: { nombre: 'Nombre editado', duracionMinutos: 90, sedeId: '2', preguntas: ['pregunta-manual'] },
  }));
  expect(solicitar.mock.calls.some(([ruta, opciones]) => ruta === '/api/banco-preguntas/simulacros' && opciones?.method === 'POST')).toBe(false);
  expect(screen.queryByLabelText('Semana académica')).not.toBeInTheDocument();
});

it('permite revisar e importar por el cliente autenticado las 100 preguntas JSON, configura 1440 minutos y conserva BORRADOR', async () => {
  configurarSesion(sede);
  let carga: unknown;
  const preguntas = preguntasJsonSinteticas();
  const diagnosticoVacio = { ...diagnosticoSintetico(0), seleccionadas: 0, faltantes: 100,
    categorias: rf50.map(([categoriaId, nombre, requerida]) => ({ categoriaId, nombre, requerida,
      seleccionada: 0, faltante: requerida, excedente: 0 })) };
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return {
      datos: [{ ...simulacro, puedeEditar: true, puedeEliminar: true }], pagina: 1, hayMas: false,
    };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Central' };
    if (ruta.endsWith('/borrador?sedeId=2')) return diagnosticoVacio;
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: false, preguntas: [] };
    if (ruta.endsWith('/candidatas')) return candidatasSinteticas(ruta.split('/cursos/')[1]?.split('/')[0] ?? 'razonamiento-verbal');
    if (ruta.endsWith('/preguntas-texto') && opciones?.method === 'POST') {
      carga = opciones.datos;
      return { total: 100, duracionMinutos: 1440, duplicada: false };
    }
    return undefined;
  });

  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Importar preguntas JSON' }));
  const archivo = new File([JSON.stringify({ preguntas })], 'preguntas-unsch.json', { type: 'application/json' });
  Object.defineProperty(archivo, 'text', { value: async () => JSON.stringify({ preguntas }) });
  fireEvent.change(screen.getByLabelText('Archivo JSON de preguntas'), { target: { files: [archivo] } });
  expect(await screen.findByText('preguntas-unsch.json · 100 preguntas')).toBeVisible();
  expect(screen.getByText('Distribución RF50: 95 académicas + 5 de Actualidad')).toBeVisible();
  expect(screen.getByText('Claves: A 20 · B 20 · C 20 · D 20 · E 20')).toBeVisible();
  const grupo = screen.getByText(/Razonamiento Verbal · 6 preguntas/);
  fireEvent.click(grupo);
  expect(screen.getByText('1. Pregunta de práctica 1: enunciado único de prueba')).toBeVisible();
  fireEvent.click(screen.getByLabelText('Revisé las 100 preguntas, sus cinco alternativas, las claves y la distribución RF50.'));
  fireEvent.click(screen.getByRole('button', { name: 'Importar 100 preguntas al borrador' }));

  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    `/api/banco-preguntas/simulacros/${simulacro.id}/preguntas-texto`,
    expect.objectContaining({ method: 'POST', datos: { preguntas } })));
  expect(carga).toEqual({ preguntas });
  expect(await screen.findByText(/100 preguntas importadas\. Duración configurada: 1440 minutos\. El simulacro continúa en BORRADOR y sin publicar\./)).toBeVisible();
  expect(solicitar.mock.calls.some(([ruta, opciones]) => String(ruta).endsWith('/publicar') && opciones?.method === 'POST')).toBe(false);
});

it('RF62 requiere confirmación para retirar lógicamente y solo envía DELETE al confirmar', async () => {
  configurarSesion(sede);
  const existente = { ...simulacro, puedeEditar: true, puedeEliminar: true };
  let retirado = false;
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return {
      datos: retirado ? [] : [existente], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === `/api/banco-preguntas/simulacros/${existente.id}` && opciones?.method === 'DELETE') { retirado = true; return { eliminado: true }; }
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
  expect(await screen.findByRole('dialog', { name: 'Confirmar eliminación del borrador' })).toBeVisible();
  expect(solicitar.mock.calls.some(([, opciones]) => opciones?.method === 'DELETE')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar eliminación' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(`/api/banco-preguntas/simulacros/${existente.id}`, {
    method: 'DELETE', mensajeConflictoSeguro: true,
  }));
  expect(await screen.findByText('El borrador se retiró de la lista. Sus relaciones e historial se conservaron.')).toBeVisible();
});

it('F7.9a crea el borrador nombrado y configura ciclo/semana con la sede de sesión, sin selector de curso o sede', async () => {
  configurarSesion(sede);
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Crear simulacro integral' }));
  expect(await screen.findAllByText('Sede asignada: Sede Hana sintética')).toHaveLength(2);
  expect(screen.queryByLabelText('Curso')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Sede')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Inicio')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Ciclo académico')).toBeRequired();
  expect(screen.getByLabelText('Semana académica')).toBeRequired();
  fireEvent.change(screen.getByLabelText('Nombre del simulacro'), { target: { value: 'Simulacro integral ficticio' } });
  fireEvent.change(screen.getByLabelText('Duración en minutos'), { target: { value: '60' } });
  fireEvent.change(screen.getByLabelText('Ciclo académico'), { target: { value: 'ciclo-sintetico' } });
  fireEvent.change(screen.getByLabelText('Semana académica'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear borrador integral' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/simulacros', {
    method: 'POST', datos: { nombre: 'Simulacro integral ficticio', duracionMinutos: 60, preguntas: [] },
  }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    '/api/banco-preguntas/simulacros/sim-integral-sintetico/ambito-academico', {
      method: 'PUT', datos: { sedeId: '2', cicloId: 'ciclo-sintetico', semana: 2 },
    }));
});

it('muestra el error seguro del servidor al rechazar la creación y no configura el ámbito', async () => {
  configurarSesion(sede);
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === '/api/usuarios/ciclos') return [{ id: 'ciclo-sintetico', nombre: 'Ciclo ficticio', cerradoEn: null }];
    if (ruta === '/api/banco-preguntas/simulacros' && opciones?.method === 'POST') throw new Error('El nombre del simulacro no es válido.');
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Crear simulacro integral' }));
  fireEvent.change(await screen.findByLabelText('Nombre del simulacro'), { target: { value: 'Simulacro' } });
  fireEvent.change(screen.getByLabelText('Duración en minutos'), { target: { value: '60' } });
  fireEvent.change(screen.getByLabelText('Ciclo académico'), { target: { value: 'ciclo-sintetico' } });
  fireEvent.change(screen.getByLabelText('Semana académica'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear borrador integral' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('El nombre del simulacro no es válido.');
  expect(solicitar).not.toHaveBeenCalledWith(expect.stringContaining('/ambito-academico'), expect.anything());
});

it('conserva el ID creado y reintenta el ámbito sin duplicar el POST si falla su configuración', async () => {
  configurarSesion(sede);
  let fallarAmbito = true;
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === '/api/usuarios/ciclos') return [{ id: 'ciclo-sintetico', nombre: 'Ciclo ficticio', cerradoEn: null }];
    if (ruta === '/api/banco-preguntas/simulacros' && opciones?.method === 'POST') return simulacro;
    if (ruta.endsWith('/ambito-academico') && opciones?.method === 'PUT' && fallarAmbito) {
      fallarAmbito = false; throw new Error('El ciclo no está disponible para esta sede.');
    }
    if (ruta === '/api/banco-preguntas/simulacros/sim-integral-sintetico' && opciones?.method === 'PUT') return simulacro;
    if (ruta.endsWith('/ambito-academico') && opciones?.method === 'PUT') return {};
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Crear simulacro integral' }));
  fireEvent.change(await screen.findByLabelText('Nombre del simulacro'), { target: { value: 'Simulacro integral ficticio' } });
  fireEvent.change(screen.getByLabelText('Duración en minutos'), { target: { value: '60' } });
  fireEvent.change(screen.getByLabelText('Ciclo académico'), { target: { value: 'ciclo-sintetico' } });
  fireEvent.change(screen.getByLabelText('Semana académica'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear borrador integral' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('sim-integral-sintetico');
  expect(screen.getByRole('alert')).toHaveTextContent('El ciclo no está disponible para esta sede.');
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar configuración' }));
  await waitFor(() => expect(solicitar.mock.calls.filter(([ruta, opciones]) => ruta === '/api/banco-preguntas/simulacros' && opciones?.method === 'POST')).toHaveLength(1));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/simulacros/sim-integral-sintetico', {
    method: 'PUT', datos: { nombre: 'Simulacro integral ficticio', duracionMinutos: 60, sedeId: '2', preguntas: [] },
  }));
});

it('presenta RF50 en tres páginas de seis, conserva la selección local al paginar y guarda progresivamente', async () => {
  configurarSesion(sede);
  const persistidas: Record<string, string[]> = {};
  let total = 2;
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === `/api/banco-preguntas/simulacros/${simulacro.id}/borrador?sedeId=2`) return diagnosticoSintetico(total);
    const coincidencia = ruta.match(/\/simulacros\/[^/]+\/cursos\/([^/]+)\/(candidatas|seleccion)$/);
    if (coincidencia?.[2] === 'candidatas') return candidatasSinteticas(coincidencia[1], persistidas[coincidencia[1]] ?? []);
    if (coincidencia?.[2] === 'seleccion' && opciones?.method === 'PUT') {
      persistidas[coincidencia[1]] = (opciones.datos as { preguntaIds: string[] }).preguntaIds;
      total = 3;
      return { simulacroId: simulacro.id, cursoId: coincidencia[1], preguntas: persistidas[coincidencia[1]] };
    }
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  expect(await screen.findByText('Preguntas seleccionadas: 2 / 100')).toBeVisible();
  const seleccionRv = await screen.findByRole('group', { name: 'Selección de Razonamiento Verbal' });
  expect(seleccionRv).not.toHaveAttribute('open');
  expect(within(seleccionRv).getByText('Requeridas: 6')).toBeVisible();
  expect(within(seleccionRv).getByText('Seleccionadas: 2')).toBeVisible();
  expect(within(seleccionRv).getByText('Faltantes: 4')).toBeVisible();
  expect(within(seleccionRv).getByText('Excedentes: 0')).toBeVisible();
  expect(screen.getAllByRole('group', { name: /^Selección de / })).toHaveLength(6);
  fireEvent.click(within(seleccionRv).getByText('Razonamiento Verbal', { exact: true }));
  expect(await within(seleccionRv).findByText('Enunciado sintético de razonamiento-verbal')).toBeVisible();
  const casilla = await within(seleccionRv).findByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' });
  fireEvent.click(casilla);
  expect(casilla).toBeChecked();
  fireEvent.click(screen.getAllByRole('button', { name: 'Siguiente' }).find(boton => !boton.hasAttribute('disabled'))!);
  expect(await screen.findByRole('group', { name: 'Selección de Física' })).not.toHaveAttribute('open');
  expect(screen.getAllByRole('group', { name: /^Selección de / })).toHaveLength(6);
  fireEvent.click(screen.getAllByRole('button', { name: 'Siguiente' }).find(boton => !boton.hasAttribute('disabled'))!);
  expect(await screen.findByRole('group', { name: 'Selección de Actualidad' })).not.toHaveAttribute('open');
  expect(screen.getAllByRole('group', { name: /^Selección de / })).toHaveLength(6);
  await abrirSeccionCurso('Selección', 'Actualidad');
  expect(screen.getByText(/Actualidad · posiciones 96–100/)).toBeVisible();
  expect(within(screen.getByRole('group', { name: 'Selección de Actualidad' })).getByText('Actualidad', { exact: true })).toBeVisible();
  fireEvent.click(screen.getAllByRole('button', { name: 'Anterior' }).find(boton => !boton.hasAttribute('disabled'))!);
  fireEvent.click(screen.getAllByRole('button', { name: 'Anterior' }).find(boton => !boton.hasAttribute('disabled'))!);
  const rvReabierto = await abrirSeccionCurso('Selección', 'Razonamiento Verbal');
  expect(await within(rvReabierto).findByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' })).toBeChecked();
  fireEvent.click(within(rvReabierto).getByRole('button', { name: 'Guardar selección de Razonamiento Verbal' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    `/api/banco-preguntas/simulacros/${simulacro.id}/cursos/razonamiento-verbal/seleccion`,
    { method: 'PUT', datos: { preguntaIds: ['pregunta-razonamiento-verbal-1'] } }));
  expect(await screen.findByText('Preguntas seleccionadas: 3 / 100')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar preguntas' }));
  const rvRecuperado = await abrirSeccionCurso('Selección', 'Razonamiento Verbal');
  expect(await within(rvRecuperado).findByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' })).toBeChecked();
});

it('mantiene la selección de AG en solo lectura y bloquea a AS si el borrador pertenece a otra sede', async () => {
  configurarSesion(general);
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === `/api/banco-preguntas/simulacros/${simulacro.id}/borrador?sedeId=2`) return diagnosticoSintetico();
    if (ruta.endsWith('/candidatas')) return candidatasSinteticas('razonamiento-verbal', ['pregunta-razonamiento-verbal-1']);
    return undefined;
  });
  const vista = render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Consultar selección' }));
  expect(await screen.findByText('Preguntas seleccionadas: 2 / 100')).toBeVisible();
  const rv = await abrirSeccionCurso('Selección', 'Razonamiento Verbal');
  expect(within(rv).getByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: /Guardar selección/ })).not.toBeInTheDocument();
  expect(solicitar.mock.calls.some(([, opciones]) => opciones?.method === 'PUT')).toBe(false);

  vista.unmount();
  configurarSesion({ ...sede, sedeId: '3' });
  solicitar.mockClear();
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '3', nombre: 'Sede Urin sintética' };
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  expect(await screen.findByText('El simulacro no pertenece a la sede de tu sesión.')).toBeVisible();
  expect(solicitar.mock.calls.some(([ruta]) => String(ruta).includes('/borrador') || String(ruta).includes('/candidatas'))).toBe(false);
});

it('muestra errores del servidor al guardar y no marca como persistida una selección rechazada', async () => {
  configurarSesion(sede);
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === `/api/banco-preguntas/simulacros/${simulacro.id}/borrador?sedeId=2`) return diagnosticoSintetico();
    if (ruta.endsWith('/candidatas')) return candidatasSinteticas('razonamiento-verbal');
    if (ruta.endsWith('/seleccion') && opciones?.method === 'PUT') throw new Error('La selección supera la cuota autorizada.');
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  const rv = await abrirSeccionCurso('Selección', 'Razonamiento Verbal');
  fireEvent.click(await within(rv).findByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' }));
  fireEvent.click(within(rv).getByRole('button', { name: 'Guardar selección de Razonamiento Verbal' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('La selección supera la cuota autorizada.');
  expect(screen.getByText('Hay cambios locales sin guardar. El diagnóstico muestra la última selección persistida.')).toBeVisible();
});

it('permite retirar una selección persistida que ya no aparece entre las candidatas vigentes', async () => {
  configurarSesion(sede);
  let eliminada = false;
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === `/api/banco-preguntas/simulacros/${simulacro.id}/borrador?sedeId=2`) return diagnosticoSintetico(eliminada ? 0 : 1);
    if (ruta.endsWith('/candidatas')) return { cantidad: 6,
      seleccion: ruta.includes('/razonamiento-verbal/candidatas') && !eliminada
        ? [{ preguntaId: 'pregunta-retirada', numeroVersion: 1, orden: 1 }] : [], preguntas: [] };
    if (ruta.endsWith('/seleccion') && opciones?.method === 'PUT') { eliminada = true; return {}; }
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  const rv = await abrirSeccionCurso('Selección', 'Razonamiento Verbal');
  const retirar = await within(rv).findByRole('checkbox', { name: 'Retirar pregunta no disponible pregunta-retirada' });
  expect(retirar).toBeChecked();
  fireEvent.click(retirar);
  fireEvent.click(within(rv).getByRole('button', { name: 'Guardar selección de Razonamiento Verbal' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    `/api/banco-preguntas/simulacros/${simulacro.id}/cursos/razonamiento-verbal/seleccion`,
    { method: 'PUT', datos: { preguntaIds: [] } }));
});

it('muestra el error seguro del endpoint de candidatas y no sustituye el diagnóstico del servidor', async () => {
  configurarSesion(sede);
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta === `/api/banco-preguntas/simulacros/${simulacro.id}/borrador?sedeId=2`) return diagnosticoSintetico();
    if (ruta.endsWith('/candidatas')) throw new Error('No se pudieron consultar las candidatas en este momento.');
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  const rv = await abrirSeccionCurso('Selección', 'Razonamiento Verbal');
  expect(await within(rv).findByText(/No se pudieron cargar las preguntas de Razonamiento Verbal/)).toHaveTextContent('No se pudieron consultar las candidatas en este momento.');
  expect(screen.getByText('Preguntas seleccionadas: 2 / 100')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Guardar selección de Razonamiento Verbal' })).not.toBeInTheDocument();
});

it('registra una pregunta de Actualidad completa y muestra la fecha de consulta que devuelve el servidor', async () => {
  configurarSesion(sede);
  let registrada = false;
  let datosRegistro: unknown;
  const preguntaActualidad = { id: 'actualidad-sintetica-1', sedeId: '2', enunciado: 'Pregunta de actualidad ficticia',
    alternativas: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' }, correcta: 'C', fuenteUrl: 'https://example.invalid/fuente',
    publicadaEn: '2026-12-10T00:00:00.000Z', consultadaEn: '2026-12-11T16:30:00.000Z', sustento: 'Sustento sintético.' };
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta.includes('/borrador?sedeId=2')) return diagnosticoSintetico();
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: false, preguntas: [] };
    if (ruta.endsWith('/actualidad/preguntas') && opciones?.method === 'POST') { registrada = true; datosRegistro = opciones.datos; return { id: preguntaActualidad.id }; }
    if (ruta.endsWith('/actualidad/preguntas')) return { categoriaId: 'actualidad', preguntas: registrada ? [preguntaActualidad] : [] };
    if (ruta.includes('/candidatas')) return candidatasSinteticas(ruta.split('/cursos/')[1]?.split('/')[0] ?? 'razonamiento-verbal');
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  for (let i = 0; i < 2; i++) fireEvent.click(screen.getAllByRole('button', { name: 'Siguiente' }).find(boton => !boton.hasAttribute('disabled'))!);
  await abrirSeccionCurso('Selección', 'Actualidad');
  expect(await screen.findByRole('heading', { name: 'Registrar pregunta de Actualidad' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Enunciado'), { target: { value: 'Pregunta de actualidad ficticia' } });
  for (const letra of ['A','B','C','D','E']) fireEvent.change(screen.getByLabelText(`Alternativa ${letra}`), { target: { value: `Opción ${letra} ficticia` } });
  fireEvent.change(screen.getByLabelText('Clave correcta'), { target: { value: 'C' } });
  fireEvent.change(screen.getByLabelText('URL de la fuente'), { target: { value: 'https://example.invalid/fuente' } });
  fireEvent.change(screen.getByLabelText('Fecha de publicación'), { target: { value: '2026-12-10' } });
  fireEvent.change(screen.getByLabelText('Sustento'), { target: { value: 'Sustento sintético.' } });
  fireEvent.change(screen.getByLabelText('Ámbito geográfico (opcional)'), { target: { value: 'NACIONAL' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pregunta' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    `/api/banco-preguntas/simulacros/${simulacro.id}/actualidad/preguntas`, {
      method: 'POST', datos: { enunciado: 'Pregunta de actualidad ficticia',
        alternativas: { A: 'Opción A ficticia', B: 'Opción B ficticia', C: 'Opción C ficticia', D: 'Opción D ficticia', E: 'Opción E ficticia' },
        correcta: 'C', fuenteUrl: 'https://example.invalid/fuente', publicadaEn: '2026-12-10T00:00:00.000Z', sustento: 'Sustento sintético.', ambito:'NACIONAL' },
    }));
  expect(datosRegistro).not.toHaveProperty('consultadaEn');
  expect(await screen.findByText(/Consultada por el servidor:/)).toBeVisible();
  expect(screen.queryByLabelText(/Fecha de consulta/)).not.toBeInTheDocument();
});

it('permite al AS clasificar y retirar la clasificación opcional de una pregunta de Actualidad',async()=>{
  configurarSesion(sede);let ambito:'REGIONAL'|'NACIONAL'|'INTERNACIONAL'|null=null;
  const pregunta={id:'actualidad-scope',sedeId:'2',enunciado:'Noticia sintética',alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:'A',fuenteUrl:'https://example.invalid',publicadaEn:'2026-12-11T00:00:00Z',consultadaEn:'2026-12-12T00:00:00Z',sustento:'Fuente sintética.'};
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string;datos?:unknown})=>{
    if(ruta==='/api/banco-preguntas/simulacros/opciones?pagina=1')return{datos:[simulacro],pagina:1,hayMas:false};
    if(ruta==='/api/banco-preguntas/materiales/sede-asignada')return{id:'2',nombre:'Sede Hana sintética'};
    if(ruta.includes('/borrador?sedeId=2'))return diagnosticoSintetico();
    if(ruta.endsWith('/borrador/revision?sedeId=2'))return{simulacroId:simulacro.id,sedeId:'2',publicado:false,preguntas:[]};
    if(ruta.endsWith('/actualidad-scope/ambito')&&opciones?.method==='PUT'){ambito=(opciones.datos as {ambito:'REGIONAL'|'NACIONAL'|'INTERNACIONAL'|null}).ambito;return{preguntaId:pregunta.id,ambito};}
    if(ruta.endsWith('/actualidad/preguntas'))return{categoriaId:'actualidad',preguntas:[{...pregunta,ambito}]};
    if(ruta.includes('/candidatas'))return candidatasSinteticas(ruta.split('/cursos/')[1]?.split('/')[0]??'razonamiento-verbal');
    return undefined;
  });
  render(<GestionSimulacros/>);fireEvent.click(await screen.findByRole('button',{name:'Seleccionar preguntas'}));
  for(let i=0;i<2;i++)fireEvent.click(screen.getAllByRole('button',{name:'Siguiente'}).find(b=>!b.hasAttribute('disabled'))!);
  const grupoActualidad = await abrirSeccionCurso('Selección', 'Actualidad');
  const selector=await within(grupoActualidad).findByLabelText('Ámbito geográfico opcional');
  fireEvent.change(selector,{target:{value:'REGIONAL'}});
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/actualidad/preguntas/actualidad-scope/ambito',{method:'PUT',datos:{ambito:'REGIONAL'}}));
  await waitFor(()=>expect(within(grupoActualidad).getByText('Ámbito: REGIONAL')).toBeVisible());
  fireEvent.change(within(grupoActualidad).getByLabelText('Ámbito geográfico opcional'),{target:{value:''}});
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/actualidad/preguntas/actualidad-scope/ambito',{method:'PUT',datos:{ambito:null}}));
  expect(await within(grupoActualidad).findByText('Ámbito: Sin clasificar')).toBeVisible();
});

it('permite al AS guardar progresivamente la selección de Actualidad y recuperarla del servidor', async () => {
  configurarSesion(sede);
  let seleccionActualidad = ['actualidad-1'];
  const preguntas = Array.from({ length: 5 }, (_, indice) => ({ id: `actualidad-${indice + 1}`, sedeId: '2',
    enunciado: `Pregunta actual sintética ${indice + 1}`, alternativas: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' },
    correcta: 'A', fuenteUrl: 'https://example.invalid', publicadaEn: '2026-12-10T00:00:00.000Z',
    consultadaEn: '2026-12-11T16:30:00.000Z', sustento: 'Sustento ficticio.' }));
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta.includes('/borrador?sedeId=2')) return diagnosticoSintetico(3);
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: false,
      preguntas: seleccionActualidad.map((preguntaId, orden) => {
        const pregunta = preguntas.find(item => item.id === preguntaId)!;
        return { categoriaId: 'actualidad', preguntaId, numeroVersion: 1, orden: orden + 1, estado: 'VALIDADA',
          contenido: { enunciado: pregunta.enunciado, alternativas: pregunta.alternativas, correcta: pregunta.correcta } };
      }) };
    if (ruta.endsWith('/actualidad/preguntas')) return { categoriaId: 'actualidad', preguntas };
    if (ruta.endsWith('/actualidad/seleccion') && opciones?.method === 'PUT') {
      seleccionActualidad = (opciones.datos as { preguntaIds: string[] }).preguntaIds;
      return { simulacroId: simulacro.id, categoriaId: 'actualidad', preguntas: seleccionActualidad };
    }
    if (ruta.includes('/candidatas')) return { cantidad: 6, seleccion: [], preguntas: [] };
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  for (let i = 0; i < 2; i++) fireEvent.click(screen.getAllByRole('button', { name: 'Siguiente' }).find(boton => !boton.hasAttribute('disabled'))!);
  const grupoActualidad = await abrirSeccionCurso('Selección', 'Actualidad');
  const pregunta2 = await within(grupoActualidad).findByRole('checkbox', { name: 'Seleccionar pregunta de Actualidad actualidad-2' });
  await waitFor(() => expect(within(grupoActualidad).getByRole('checkbox', { name: 'Seleccionar pregunta de Actualidad actualidad-1' })).toBeChecked());
  fireEvent.click(pregunta2);
  fireEvent.click(within(grupoActualidad).getByRole('button', { name: 'Guardar selección de Actualidad' }));
  await waitFor(() => expect(solicitar).toHaveBeenCalledWith(
    `/api/banco-preguntas/simulacros/${simulacro.id}/actualidad/seleccion`,
    { method: 'PUT', datos: { preguntaIds: ['actualidad-1', 'actualidad-2'] } }));
  expect(await within(grupoActualidad).findByText('Selección de Actualidad guardada y validada por el servidor.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar preguntas' }));
  for (let i = 0; i < 2; i++) fireEvent.click(screen.getAllByRole('button', { name: 'Siguiente' }).find(boton => !boton.hasAttribute('disabled'))!);
  const grupoActualidadReabierto = await abrirSeccionCurso('Selección', 'Actualidad');
  await waitFor(() => expect(within(grupoActualidadReabierto).getByRole('checkbox', { name: 'Seleccionar pregunta de Actualidad actualidad-2' })).toBeChecked());
});

it('AG consulta Actualidad en modo de solo lectura', async () => {
  configurarSesion(general);
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta.includes('/borrador?sedeId=2')) return diagnosticoSintetico();
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: false, preguntas: [] };
    if (ruta.endsWith('/actualidad/preguntas')) return { categoriaId: 'actualidad', preguntas: [] };
    if (ruta.includes('/candidatas')) return { cantidad: 6, seleccion: [], preguntas: [] };
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Consultar selección' }));
  for (let i = 0; i < 2; i++) fireEvent.click(screen.getAllByRole('button', { name: 'Siguiente' }).find(boton => !boton.hasAttribute('disabled'))!);
  await abrirSeccionCurso('Selección', 'Actualidad');
  expect(await screen.findByText('Administrador general: consulta global de Actualidad en modo de solo lectura.')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Registrar pregunta de Actualidad' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar selección de Actualidad' })).not.toBeInTheDocument();
  expect(solicitar.mock.calls.some(([, opciones]) => opciones?.method === 'POST' || opciones?.method === 'PUT')).toBe(false);
});

it('solicita selección explícita con Idempotency-Key, consulta estados y conserva la selección manual al completar', async () => {
  configurarSesion(sede);
  let estadoConsultas = 0;
  let terminada = false;
  const manual = { preguntaId: 'manual-rv', numeroVersion: 1, sedeId: '2', cursoId: 'razonamiento-verbal',
    habilitada: true, estado: 'VALIDADA', enunciado: 'Pregunta manual preservada', alternativas: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' } };
  const automatica = { ...manual, preguntaId: 'auto-rv', enunciado: 'Pregunta automática sintética' };
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; headers?: Record<string, string>; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta.includes('/borrador?sedeId=2')) return diagnosticoSintetico(terminada ? 3 : 2);
    if (ruta.endsWith('/candidatas')) return { cantidad: 6,
      seleccion: ruta.includes('/razonamiento-verbal/') ? [manual, ...(terminada ? [automatica] : [])].map((pregunta, orden) => ({ preguntaId: pregunta.preguntaId, numeroVersion: 1, orden: orden + 1 })) : [],
      preguntas: ruta.includes('/razonamiento-verbal/') ? [manual, automatica] : [] };
    if (ruta.endsWith('/seleccion-automatica') && opciones?.method === 'POST') return {
      solicitudId: '11111111-1111-4111-8111-111111111111', estado: 'PENDIENTE', duplicada: false, modo:'IA', proveedor:'SIMULADO',
    };
    if (ruta.includes('/seleccion-automatica/11111111-1111-4111-8111-111111111111?')) {
      estadoConsultas++;
      if (estadoConsultas === 1) return { solicitudId: '11111111-1111-4111-8111-111111111111', estado: 'PROCESANDO', modo:'IA', proveedor:'SIMULADO', cursos:[{cursoId:'razonamiento-verbal',estado:'PROCESANDO',intentos:1,cantidadCandidatas:6,cantidadSeleccionada:1}], motivoError: null };
      terminada = true;
      return { solicitudId: '11111111-1111-4111-8111-111111111111', estado: 'COMPLETADA', modo:'IA', proveedor:'SIMULADO', cursos:[{cursoId:'razonamiento-verbal',estado:'COMPLETADA',intentos:1,cantidadCandidatas:6,cantidadSeleccionada:2}], actualidad:{estado:'SIN_CANDIDATAS',intentos:0,cantidadCandidatas:0,cantidadSeleccionada:0}, motivoError: null };
    }
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  const grupoRv = await abrirSeccionCurso('Selección', 'Razonamiento Verbal');
  expect(within(grupoRv).getByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' })).toBeChecked();
  fireEvent.change(screen.getByLabelText('Modo de selección automática'), { target: { value: 'IA' } });
  const completar = screen.getByRole('button', { name: 'Completar déficits' });
  fireEvent.click(completar); fireEvent.click(completar);
  await waitFor(() => expect(solicitar.mock.calls.filter(([ruta, opciones]) => ruta.endsWith('/seleccion-automatica') && opciones?.method === 'POST')).toHaveLength(1));
  const llamada = solicitar.mock.calls.find(([ruta, opciones]) => ruta.endsWith('/seleccion-automatica') && opciones?.method === 'POST');
  expect(llamada?.[1]).toEqual({ method: 'POST', headers: { 'Idempotency-Key': expect.any(String) }, datos: { sedeId: '2', modo:'IA' } });
  expect(await screen.findByText('Selección automática en curso.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar estado ahora' }));
  expect(await screen.findByText('Selección automática finalizada: 3 / 100 preguntas seleccionadas.', {}, { timeout: 3000 })).toBeVisible();
  expect(await screen.findByText(/El procesamiento terminó con 97 preguntas faltantes/)).toBeVisible();
  const detalles = screen.getByRole('group', { name: 'Detalles del procesamiento' });
  expect(detalles).not.toHaveAttribute('open');
  expect(within(detalles).getByText(/Razonamiento Verbal: COMPLETADA · 2 seleccionadas · 6 candidatas · 1 intentos/)).not.toBeVisible();
  fireEvent.click(within(detalles).getByText('Detalles del procesamiento', { exact: true }));
  expect(within(detalles).getByText(/IA simulada · Proveedor: simulado; Gemini real no invocado/)).toBeVisible();
  expect(within(detalles).getByText(/Razonamiento Verbal: COMPLETADA · 2 seleccionadas · 6 candidatas · 1 intentos/)).toBeVisible();
  expect(await screen.findByText('Preguntas seleccionadas: 3 / 100')).toBeVisible();
  expect(within(grupoRv).getByRole('checkbox', { name: 'Seleccionar candidata 1 de Razonamiento Verbal' })).toBeChecked();
  expect(within(grupoRv).getByRole('checkbox', { name: 'Seleccionar candidata 2 de Razonamiento Verbal' })).toBeChecked();
  expect(JSON.parse(window.localStorage.getItem(`evalua-net:seleccion-auto:${simulacro.id}:2`)??'{}')).toMatchObject({estado:'COMPLETADA',modo:'IA',proveedor:'SIMULADO'});
});

it('recupera tras recargar el seguimiento asíncrono guardado y consulta el estado al servidor',async()=>{
  configurarSesion(sede);
  window.localStorage.setItem(`evalua-net:seleccion-auto:${simulacro.id}:2`,JSON.stringify({solicitudId:'33333333-3333-4333-8333-333333333333',estado:'PROCESANDO',modo:'DETERMINISTA',proveedor:'REGLAS'}));
  solicitar.mockImplementation(async(ruta:string)=>{
    if(ruta==='/api/banco-preguntas/simulacros/opciones?pagina=1')return{datos:[simulacro],pagina:1,hayMas:false};
    if(ruta==='/api/banco-preguntas/materiales/sede-asignada')return{id:'2',nombre:'Sede Hana sintética'};
    if(ruta.includes('/borrador?sedeId=2'))return diagnosticoSintetico();
    if(ruta.endsWith('/candidatas'))return candidatasSinteticas('razonamiento-verbal');
    if(ruta.includes('/seleccion-automatica/33333333-3333-4333-8333-333333333333?'))return{solicitudId:'33333333-3333-4333-8333-333333333333',estado:'COMPLETADA',modo:'DETERMINISTA',proveedor:'REGLAS',cursos:[],actualidad:{estado:'SIN_CANDIDATAS',intentos:0,cantidadCandidatas:0,cantidadSeleccionada:0}};
    return undefined;
  });
  render(<GestionSimulacros/>);fireEvent.click(await screen.findByRole('button',{name:'Seleccionar preguntas'}));
  expect(await screen.findByText(/Selección automática finalizada:/,{},{timeout:3500})).toBeVisible();
  const detalles = screen.getByRole('group', { name: 'Detalles del procesamiento' });
  expect(detalles).not.toHaveAttribute('open');
  fireEvent.click(within(detalles).getByText('Detalles del procesamiento', { exact: true }));
  expect(await within(detalles).findByText(/Modo: Determinista · Proveedor: reglas del servidor/)).toBeVisible();
  expect(solicitar.mock.calls.some(([ruta,opciones])=>String(ruta).endsWith('/seleccion-automatica')&&opciones?.method==='POST')).toBe(false);
});

it('reintenta una solicitud automática no confirmada con la misma clave idempotente', async () => {
  configurarSesion(sede);
  let intentos = 0;
  const claves: string[] = [];
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; headers?: Record<string, string> }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta.includes('/borrador?sedeId=2')) return diagnosticoSintetico();
    if (ruta.endsWith('/candidatas')) return { cantidad: 6, seleccion: [], preguntas: [] };
    if (ruta.endsWith('/seleccion-automatica') && opciones?.method === 'POST') {
      claves.push(opciones.headers?.['Idempotency-Key'] ?? '');
      if (++intentos === 1) throw new Error('No se confirmó la solicitud; vuelve a intentar.');
      return { solicitudId: '22222222-2222-4222-8222-222222222222', estado: 'ERROR', duplicada: false, motivoError: 'Error sintético recuperable.' };
    }
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  fireEvent.change(screen.getByLabelText('Modo de selección automática'), { target: { value: 'DETERMINISTA' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Completar déficits' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se confirmó la solicitud');
  fireEvent.change(screen.getByLabelText('Modo de selección automática'), { target: { value: 'DETERMINISTA' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar selección automática' }));
  expect(await screen.findByText('La selección automática reportó un error.')).toBeVisible();
  const detalles = screen.getByRole('group', { name: 'Detalles del procesamiento' });
  expect(detalles).not.toHaveAttribute('open');
  fireEvent.click(within(detalles).getByText('Detalles del procesamiento', { exact: true }));
  expect(await within(detalles).findByText('Error sintético recuperable.')).toBeVisible();
  expect(claves).toHaveLength(2);
  expect(claves[0]).toBeTruthy();
  expect(claves[1]).toBe(claves[0]);
});

it('F7.9d permite revisar elementos y clave, crear una versión pendiente, aprobarla y reemplazar en el mismo puesto', async () => {
  configurarSesion(sede);
  const simulacroConAmbito = { ...simulacro, cicloId: 'ciclo-sintetico', semana: 2 };
  const visuales = { enunciado: [{ tipo: 'formula', texto: 'x + 1 = 2' }] };
  const seleccionada = { categoriaId: 'razonamiento-verbal', preguntaId: 'pregunta-revision', numeroVersion: 1,
    orden: 1, estado: 'VALIDADA', contenido: { enunciado: 'Pregunta seleccionada ficticia',
      alternativas: { A: 'A1', B: 'B1', C: 'C1', D: 'D1', E: 'E1' }, correcta: 'C', visuales } };
  const seleccionadaLenguaje = { ...seleccionada, categoriaId: 'lenguaje', preguntaId: 'pregunta-lenguaje',
    contenido: { ...seleccionada.contenido, enunciado: 'Pregunta ficticia de Lenguaje' } };
  let preguntasRevision = [seleccionada, seleccionadaLenguaje];
  const solicitudesEscritura: Array<[string, unknown]> = [];
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacroConAmbito], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta.endsWith('/borrador?sedeId=2')) return diagnosticoSintetico();
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: false, preguntas: preguntasRevision };
    if (ruta === '/api/banco-preguntas/planificacion?cicloId=ciclo-sintetico&semana=2') return [
      { id: 'tema-rv-planificado', cursoId: 'catalogo-rv-uuid', cursoNombre: 'Razonamiento Verbal', tema: 'Sinónimos', semana: 2, vigente: true },
      { id: 'tema-otro-curso', cursoId: 'catalogo-lenguaje-uuid', cursoNombre: 'Lenguaje', tema: 'Comunicación', semana: 2, vigente: true },
    ];
    if (ruta.endsWith('/candidatas')) return { cantidad: 6, seleccion: [], preguntas: [
      { preguntaId: 'pregunta-revision', numeroVersion: 1, sedeId: '2', cursoId: 'razonamiento-verbal', habilitada: true,
        estado: 'VALIDADA', enunciado: 'Pregunta seleccionada ficticia', alternativas: { A: 'A1', B: 'B1', C: 'C1', D: 'D1', E: 'E1' } },
      { preguntaId: 'reemplazo-validado', numeroVersion: 3, sedeId: '2', cursoId: 'razonamiento-verbal', habilitada: true,
        estado: 'VALIDADA', enunciado: 'Reemplazo validado ficticio', alternativas: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' } },
    ] };
    if (ruta.endsWith('/borrador/preguntas/pregunta-revision') && opciones?.method === 'PUT') {
      solicitudesEscritura.push([ruta, opciones.datos]);
      preguntasRevision = [{ ...seleccionada, numeroVersion: 2, estado: 'PENDIENTE_VALIDACION',
        contenido: { ...(opciones.datos as { contenido: typeof seleccionada.contenido }).contenido } }];
      return { numeroVersion: 2, estado: 'PENDIENTE_VALIDACION' };
    }
    if (ruta.endsWith('/versiones/2/aprobar') && opciones?.method === 'POST') {
      solicitudesEscritura.push([ruta, opciones.datos]);
      preguntasRevision = [{ ...preguntasRevision[0], estado: 'VALIDADA' }];
      return { estado: 'VALIDADA' };
    }
    if (ruta.endsWith('/borrador/preguntas/pregunta-revision/reemplazo') && opciones?.method === 'PUT') {
      solicitudesEscritura.push([ruta, opciones.datos]);
      preguntasRevision = [{ ...seleccionada, preguntaId: 'reemplazo-validado', contenido: {
        enunciado: 'Reemplazo validado ficticio', alternativas: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' }, correcta: 'A', visuales,
      } }];
      return { reemplazada: true };
    }
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  const grupoRevisionRv = await abrirSeccionCurso('Revisión', 'Razonamiento Verbal');
  const filaRevision = within(grupoRevisionRv).getByRole('article', { name: 'Posición 1 · Razonamiento Verbal' });
  expect(filaRevision).toBeVisible();
  const grupoRevisionLenguaje = screen.getByRole('group', { name: 'Revisión de Lenguaje' });
  expect(grupoRevisionLenguaje).not.toHaveAttribute('open');
  expect(within(grupoRevisionRv).queryByText(/Posición 7 · Lenguaje/)).not.toBeInTheDocument();
  expect(within(grupoRevisionLenguaje).getByText(/Posición 7 · Lenguaje/)).not.toBeVisible();
  await abrirSeccionCurso('Revisión', 'Lenguaje');
  expect(await screen.findByText(/Posición 7 · Lenguaje/)).toBeVisible();
  expect(within(filaRevision).getByText('x + 1 = 2')).toBeVisible();
  expect(within(filaRevision).getByText('Clave correcta: C')).toBeVisible();
  expect(within(filaRevision).getByText('A1')).toBeVisible();
  fireEvent.click(within(filaRevision).getByRole('button', { name: 'Corregir pregunta' }));
  expect(await screen.findByRole('option', { name: 'Sinónimos' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Comunicación' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Enunciado'), { target: { value: 'Enunciado corregido ficticio' } });
  fireEvent.change(screen.getByLabelText('Tema'), { target: { value: 'tema-rv-planificado' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar pregunta' }));
  expect(await screen.findByText(/Se creó una nueva versión pendiente/)).toBeVisible();
  await waitFor(() => expect(solicitudesEscritura[0]?.[1]).toMatchObject({ contenido: {
    enunciado: 'Enunciado corregido ficticio', temaId: 'tema-rv-planificado', visuales,
  } }));
  expect(await within(filaRevision).findByRole('button', { name: 'Aprobar versión V2' })).toBeVisible();
  fireEvent.click(within(filaRevision).getByRole('button', { name: 'Aprobar versión V2' }));
  await waitFor(() => expect(solicitudesEscritura.some(([ruta]) => ruta.endsWith('/versiones/2/aprobar'))).toBe(true));
  const selector = await within(filaRevision).findByRole('combobox', { name: 'Reemplazar en esta posición' });
  fireEvent.change(selector, { target: { value: 'reemplazo-validado' } });
  fireEvent.click(within(filaRevision).getByRole('button', { name: 'Reemplazar pregunta' }));
  await waitFor(() => expect(solicitudesEscritura).toContainEqual([
    `/api/banco-preguntas/simulacros/${simulacro.id}/borrador/preguntas/pregunta-revision/reemplazo`,
    { reemplazoId: 'reemplazo-validado' },
  ]));
  expect(await screen.findByText(/posición 1 fue reemplazada/)).toBeVisible();
});

it('F7.9d solo permite programar con diagnóstico publicable y confirma antes de publicar; congela al completarse', async () => {
  configurarSesion(sede);
  let publicada = false;
  let fallarProgramacion = true;
  let fallarPublicacion = true;
  const writes: Array<[string, { method?: string; datos?: unknown } | undefined]> = [];
  solicitar.mockImplementation(async (ruta: string, opciones?: { method?: string; datos?: unknown }) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta.endsWith('/borrador?sedeId=2')) return {
      ...diagnosticoSintetico(100), seleccionadas: 100, requeridas: 100, faltantes: 0, publicable: true,
      categorias: rf50.map(([categoriaId, nombre, requerida]) => ({ categoriaId, nombre, requerida,
        seleccionada: requerida, faltante: 0, excedente: 0 })),
    };
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: publicada, preguntas: [] };
    if (ruta.endsWith('/candidatas')) return { cantidad: 6, seleccion: [], preguntas: [] };
    if (ruta.endsWith('/programacion') && opciones?.method === 'PUT') {
      writes.push([ruta, opciones]);
      if (fallarProgramacion) { fallarProgramacion = false; throw new Error('El servidor rechazó la ventana de prueba.'); }
      return {};
    }
    if (ruta.endsWith('/publicar') && opciones?.method === 'POST') {
      writes.push([ruta, opciones]);
      if (fallarPublicacion) { fallarPublicacion = false; throw new Error('El servidor rechazó la publicación de prueba.'); }
      publicada = true;
      return { estado: 'PUBLICADO' };
    }
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  expect(await screen.findByText('Preguntas seleccionadas: 100 / 100')).toBeVisible();
  const inicio = screen.getByLabelText('Inicio de rendición');
  const fin = screen.getByLabelText('Fin de rendición');
  fireEvent.change(inicio, { target: { value: '2027-01-10T09:00' } });
  fireEvent.change(fin, { target: { value: '2027-01-10T12:00' } });
  expect(inicio).toHaveValue('2027-01-10T09:00');
  expect(fin).toHaveValue('2027-01-10T12:00');
  expect(screen.getByRole('button', { name: 'Programar ventana' })).toBeEnabled();
  fireEvent.submit(inicio.closest('form')!);
  await waitFor(() => expect(writes.filter(([ruta]) => ruta.endsWith('/programacion'))).toHaveLength(1));
  expect(await screen.findByRole('alert')).toHaveTextContent('El servidor rechazó la ventana de prueba.');
  fireEvent.submit(inicio.closest('form')!);
  await waitFor(() => expect(writes.filter(([ruta]) => ruta.endsWith('/programacion'))).toHaveLength(2));
  const programada = writes.find(([ruta]) => ruta.endsWith('/programacion'))?.[1]?.datos as { inicio: string; fin: string; sedeId: string };
  expect(programada).toMatchObject({ sedeId: '2' });
  expect(new Date(programada.inicio).toISOString()).toBeTruthy();
  expect(new Date(programada.fin).getTime()).toBeGreaterThan(new Date(programada.inicio).getTime());
  expect(await screen.findByText('Ventana de rendición programada por el servidor.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Publicar simulacro integral' }));
  expect(screen.getByRole('dialog', { name: 'Confirmar publicación del simulacro' })).toBeVisible();
  expect(writes.some(([ruta]) => ruta.endsWith('/publicar'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar publicación' }));
  await waitFor(() => expect(screen.getAllByRole('alert').some(alert =>
    alert.textContent?.includes('El servidor rechazó la publicación de prueba.'))).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar publicación' }));
  expect(await screen.findByText('Simulacro publicado. Las preguntas y su orden quedan congelados.')).toBeVisible();
  expect(await screen.findByText(/Publicado y congelado:/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Corregir pregunta' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Inicio de rendición')).not.toBeInTheDocument();
  expect(writes.filter(([ruta]) => ruta.endsWith('/publicar'))).toHaveLength(2);
});

it('F7.9d bloquea programación y publicación si el servidor informa un borrador incompleto y mantiene AG en solo lectura', async () => {
  configurarSesion(sede);
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros/opciones?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta === '/api/banco-preguntas/materiales/sede-asignada') return { id: '2', nombre: 'Sede Hana sintética' };
    if (ruta.endsWith('/borrador?sedeId=2')) return diagnosticoSintetico();
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: false, preguntas: [] };
    if (ruta.endsWith('/candidatas')) return { cantidad: 6, seleccion: [], preguntas: [] };
    return undefined;
  });
  const vista = render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar preguntas' }));
  expect(screen.getByRole('button', { name: 'Programar ventana' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Publicar simulacro integral' })).toBeDisabled();
  vista.unmount();
  configurarSesion(general);
  solicitar.mockClear();
  solicitar.mockImplementation(async (ruta: string) => {
    if (ruta === '/api/banco-preguntas/simulacros?pagina=1') return { datos: [simulacro], pagina: 1, hayMas: false };
    if (ruta.endsWith('/borrador?sedeId=2')) return {
      ...diagnosticoSintetico(100), seleccionadas: 100, requeridas: 100, faltantes: 0, publicable: true,
    };
    if (ruta.endsWith('/borrador/revision?sedeId=2')) return { simulacroId: simulacro.id, sedeId: '2', publicado: false, preguntas: [] };
    if (ruta.includes('/candidatas')) return { cantidad: 6, seleccion: [], preguntas: [] };
    return undefined;
  });
  render(<GestionSimulacros />);
  fireEvent.click(await screen.findByRole('button', { name: 'Consultar selección' }));
  expect(await screen.findByText('Administrador general: revisión, programación y publicación en modo de solo lectura.')).toBeVisible();
  expect(screen.queryByLabelText('Inicio de rendición')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar publicación' })).not.toBeInTheDocument();
  expect(solicitar.mock.calls.some(([, opciones]) => opciones?.method === 'POST' || opciones?.method === 'PUT')).toBe(false);
});

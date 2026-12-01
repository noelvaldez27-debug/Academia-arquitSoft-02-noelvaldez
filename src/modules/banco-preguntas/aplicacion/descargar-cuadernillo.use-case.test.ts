import { Cuadernillo, GeneradorCuadernillo, RepositorioCuadernillo } from '../dominio/cuadernillo';
import { DescargarCuadernilloUseCase } from './descargar-cuadernillo.use-case';

const cuadernillo: Cuadernillo = {
  simulacroId: 'simulacro-sintetico', nombre: 'Simulacro sintético', sedeId: '4', publicado: false,
  cursos: [{ id: 'algebra', nombre: 'Álgebra', preguntas: [{ enunciado: 'Pregunta sintética',
    alternativas: { A: 'uno', B: 'dos', C: 'tres', D: 'cuatro', E: 'cinco' } }] }],
};

function preparar() {
  const repositorio: jest.Mocked<RepositorioCuadernillo> = { consultar: jest.fn().mockResolvedValue(cuadernillo) };
  const generador: jest.Mocked<GeneradorCuadernillo> = { generar: jest.fn().mockResolvedValue(Buffer.from('%PDF-sintetico')) };
  return { caso: new DescargarCuadernilloUseCase(repositorio, generador), repositorio, generador };
}

test('CA-BP12 permite al administrador general obtener el cuadernillo antes de publicar', async () => {
  const { caso, repositorio, generador } = preparar();
  await expect(caso.ejecutar({ id: 'ag', permiso: 'general' }, cuadernillo.simulacroId))
    .resolves.toEqual(Buffer.from('%PDF-sintetico'));
  expect(repositorio.consultar).toHaveBeenCalledWith(cuadernillo.simulacroId, undefined);
  expect(generador.generar).toHaveBeenCalledWith(cuadernillo);
});

test('CA-BP10 restringe la descarga del administrador de sede al ID de sede autenticado', async () => {
  const { caso, repositorio } = preparar();
  await caso.ejecutar({ id: 'as', permiso: 'sede', sedeId: '4' }, cuadernillo.simulacroId);
  expect(repositorio.consultar).toHaveBeenCalledWith(cuadernillo.simulacroId, '4');
});

test('docentes y actores sin alcance no pueden descargar y no se consulta el repositorio', async () => {
  const { caso, repositorio } = preparar();
  await expect(caso.ejecutar({ id: 'docente', permiso: 'docente' }, cuadernillo.simulacroId))
    .rejects.toMatchObject({ tipo: 'acceso' });
  expect(repositorio.consultar).not.toHaveBeenCalled();
});

test('no publica un cuadernillo vacío ni revela simulacros fuera del alcance', async () => {
  const { caso, repositorio, generador } = preparar();
  repositorio.consultar.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...cuadernillo, cursos: [] });
  await expect(caso.ejecutar({ id: 'as', permiso: 'sede', sedeId: '9' }, cuadernillo.simulacroId))
    .rejects.toMatchObject({ tipo: 'no-encontrado' });
  await expect(caso.ejecutar({ id: 'ag', permiso: 'general' }, cuadernillo.simulacroId))
    .rejects.toMatchObject({ tipo: 'conflicto' });
  expect(generador.generar).not.toHaveBeenCalled();
});

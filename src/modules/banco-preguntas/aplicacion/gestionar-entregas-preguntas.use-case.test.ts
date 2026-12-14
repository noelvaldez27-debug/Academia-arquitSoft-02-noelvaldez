import { GestionarEntregasPreguntasUseCase } from './gestionar-entregas-preguntas.use-case';
import { EntregaPregunta } from '../dominio/entrega-preguntas-repository';

const entrega: EntregaPregunta = {
  id: 'entrega-sintetica', sedeId: '4', cursoId: 'algebra', simulacroId: 'simulacro-sintetico',
  docenteId: 'docente-sintetico', archivo: 'privado/original.pdf', mime: 'application/pdf',
  claveIdempotencia: 'clave-sintetica', huellaSha256: 'a'.repeat(64), estado: 'PENDIENTE_REVISION', motivoError: null,
};

function preparar() {
  const repositorio = {
    buscar: jest.fn().mockResolvedValue(entrega), listar: jest.fn().mockResolvedValue([entrega]),
    consultarPropuestas: jest.fn().mockResolvedValue([{ id: 'propuesta-sintetica', estado: 'PENDIENTE_VALIDACION',
      contenido: { enunciado: 'Pregunta sintética', correcta: null, alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' } } }]),
    validarPropuesta: jest.fn(), rechazarPropuesta: jest.fn(), configurarCantidad: jest.fn(),
    prepararSeleccion: jest.fn().mockResolvedValue({ simulacroId: entrega.simulacroId, sedeId: '4', cursoId: 'algebra',
      cantidad: 1, publicado: false, seleccion: [] }), sedeSimulacro: jest.fn().mockResolvedValue('4'),
    listarCandidatas: jest.fn().mockResolvedValue([{ preguntaId: 'pregunta-sintetica', numeroVersion: 1, sedeId: '4',
      cursoId: 'algebra', estado: 'VALIDADA', habilitada: true, correcta: 'A', enunciado: 'Pregunta sintética',
      alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' } }]),
    guardarSeleccionCurso: jest.fn(), publicar: jest.fn(),
    versionActualPregunta: jest.fn().mockResolvedValue({ preguntaId: 'pregunta-sintetica', numeroVersion: 1,
      sedeId: '4', cursoId: 'algebra', estado: 'VALIDADA', autorDocenteId: 'docente-sintetico',
      validadaPor: 'docente-sintetico', validadaEn: new Date(0), enunciado: 'Versión anterior', correcta: 'A',
      alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' } }),
    guardarVersionNueva: jest.fn(), validarVersion: jest.fn().mockResolvedValue({ numeroVersion: 2, estado: 'VALIDADA' }),
    simulacrosDisponibles: jest.fn().mockResolvedValue([{ id: 'simulacro-sintetico', nombre: 'Simulacro de prueba',
      duracionMinutos: 45, cantidadPreguntas: 1 }]),
  };
  return { repositorio, caso: new GestionarEntregasPreguntasUseCase(repositorio,
    () => 'pregunta-nueva-sintetica', async () => true,
    async () => [{ id: '4', nombre: 'Sede sintética' }], async () => 'algebra') };
}

test('filtra entregas por sede de sesión y docente autenticado, y no serializa ruta, hash ni clave', async () => {
  const { caso, repositorio } = preparar();
  await caso.listar({ id: 'admin-sede', permiso: 'sede', sedeId: '4' }, entrega.simulacroId);
  expect(repositorio.listar).toHaveBeenLastCalledWith(['4'], entrega.simulacroId, undefined);
  const detalle = await caso.listar({ id: entrega.docenteId, permiso: 'docente' }, entrega.simulacroId);
  expect(repositorio.listar).toHaveBeenLastCalledWith(null, entrega.simulacroId, entrega.docenteId);
  expect(JSON.stringify(detalle)).not.toContain('privado/original.pdf');
  expect(JSON.stringify(detalle)).not.toContain('huellaSha256');
  expect(JSON.stringify(detalle)).not.toContain('correcta');
});

test('rechaza sede distinta y muestra entrega inexistente como no encontrada', async () => {
  const { caso } = preparar();
  await expect(caso.listar({ id: 'admin-sede', permiso: 'sede', sedeId: '4' }, entrega.simulacroId, '9'))
    .rejects.toMatchObject({ tipo: 'acceso' });
  await expect(caso.consultar({ id: 'otro-docente', permiso: 'docente' }, entrega.id))
    .rejects.toMatchObject({ tipo: 'no-encontrado' });
});

test('solo el docente responsable valida y proporciona la clave; admin administra solo cantidades y selección', async () => {
  const { caso, repositorio } = preparar();
  const contenido = { enunciado: 'Pregunta sintética', correcta: 'C' as const,
    alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' } };
  await expect(caso.validar({ id: 'otro-docente', permiso: 'docente' }, entrega.id, 'propuesta', contenido))
    .rejects.toMatchObject({ tipo: 'no-encontrado' });
  await caso.validar({ id: entrega.docenteId, permiso: 'docente' }, entrega.id, 'propuesta-sintetica', contenido);
  expect(repositorio.validarPropuesta).toHaveBeenCalledWith(entrega.id, 'propuesta-sintetica', entrega.docenteId,
    contenido, 'pregunta-nueva-sintetica');
  await expect(caso.cantidad({ id: 'as', permiso: 'sede', sedeId: '4' }, '9', entrega.simulacroId, 'algebra', 2))
    .rejects.toMatchObject({ tipo: 'acceso' });
  await caso.seleccionar({ id: 'as', permiso: 'sede', sedeId: '4' }, entrega.simulacroId, 'algebra', ['pregunta-sintetica']);
  expect(repositorio.guardarSeleccionCurso).toHaveBeenCalledWith(expect.objectContaining({ sedeId: '4' }), ['pregunta-sintetica']);
});

test('RF52 limita publicación, cuotas y selecciones al administrador de sede; AG queda en lectura',async()=>{
  const {caso,repositorio}=preparar();
  const ag={id:'admin-general',permiso:'general' as const};
  await expect(caso.candidatas(ag,entrega.simulacroId,'algebra')).resolves.toHaveProperty('preguntas');
  await expect(caso.cantidad(ag,'4',entrega.simulacroId,'algebra',4)).rejects.toMatchObject({tipo:'acceso'});
  await expect(caso.seleccionar(ag,entrega.simulacroId,'algebra',['pregunta-sintetica'])).rejects.toMatchObject({tipo:'acceso'});
  await expect(caso.publicar(ag,entrega.simulacroId)).rejects.toMatchObject({tipo:'acceso'});
  expect(repositorio.configurarCantidad).not.toHaveBeenCalled();
  expect(repositorio.guardarSeleccionCurso).not.toHaveBeenCalled();
  expect(repositorio.publicar).not.toHaveBeenCalled();
});

test('CA-BP37 publica como AS y entrega su identidad para consolidar el padrón automáticamente', async () => {
  const { caso, repositorio } = preparar();
  await caso.publicar({ id: 'as-central', permiso: 'sede', sedeId: '4' }, entrega.simulacroId);
  expect(repositorio.publicar).toHaveBeenCalledWith(entrega.simulacroId, 'as-central');
});

test('las opciones de selección ocultan claves de respuestas', async () => {
  const { caso } = preparar();
  const opciones = await caso.candidatas({ id: 'as', permiso: 'sede', sedeId: '4' }, entrega.simulacroId, 'algebra');
  expect(opciones.preguntas[0]).not.toHaveProperty('correcta');
});

test('una edición crea versión pendiente y requiere validación docente vigente', async () => {
  const { caso, repositorio } = preparar();
  const contenido = { enunciado: 'Enunciado corregido', correcta: 'A' as const,
    alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' } };
  await caso.crearVersion({ id: 'docente-sintetico', permiso: 'docente' }, 'pregunta-sintetica', contenido);
  const version = (repositorio.guardarVersionNueva as jest.Mock).mock.calls[0][0];
  expect(version).toMatchObject({ numeroVersion: 2, estado: 'PENDIENTE_VALIDACION', enunciado: 'Enunciado corregido' });
  await caso.validarVersion({ id: 'docente-sintetico', permiso: 'docente' }, 'pregunta-sintetica', 2);
  expect(repositorio.validarVersion).toHaveBeenCalledWith('pregunta-sintetica', 2, 'docente-sintetico', expect.any(Date));
});

test('docente consulta solo sus sedes titulares y simulacros configurados de su curso', async () => {
  const { caso, repositorio } = preparar();
  await expect(caso.sedesDocente({ id: 'docente-sintetico', permiso: 'docente' }))
    .resolves.toEqual([{ id: '4', nombre: 'Sede sintética' }]);
  await expect(caso.sedesDocente({ id: 'as', permiso: 'sede', sedeId: '4' }))
    .rejects.toMatchObject({ tipo: 'acceso' });
  await expect(caso.simulacrosDocente({ id: 'docente-sintetico', permiso: 'docente' }, '4'))
    .resolves.toEqual([{ id: 'simulacro-sintetico', nombre: 'Simulacro de prueba', duracionMinutos: 45, cantidadPreguntas: 1 }]);
  expect(repositorio.simulacrosDisponibles).toHaveBeenCalledWith('4', 'algebra');
});

import { ConsultarCatalogosBanco } from './consultar-catalogos-banco';

it('autoriza catálogo docente y reserva asignaciones y configuraciones al administrador general', async () => {
  const consultas = {
    separatas: jest.fn().mockResolvedValue([]),
    cursos: jest.fn().mockResolvedValue([{ id: 'a', nombre: 'Curso A' }, { id: 'b', nombre: 'Curso B' }]),
    simulacros: jest.fn().mockResolvedValue([]),
    simulacrosDocente: jest.fn().mockResolvedValue([{ id: 'sim-1', nombre: 'Simulacro sintético', duracionMinutos: 45, cantidadPreguntas: 8 }]),
    docentes: jest.fn().mockResolvedValue([]),
  };
  const caso = new ConsultarCatalogosBanco(consultas);
  const docente = { id: '7', permiso: 'docente' as const };
  const opciones = { pagina: 2, limite: 1, q: 'Curso' };
  await expect(caso.cursos(docente, opciones)).resolves.toEqual({ datos: [{ id: 'a', nombre: 'Curso A' }], pagina: 2, hayMas: true });
  expect(() => caso.cursos({ ...docente, permiso: 'ninguno' }, opciones)).toThrow();
  expect(() => caso.simulacros(docente, opciones)).toThrow();
  expect(() => caso.docentes(docente, 'curso', opciones)).toThrow();
  expect(consultas.simulacros).not.toHaveBeenCalled();
  expect(consultas.docentes).not.toHaveBeenCalled();
  expect(consultas.simulacrosDocente).not.toHaveBeenCalled();
  const general = { id: '1', permiso: 'general' as const };
  await caso.simulacros(general, opciones);
  await caso.docentes(general, 'curso', opciones);
  expect(consultas.docentes).toHaveBeenCalledWith('curso', opciones);
});

it('HU32 y RF39 permite al docente ver solo opciones nombradas de su curso y alcance vigente', async () => {
  const simulacrosDocente = jest.fn().mockResolvedValue([
    { id: 'sim-1', nombre: 'Simulacro sintético', duracionMinutos: 45, cantidadPreguntas: 8 },
    { id: 'sim-2', nombre: 'Otro simulacro sintético', duracionMinutos: 30, cantidadPreguntas: 2 },
  ]);
  const consultarCurso = jest.fn().mockResolvedValue({ id: 'algebra', nombre: 'Álgebra' });
  const caso = new ConsultarCatalogosBanco({
    cursos: jest.fn(), separatas: jest.fn(), simulacros: jest.fn(), simulacrosDocente, docentes: jest.fn(),
  }, async () => false, consultarCurso);
  const actor = { id: 'docente-sintetico', permiso: 'docente' as const };
  const opciones = { pagina: 1, limite: 1, q: '' };
  await expect(caso.simulacrosDocente(actor, opciones)).resolves.toEqual({
    datos: [{ id: 'sim-1', nombre: 'Simulacro sintético', duracionMinutos: 45, cantidadPreguntas: 8 }],
    pagina: 1, hayMas: true,
  });
  expect(simulacrosDocente).toHaveBeenCalledWith('algebra', opciones);
  await expect(caso.simulacrosDocente({ id: 'admin', permiso: 'general' }, opciones)).rejects.toMatchObject({ tipo: 'acceso' });
  expect(simulacrosDocente).toHaveBeenCalledTimes(1);
  const sinAlcance = new ConsultarCatalogosBanco({
    cursos: jest.fn(), separatas: jest.fn(), simulacros: jest.fn(), simulacrosDocente, docentes: jest.fn(),
  }, async () => false, async () => null);
  await expect(sinAlcance.simulacrosDocente(actor, opciones)).rejects.toMatchObject({ tipo: 'acceso' });
});

it('HU32 limita temas y preguntas a las opciones resueltas desde el curso propio', async () => {
  const temasDocente = jest.fn().mockResolvedValue([{ id: 'tema-1', nombre: 'Álgebra' }]);
  const preguntasDocente = jest.fn().mockResolvedValue([{ id: 'pregunta-1', enunciado: 'Pregunta sintética', temaId: 'tema-1' }]);
  const curso = jest.fn().mockResolvedValue({ id: 'curso-propio', nombre: 'Álgebra' });
  const caso = new ConsultarCatalogosBanco({
    cursos: jest.fn(), separatas: jest.fn(), simulacros: jest.fn(), docentes: jest.fn(), temasDocente, preguntasDocente,
  }, async () => false, curso);
  const docente = { id: 'docente-sintetico', permiso: 'docente' as const };
  await expect(caso.temasDocente(docente)).resolves.toEqual([{ id: 'tema-1', nombre: 'Álgebra' }]);
  await expect(caso.preguntasDocente(docente)).resolves.toEqual([
    { id: 'pregunta-1', enunciado: 'Pregunta sintética', temaId: 'tema-1' },
  ]);
  await expect(caso.temasDocente({ id: 'general', permiso: 'general' })).rejects.toMatchObject({ tipo: 'acceso' });
  await expect(caso.preguntasDocente({ id: 'sede', permiso: 'sede' })).rejects.toMatchObject({ tipo: 'acceso' });
  expect(temasDocente).toHaveBeenCalledWith('curso-propio');
  expect(preguntasDocente).toHaveBeenCalledWith('curso-propio');
  expect(curso).toHaveBeenCalledTimes(2);
});

it('permite al administrador de sede consultar solo el catálogo compartido, sin ampliar otros recursos', async () => {
  const cursos = jest.fn().mockResolvedValue([{ id: 'algebra', nombre: 'Álgebra' }]);
  const separatas = jest.fn().mockResolvedValue([]);
  const caso = new ConsultarCatalogosBanco({ cursos, separatas, simulacros: jest.fn(), docentes: jest.fn() });
  const actor = { id: 'sede-1', permiso: 'sede' as const };
  await expect(caso.cursos(actor, { pagina: 1, limite: 20, q: '' }))
    .resolves.toMatchObject({ datos: [{ id: 'algebra', nombre: 'Álgebra' }] });
  await expect(caso.separatas(actor, '', '', { pagina: 1, limite: 20, q: '' })).rejects.toThrow();
  expect(separatas).not.toHaveBeenCalled();
});

it('RF43 limita opciones administrativas de simulacro a la sede autenticada', async () => {
  const simulacrosOpciones = jest.fn().mockResolvedValue([]);
  const caso = new ConsultarCatalogosBanco({ cursos: jest.fn(), separatas: jest.fn(), simulacros: jest.fn(),
    simulacrosOpciones, docentes: jest.fn() });
  const opciones = { pagina: 1, limite: 20, q: '' };
  await caso.simulacrosOpciones({ id: 'admin-sede', permiso: 'sede', sedeId: '4' }, opciones);
  expect(simulacrosOpciones).toHaveBeenCalledWith(opciones, '4');
  await caso.simulacrosOpciones({ id: 'admin-general', permiso: 'general' }, opciones);
  expect(simulacrosOpciones).toHaveBeenLastCalledWith(opciones, undefined);
  expect(() => caso.simulacrosOpciones({ id: 'sede-sin-alcance', permiso: 'sede' }, opciones))
    .toThrow('sede vigente');
});

it('acota la consulta de separatas al docente autenticado y permite la revisión general', async () => {
  const separatas = jest.fn().mockResolvedValue([]);
  const caso = new ConsultarCatalogosBanco({ separatas, cursos: jest.fn(), simulacros: jest.fn(), docentes: jest.fn() },
    async () => true);
  const opciones = { pagina: 1, limite: 20, q: '' };
  await caso.separatas({ id: '5', permiso: 'docente' }, 'curso', 'TEXTO_EXTRAIDO', opciones);
  expect(separatas).toHaveBeenCalledWith('5', 'curso', 'TEXTO_EXTRAIDO', opciones);
  await caso.separatas({ id: '6', permiso: 'general' }, '', '', opciones);
  expect(separatas).toHaveBeenLastCalledWith(null, '', '', opciones);
  await expect(caso.separatas({ id: '7', permiso: 'ninguno' }, '', '', opciones)).rejects.toThrow();
});

it('deniega al docente sin sedes activas antes de consultar separatas', async () => {
  const separatas = jest.fn().mockResolvedValue([]);
  const caso = new ConsultarCatalogosBanco({ separatas, cursos: jest.fn(), simulacros: jest.fn(), docentes: jest.fn() });
  await expect(caso.separatas({ id: '5', permiso: 'docente' }, '', '', { pagina: 1, limite: 20, q: '' }))
    .rejects.toMatchObject({ tipo: 'acceso' });
  expect(separatas).not.toHaveBeenCalled();
});

it('CA-BP08 devuelve solo el curso oficial propio a docente activo y deniega otros perfiles o sin alcance', async () => {
  const consultarCurso = jest.fn().mockResolvedValue({ id: 'biologia', nombre: 'Biología' });
  const caso = new ConsultarCatalogosBanco({
    cursos: jest.fn(), separatas: jest.fn(), simulacros: jest.fn(), docentes: jest.fn(),
  }, async () => false, consultarCurso);
  await expect(caso.miCurso({ id: 'docente-1', permiso: 'docente' })).resolves.toEqual({ id: 'biologia', nombre: 'Biología' });
  await expect(caso.miCurso({ id: 'admin-1', permiso: 'general' })).rejects.toMatchObject({ tipo: 'acceso' });
  await expect(new ConsultarCatalogosBanco({
    cursos: jest.fn(), separatas: jest.fn(), simulacros: jest.fn(), docentes: jest.fn(),
  }, async () => false).miCurso({ id: 'docente-sin-sede', permiso: 'docente' })).rejects.toMatchObject({ tipo: 'acceso' });
  expect(consultarCurso).toHaveBeenCalledTimes(1);
});

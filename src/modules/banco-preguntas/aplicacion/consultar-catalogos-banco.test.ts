import { ConsultarCatalogosBanco } from './consultar-catalogos-banco';

it('autoriza catálogo docente y reserva asignaciones y configuraciones al administrador general', async () => {
  const consultas = {
    separatas: jest.fn().mockResolvedValue([]),
    cursos: jest.fn().mockResolvedValue([{ id: 'a', nombre: 'Curso A' }, { id: 'b', nombre: 'Curso B' }]),
    simulacros: jest.fn().mockResolvedValue([]),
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
  const general = { id: '1', permiso: 'general' as const };
  await caso.simulacros(general, opciones);
  await caso.docentes(general, 'curso', opciones);
  expect(consultas.docentes).toHaveBeenCalledWith('curso', opciones);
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

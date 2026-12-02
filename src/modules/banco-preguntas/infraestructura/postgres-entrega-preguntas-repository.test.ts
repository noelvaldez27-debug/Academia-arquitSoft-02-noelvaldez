import { EntregaPregunta } from '../dominio/entrega-preguntas-repository';
import { PostgresEntregaPreguntasRepository } from './postgres-entrega-preguntas-repository';

const entrega: EntregaPregunta = {
  id: 'entrega-sintetica', sedeId: '2', cursoId: 'algebra', simulacroId: 'simulacro-sintetico',
  docenteId: 'docente-sintetico', archivo: 'entregas/entrega-sintetica.docx',
  mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  claveIdempotencia: 'clave-sintetica', huellaSha256: 'a'.repeat(64), estado: 'RECIBIDA', motivoError: null,
};

function preparar() {
  const query = jest.fn();
  const cliente = { query, release: jest.fn() };
  const bd = { query, connect: jest.fn().mockResolvedValue(cliente) };
  return { repo: new PostgresEntregaPreguntasRepository(bd as never), query, cliente };
}

test('CA-BP10 solo abre una entrega antes de publicar para el curso y sede configurados', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({ rows: [{ permitida: true }] });
  await expect(repo.permiteEntrega('2', 'algebra', 'simulacro-sintetico')).resolves.toBe(true);
  expect(query.mock.calls[0][0]).toContain('c.sede_id = $1');
  expect(query.mock.calls[0][0]).toContain('cc.curso_id = $2');
  expect(query.mock.calls[0][0]).toContain('NOT EXISTS (SELECT 1 FROM versiones_simulacro');
  expect(query.mock.calls[0][1]).toEqual([2, 'algebra', 'simulacro-sintetico']);
});

test('CA-BP11 registra entrega y outbox en la misma transacción', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [entrega] })
    .mockResolvedValueOnce({}) // outbox
    .mockResolvedValueOnce({}); // COMMIT

  await expect(repo.registrar(entrega)).resolves.toEqual({ entrega, duplicada: false });
  expect(query.mock.calls.map(([sql]) => typeof sql === 'string' ? sql.trim().split(/\s+/)[0] : sql))
    .toEqual(['BEGIN', 'INSERT', 'INSERT', 'COMMIT']);
  expect(query.mock.calls[1][0]).toContain('ON CONFLICT (sede_id, clave_idempotencia) DO NOTHING');
  expect(query.mock.calls[2][0]).toContain('envios_entregas_preguntas');
});

test('CA-BP11 trata un reintento idéntico como idempotente sin crear otro outbox', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [entrega] })
    .mockResolvedValueOnce({}); // COMMIT

  await expect(repo.registrar(entrega)).resolves.toEqual({ entrega, duplicada: true });
  expect(query).toHaveBeenCalledTimes(4);
  expect(query.mock.calls[2][0]).toContain('FOR UPDATE');
});

test('CA-BP11 rechaza reutilizar la clave de idempotencia con distinto contenido y revierte', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ ...entrega, huellaSha256: 'b'.repeat(64) }] })
    .mockResolvedValueOnce({}); // ROLLBACK

  await expect(repo.registrar(entrega)).rejects.toThrow('La clave de idempotencia ya se utilizó con otra entrega.');
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
});

test('CA-BP11 revierte el alta si no se puede guardar el outbox', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [entrega] })
    .mockRejectedValueOnce(new Error('Rabbit persistence unavailable'))
    .mockResolvedValueOnce({}); // ROLLBACK

  await expect(repo.registrar(entrega)).rejects.toThrow('Rabbit persistence unavailable');
  expect(query.mock.calls.map(([sql]) => typeof sql === 'string' ? sql : '')).toContain('ROLLBACK');
  expect(query.mock.calls.map(([sql]) => typeof sql === 'string' ? sql : '')).not.toContain('COMMIT');
});

test('CA-BP11 persiste propuestas con repetición idempotente', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ estado: 'EN_PROCESO' }] })
    .mockResolvedValueOnce({ rows: [{ id: 'propuesta-sintetica' }] })
    .mockResolvedValueOnce({}) // UPDATE delivery
    .mockResolvedValueOnce({}); // COMMIT
  await expect(repo.guardarPropuestas('entrega-sintetica', [{
    id: 'propuesta-sintetica', estado: 'PENDIENTE_VALIDACION',
    contenido: { enunciado: 'Pregunta sintética', correcta: 'A' },
  }])).resolves.toBeUndefined();
  expect(query.mock.calls[1][0]).toContain('FOR UPDATE');
  expect(query.mock.calls[2][0]).toContain('ON CONFLICT (id) DO NOTHING');
  expect(query.mock.calls[3][0]).toContain("SET estado = 'PENDIENTE_REVISION'");
});

test('CA-BP12 reemplaza atómicamente la selección exacta dentro de la sede/curso', async () => {
  const { repo, query } = preparar();
  const contenido = { enunciado: 'Pregunta sintética', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'A' };
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ id: 'simulacro-sintetico', sedeId: '2' }] })
    .mockResolvedValueOnce({ rows: [{ publicado: false }] })
    .mockResolvedValueOnce({ rows: [{ cantidad: 1 }] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{
      preguntaId: 'pregunta-sintetica', numeroVersion: 1, sedeId: '2', cursoId: 'algebra',
      estado: 'VALIDADA', habilitada: true, contenido, autorDocenteId: 'docente-sintetico',
      validadaPor: 'docente-sintetico', validadaEn: new Date(),
    }] })
    .mockResolvedValueOnce({}) // delete old selection
    .mockResolvedValueOnce({}) // insert selected
    .mockResolvedValueOnce({}) // update legacy JSON selection
    .mockResolvedValueOnce({}); // COMMIT

  await expect(repo.guardarSeleccionCurso({
    simulacroId: 'simulacro-sintetico', sedeId: '2', cursoId: 'algebra', cantidad: 1,
    publicado: false, seleccion: [],
  }, ['pregunta-sintetica'])).resolves.toBeUndefined();
  expect(query.mock.calls[1][0]).toContain('FOR UPDATE');
  expect(query.mock.calls[7][0]).toContain('seleccion_preguntas_simulacro');
  expect(query.mock.calls[8][0]).toContain('jsonb_agg(pregunta_id');
  expect(query.mock.calls[query.mock.calls.length - 1][0]).toBe('COMMIT');
});

test('CA-BP12 congela solamente una selección completa y validada', async () => {
  const { repo, query } = preparar();
  const contenido = { enunciado: 'Pregunta sintética', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'A' };
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro sintético', duracionMinutos: 30,
      sedeId: '2', inicioProgramado: new Date('2027-01-01T10:00:00Z'), finProgramado: new Date('2027-01-01T11:00:00Z') }] })
    .mockResolvedValueOnce({ rows: [{ publicado: false }] })
    .mockResolvedValueOnce({ rows: [{ cursoId: 'algebra', cantidad: 1 }] })
    .mockResolvedValueOnce({ rows: [{
      preguntaId: 'pregunta-sintetica', numeroVersion: 1, sedeId: '2', cursoId: 'algebra',
      estado: 'VALIDADA', habilitada: true, contenido, autorDocenteId: 'docente-sintetico',
      validadaPor: 'docente-sintetico', validadaEn: new Date(), orden: 1,
    }] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({}) // INSERT frozen snapshot
    .mockResolvedValueOnce({}); // COMMIT

  await expect(repo.publicar('simulacro-sintetico')).resolves.toBeUndefined();
  expect(query.mock.calls[1][0]).toContain('FOR UPDATE');
  expect(query.mock.calls[6][0]).toContain('INSERT INTO versiones_simulacro');
  expect(query.mock.calls[6][1]).toEqual(['simulacro-sintetico', 'Simulacro sintético', 30, '2',
    new Date('2027-01-01T10:00:00Z'), new Date('2027-01-01T11:00:00Z'), expect.stringContaining('"correcta":"A"')]);
});

test('las opciones docentes de simulacro filtran por curso, sede y estado no publicado', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro sintético',
    duracionMinutos: 40, cantidadPreguntas: 5 }] });
  await expect(repo.simulacrosDisponibles('4', 'algebra')).resolves.toHaveLength(1);
  expect(query.mock.calls[0][0]).toContain('c.sede_id = $1');
  expect(query.mock.calls[0][0]).toContain('cc.curso_id = $2');
  expect(query.mock.calls[0][0]).toContain('NOT EXISTS (SELECT 1 FROM versiones_simulacro');
  expect(query.mock.calls[0][1]).toEqual([4, 'algebra']);
});

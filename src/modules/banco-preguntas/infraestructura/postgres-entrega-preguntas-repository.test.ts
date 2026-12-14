import { EntregaPregunta } from '../dominio/entrega-preguntas-repository';
import { PostgresEntregaPreguntasRepository } from './postgres-entrega-preguntas-repository';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';

const entrega: EntregaPregunta = {
  id: 'entrega-sintetica', sedeId: '2', cursoId: 'algebra', simulacroId: 'simulacro-sintetico',
  docenteId: 'docente-sintetico', archivo: 'entregas/entrega-sintetica.docx',
  mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  claveIdempotencia: 'clave-sintetica', huellaSha256: 'a'.repeat(64), estado: 'RECIBIDA', motivoError: null,
};

function preparar(consolidarPadron?: (tx: unknown, contexto: unknown) => Promise<void>) {
  const query = jest.fn();
  const cliente = { query, release: jest.fn() };
  const bd = { query, connect: jest.fn().mockResolvedValue(cliente) };
  const repo = new PostgresEntregaPreguntasRepository(bd as never);
  if (consolidarPadron) repo.configurarConsolidacionPadron(consolidarPadron as never);
  return { repo, query, cliente };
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
    .mockResolvedValueOnce({ rows: [{ encontrada: false }] }) // no collision with Actualidad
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
  expect(query.mock.calls[9][0]).toContain('jsonb_agg(pregunta_id');
  expect(query.mock.calls[query.mock.calls.length - 1][0]).toBe('COMMIT');
});

test('CA-BP18 no publica un simulacro parcial y ordena cuotas según el examen', async () => {
  const { repo, query } = preparar();
  const contenido = { enunciado: 'Pregunta sintética', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'A' };
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro sintético', duracionMinutos: 30,
      sedeId: '2', cicloId:'11111111-1111-4111-8111-111111111111', semana:1,
      inicioProgramado: new Date('2027-01-01T10:00:00Z'), finProgramado: new Date('2027-01-01T11:00:00Z') }] })
    .mockResolvedValueOnce({ rows: [{ publicado: false }] })
    .mockResolvedValueOnce({ rows: DISTRIBUCION_SIMULACRO_INTEGRAL.filter(categoria => categoria.codigo !== 'actualidad')
      .map(categoria => ({ cursoId: categoria.codigo, cantidad: categoria.cantidad })) })
    .mockResolvedValueOnce({ rows: [{
      preguntaId: 'pregunta-sintetica', numeroVersion: 1, sedeId: '2', cursoId: 'algebra',
      estado: 'VALIDADA', habilitada: true, contenido, autorDocenteId: 'docente-sintetico',
      validadaPor: 'docente-sintetico', validadaEn: new Date(), orden: 1,
    }] })
    .mockResolvedValueOnce({ rows: [] }) // no Actualidad selected
    .mockResolvedValueOnce({ rows: [] }) // deliveries
    .mockResolvedValueOnce({}); // ROLLBACK

  await expect(repo.publicar('simulacro-sintetico')).rejects.toMatchObject({ tipo: 'conflicto' });
  expect(query.mock.calls[1][0]).toContain('FOR UPDATE');
  expect(query.mock.calls[3][0]).toContain("WHEN 'razonamiento-verbal' THEN 1");
  expect(query.mock.calls[4][0]).toContain("WHEN 'razonamiento-verbal' THEN 1");
  expect(query.mock.calls.some(([sql]) => typeof sql === 'string' && sql.includes('INSERT INTO versiones_simulacro'))).toBe(false);
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
});

test('CA-BP37 publica una única versión integral de 100 preguntas con Actualidad en posiciones 96–100', async () => {
  const consolidarPadron = jest.fn(async (tx: unknown) => {
    expect(tx).toBe(cliente);
    expect(query.mock.calls.at(-1)?.[0]).toContain('INSERT INTO versiones_simulacro');
  });
  const { repo, query, cliente } = preparar(consolidarPadron);
  const contenido = (indice: string) => ({ enunciado:`Pregunta sintética ${indice}`,
    alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:'A' });
  const categorias = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(categoria => categoria.codigo !== 'actualidad');
  const cantidades = categorias.map(categoria => ({ cursoId:categoria.codigo, cantidad:categoria.cantidad }));
  const academicas = categorias.flatMap(categoria => Array.from({length:categoria.cantidad},(_,indice)=>({
    preguntaId:`${categoria.codigo}-${indice+1}`,numeroVersion:1,sedeId:'2',cursoId:categoria.codigo,
    estado:'VALIDADA' as const,habilitada:true,contenido:contenido(`${categoria.codigo}-${indice+1}`),
    autorDocenteId:'docente-sintetico',validadaPor:'docente-sintetico',validadaEn:new Date('2026-11-01'),orden:indice+1,
  })));
  const actualidad = Array.from({length:5},(_,indice)=>({id:`actualidad-${indice+1}`,sedeId:'2',
    contenido:contenido(`actualidad-${indice+1}`),fuenteUrl:`https://example.test/${indice+1}`,
    publicadaEn:new Date('2026-11-01'),consultadaEn:new Date('2026-11-02'),sustento:'Referencia sintética.',estado:'VALIDADA',orden:indice+1}));
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({rows:[{id:'simulacro-integral-sintetico',nombre:'Simulacro integral sintético',duracionMinutos:180,
      sedeId:'2',cicloId:'11111111-1111-4111-8111-111111111111',semana:1,
      inicioProgramado:new Date('2026-11-28T10:00:00Z'),finProgramado:new Date('2026-11-28T13:00:00Z')}]})
    .mockResolvedValueOnce({rows:[{publicado:false}]})
    .mockResolvedValueOnce({rows:cantidades})
    .mockResolvedValueOnce({rows:academicas})
    .mockResolvedValueOnce({rows:actualidad})
    .mockResolvedValueOnce({rows:[]}) // all teacher deliveries validated/no pending deliveries
    .mockResolvedValueOnce({}) // insert immutable snapshot
    .mockResolvedValueOnce({}); // COMMIT

  await expect(repo.publicar('simulacro-integral-sintetico', 'administrador-sede-sintetico')).resolves.toBeUndefined();
  const sqlInsert = query.mock.calls[7][0] as string;
  const params = query.mock.calls[7][1] as unknown[];
  expect(sqlInsert).toContain('INSERT INTO versiones_simulacro');
  const snapshot = JSON.parse(String(params[6]));
  expect(snapshot).toHaveLength(100);
  expect(snapshot.slice(0,95).every((pregunta: {cursoId:string})=>pregunta.cursoId!=='actualidad')).toBe(true);
  expect(snapshot.slice(95).map((pregunta: {cursoId:string;categoriaId:string})=>[pregunta.cursoId,pregunta.categoriaId]))
    .toEqual(Array.from({length:5},()=>['actualidad','actualidad']));
  expect(snapshot[0].cursoId).toBe('razonamiento-verbal');
  expect(snapshot[94].cursoId).toBe('civica');
  expect(consolidarPadron).toHaveBeenCalledWith(cliente, {
    simulacroId: 'simulacro-integral-sintetico', sedeId: '2',
    cicloId: '11111111-1111-4111-8111-111111111111', administradorId: 'administrador-sede-sintetico',
  });
  expect(query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
});

test('CA-BP37 revierte el snapshot si falla la consolidación del padrón en la transacción de publicación', async () => {
  const consolidarPadron = jest.fn().mockRejectedValue(new Error('No se pudo consolidar el padrón.'));
  const { repo, query } = preparar(consolidarPadron);
  const academicas = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(c => c.codigo !== 'actualidad')
    .flatMap(c => Array.from({ length: c.cantidad }, (_, i) => ({
      preguntaId: `${c.codigo}-${i + 1}`, numeroVersion: 1, sedeId: '2', cursoId: c.codigo,
      habilitada: true, estado: 'VALIDADA', validadaPor: 'docente', validadaEn: new Date(),
      autorDocenteId: 'docente', requiereRevisionFuente: false, orden: i + 1,
      contenido: { enunciado: 'Pregunta sintética', alternativas: { A:'a',B:'b',C:'c',D:'d',E:'e' }, correcta:'A' },
    })));
  const actualidad = Array.from({ length: 5 }, (_, i) => ({ id:`act-${i}`, sedeId:'2',
    contenido:{ enunciado:'Pregunta de actualidad', alternativas:{ A:'a',B:'b',C:'c',D:'d',E:'e' }, correcta:'A' },
    fuenteUrl:`https://example.test/${i}`, publicadaEn:new Date(), consultadaEn:new Date(), sustento:'Referencia', estado:'VALIDADA', orden:i+1 }));
  query.mockImplementation(async (sql: string) => {
    if (sql.includes('FROM configuraciones_simulacro')) return { rows:[{ id:'simulacro-integral-sintetico', nombre:'Integral',
      duracionMinutos:60, sedeId:'2', cicloId:'11111111-1111-4111-8111-111111111111', semana:1,
      inicioProgramado:new Date(), finProgramado:new Date() }] };
    if (sql.includes('SELECT EXISTS (SELECT 1 FROM versiones_simulacro')) return { rows:[{ publicado:false }] };
    if (sql.includes('FROM cantidades_curso_simulacro')) return { rows:DISTRIBUCION_SIMULACRO_INTEGRAL
      .filter(c=>c.codigo!=='actualidad').map(c=>({ cursoId:c.codigo, cantidad:c.cantidad })) };
    if (sql.includes('FROM seleccion_preguntas_simulacro s')) return { rows:academicas };
    if (sql.includes('FROM seleccion_preguntas_actualidad_simulacro s')) return { rows:actualidad };
    if (sql.includes('FROM entregas_preguntas')) return { rows:[] };
    return { rows:[] };
  });

  await expect(repo.publicar('simulacro-integral-sintetico', 'as-sintetico'))
    .rejects.toThrow('No se pudo consolidar el padrón.');
  expect(query.mock.calls.some(([sql]) => typeof sql === 'string' && sql.includes('INSERT INTO versiones_simulacro'))).toBe(true);
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
  expect(query.mock.calls.some(([sql]) => sql === 'COMMIT')).toBe(false);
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

import { PostgresPreguntaRepository } from './postgres-pregunta-repository';

test('la consulta de preguntas y simulacros conserva el contenido y el orden almacenados', async () => {
  const contenido = { enunciado: '¿Cuánto es 2+2?', correcta: 'A', alternativas: { A:'4', B:'5', C:'6', D:'7', E:'8' } };
  const fila = { id: 'p', cursoId: 'c', contenido, habilitada: true, propuestaId: null };
  const configuracion = { id: 's', nombre: 'Simulacro sintético', duracionMinutos: 30, preguntas: ['p2', 'p'] };
  const query = jest.fn().mockResolvedValueOnce({ rows: [fila] }).mockResolvedValueOnce({ rows: [{ total: 1 }] })
    .mockResolvedValueOnce({ rows: [fila] }).mockResolvedValueOnce({ rows: [configuracion] }).mockResolvedValueOnce({ rows: [] });
  const repo = new PostgresPreguntaRepository({ query });
  await expect(repo.buscar('p')).resolves.toEqual({ id:'p', cursoId:'c', habilitada:true, propuestaId:null, ...contenido });
  await expect(repo.listar('c')).resolves.toMatchObject({ datos: [expect.objectContaining({ id: 'p' })], total: 1, pagina: 1, hayMas: false });
  await expect(repo.buscarSimulacro('s')).resolves.toEqual(configuracion);
  await expect(repo.buscar('no-existe')).resolves.toBeNull();
});

test('RF41/CA-BP10 restringe sede antes del conteo, filtros, orden y paginación; omite sedes históricas nulas', async () => {
  const rows = [{ id: 'p-central', cursoId: 'c', sedeId: '4', contenido: {
    enunciado: 'Pregunta propia', correcta: 'A', alternativas: { A:'1', B:'2', C:'3', D:'4', E:'5' },
  }, habilitada: true, propuestaId: null }];
  const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '7' }] }).mockResolvedValueOnce({ rows });
  const repo = new PostgresPreguntaRepository({ query });
  await expect(repo.listar('c', { sedeId: '4', pagina: 2, limite: 3, q: 'propia', temaId: 't1', habilitada: true }))
    .resolves.toMatchObject({ datos: [expect.objectContaining({ id: 'p-central', sedeId: '4' })], pagina: 2,
      limite: 3, total: 7, hayMas: true });
  const [consultaConteo, parametrosConteo] = query.mock.calls[0];
  const [consultaPagina, parametrosPagina] = query.mock.calls[1];
  expect(consultaConteo).toContain('sede_id = $2::integer');
  expect(consultaConteo).toContain("contenido->>'enunciado' ILIKE $3");
  expect(consultaConteo).toContain("contenido->>'temaId' = $4");
  expect(consultaConteo).toContain('habilitada = $5');
  expect(parametrosConteo).toEqual(['c', '4', '%propia%', 't1', true]);
  expect(consultaPagina).toContain('ORDER BY id LIMIT $6 OFFSET $7');
  expect(parametrosPagina).toEqual(['c', '4', '%propia%', 't1', true, 3, 3]);
  expect(consultaConteo).not.toMatch(/sede_id IS NULL/);
});

test('AG conserva consulta global del curso sin restringirla a una sede', async () => {
  const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
  const repo = new PostgresPreguntaRepository({ query });
  await repo.listar('c', { pagina: 1, limite: 20, q: '' });
  expect(query.mock.calls[0][0]).not.toContain('sede_id =');
  expect(query.mock.calls[0][1]).toEqual(['c']);
});

test('persiste el curso, la pregunta y el orden de selección con parámetros', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ id:'c', nombre:'Matemática' }] });
  const repo = new PostgresPreguntaRepository({ query });
  await expect(repo.curso('c')).resolves.toEqual({ id:'c', nombre:'Matemática' });
  await repo.guardarCurso({ id:'c', nombre:'Matemática' });
  await repo.guardar({ id:'p', cursoId:'c', enunciado:'Pregunta', correcta:'A', habilitada:true, propuestaId:null,
    alternativas:{ A:'uno', B:'dos', C:'tres', D:'cuatro', E:'cinco' } });
  await repo.guardarSimulacro({ id:'s', nombre:'Simulacro sintético', duracionMinutos:30, preguntas:['p2','p'] });
  expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('INSERT INTO cursos_banco'), ['c','Matemática']);
  expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('INSERT INTO preguntas_banco'),
    ['p','c',expect.stringContaining('"correcta":"A"'),true,null]);
  expect(query).toHaveBeenLastCalledWith(expect.stringContaining('INSERT INTO configuraciones_simulacro'), ['s','Simulacro sintético',30,'["p2","p"]', null]);
});

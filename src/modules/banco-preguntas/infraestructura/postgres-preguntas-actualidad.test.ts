import { PostgresEntregaPreguntasRepository } from './postgres-entrega-preguntas-repository';
import { crearPreguntaActualidad } from '../dominio/pregunta-actualidad';

function preparar() {
  const query = jest.fn();
  const cliente = { query, release: jest.fn() };
  const bd = { query, connect: jest.fn().mockResolvedValue(cliente) };
  return { repo: new PostgresEntregaPreguntasRepository(bd as never), query };
}

const pregunta = crearPreguntaActualidad({
  sedeId: '3', enunciado: 'Pregunta sintética', alternativas: { A:'a',B:'b',C:'c',D:'d',E:'e' }, correcta:'C',
  fuenteUrl: 'https://example.test/fuente', publicadaEn: new Date('2026-11-20T00:00:00Z'),
  sustento: 'Referencia ficticia.',
}, 'actualidad-sintetica', new Date('2026-11-21T00:00:00Z'));

test('CA-BP37 registra y consulta Actualidad por sede en JSON compatible con ContenidoPregunta', async () => {
  const { repo, query } = preparar();
  await repo.registrarPreguntaActualidad(pregunta);
  expect(query.mock.calls[0][0]).toContain('INSERT INTO preguntas_actualidad_banco');
  expect(query.mock.calls[0][1]).toContain(JSON.stringify({
    enunciado: pregunta.enunciado, alternativas: pregunta.alternativas, correcta: pregunta.correcta,
  }));
  query.mockResolvedValueOnce({ rows: [{
    id: pregunta.id, sedeId:'3', fuenteUrl:pregunta.fuenteUrl, publicadaEn:pregunta.publicadaEn,
    consultadaEn:pregunta.consultadaEn, sustento:pregunta.sustento, estado:'VALIDADA',
    contenido: { enunciado:pregunta.enunciado, alternativas:pregunta.alternativas, correcta:'C' },
  }] });
  await expect(repo.listarPreguntasActualidad('3')).resolves.toMatchObject([{ id:pregunta.id, sedeId:'3', correcta:'C' }]);
  expect(query.mock.calls[1][0]).toContain("sede_id = $1 AND estado = 'VALIDADA'");
  expect(query.mock.calls[1][1]).toEqual([3]);
});

test('persiste la clasificación explícita en columna nullable y limita el cambio a la versión vigente de la sede', async () => {
  const { repo, query } = preparar();
  await repo.registrarPreguntaActualidad({ ...pregunta, ambito:'REGIONAL' });
  expect(query.mock.calls[0][0]).toContain('estado, ambito');
  expect(query.mock.calls[0][0]).toContain('es_demostracion,autor_admin_id');
  expect(query.mock.calls[0][1]).toEqual([
    pregunta.id, 3, JSON.stringify({ enunciado: pregunta.enunciado, alternativas: pregunta.alternativas, correcta: pregunta.correcta }),
    pregunta.fuenteUrl, pregunta.publicadaEn, pregunta.consultadaEn, pregunta.sustento, pregunta.estado, 'REGIONAL', false, null,
  ]);
  query.mockResolvedValueOnce({ rows:[{ id:pregunta.id }] });
  await expect(repo.clasificarPreguntaActualidad('3',pregunta.id,'NACIONAL')).resolves.toBeUndefined();
  expect(query.mock.calls[1][0]).toContain("p.sede_id=$2 AND p.estado='VALIDADA'");
  expect(query.mock.calls[1][0]).toContain('NOT EXISTS(SELECT 1 FROM preguntas_actualidad_banco siguiente');
  expect(query.mock.calls[1][1]).toEqual([pregunta.id,3,'NACIONAL']);
  query.mockResolvedValueOnce({ rows:[] });
  await expect(repo.clasificarPreguntaActualidad('4',pregunta.id,'INTERNACIONAL'))
    .rejects.toMatchObject({ tipo:'no-encontrado' });
});

test('CA-BP37 guarda selección progresiva en orden, limita la consulta a sede y actualiza proyección', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows:[{ sedeId:'3', esDemostracion:false }] })
    .mockResolvedValueOnce({ rows:[{ publicado:false }] })
    .mockResolvedValueOnce({ rows:[{id:'actualidad-2',estado:'VALIDADA'},{id:'actualidad-1',estado:'VALIDADA'}] })
    .mockResolvedValueOnce({ rows:[{ encontrada:false }] })
    .mockResolvedValueOnce({}) // delete old set
    .mockResolvedValueOnce({}) // insert #1
    .mockResolvedValueOnce({}) // insert #2
    .mockResolvedValueOnce({}) // update ordered selection JSON
    .mockResolvedValueOnce({}); // COMMIT
  await expect(repo.guardarSeleccionActualidad('simulacro-sintetico','3',['actualidad-2','actualidad-1']))
    .resolves.toBeUndefined();
  expect(query.mock.calls[3][0]).toContain("WHERE sede_id = $1 AND id = ANY($2::text[]) AND ($3::boolean OR NOT es_demostracion) FOR SHARE");
  expect(query.mock.calls[3][1]).toEqual([3,['actualidad-2','actualidad-1'],false]);
  expect(query.mock.calls[6][1]).toEqual(['simulacro-sintetico',3,'actualidad-2',1]);
  expect(query.mock.calls[7][1]).toEqual(['simulacro-sintetico',3,'actualidad-1',2]);
  expect(query.mock.calls[8][0]).toContain('UNION ALL SELECT pregunta_id, orden, 18');
  expect(query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
});

test('CA-BP37 revierte la selección ante candidata de otra sede y no la duplica', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows:[{ sedeId:'3' }] })
    .mockResolvedValueOnce({ rows:[{ publicado:false }] })
    .mockResolvedValueOnce({ rows:[] })
    .mockResolvedValueOnce({}); // ROLLBACK
  await expect(repo.guardarSeleccionActualidad('simulacro-sintetico','3',['sede-ajena']))
    .rejects.toMatchObject({ tipo:'validacion' });
  expect(query.mock.calls.some(([sql]) => typeof sql === 'string' && sql.startsWith('DELETE'))).toBe(false);
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
});

import type { Pool } from 'pg';
import { EntregaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';
import { PostgresEntregaAdministrativaPdfRepository } from './postgres-entrega-administrativa-pdf.repository';

const entrega = new EntregaAdministrativaPdf({ id: '12345678-1234-1234-1234-123456789012', sedeId: '2',
  simulacroId: 'sim-sintetico', administradorId: '17', archivo: 'entregas-administrativas/2/12345678-1234-1234-1234-123456789012.pdf',
  sha256: 'a'.repeat(64), claveIdempotencia: 'admin-pdf-001' });

function preparar(respuestas: Array<{ rows?: unknown[]; rowCount?: number }>) {
  const llamadas: string[] = [];
  const parametrosQuery: unknown[][] = [];
  const query = jest.fn(async (sql: string, _parametros?: unknown[]) => {
    llamadas.push(sql);
    parametrosQuery.push(_parametros ?? []);
    const siguiente = respuestas.shift();
    if (!siguiente) return { rows: [], rowCount: 0 };
    return siguiente;
  });
  const cliente = { query, release: jest.fn() };
  const pool = { query, connect: jest.fn().mockResolvedValue(cliente) } as unknown as Pool;
  return { repo: new PostgresEntregaAdministrativaPdfRepository(pool), llamadas, parametrosQuery, query, cliente };
}

test('CA-BP13 registra entrega y outbox en una sola transacción', async () => {
  const fila = { ...entrega.datos, estado: 'RECIBIDA' };
  const c = preparar([{ rows: [] }, { rows: [{ sedeId: '2', publicado: false }] }, { rows: [fila] }, { rows: [] }, { rows: [] }]);
  await expect(c.repo.registrar(entrega)).resolves.toMatchObject({ duplicada: false });
  const inicio = c.llamadas.indexOf('BEGIN');
  const registro = c.llamadas.findIndex(sql => sql.includes('INSERT INTO entregas_administrativas_pdf'));
  const outbox = c.llamadas.findIndex(sql => sql.includes('INSERT INTO envios_entregas_administrativas_pdf'));
  const fin = c.llamadas.indexOf('COMMIT');
  expect(inicio).toBeLessThan(registro);
  expect(registro).toBeLessThan(outbox);
  expect(outbox).toBeLessThan(fin);
  expect(c.cliente.release).toHaveBeenCalledWith();
});

test('no registra outbox si el simulacro pertenece a otra sede o ya está publicado', async () => {
  const fueraDeSede = preparar([{ rows: [] }, { rows: [{ sedeId: '3', publicado: false }] }, { rows: [] }]);
  await expect(fueraDeSede.repo.registrar(entrega)).rejects.toMatchObject({ tipo: 'acceso' });
  expect(fueraDeSede.llamadas.some(sql => sql.includes('INSERT INTO envios_entregas_administrativas_pdf'))).toBe(false);
  const publicado = preparar([{ rows: [] }, { rows: [{ sedeId: '2', publicado: true }] }, { rows: [] }]);
  await expect(publicado.repo.registrar(entrega)).rejects.toMatchObject({ tipo: 'conflicto' });
  expect(publicado.llamadas.some(sql => sql.includes('INSERT INTO envios_entregas_administrativas_pdf'))).toBe(false);
});

test('reclama una entrega una sola vez y la deja en pendiente de extracción, nunca como revisada', async () => {
  const c = preparar([
    { rows: [] },
    { rows: [{ archivo: entrega.datos.archivo, sha256: entrega.datos.sha256, sedeId: '2', estado: 'RECIBIDA' }] },
    { rows: [], rowCount: 1 },
    { rows: [] },
    { rows: [] },
    { rows: [] },
    { rows: [], rowCount: 1 },
  ]);
  await expect(c.repo.iniciarProceso(entrega.datos.id)).resolves.toMatchObject({ sedeId: '2' });
  await c.repo.marcarPendienteExtraccion(entrega.datos.id);
  expect(c.llamadas.some(sql => sql.includes("estado = 'PENDIENTE_EXTRACCION'"))).toBe(true);
  expect(c.llamadas.some(sql => sql.includes("estado = 'PENDIENTE_REVISION'"))).toBe(false);
});

test('registra únicamente un motivo de error seguro', async () => {
  const c = preparar([{ rows: [], rowCount: 1 }]);
  await c.repo.registrarFalloProcesamiento(entrega.datos.id);
  expect(c.query).toHaveBeenCalledWith(expect.stringContaining("estado = 'ERROR'"), [entrega.datos.id]);
  expect(c.query.mock.calls[0][0]).toContain('No se pudo recuperar o verificar el documento.');
});

test('persiste las propuestas sin curso ni clave y mueve la entrega a revisión en una transacción', async () => {
  const propuesta = { id:'propuesta-sintetica', numero:1, paginaInicio:2,
    contenido:{ enunciado:'Pregunta ficticia', alternativas:{A:'1'}, correcta:null } };
  const c = preparar([{ rows:[] }, { rows:[{ estado:'EN_PROCESO' }] }, { rows:[] }, { rows:[], rowCount:1 }, { rows:[] }]);
  await c.repo.guardarPropuestasExtraccion(entrega.datos.id,[propuesta]);
  const indiceInsertar = c.llamadas.findIndex(sql => sql.includes('INSERT INTO propuestas_entregas_administrativas_pdf'));
  expect(c.parametrosQuery[indiceInsertar]).toEqual([propuesta.id, entrega.datos.id, 1, 2, JSON.stringify(propuesta.contenido), null]);
  expect(c.llamadas.find(sql => sql.includes("estado='PENDIENTE_REVISION'"))).toBeDefined();
  expect(c.llamadas.indexOf('BEGIN')).toBeLessThan(c.llamadas.indexOf('COMMIT'));
});

test('no permite validar desde otra sede y exige simulacro sin publicar y curso oficial', async () => {
  const fuera = preparar([{ rows:[] }, { rows:[] }, { rows:[] }]);
  await expect(fuera.repo.validarPropuesta(entrega.datos.id,'propuesta',['3'],'17','algebra',
    { enunciado:'Pregunta', alternativas:{A:'1',B:'2',C:'3',D:'4',E:'5'}, correcta:'C' },'pregunta')).rejects.toMatchObject({ tipo:'no-encontrado' });
  expect(fuera.llamadas.some(sql => sql.includes('INSERT INTO preguntas_banco'))).toBe(false);
  const publicada = preparar([{ rows:[] }, { rows:[{ sedeId:'2',simulacroId:'sim-1',estado:'PENDIENTE_REVISION' }] },
    { rows:[{ id:'sim-1' }] }, { rows:[{ publicada:true }] }]);
  await expect(publicada.repo.validarPropuesta(entrega.datos.id,'propuesta',['2'],'17','algebra',
    { enunciado:'Pregunta', alternativas:{A:'1',B:'2',C:'3',D:'4',E:'5'}, correcta:'C' },'pregunta')).rejects.toMatchObject({ tipo:'conflicto' });
});

import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, fork } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, Pool } from 'pg';
import express from 'express';
import request from 'supertest';
import { connect, ConfirmChannel, ConsumeMessage } from 'amqplib';
import { UsuariosModule } from '../../usuarios';
import { BcryptHashAdapter } from '../../usuarios/infraestructura/bcrypt-hash.adapter';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import { PostgresEntregaPreguntasRepository } from './postgres-entrega-preguntas-repository';
import { COLA_SELECCION_SIMULACRO, PostgresSeleccionSimulacroRepository } from './postgres-seleccion-simulacro.repository';
import { PostgresMaterialAcademicoRepository } from './postgres-material-academico.repository';
import { PostgresProgramacionSimulacro } from './postgres-programacion-simulacro';
import { PostgresCuadernilloRepository } from './postgres-cuadernillo-repository';
import { PostgresVersionSimulacro } from './postgres-version-simulacro';
import { PostgresIncorporarCandidataMaterialRepository } from './postgres-incorporar-candidata-material.repository';
import { PostgresMaterialExtraccionRepository } from './postgres-material-extraccion.repository';
import { PostgresImportacionExamenRepository } from './postgres-importacion-examen.repository';
import { MaterialAcademicoUseCase } from '../aplicacion/material-academico.use-case';
import { IncorporarCandidataMaterialUseCase } from '../aplicacion/incorporar-candidata-material.use-case';
import { GestionExtraccionMaterialUseCase } from '../aplicacion/gestion-extraccion-material.use-case';
import { ConfirmarImportacionExamenUseCase } from '../aplicacion/confirmar-importacion-examen.use-case';
import { crearRutasMaterialAcademico } from '../presentacion/material-academico.routes';
import { crearRutasSeleccionSimulacro } from '../presentacion/seleccion-simulacro.routes';
import { GestionarSeleccionSimulacroUseCase } from '../aplicacion/gestionar-seleccion-simulacro.use-case';
import { ServicioIASimulado } from '../../../compartido/infraestructura/servicio-ia-simulado';
import { EntregaPreguntasWorker } from './entrega-preguntas.worker';
import { RabbitmqEntregaPreguntasAdapter } from './rabbitmq-entrega-preguntas.adapter';
import { PostgresPreguntaRepository } from './postgres-pregunta-repository';
import { PostgresGestionBorradoresSimulacro } from './postgres-gestion-borradores-simulacro';
import { crearCatalogosBanco } from './postgres-catalogos-banco';
import { GestionarSimulacrosUseCase } from '../aplicacion/gestionar-simulacros.use-case';
import { ProgramarSimulacroUseCase } from '../aplicacion/programar-simulacro.use-case';
import { crearRutasSimulacros } from '../presentacion/simulacro.routes';
import { GestionarEntregasPreguntasUseCase } from '../aplicacion/gestionar-entregas-preguntas.use-case';
import { crearRutasEntregas } from '../presentacion/entregas.routes';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const database = (() => { try { return decodeURIComponent(new URL(url ?? '').pathname.replace(/^\//, '')); } catch { return ''; } })();
const host = (() => { try { return new URL(url ?? '').hostname; } catch { return ''; } })();
const aislada = database === 'evalua_net_test' && ['localhost', '127.0.0.1', '::1', 'postgres', 'evalua-postgres-test'].includes(host);
const describePostgres = url && aislada ? describe : describe.skip;
const rabbitUrl = process.env.BANCO54_TEST_RABBITMQ_URL;
const rabbitContainer = process.env.BANCO54_TEST_RABBITMQ_CONTAINER ?? '';
const rabbitPort = process.env.BANCO54_TEST_RABBITMQ_PORT ?? '5679';
const rabbitAislado = (() => {
  try {
    const parsed = new URL(rabbitUrl ?? '');
    return ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname) && parsed.port === rabbitPort &&
      parsed.username === 'banco54_test' && parsed.pathname === '/' &&
      /^evalua-banco54-recovery-[a-f0-9]{8}$/.test(rabbitContainer);
  } catch { return false; }
})();
const describeRabbitPostgres = url && aislada && rabbitUrl && rabbitAislado ? describe : describe.skip;

// The isolated schema applies the production migration chain; configure the
// hook budget before Jest schedules beforeEach (setting it inside the hook is
// too late and leaves the default 5 s timeout in force).
jest.setTimeout(60_000);

const categorias = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(item => item.codigo !== 'actualidad');
const actualidadIds = Array.from({ length: 5 }, (_, index) => `actualidad-${index + 1}`);
const simulacros = [
  'integral-rf50', 'integral-ia', 'integral-manual', 'integral-invalidas', 'integral-insuficiente',
  'integral-idempotencia', 'integral-fuentes', 'integral-reemplazo', 'integral-snapshot', 'integral-vigencia',
    'integral-incompleto', 'integral-cuota-invalida', 'integral-actualidad-ia', 'integral-actualidad-insuficiente',
    'integral-actualidad-invalida', 'integral-actualidad-concurrencia',
    'integral-actualidad-determinista', 'integral-banco54', 'integral-banco54-reconexion',
    'integral-demo-clasificacion', 'integral-rf62-edicion', 'integral-rf62-retiro',
    'integral-rf62-publicado', 'integral-rf62-intento',
];
const cicloId = '11111111-1111-4111-8111-111111111111';
const planificacionId = '22222222-2222-4222-8222-222222222222';

type Fixture = {
  schema: string;
  admin: Client;
  pool: Pool;
  temas: Map<string, string>;
  seleccion: PostgresSeleccionSimulacroRepository;
  entregas: PostgresEntregaPreguntasRepository;
  materiales: PostgresMaterialAcademicoRepository;
};

async function insertarMaterialDePrueba(fixture: Fixture, id: string, cursoId: string, temaId: string,
  estadoExtraccion: 'PENDIENTE'|'PROCESANDO'|'PROCESADO'|'CON_OBSERVACIONES'|'ERROR' = 'PENDIENTE') {
  await fixture.pool.query(`INSERT INTO materiales_academicos_semanales
    (id,material_logico_id,version,docente_id,sede_id,tipo_asignacion,curso_id,ciclo_id,semana,tema_id,
     nombre_archivo,mime,archivo_ruta,sha256,bytes,estado,tardio,estado_extraccion)
    VALUES($1::uuid,$1::uuid,1,11,1,'TITULAR_TEORIA',$2,$3::uuid,1,$4::uuid,'material-test.pdf','application/pdf',
      '/tmp/material-test-'||$1,md5($1::text)||repeat('0',32),100,'PUBLICADO',false,$5)`,
  [id,cursoId,cicloId,temaId,estadoExtraccion]);
}

async function crearFixture(): Promise<Fixture> {
  const schema = `seleccion_rf50_${randomUUID().replace(/-/g, '')}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool | undefined;
  await admin.connect();
  try {
    await admin.query('BEGIN');
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.query(`SET search_path TO ${schema}`);
    await admin.query('CREATE TABLE sedes (id integer PRIMARY KEY,nombre text NOT NULL)');
    await admin.query("INSERT INTO sedes VALUES (1,'Central'),(2,'Hana')");
    const migrar = async (archivo: string) => admin.query(await readFile(path.resolve(process.cwd(), 'migraciones', archivo), 'utf8'));

    // Esquema aislado con migraciones reales; 021 es prerequisito de 051,
    // 040/041 definen la planificación vigente y 052 depende de la procedencia 049.
    await migrar('005_crear_banco_preguntas.sql');
    await migrar('007_crear_versiones_simulacro.sql');
    await migrar('012_crear_asignaciones_docentes.sql');
    await migrar('016_crear_recomendaciones_analitica.sql');
    await migrar('015_crear_temas_banco.sql');
    await migrar('021_padron_historico_simulacros.sql');
    await migrar('025_catalogo_oficial_cursos.sql');
    await migrar('027_nombres_descriptivos_simulacros.sql');
    await migrar('029_banco_preguntas_por_sede.sql');
    await migrar('031_congelar_seleccion_simulacro.sql');
    await migrar('006_crear_rendicion_examen.sql');
    await migrar('008_crear_resultados.sql');
    await migrar('035_programacion_simulacros_por_sede.sql');
    await admin.query('CREATE TABLE ciclos_academicos (id uuid PRIMARY KEY, cerrado_en timestamptz)');
    await admin.query(`INSERT INTO ciclos_academicos VALUES ('${cicloId}',NULL)`);
    await admin.query('CREATE TABLE usuarios (id integer PRIMARY KEY,nombre text NOT NULL); INSERT INTO usuarios VALUES(11,\'AS sintético\')');
    await migrar('037_entregas_administrativas_pdf.sql');
    await migrar('038_outbox_entregas_administrativas_pdf.sql');
    await migrar('039_propuestas_entrega_administrativa_pdf.sql');
    await migrar('040_planificacion_academica_semanal.sql');
    await migrar('041_planificacion_academica_comun.sql');
    await admin.query(`INSERT INTO planificacion_semanal(id,ciclo_id,semana,actualizado_por)
      VALUES ('${planificacionId}','${cicloId}',1,11)`);
    await migrar('047_preguntas_actualidad_simulacro.sql');
    await migrar('048_seleccion_asincrona_simulacro.sql');
    await migrar('043_materiales_academicos_semanales.sql');
    await migrar('044_limpieza_recuperable_materiales.sql');
    await migrar('045_extraccion_materiales_academicos.sql');
    await migrar('046_version_procesamiento_extraccion.sql');
    await migrar('049_revision_seleccion_por_retiro_fuente.sql');
    await migrar('050_revision_administrativa_simulacro.sql');
    await migrar('051_ausencia_cierre_simulacro.sql');
    await migrar('052_incorporacion_candidatas_materiales.sql');
    await migrar('053_seleccion_inteligente_academica.sql');
    await migrar('054_seleccion_inteligente_actualidad.sql');
    // Datos legados sintéticos insertados antes de 055: la migración debe conservarlos sin inferir ámbito.
    for (let numero = 1; numero <= 6; numero += 1) {
      const visuales = numero === 3 ? { enunciado: [{ tipo: 'tabla', filas: [['dato', '1']] }] } : undefined;
      const contenido = { enunciado: `Actualidad sintética ${numero}`,
        alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'A', ...(visuales && { visuales }) };
      await admin.query(`INSERT INTO preguntas_actualidad_banco(id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,
          validada_por,validada_en)
        VALUES($1,1,$2,'https://example.test/sintetico',$3,$3,'Sustento sintético','admin-sintetico',$3)`,
      [`actualidad-${numero}`, JSON.stringify(contenido), '2026-11-01T00:00:00Z']);
    }
    await migrar('055_ambito_geografico_actualidad.sql');
    await migrar('056_temas_planificados_en_preguntas.sql');
    await migrar('057_identificacion_transferencias_demostracion.sql');
    await migrar('058_aislamiento_contenido_demostracion.sql');
    await migrar('059_importacion_examen_integral_pdf.sql');
    await admin.query(`INSERT INTO configuraciones_simulacro(id,nombre,duracion_minutos,preguntas,sede_id,inicio_programado,fin_programado,es_demostracion)
      VALUES ('migracion-060-demo','Demo legado sintético',180,'[]',1,now(),now()+interval '3 hours',true),
             ('migracion-060-ordinario','Simulacro ordinario sintético',180,'[]',1,now(),now()+interval '3 hours',false)`);
    await admin.query(`INSERT INTO versiones_simulacro(id,nombre,duracion_minutos,sede_id,inicio_programado,fin_programado,preguntas)
      VALUES ('migracion-060-demo','Demo legado sintético',180,1,now(),now()+interval '3 hours','[]'),
             ('migracion-060-ordinario','Simulacro ordinario sintético',180,1,now(),now()+interval '3 hours','[]')`);
    await migrar('064_historial_reprocesamiento_examen_pdf.sql');
    await migrar('060_marcador_demo_snapshot_simulacro.sql');
    await migrar('061_proveedor_recomendacion_analitica.sql');
    await migrar('062_gestion_segura_borradores_simulacro.sql');
    await migrar('063_revision_y_cancelacion_importacion_examen.sql');
    expect((await admin.query(`SELECT id,es_demostracion FROM versiones_simulacro WHERE id='migracion-060-demo'`)).rows)
      .toEqual([{ id: 'migracion-060-demo', es_demostracion: true }]);
    expect((await admin.query(`SELECT es_demostracion FROM versiones_simulacro WHERE id='migracion-060-ordinario'`)).rows)
      .toEqual([{ es_demostracion: false }]);
    await admin.query(`INSERT INTO configuraciones_simulacro(id,nombre,duracion_minutos,preguntas,sede_id,inicio_programado,fin_programado)
      SELECT id,'Simulacro sintético '||id,180,'[]',1,now()+interval '2 days',now()+interval '2 days 3 hours'
      FROM unnest($1::text[]) AS id`, [simulacros]);
    await admin.query('COMMIT');

    pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
    const temas = new Map<string, string>();
    for (const categoria of categorias) {
      const temaId = randomUUID();
      temas.set(categoria.codigo, temaId);
      await pool.query('INSERT INTO temas_banco(id,curso_id,nombre,activo) VALUES($1,$2,$3,true)',
        [temaId, categoria.codigo, `Tema sintético ${categoria.nombre}`]);
      await pool.query(`INSERT INTO temas_planificados
        (id,planificacion_id,tema_logico_id,version,curso_id,nombre,vigente,modificado_por)
        VALUES($1,$2,$1,1,$3,$4,true,11)`,
      [temaId, planificacionId, categoria.codigo, `Tema sintético ${categoria.nombre}`]);
      for (let numero = 1; numero <= categoria.cantidad; numero += 1) {
        const id = `${categoria.codigo}-${numero}`;
        const visuales = categoria.codigo === 'algebra' && numero === 1
          ? { enunciado: [{ tipo: 'formula', texto: 'x² + 1' }] }
          : undefined;
        const contenido = { temaId, enunciado: `Pregunta sintética ${id}`,
          alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'C', ...(visuales && { visuales }) };
        await pool.query('INSERT INTO preguntas_banco(id,curso_id,contenido,habilitada,sede_id,version_actual) VALUES($1,$2,$3,true,1,1)',
          [id, categoria.codigo, JSON.stringify(contenido)]);
        await pool.query(`INSERT INTO versiones_pregunta_banco(pregunta_id,numero_version,sede_id,contenido,estado,autor_docente_id,validada_por,validada_en)
          VALUES($1,1,1,$2,'VALIDADA','docente-sintetico','docente-sintetico',now())`, [id, JSON.stringify(contenido)]);
      }
    }
    const temaVerbal = temas.get('razonamiento-verbal')!;
    const reemplazo = { temaId: temaVerbal, enunciado: 'Pregunta sintética de reemplazo',
      alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'B' };
    await pool.query('INSERT INTO preguntas_banco(id,curso_id,contenido,habilitada,sede_id,version_actual) VALUES($1,$2,$3,true,1,1)',
      ['rv-reemplazo', 'razonamiento-verbal', JSON.stringify(reemplazo)]);
    await pool.query(`INSERT INTO versiones_pregunta_banco(pregunta_id,numero_version,sede_id,contenido,estado,autor_docente_id,validada_por,validada_en)
      VALUES($1,1,1,$2,'VALIDADA','docente-sintetico','docente-sintetico',now())`, ['rv-reemplazo', JSON.stringify(reemplazo)]);
    const seleccion = new PostgresSeleccionSimulacroRepository(pool, randomUUID);
    const entregas = new PostgresEntregaPreguntasRepository(pool);
    const materiales = new PostgresMaterialAcademicoRepository(pool, randomUUID);
    for (const simulacro of simulacros) await seleccion.configurarAmbito(simulacro, '1', cicloId, 1);
    return { schema, admin, pool, temas, seleccion, entregas, materiales };
  } catch (error) {
    await pool?.end();
    try { await admin.query('ROLLBACK'); } catch { /* no queda transacción activa después del COMMIT */ }
    try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); } finally { await admin.end(); }
    throw error;
  }
}

async function limpiarFixture(fixture: Fixture) {
  await fixture.pool.end();
  try { await fixture.admin.query('ROLLBACK'); } catch { /* el fixture ya confirmó su preparación */ }
  try { await fixture.admin.query(`DROP SCHEMA IF EXISTS ${fixture.schema} CASCADE`); }
  finally { await fixture.admin.end(); }
}

async function seleccionarDeterminista(fixture: Fixture, simulacroId: string) {
  await fixture.entregas.guardarSeleccionActualidad(simulacroId, '1', actualidadIds);
  const solicitud = await fixture.seleccion.solicitar(simulacroId, '1', `determinista-${randomUUID()}`);
  await fixture.seleccion.procesar(solicitud.solicitudId);
  return solicitud;
}

const consultaElegiblesPorCurso = `SELECT p.curso_id AS curso,count(*)::integer AS cantidad
  FROM preguntas_banco p
  JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual
  JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.curso_id=p.curso_id AND t.vigente
  JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=$2::uuid AND pl.semana=$3
  WHERE p.sede_id=$1 AND p.habilitada AND v.estado='VALIDADA'
    AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=$4 AND s.pregunta_id=p.id)
    AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro a WHERE a.simulacro_id=$4 AND a.pregunta_id=p.id)
    AND NOT EXISTS(SELECT 1 FROM fuentes_versiones_pregunta_material f JOIN materiales_academicos_semanales m ON m.id=f.material_id
      WHERE f.pregunta_id=p.id AND f.numero_version=v.numero_version AND f.sede_id=p.sede_id AND m.estado='RETIRADO')
  GROUP BY p.curso_id`;

const consultaActualidadElegibles = `SELECT count(*)::integer AS cantidad FROM preguntas_actualidad_banco p
  WHERE p.sede_id=$1 AND p.estado='VALIDADA'
    AND p.publicada_en<=now() AND p.consultada_en<=now()
    AND NOT EXISTS(SELECT 1 FROM preguntas_actualidad_banco h WHERE h.version_anterior_id=p.id)
    AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro s WHERE s.simulacro_id=$2 AND s.pregunta_id=p.id)
    AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=$2 AND s.pregunta_id=p.id)`;

async function seleccionarTodaLaParteAcademica(fixture: Fixture, simulacroId: string) {
  for (const categoria of categorias) {
    const ids = Array.from({ length: categoria.cantidad }, (_, index) => `${categoria.codigo}-${index + 1}`);
    await fixture.entregas.guardarSeleccionCurso({ simulacroId, sedeId: '1', cursoId: categoria.codigo,
      cantidad: categoria.cantidad, publicado: false, seleccion: [] }, ids);
  }
}

describePostgres('RF59/CA-BP28 · importación integral PDF aislada en PostgreSQL',()=>{
  let fixture:Fixture;
  beforeEach(async()=>{fixture=await crearFixture()});
  afterEach(async()=>{if(fixture)await limpiarFixture(fixture)});
  it('requiere acuse AS, guarda/reanuda, confirma RF50, es idempotente y congela el snapshot',async()=>{
    const {pool}=fixture;const simulacroId=simulacros[0],entregaId=randomUUID(),hash='a'.repeat(64);
    await pool.query(`INSERT INTO entregas_administrativas_pdf(id,sede_id,simulacro_id,administrador_id,archivo,sha256,clave_idempotencia,estado)
      VALUES($1,1,$2,11,$3,$4,$5,'PENDIENTE_REVISION')`,[entregaId,simulacroId,`entregas-administrativas/1/${entregaId}.pdf`,hash,`import-${entregaId}`]);
    const repo=new PostgresImportacionExamenRepository(pool,randomUUID);
    const imp=await repo.registrar({entregaId,simulacroId,sedeId:'1',administradorId:'11',sha256:hash,versionExtractor:'pdf-spatial-2'});
    expect(await repo.registrar({entregaId,simulacroId,sedeId:'1',administradorId:'11',sha256:hash,versionExtractor:'pdf-spatial-2'})).toEqual({id:imp.id,duplicada:true});
    const ps=DISTRIBUCION_SIMULACRO_INTEGRAL.flatMap(c=>Array.from({length:c.cantidad},(_,i)=>{const orden=c.desde+i;return{
      id:randomUUID(),orden,categoria:c.codigo,contenido:{enunciado:`Importación sintética pregunta ${orden}`,
        alternativas:{A:'Alt A',B:'Alt B',C:'Alt C',D:'Alt D',E:'Alt E'},correcta:'C' as const,
        ...(orden===1?{visuales:{enunciado:[{tipo:'formula' as const,texto:'x² + 1'}]}}:{})}}}));
    for(const p of ps)await pool.query(`INSERT INTO propuestas_entregas_administrativas_pdf(id,entrega_id,numero,contenido,estado)
      VALUES($1,$2,$3,$4,'PENDIENTE_VALIDACION')`,[p.id,entregaId,p.orden,JSON.stringify(p.contenido)]);
    expect((await repo.consultar(imp.id,['1']))?.propuestas).toHaveLength(100);
    await expect(repo.consultar(imp.id,['2'])).resolves.toBeNull();
    const edits=ps.map(p=>({propuestaId:p.id,categoriaId:p.categoria,orden:p.orden,claveConfirmada:'C',revisionExplicita:true,
      advertenciasResueltas:true,contenido:{enunciado:p.contenido.enunciado,alternativas:p.contenido.alternativas,...(p.contenido.visuales?{visuales:p.contenido.visuales}:{})}}));
    await repo.guardarRevision({importacionId:imp.id,sedeId:'1',actorId:'11',preguntas:edits});
    const confirmar=new ConfirmarImportacionExamenUseCase(repo,{sha256:b=>createHash('sha256').update(b).digest('hex')});
    const actor={id:'11',permiso:'sede' as const,sedeId:'1'};
    const grupo=ps.map(p=>({propuestaId:p.id,orden:p.orden,categoriaId:p.categoria,revisionExplicita:true,advertenciasResueltas:true,contenido:p.contenido}));
    await expect(confirmar.ejecutar(actor,imp.id,simulacroId,grupo)).resolves.toEqual({total:100,duplicada:false});
    await expect(confirmar.ejecutar(actor,imp.id,simulacroId,grupo)).resolves.toEqual({total:100,duplicada:true});
    const actualidadImportada=await pool.query(`SELECT count(*)::integer AS total,
        count(*) FILTER (WHERE pregunta_id IS NULL AND pregunta_actualidad_id IS NOT NULL)::integer AS referencias_correctas
      FROM propuestas_entregas_administrativas_pdf WHERE entrega_id=$1 AND categoria_rf50='actualidad'`,[entregaId]);
    expect(actualidadImportada.rows[0]).toEqual({total:5,referencias_correctas:5});
    const cuotas=await pool.query(`SELECT tipo_categoria,count(*)::integer AS total,min(orden)::integer AS inicio,max(orden)::integer AS fin,count(DISTINCT pregunta_id)::integer AS unicas
      FROM preguntas_importadas_examen_integral WHERE importacion_id=$1 GROUP BY tipo_categoria`,[imp.id]);
    expect(cuotas.rows).toEqual(expect.arrayContaining([expect.objectContaining({tipo_categoria:'ACADEMICA',total:95,inicio:1,fin:95,unicas:95}),
      expect.objectContaining({tipo_categoria:'ACTUALIDAD',total:5,inicio:96,fin:100,unicas:5})]));
    expect(await new PostgresProgramacionSimulacro(pool).programar({simulacroId,sedeId:'1',inicioProgramado:new Date(Date.now()+86_400_000),
      finProgramado:new Date(Date.now()+90_000_000)})).toBe('actualizado');
    const snapshot=await new PostgresVersionSimulacro(pool).congelar(simulacroId);
    expect(snapshot.preguntas).toHaveLength(100);expect(snapshot.preguntas.filter(p=>p.cursoId==='actualidad')).toHaveLength(5);
    expect(await pool.query('SELECT count(*)::integer AS total FROM auditoria_confirmacion_importacion_examen WHERE importacion_id=$1',[imp.id]))
      .toMatchObject({rows:[{total:1}]});
  },60_000);
});

describePostgres('Banco 51 · selección integral aislada por escenario en PostgreSQL', () => {
  let fixture: Fixture;

  beforeEach(async () => {
    fixture = await crearFixture();
  });
  it('descarta propuestas con actor/fecha y cancela una importación sin borrar original ni salir de la sede',async()=>{
    const {pool}=fixture,simulacroId=simulacros[1],entregaId=randomUUID(),hash='b'.repeat(64);
    await pool.query(`INSERT INTO entregas_administrativas_pdf(id,sede_id,simulacro_id,administrador_id,archivo,sha256,clave_idempotencia,estado)
      VALUES($1,1,$2,11,$3,$4,$5,'PENDIENTE_REVISION')`,[entregaId,simulacroId,`entregas-administrativas/1/${entregaId}.pdf`,hash,`import-${entregaId}`]);
    const repo=new PostgresImportacionExamenRepository(pool,randomUUID);
    const imp=await repo.registrar({entregaId,simulacroId,sedeId:'1',administradorId:'11',sha256:hash,versionExtractor:'pdf-spatial-2'});
    const ids=['propuesta-cancelar-1','propuesta-cancelar-2'];
    for(let i=0;i<ids.length;i++)await pool.query(`INSERT INTO propuestas_entregas_administrativas_pdf(id,entrega_id,numero,contenido,estado)
      VALUES($1,$2,$3,$4,'PENDIENTE_VALIDACION')`,[ids[i],entregaId,i+1,JSON.stringify({enunciado:`Pregunta ${i+1}`,alternativas:{}})]);
    await expect(repo.descartarPropuestas({importacionId:imp.id,sedeId:'2',actorId:'11',propuestaIds:[ids[0]]})).rejects.toThrow('Importación no encontrada');
    await expect(repo.descartarPropuestas({importacionId:imp.id,sedeId:'1',actorId:'11',propuestaIds:[ids[0]]})).resolves.toEqual({descartadas:1});
    const audit=await pool.query(`SELECT estado,revision_explicita_por,revision_explicita_en IS NOT NULL AS auditado
      FROM propuestas_entregas_administrativas_pdf WHERE id=$1`,[ids[0]]);
    expect(audit.rows[0]).toMatchObject({estado:'RECHAZADA',revision_explicita_por:11,auditado:true});
    await expect(repo.cancelar({importacionId:imp.id,sedeId:'1',actorId:'11'})).resolves.toEqual({cancelada:true});
    await expect(repo.cancelar({importacionId:imp.id,sedeId:'1',actorId:'11'})).resolves.toEqual({cancelada:true});
    const consulta=await repo.consultar(imp.id,['1']);
    expect(consulta).not.toBeNull();
    expect(consulta!).toMatchObject({estado:'CANCELADA',canceladaPor:'11'});
    expect(consulta!.propuestas).toHaveLength(2);
    expect((await pool.query('SELECT estado,cancelada_por,cancelada_en IS NOT NULL AS auditado FROM importaciones_examen_integral_pdf WHERE id=$1',[imp.id])).rows[0])
      .toMatchObject({estado:'CANCELADA',cancelada_por:11,auditado:true});
    expect((await pool.query('SELECT estado FROM entregas_administrativas_pdf WHERE id=$1',[entregaId])).rows[0].estado).toBe('PENDIENTE_REVISION');
  });

  afterEach(async () => {
    if (fixture) await limpiarFixture(fixture);
  });

  it('058 conserva el histórico, atribuye la clasificación demo al AS y bloquea contenido demo en simulacros ordinarios', async () => {
    const { pool, seleccion, entregas } = fixture;
    expect((await pool.query("SELECT es_demostracion FROM ciclos_academicos WHERE id=$1", [cicloId])).rows[0])
      .toEqual({ es_demostracion: false });
    expect((await pool.query("SELECT es_demostracion FROM configuraciones_simulacro WHERE id='integral-manual'")).rows[0])
      .toEqual({ es_demostracion: false });

    await expect(seleccion.marcarBorradorDemostracion('integral-demo-clasificacion', '1', '11',
      'Preparación de material aislado para demostración')).resolves.toEqual({ esDemostracion: true, yaMarcado: false });
    await expect(seleccion.marcarBorradorDemostracion('integral-demo-clasificacion', '1', '11',
      'Preparación de material aislado para demostración')).resolves.toEqual({ esDemostracion: true, yaMarcado: true });
    expect((await pool.query("SELECT count(*)::integer AS n FROM auditoria_clasificacion_simulacro_demo WHERE simulacro_id='integral-demo-clasificacion'")).rows[0].n)
      .toBe(1);
    expect((await pool.query("SELECT actor_id,motivo FROM auditoria_clasificacion_simulacro_demo WHERE simulacro_id='integral-demo-clasificacion'")).rows[0])
      .toEqual({ actor_id: 11, motivo: 'Preparación de material aislado para demostración' });
    await expect(pool.query("UPDATE configuraciones_simulacro SET es_demostracion=false WHERE id='integral-demo-clasificacion'"))
      .rejects.toThrow('No se puede retirar la clasificación de demostración');

    const contenido = { enunciado: 'Pregunta de demostración aislada', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'C' };
    await pool.query(`INSERT INTO preguntas_banco(id,curso_id,contenido,habilitada,sede_id,version_actual,es_demostracion)
      VALUES('pregunta-demo-058','razonamiento-verbal',$1::jsonb,true,1,1,true)`, [JSON.stringify(contenido)]);
    await pool.query(`INSERT INTO versiones_pregunta_banco(pregunta_id,numero_version,sede_id,contenido,estado,validada_por,validada_en,es_demostracion)
      VALUES('pregunta-demo-058',1,1,$1::jsonb,'VALIDADA','11',now(),true)`, [JSON.stringify(contenido)]);

    await expect(entregas.guardarSeleccionCurso({ simulacroId: 'integral-manual', sedeId: '1', cursoId: 'razonamiento-verbal',
      cantidad: 6, publicado: false, seleccion: [] }, ['pregunta-demo-058'])).rejects.toMatchObject({ tipo: 'validacion' });
    await expect(pool.query(`INSERT INTO seleccion_preguntas_simulacro(simulacro_id,sede_id,curso_id,pregunta_id,numero_version,orden)
      VALUES('integral-manual',1,'razonamiento-verbal','pregunta-demo-058',1,1)`))
      .rejects.toThrow('Un simulacro ordinario no puede seleccionar preguntas de demostración');
    await expect(entregas.guardarSeleccionCurso({ simulacroId: 'integral-demo-clasificacion', sedeId: '1', cursoId: 'razonamiento-verbal',
      cantidad: 6, publicado: false, seleccion: [] }, ['pregunta-demo-058'])).resolves.toBeUndefined();
    expect((await pool.query("SELECT pregunta_id FROM seleccion_preguntas_simulacro WHERE simulacro_id='integral-demo-clasificacion'"))
      .rows).toEqual([{ pregunta_id: 'pregunta-demo-058' }]);

    const contenidoActualidad = { enunciado: 'Actualidad de demostración aislada',
      alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'B' };
    await pool.query(`INSERT INTO preguntas_actualidad_banco
      (id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,estado,validada_por,validada_en,es_demostracion,autor_admin_id)
      VALUES('actualidad-demo-058',1,$1::jsonb,'https://example.test/demo',now()-interval '1 day',now(),'Fuente de prueba aislada',
        'VALIDADA','11',now(),true,'11')`, [JSON.stringify(contenidoActualidad)]);
    await expect(entregas.guardarSeleccionActualidad('integral-manual', '1', ['actualidad-demo-058']))
      .rejects.toMatchObject({ tipo: 'validacion' });
    await expect(pool.query(`INSERT INTO seleccion_preguntas_actualidad_simulacro(simulacro_id,sede_id,pregunta_id,orden)
      VALUES('integral-manual',1,'actualidad-demo-058',1)`))
      .rejects.toThrow('Un simulacro ordinario no puede seleccionar preguntas de Actualidad de demostración');
    await expect(entregas.guardarSeleccionActualidad('integral-demo-clasificacion', '1', ['actualidad-demo-058']))
      .resolves.toBeUndefined();
    expect((await pool.query("SELECT pregunta_id,orden FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id='integral-demo-clasificacion'"))
      .rows).toEqual([{ pregunta_id: 'actualidad-demo-058', orden: 1 }]);
  });

  it('058 recorre carga administrativa, outbox de extracción, herencia de marca y promoción con actor real', async () => {
    const { pool, materiales } = fixture;
    const bytes = Buffer.from('%PDF-1.7 documento de demostración aislado');
    const almacen = {
      guardar: jest.fn(async (ruta: string) => ruta),
      obtener: jest.fn(async () => bytes),
      eliminar: jest.fn(async () => undefined),
    };
    const usuarios = {
      consultarCicloAcademico: jest.fn(async () => ({ id: cicloId, nombre: 'Ciclo sintético', iniciaEl: '2026-01-01', terminaEl: '2027-12-31', cerradoEn: null })),
      listarSedesAcademicas: jest.fn(async () => [{ id: '1', nombre: 'Central' }]),
    };
    const carga = new MaterialAcademicoUseCase(materiales, almacen, usuarios as never, randomUUID,
      { calcular: contenido => createHash('sha256').update(contenido).digest('hex') },
      async () => [], () => new Date('2026-12-13T12:00:00Z'), undefined, true);
    const temaId = fixture.temas.get('aritmetica')!;
    const creado = await carga.registrarDemostracion({ id: '11', permiso: 'sede', sedeId: '1' },
      { cicloId, semana: 1, temaId }, { nombre: 'Aritmetica-demo.pdf', contenido: bytes });

    expect(creado).toMatchObject({ sedeId: '1', cursoId: 'aritmetica', docenteId: null,
      origenCarga: 'ADMIN_DEMOSTRACION', esDemostracion: true });
    expect(almacen.guardar).toHaveBeenCalledWith(expect.stringContaining('/1/demo/'), bytes);
    const materialDb = await pool.query(`SELECT docente_id,registrado_por,origen_carga,es_demostracion,estado_extraccion
      FROM materiales_academicos_semanales WHERE id=$1::uuid`, [creado.id]);
    expect(materialDb.rows[0]).toEqual({ docente_id: null, registrado_por: 11, origen_carga: 'ADMIN_DEMOSTRACION',
      es_demostracion: true, estado_extraccion: 'PENDIENTE' });
    expect((await pool.query('SELECT material_id::text AS id,publicado FROM envios_extraccion_materiales WHERE material_id=$1::uuid',
      [creado.id])).rows).toEqual([{ id: creado.id, publicado: false }]);

    const extraccion = new PostgresMaterialExtraccionRepository(pool);
    const reclamada = await extraccion.reclamar(creado.id);
    expect(reclamada).toMatchObject({ id: creado.id, sedeId: '1', cursoId: 'aritmetica', temaId, esDemostracion: true,
      origenCarga: 'ADMIN_DEMOSTRACION' });
    const candidataId = randomUUID();
    const propuesta = { enunciado: 'Si A tiene 4 elementos, ¿cuántos subconjuntos propios tiene?',
      alternativas: { A: '8', B: '12', C: '15', D: '16', E: '4' } };
    await extraccion.guardar(creado.id, reclamada!.tokenExtraccion, [{ id: candidataId, materialId: creado.id,
      numero: 1, pagina: 1, estado: 'SIN_CLAVE', contenido: propuesta, claveDetectada: null, claveExplicita: false,
      observaciones: ['Clave pendiente de confirmación por el administrador.'] }], 'CON_OBSERVACIONES',
    'La clave debe ser confirmada por un administrador.', 'integration-test');
    expect((await pool.query(`SELECT es_demostracion,estado FROM candidatas_extraccion_materiales WHERE id=$1`, [candidataId]))
      .rows[0]).toEqual({ es_demostracion: true, estado: 'SIN_CLAVE' });

    const detalle = await extraccion.detalle(creado.id, { rol: 'sede', sedeId: '1' });
    expect(detalle?.candidatas).toMatchObject([{ id: candidataId, incorporada: false, estado: 'SIN_CLAVE' }]);
    const promocion = await new PostgresIncorporarCandidataMaterialRepository(pool).incorporar({
      materialId: creado.id, candidataId, sedeId: '1', administradorId: '11', claveConfirmada: 'C', preguntaId: randomUUID(),
    });
    expect(promocion).toMatchObject({ duplicada: false, contenido: { correcta: 'C', temaId } });
    const trazabilidad = await pool.query(`SELECT p.es_demostracion AS pregunta_demo,v.es_demostracion AS version_demo,
      f.es_demostracion AS fuente_demo,f.sede_id,m.ciclo_id::text AS ciclo_id,m.semana,m.curso_id,t.nombre AS tema,
      i.promovida_por,c.es_demostracion AS candidata_demo
      FROM preguntas_banco p JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id
      JOIN fuentes_versiones_pregunta_material f ON f.pregunta_id=p.id
      JOIN materiales_academicos_semanales m ON m.id=f.material_id
      JOIN temas_planificados t ON t.id=m.tema_id
      JOIN incorporaciones_candidatas_materiales i ON i.pregunta_id=p.id
      JOIN candidatas_extraccion_materiales c ON c.id=i.candidata_id WHERE p.id=$1`, [promocion.preguntaId]);
    expect(trazabilidad.rows[0]).toMatchObject({ pregunta_demo: true, version_demo: true, fuente_demo: true,
      sede_id: 1, ciclo_id: cicloId, semana: 1, curso_id: 'aritmetica', tema: 'Tema sintético Aritmética',
      promovida_por: 11, candidata_demo: true });
    expect((await extraccion.detalle(creado.id, { rol: 'sede', sedeId: '1' }))?.candidatas[0].incorporada).toBe(true);
  });

  it('selecciona y publica RF50 con 95 preguntas académicas y cinco de Actualidad', async () => {
    const { seleccion, entregas, pool } = fixture;
    await expect(entregas.publicar('integral-incompleto')).rejects.toMatchObject({ tipo: 'conflicto' });
    await pool.query("UPDATE cantidades_curso_simulacro SET cantidad=5 WHERE simulacro_id='integral-cuota-invalida' AND curso_id='algebra'");
    await expect(entregas.publicar('integral-cuota-invalida')).rejects.toMatchObject({ tipo: 'validacion' });

    await seleccionarDeterminista(fixture, 'integral-rf50');
    const diagnostico = await seleccion.diagnostico('integral-rf50', '1');
    expect(diagnostico).toMatchObject({ seleccionadas: 100, requeridas: 100, faltantes: 0, excedentes: 0,
      avancePorcentaje: 100, publicable: true, seleccionesFueraDeSemana: 0 });
    expect(diagnostico.categorias).toHaveLength(18);
    expect(diagnostico.categorias.map(item => item.seleccionada)).toEqual(DISTRIBUCION_SIMULACRO_INTEGRAL.map(item => item.cantidad));

    const programacion = new PostgresProgramacionSimulacro(pool);
    const inicio = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const fin = new Date(inicio.getTime() + 3 * 60 * 60 * 1000);
    await expect(programacion.programar({ simulacroId: 'integral-rf50', sedeId: '1', inicioProgramado: inicio, finProgramado: fin }))
      .resolves.toBe('actualizado');
    await expect(programacion.programar({ simulacroId: 'integral-incompleto', sedeId: '1', inicioProgramado: inicio, finProgramado: fin }))
      .resolves.toBe('conflicto');
    await entregas.publicar('integral-rf50');

    const snapshot = (await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', ['integral-rf50'])).rows[0].preguntas;
    expect(snapshot).toHaveLength(100);
    expect(snapshot.slice(0, 95).every((question: { cursoId: string }) => question.cursoId !== 'actualidad')).toBe(true);
    expect(snapshot.slice(95).every((question: { cursoId: string }) => question.cursoId === 'actualidad')).toBe(true);
    expect(snapshot[0].cursoId).toBe('razonamiento-verbal');
    expect(snapshot[94].cursoId).toBe('civica');
    const solucionario = await new PostgresVersionSimulacro(pool).solucionarioCongelado('integral-rf50');
    expect(solucionario?.preguntas).toHaveLength(100);
    expect(solucionario?.preguntas.map(question => question.categoriaId)).toEqual(
      DISTRIBUCION_SIMULACRO_INTEGRAL.flatMap(category => Array(category.cantidad).fill(category.codigo)));
    expect(solucionario?.preguntas[30].visuales).toEqual({ enunciado: [{ tipo: 'formula', texto: 'x² + 1' }] });
    expect(solucionario?.preguntas[97].visuales).toEqual({ enunciado: [{ tipo: 'tabla', filas: [['dato', '1']] }] });
    const cuadernillo = await new PostgresCuadernilloRepository(pool).consultar('integral-rf50', '1');
    expect(cuadernillo?.cursos.flatMap(course => course.preguntas)).toHaveLength(100);
    expect(JSON.stringify(cuadernillo)).not.toContain('correcta');
  });

  it('selecciona mediante IA simulada solo déficits académicos y registra modo y proveedor', async () => {
    const llamadas: Array<{ curso: string; cantidad: number }> = [];
    const ia = new ServicioIASimulado({ seleccionarIdentificadores: request => {
      llamadas.push({ curso: request.curso, cantidad: request.cantidad });
      return request.candidatas.slice(0, request.cantidad).map(candidate => candidate.referencia);
    } });
    const repo = new PostgresSeleccionSimulacroRepository(fixture.pool, randomUUID, ia);
    const solicitud = await repo.solicitar('integral-ia', '1', 'ia-sim-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    expect(llamadas).toHaveLength(18);
    expect(llamadas.find(call => call.curso === 'Razonamiento Verbal')).toMatchObject({ cantidad: 6 });
    expect(llamadas.at(-1)?.curso).toBe('Actualidad');
    expect(await repo.diagnostico('integral-ia', '1')).toMatchObject({ seleccionadas: 100, publicable: true });
    expect(await repo.estado('integral-ia', '1', solicitud.solicitudId)).toMatchObject({
      modo: 'IA', proveedor: 'SIMULADO', actualidad: { estado: 'COMPLETADA', intentos: 1, cantidadSeleccionada: 5 },
    });
  });

  it('conserva selecciones manuales y solo completa los déficits', async () => {
    const { entregas, pool } = fixture;
    await entregas.guardarSeleccionCurso({ simulacroId: 'integral-manual', sedeId: '1', cursoId: 'razonamiento-verbal',
      cantidad: 6, publicado: false, seleccion: [] }, ['razonamiento-verbal-1']);
    const llamadas: Array<{ curso: string; cantidad: number }> = [];
    const repo = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: request => {
        llamadas.push({ curso: request.curso, cantidad: request.cantidad });
        return request.candidatas.slice(0, request.cantidad).map(candidate => candidate.referencia);
      },
    }));
    const solicitud = await repo.solicitar('integral-manual', '1', 'ia-manual-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    expect(llamadas).toHaveLength(18);
    expect(llamadas.find(call => call.curso === 'Razonamiento Verbal')).toMatchObject({ cantidad: 5 });
    const revision = await repo.revision('integral-manual', '1') as { preguntas: Array<{ preguntaId: string }> };
    expect(revision.preguntas.filter(question => question.preguntaId === 'razonamiento-verbal-1')).toHaveLength(1);
    expect((await pool.query("SELECT count(*)::integer AS total FROM seleccion_preguntas_simulacro WHERE simulacro_id='integral-manual'"))
      .rows[0].total).toBe(95);
  });

  it('rechaza respuestas inválidas tras tres intentos por cada uno de los 17 cursos sin fallback', async () => {
    let llamadas = 0;
    const repo = new PostgresSeleccionSimulacroRepository(fixture.pool, randomUUID,
      new ServicioIASimulado({ seleccionarIdentificadores: () => { llamadas += 1; return []; } }));
    const solicitud = await repo.solicitar('integral-invalidas', '1', 'ia-invalidas-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    const estado = await repo.estado('integral-invalidas', '1', solicitud.solicitudId) as {
      estado: string; cursos: Array<{ estado: string; intentos: number; codigoError: string | null }>;
    };
    expect(estado.estado).toBe('ERROR');
    expect(estado.cursos).toHaveLength(17);
    expect(estado.cursos.every(course => course.estado === 'ERROR' && course.intentos === 3
      && course.codigoError === 'RESPUESTA_O_PROVEEDOR_INVALIDO')).toBe(true);
    expect(llamadas).toBe(54);
    expect(await repo.diagnostico('integral-invalidas', '1')).toMatchObject({ seleccionadas: 0 });
  });

  it('marca solo Razonamiento Verbal SIN_CANDIDATAS cuando los otros 16 cursos cumplen cuota', async () => {
    const { entregas, pool } = fixture;
    await entregas.guardarSeleccionCurso({ simulacroId: 'integral-insuficiente', sedeId: '1', cursoId: 'razonamiento-verbal',
      cantidad: 6, publicado: false, seleccion: [] }, ['razonamiento-verbal-1', 'razonamiento-verbal-2',
      'razonamiento-verbal-3', 'razonamiento-verbal-4', 'razonamiento-verbal-5']);
    await pool.query("UPDATE preguntas_banco SET habilitada=false WHERE id IN ('razonamiento-verbal-6','rv-reemplazo')");

    const elegibles = await pool.query<{ curso: string; cantidad: number }>(consultaElegiblesPorCurso,
      [1, cicloId, 1, 'integral-insuficiente']);
    const conteos = new Map(elegibles.rows.map(row => [row.curso, row.cantidad]));
    expect(conteos.get('razonamiento-verbal') ?? 0).toBe(0);
    for (const category of categorias.filter(item => item.codigo !== 'razonamiento-verbal')) {
      expect(conteos.get(category.codigo) ?? 0).toBeGreaterThanOrEqual(category.cantidad);
    }

    const llamadas: string[] = [];
    const repo = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: request => {
        llamadas.push(request.curso);
        return request.candidatas.slice(0, request.cantidad).map(candidate => candidate.referencia);
      },
    }));
    const solicitud = await repo.solicitar('integral-insuficiente', '1', 'ia-insuficiente-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    const estado = await repo.estado('integral-insuficiente', '1', solicitud.solicitudId) as {
      cursos: Array<{ cursoId: string; estado: string; intentos: number; cantidadCandidatas: number; codigoError: string | null }>;
      actualidad: { estado:string; cantidadSeleccionada:number };
    };
    expect(estado.cursos.find(course => course.cursoId === 'razonamiento-verbal')).toMatchObject({
      estado: 'SIN_CANDIDATAS', intentos: 0, cantidadCandidatas: 0, codigoError: null,
    });
    expect(llamadas).toHaveLength(17);
    expect(llamadas).not.toContain('Razonamiento Verbal');
    expect(estado.cursos.filter(course => course.estado === 'COMPLETADA')).toHaveLength(16);
    expect(estado.actualidad).toMatchObject({ estado: 'COMPLETADA', cantidadSeleccionada: 5 });
    expect(await repo.diagnostico('integral-insuficiente', '1')).toMatchObject({ seleccionadas: 99, faltantes: 1 });
  });

  it('mantiene idempotencia de la solicitud y evita duplicar selecciones con workers concurrentes', async () => {
    const repo = new PostgresSeleccionSimulacroRepository(fixture.pool, randomUUID, new ServicioIASimulado());
    const solicitudes = await Promise.all(Array.from({ length: 3 }, () =>
      repo.solicitar('integral-idempotencia', '1', 'ia-idempotencia-1', 'IA')));
    expect(new Set(solicitudes.map(item => item.solicitudId)).size).toBe(1);
    expect(solicitudes.filter(item => item.duplicada)).toHaveLength(2);
    await Promise.all(solicitudes.slice(0, 2).map(item => repo.procesar(item.solicitudId)));
    const rows = await fixture.pool.query(`SELECT count(*)::integer AS total,count(DISTINCT pregunta_id)::integer AS unicas
      FROM seleccion_preguntas_simulacro WHERE simulacro_id='integral-idempotencia'`);
    expect(rows.rows[0]).toEqual({ total: 95, unicas: 95 });
  });

  it('retira fuentes de todos los borradores afectados una sola vez y conserva publicación/snapshot', async () => {
    const { entregas, pool, seleccion, materiales, temas } = fixture;
    await seleccionarDeterminista(fixture, 'integral-snapshot');
    await entregas.publicar('integral-snapshot');
    const snapshot = (await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', ['integral-snapshot'])).rows[0].preguntas;
    for (const simulacroId of ['integral-ia', 'integral-incompleto']) {
      await entregas.guardarSeleccionCurso({ simulacroId, sedeId: '1', cursoId: 'razonamiento-verbal', cantidad: 6,
        publicado: false, seleccion: [] }, ['razonamiento-verbal-1']);
      await entregas.guardarSeleccionCurso({ simulacroId, sedeId: '1', cursoId: 'algebra', cantidad: 4,
        publicado: false, seleccion: [] }, ['algebra-1']);
    }
    await entregas.guardarSeleccionCurso({ simulacroId: 'integral-fuentes', sedeId: '1', cursoId: 'algebra',
      cantidad: 4, publicado: false, seleccion: [] }, ['algebra-1']);

    const fuenteRv = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await insertarMaterialDePrueba(fixture,fuenteRv,'razonamiento-verbal',temas.get('razonamiento-verbal')!);
    await materiales.vincularFuentePregunta(fuenteRv, 'razonamiento-verbal-1', 1, '1', '11');
    await materiales.vincularFuentePregunta(fuenteRv, 'razonamiento-verbal-1', 1, '1', '11');
    await pool.query("UPDATE materiales_academicos_semanales SET estado='RETIRADO' WHERE id=$1", [fuenteRv]);
    expect(await materiales.preguntasAfectadasPorRetiro(fuenteRv)).toEqual([
      { simulacroId: 'integral-ia', preguntaId: 'razonamiento-verbal-1', numeroVersion: 1 },
      { simulacroId: 'integral-incompleto', preguntaId: 'razonamiento-verbal-1', numeroVersion: 1 },
    ]);
    await pool.query("UPDATE materiales_academicos_semanales SET estado='RETIRADO' WHERE id=$1", [fuenteRv]);
    expect((await pool.query('SELECT count(*)::integer AS total FROM auditoria_revision_fuente_simulacro WHERE material_id=$1', [fuenteRv])).rows[0].total)
      .toBe(2);

    const fuenteAlgebra = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await insertarMaterialDePrueba(fixture,fuenteAlgebra,'algebra',temas.get('algebra')!);
    await materiales.vincularFuentePregunta(fuenteAlgebra, 'algebra-1', 1, '1', '11');
    await pool.query("UPDATE materiales_academicos_semanales SET estado='RETIRADO' WHERE id=$1", [fuenteAlgebra]);
    await pool.query("UPDATE materiales_academicos_semanales SET estado='RETIRADO' WHERE id=$1", [fuenteAlgebra]);
    expect(await materiales.preguntasAfectadasPorRetiro(fuenteAlgebra)).toEqual([
      { simulacroId: 'integral-fuentes', preguntaId: 'algebra-1', numeroVersion: 1 },
      { simulacroId: 'integral-ia', preguntaId: 'algebra-1', numeroVersion: 1 },
      { simulacroId: 'integral-incompleto', preguntaId: 'algebra-1', numeroVersion: 1 },
    ]);
    expect((await pool.query('SELECT count(*)::integer AS total FROM auditoria_revision_fuente_simulacro WHERE material_id=$1', [fuenteAlgebra])).rows[0].total)
      .toBe(3);
    expect(await seleccion.diagnostico('integral-fuentes', '1')).toMatchObject({ publicable: false, seleccionesFueraDeSemana: 1 });
    await expect(entregas.publicar('integral-fuentes')).rejects.toMatchObject({ tipo: 'conflicto' });
    await expect(entregas.guardarSeleccionCurso({ simulacroId: 'integral-fuentes', sedeId: '1', cursoId: 'algebra',
      cantidad: 4, publicado: false, seleccion: [] }, ['algebra-1'])).rejects.toMatchObject({ tipo: 'validacion' });
    await entregas.guardarSeleccionCurso({ simulacroId: 'integral-fuentes', sedeId: '1', cursoId: 'algebra',
      cantidad: 4, publicado: false, seleccion: [] }, ['algebra-2']);
    expect(await seleccion.diagnostico('integral-fuentes', '1')).toMatchObject({ publicable: false, seleccionesFueraDeSemana: 0 });
    expect((await pool.query("SELECT requiere_revision_fuente FROM seleccion_preguntas_simulacro WHERE simulacro_id='integral-snapshot' AND pregunta_id='razonamiento-verbal-1'"))
      .rows[0].requiere_revision_fuente).toBe(false);
    expect((await pool.query("SELECT requiere_revision_fuente FROM seleccion_preguntas_simulacro WHERE simulacro_id='integral-snapshot' AND pregunta_id='algebra-1'"))
      .rows[0].requiere_revision_fuente).toBe(false);
    expect((await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', ['integral-snapshot'])).rows[0].preguntas).toEqual(snapshot);
  });

  it('versiona, aprueba y reemplaza preguntas sin perder auditoría', async () => {
    const { seleccion, pool, temas, entregas } = fixture;
    await seleccionarDeterminista(fixture, 'integral-reemplazo');
    const contenido = { temaId: temas.get('razonamiento-verbal'), enunciado: 'Pregunta corregida por administrador',
      alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'D' as const };
    const corregida = await seleccion.corregirPregunta('integral-reemplazo', '1', 'razonamiento-verbal-1', contenido, 'admin-sede-sintetico');
    expect(await seleccion.diagnostico('integral-reemplazo', '1')).toMatchObject({ publicable: false, seleccionesFueraDeSemana: 1 });
    await seleccion.aprobarPregunta('integral-reemplazo', '1', 'razonamiento-verbal-1', corregida.numeroVersion, 'admin-sede-sintetico');
    await seleccion.reemplazarPregunta('integral-reemplazo', '1', 'razonamiento-verbal-2', 'rv-reemplazo', 'admin-sede-sintetico');
    await expect(seleccion.reemplazarActualidad('integral-reemplazo', '1', 'actualidad-2', 'actualidad-5', 'admin-sede-sintetico'))
      .rejects.toMatchObject({ tipo: 'validacion' });
    const contenidoActualidad = { enunciado: 'Pregunta de Actualidad corregida',
      alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'E' as const,
      fuenteUrl: 'https://example.test/actualidad-corregida', publicadaEn: new Date('2026-11-01T00:00:00Z'), sustento: 'Sustento sintético corregido' };
    await entregas.clasificarPreguntaActualidad('1','actualidad-1','REGIONAL');
    const corregidaActualidad = await seleccion.corregirActualidad('integral-reemplazo', '1', 'actualidad-1', contenidoActualidad, 'admin-sede-sintetico');
    expect((await pool.query('SELECT ambito FROM preguntas_actualidad_banco WHERE id=$1',[corregidaActualidad.preguntaId])).rows[0].ambito)
      .toBe('REGIONAL');
    await seleccion.aprobarActualidad('integral-reemplazo', '1', corregidaActualidad.preguntaId, 'admin-sede-sintetico');
    await seleccion.reemplazarActualidad('integral-reemplazo', '1', 'actualidad-2', 'actualidad-6', 'admin-sede-sintetico');
    const auditoria = await pool.query(`SELECT tipo_categoria,categoria_id,pregunta_anterior_id,pregunta_nueva_id,orden
      FROM auditoria_reemplazo_pregunta_simulacro WHERE simulacro_id='integral-reemplazo' ORDER BY id`);
    expect(auditoria.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ tipo_categoria: 'ACADEMICA', categoria_id: 'razonamiento-verbal',
        pregunta_anterior_id: 'razonamiento-verbal-2', pregunta_nueva_id: 'rv-reemplazo', orden: 2 }),
      expect.objectContaining({ tipo_categoria: 'ACTUALIDAD', categoria_id: 'actualidad',
        pregunta_anterior_id: 'actualidad-2', pregunta_nueva_id: 'actualidad-6', orden: 2 }),
    ]));
    const revision = await seleccion.revision('integral-reemplazo', '1') as { preguntas: Array<{ preguntaId: string; numeroVersion: number; estado: string; contenido: any }> };
    expect(revision.preguntas.find(question => question.preguntaId === 'razonamiento-verbal-1')).toMatchObject({ numeroVersion: 2, estado: 'VALIDADA' });
    expect(revision.preguntas.find(question => question.preguntaId === corregidaActualidad.preguntaId))
      .toMatchObject({ numeroVersion: 2, estado: 'VALIDADA', contenido: { correcta: 'E' } });
    expect(await seleccion.diagnostico('integral-reemplazo', '1')).toMatchObject({ seleccionadas: 100, publicable: true });
  });

  it('protege selección congelada y snapshot publicado frente a mutaciones directas', async () => {
    const { pool, entregas } = fixture;
    await seleccionarDeterminista(fixture, 'integral-snapshot');
    await entregas.publicar('integral-snapshot');
    const before = (await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', ['integral-snapshot'])).rows[0].preguntas;
    await expect(pool.query("DELETE FROM seleccion_preguntas_simulacro WHERE simulacro_id='integral-snapshot' AND curso_id='razonamiento-verbal' AND orden=1"))
      .rejects.toThrow('congelada');
    await expect(pool.query("UPDATE versiones_simulacro SET preguntas='[]' WHERE id='integral-snapshot'"))
      .rejects.toThrow('inmutable');
    expect((await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', ['integral-snapshot'])).rows[0].preguntas).toEqual(before);
  });

  it('revalida vigencia tras la respuesta y no persiste candidatas que cambiaron durante el procesamiento', async () => {
    let cambioAplicado = false;
    const repo = new PostgresSeleccionSimulacroRepository(fixture.pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: async request => {
        if (!cambioAplicado && request.curso === 'Física') {
          cambioAplicado = true;
          await fixture.pool.query("UPDATE preguntas_banco SET habilitada=false WHERE id='fisica-1'");
        }
        return request.candidatas.slice(0, request.cantidad).map(candidate => candidate.referencia);
      },
    }));
    const solicitud = await repo.solicitar('integral-vigencia', '1', 'ia-vigencia-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    const estado = await repo.estado('integral-vigencia', '1', solicitud.solicitudId) as {
      estado: string; cursos: Array<{ cursoId: string; estado: string; intentos: number }>;
    };
    expect(cambioAplicado).toBe(true);
    expect(estado.estado).toBe('ERROR');
    expect(estado.cursos.find(course => course.cursoId === 'fisica')).toMatchObject({ estado: 'ERROR', intentos: 3 });
    expect((await fixture.pool.query("SELECT count(*)::integer AS cantidad FROM seleccion_preguntas_simulacro WHERE simulacro_id='integral-vigencia' AND curso_id='fisica'"))
      .rows[0].cantidad).toBe(0);
  });
});

describePostgres('Banco 52 · selección de Actualidad aislada por escenario en PostgreSQL', () => {
  let fixture: Fixture;
  beforeEach(async () => {
    jest.setTimeout(30_000);
    fixture = await crearFixture();
  });
  afterEach(async () => { if (fixture) await limpiarFixture(fixture); });

  it('CA-BP25 selecciona solo el déficit, conserva manuales y publica 95+5 en posiciones RF50 96–100', async () => {
    const { pool, entregas } = fixture;
    await seleccionarTodaLaParteAcademica(fixture, 'integral-actualidad-ia');
    await entregas.guardarSeleccionActualidad('integral-actualidad-ia', '1', ['actualidad-1', 'actualidad-2']);
    const precondicion = await pool.query(consultaActualidadElegibles, [1, 'integral-actualidad-ia']);
    expect(precondicion.rows[0].cantidad).toBe(4);
    let solicitudesIA = 0;
    const repo = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: request => {
        solicitudesIA += 1;
        expect(request.curso).toBe('Actualidad');
        expect(request.cantidad).toBe(3);
        expect(request.candidatas.every(candidate => candidate.fechaPublicacion)).toBe(true);
        expect(JSON.stringify(request)).not.toMatch(/fuente|correcta|alternativas|sustento|https?:/i);
        return request.candidatas.slice(0, request.cantidad).map(candidate => candidate.referencia);
      },
    }));
    const solicitud = await repo.solicitar('integral-actualidad-ia', '1', 'actualidad-ia-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    expect(solicitudesIA).toBe(1);
    expect(await repo.diagnostico('integral-actualidad-ia', '1')).toMatchObject({ seleccionadas: 100, publicable: true });
    const seleccion = await pool.query(`SELECT pregunta_id,orden FROM seleccion_preguntas_actualidad_simulacro
      WHERE simulacro_id=$1 ORDER BY orden`, ['integral-actualidad-ia']);
    expect(seleccion.rows).toHaveLength(5);
    expect(seleccion.rows.slice(0, 2).map(row => row.pregunta_id)).toEqual(['actualidad-1', 'actualidad-2']);
    expect(seleccion.rows.map(row => row.orden)).toEqual([1, 2, 3, 4, 5]);
    const preguntas = (await pool.query('SELECT preguntas FROM configuraciones_simulacro WHERE id=$1', ['integral-actualidad-ia'])).rows[0].preguntas as string[];
    expect(preguntas).toHaveLength(100);
    expect(preguntas.slice(95)).toEqual(seleccion.rows.map(row => row.pregunta_id));
    expect(await repo.estado('integral-actualidad-ia', '1', solicitud.solicitudId)).toMatchObject({
      modo: 'IA', proveedor: 'SIMULADO', actualidad: { estado: 'COMPLETADA', intentos: 1, cantidadCandidatas: 4, cantidadSeleccionada: 5 },
    });
  });

  it('CA-BP25 no llama al proveedor si falta pool; informa el déficit y bloquea publicación', async () => {
    const { pool, entregas, seleccion } = fixture;
    const simulacroId = 'integral-actualidad-insuficiente';
    await seleccionarTodaLaParteAcademica(fixture, simulacroId);
    await entregas.guardarSeleccionActualidad(simulacroId, '1', ['actualidad-1']);
    await pool.query("UPDATE preguntas_actualidad_banco SET estado='RETIRADA' WHERE id IN ('actualidad-2','actualidad-3','actualidad-4','actualidad-5','actualidad-6')");
    expect((await pool.query(consultaActualidadElegibles, [1, simulacroId])).rows[0].cantidad).toBe(0);
    const proveedor = jest.fn(() => [] as string[]);
    const repo = new PostgresSeleccionSimulacroRepository(pool, randomUUID,
      new ServicioIASimulado({ seleccionarIdentificadores: proveedor }));
    const solicitud = await repo.solicitar(simulacroId, '1', 'actualidad-insuficiente-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    expect(proveedor).not.toHaveBeenCalled();
    expect(await repo.estado(simulacroId, '1', solicitud.solicitudId)).toMatchObject({
      actualidad: { estado: 'SIN_CANDIDATAS', intentos: 0, cantidadCandidatas: 0, cantidadSeleccionada: 1 },
    });
    expect(await repo.diagnostico(simulacroId, '1')).toMatchObject({ seleccionadas: 96, faltantes: 4, publicable: false });
    await expect(entregas.publicar(simulacroId)).rejects.toMatchObject({ tipo: 'conflicto' });
  });

  it('CA-BP25 rechaza respuesta inválida tras tres intentos sin fallback ni selección', async () => {
    const { pool, entregas } = fixture;
    const simulacroId = 'integral-actualidad-invalida';
    await seleccionarTodaLaParteAcademica(fixture, simulacroId);
    let llamadasActualidad = 0;
    const repo = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: request => {
        if (request.curso !== 'Actualidad') return request.candidatas.slice(0, request.cantidad).map(candidate => candidate.referencia);
        llamadasActualidad += 1;
        return ['referencia-ajena', 'referencia-ajena', 'referencia-ajena', 'referencia-ajena', 'referencia-ajena'];
      },
    }));
    const solicitud = await repo.solicitar(simulacroId, '1', 'actualidad-invalida-1', 'IA');
    await repo.procesar(solicitud.solicitudId);
    expect(llamadasActualidad).toBe(3);
    expect((await pool.query('SELECT count(*)::integer AS n FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1',[simulacroId])).rows[0].n).toBe(0);
    expect(await repo.estado(simulacroId, '1', solicitud.solicitudId)).toMatchObject({
      estado: 'ERROR', actualidad: { estado: 'ERROR', intentos: 3, codigoError: 'RESPUESTA_O_PROVEEDOR_INVALIDO' },
    });
    expect(await repo.diagnostico(simulacroId, '1')).toMatchObject({ seleccionadas: 95, publicable: false });
  });

  it('CA-BP25 serializa workers concurrentes, filtra sede y versiones retiradas, y no duplica preguntas', async () => {
    const { pool, entregas } = fixture;
    const simulacroId = 'integral-actualidad-concurrencia';
    await seleccionarTodaLaParteAcademica(fixture, simulacroId);
    await pool.query(`INSERT INTO preguntas_actualidad_banco(id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,
      validada_por,validada_en) VALUES('actualidad-sede-2',2,$1,'https://example.test/sede2',now()-interval '1 day',now(),'Sustento','admin',now())`,
      [JSON.stringify({ enunciado:'Noticia sede dos',alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:'A' })]);
    for(let i=7;i<=9;i++) await pool.query(`INSERT INTO preguntas_actualidad_banco(id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,
      validada_por,validada_en) VALUES($1,1,$2,'https://example.test/sintetico',now()-interval '1 day',now(),'Sustento','admin',now())`,
      [`actualidad-${i}`,JSON.stringify({enunciado:`Noticia adicional ${i}`,alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:'A'})]);
    await pool.query("UPDATE preguntas_actualidad_banco SET estado='RETIRADA' WHERE id='actualidad-6'");
    await pool.query(`INSERT INTO preguntas_actualidad_banco(id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,
      estado,numero_version,version_anterior_id) SELECT 'actualidad-5-v2',1,contenido,'https://example.test/nueva-version',now()-interval '1 day',now(),
      'Sustento','PENDIENTE_VALIDACION',2,'actualidad-5' FROM preguntas_actualidad_banco WHERE id='actualidad-5'`);
    await pool.query(`INSERT INTO preguntas_actualidad_banco(id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,
      validada_por,validada_en) VALUES('razonamiento-verbal-1',1,$1,'https://example.test/duplicada',now()-interval '1 day',now(),'Sustento','admin',now())`,
      [JSON.stringify({enunciado:'Duplicada de pregunta académica',alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:'A'})]);
    // El ID de una pregunta académica no se ofrece como candidata de Actualidad, aunque ambas tablas permitan texto.
    const { rows: before } = await pool.query(consultaActualidadElegibles,[1,simulacroId]);
    const { rows: candidatasPrevias } = await pool.query(`SELECT p.id FROM preguntas_actualidad_banco p
      WHERE p.sede_id=1 AND p.estado='VALIDADA' AND p.publicada_en<=now() AND p.consultada_en<=now()
        AND NOT EXISTS(SELECT 1 FROM preguntas_actualidad_banco h WHERE h.version_anterior_id=p.id)
        AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro s WHERE s.simulacro_id=$1 AND s.pregunta_id=p.id)
        AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=$1 AND s.pregunta_id=p.id)
      ORDER BY p.id`,[simulacroId]);
    expect(candidatasPrevias.map(row => row.id)).toEqual([
      'actualidad-1', 'actualidad-2', 'actualidad-3', 'actualidad-4', 'actualidad-7', 'actualidad-8', 'actualidad-9',
    ]);
    expect(before[0].cantidad).toBe(7);
    const llamadas: Array<{ curso:string;candidatas:number }> = [];
    let textosCandidatasActualidad:string[]=[];
    const repo = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: request => {
        llamadas.push({curso:request.curso,candidatas:request.candidatas.length});
        if(request.curso==='Actualidad') textosCandidatasActualidad=request.candidatas.map(candidate=>candidate.enunciado);
        return request.candidatas.slice(0,request.cantidad).map(candidate=>candidate.referencia);
      },
    }));
    const solicitud=await repo.solicitar(simulacroId,'1','actualidad-concurrente-1','IA');
    await Promise.all([repo.procesar(solicitud.solicitudId),repo.procesar(solicitud.solicitudId)]);
    expect(llamadas.filter(call=>call.curso==='Actualidad')).toHaveLength(1);
    expect(llamadas.find(call=>call.curso==='Actualidad')?.candidatas).toBe(7);
    expect(textosCandidatasActualidad).not.toContain('Noticia sede dos');
    expect(textosCandidatasActualidad).not.toContain('Actualidad sintética 6');
    expect(textosCandidatasActualidad).not.toContain('Actualidad sintética 5');
    expect(textosCandidatasActualidad).not.toContain('Duplicada de pregunta académica');
    const result=await pool.query(`SELECT count(*)::integer AS total,count(DISTINCT pregunta_id)::integer AS unicas,
      count(*) FILTER(WHERE orden BETWEEN 1 AND 5)::integer AS posiciones FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1`,[simulacroId]);
    expect(result.rows[0]).toEqual({total:5,unicas:5,posiciones:5});
    expect(await repo.diagnostico(simulacroId,'1')).toMatchObject({seleccionadas:100,publicable:true});
  });

  it('Banco 52 aplica 055 sin clasificar históricos y pasa ámbitos explícitos al selector sin cuotas', async () => {
    const { pool, entregas } = fixture;
    const historicas = await pool.query<{id:string;ambito:string|null}>(
      "SELECT id,ambito FROM preguntas_actualidad_banco WHERE id LIKE 'actualidad-%' ORDER BY id");
    expect(historicas.rows).toHaveLength(6);
    expect(historicas.rows.every(row => row.ambito === null)).toBe(true);

    await entregas.clasificarPreguntaActualidad('1','actualidad-1','REGIONAL');
    await entregas.clasificarPreguntaActualidad('1','actualidad-2','NACIONAL');
    await entregas.clasificarPreguntaActualidad('1','actualidad-3','INTERNACIONAL');
    const { rows:clasificadas } = await pool.query<{id:string;ambito:string|null}>(
      "SELECT id,ambito FROM preguntas_actualidad_banco WHERE id LIKE 'actualidad-%' ORDER BY id");
    expect(clasificadas).toEqual([
      {id:'actualidad-1',ambito:'REGIONAL'}, {id:'actualidad-2',ambito:'NACIONAL'},
      {id:'actualidad-3',ambito:'INTERNACIONAL'}, {id:'actualidad-4',ambito:null},
      {id:'actualidad-5',ambito:null}, {id:'actualidad-6',ambito:null},
    ]);
    await expect(entregas.clasificarPreguntaActualidad('2','actualidad-4','REGIONAL'))
      .rejects.toMatchObject({ tipo:'no-encontrado' });
    await expect(pool.query("UPDATE preguntas_actualidad_banco SET ambito='LOCAL' WHERE id='actualidad-4'"))
      .rejects.toThrow();

    const simulacroId='integral-actualidad-ia';
    await seleccionarTodaLaParteAcademica(fixture,simulacroId);
    let ambitosOfrecidos:string[]=[];
    const repo=new PostgresSeleccionSimulacroRepository(pool,randomUUID,new ServicioIASimulado({
      seleccionarIdentificadores:request=>{
        ambitosOfrecidos=request.candidatas.map(candidate=>candidate.ambito??'SIN_CLASIFICAR');
        return request.candidatas.slice(0,request.cantidad).map(candidate=>candidate.referencia);
      },
    }));
    const solicitud=await repo.solicitar(simulacroId,'1','actualidad-ambitos-1','IA');
    await repo.procesar(solicitud.solicitudId);
    expect(ambitosOfrecidos).toEqual(expect.arrayContaining(['REGIONAL','NACIONAL','INTERNACIONAL','SIN_CLASIFICAR']));
    expect(await repo.diagnostico(simulacroId,'1')).toMatchObject({seleccionadas:100,publicable:true});
  });

  it('CA-BP25 mantiene el modo determinista explícito y completa Actualidad sin llamar a ServicioIA', async () => {
    const { pool }=fixture;
    const simulacroId='integral-actualidad-determinista';
    await seleccionarTodaLaParteAcademica(fixture,simulacroId);
    const repo=new PostgresSeleccionSimulacroRepository(pool,randomUUID);
    const solicitud=await repo.solicitar(simulacroId,'1','actualidad-determinista-1','DETERMINISTA');
    await repo.procesar(solicitud.solicitudId);
    expect(await repo.estado(simulacroId,'1',solicitud.solicitudId)).toMatchObject({
      modo:'DETERMINISTA',proveedor:'REGLAS',actualidad:{estado:'COMPLETADA',intentos:0,cantidadSeleccionada:5},
    });
    expect(await repo.diagnostico(simulacroId,'1')).toMatchObject({seleccionadas:100,publicable:true});
  });
});

describePostgres('Banco 54 · flujo integral de promoción, selección y publicación con PostgreSQL aislado', () => {
  let fixture: Fixture;
  beforeEach(async () => { jest.setTimeout(30_000); fixture = await crearFixture(); });
  afterEach(async () => { if (fixture) await limpiarFixture(fixture); });

  it('promueve por HTTP una candidata revisada y publica el borrador integral 95+5 con seguimiento y snapshot inmutable', async () => {
    const { pool, seleccion, entregas, temas } = fixture;
    const materialId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa54';
    const candidataId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb54';
    const preguntaPromovida = '00000000-0000-4000-8000-000000000054';
    const simulacroId = 'integral-banco54';
    const tema = temas.get('razonamiento-verbal')!;
    await insertarMaterialDePrueba(fixture,materialId,'razonamiento-verbal',tema,'PROCESADO');
    await pool.query(`INSERT INTO candidatas_extraccion_materiales
      (id,material_id,numero,pagina,estado,contenido,clave_detectada,clave_explicita,observaciones)
      VALUES($1,$2,1,2,'SIN_CLAVE',$3::jsonb,NULL,false,'{}')`, [candidataId, materialId, JSON.stringify({
      enunciado: 'Candidata semanal sintética para el flujo integral',
      alternativas: { A: 'alternativa A', B: 'alternativa B', C: 'alternativa C', D: 'alternativa D', E: 'alternativa E' },
      visuales: { enunciado: [{ tipo: 'formula', texto: 'x² + 1' }] },
    })]);
    // Hace necesaria la candidata promovida para completar la cuota de Razonamiento Verbal.
    await pool.query("UPDATE preguntas_banco SET habilitada=false WHERE id='razonamiento-verbal-1'");

    let identidad = { id: '11', rol: RolUsuario.Administrador, sedeId: '1', alcanceAdministrador: AlcanceAdministrador.Sede };
    const auth = { autenticar: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      req.usuario = { ...identidad, nombre: 'Administrador sintético', correo: 'as@example.test', activo: true, carrera: null };
      next();
    } } as unknown as MiddlewareAutenticacion;
    const extraccion = new GestionExtraccionMaterialUseCase(new PostgresMaterialExtraccionRepository(pool));
    const promocion = new IncorporarCandidataMaterialUseCase(
      new PostgresIncorporarCandidataMaterialRepository(pool), () => preguntaPromovida);
    const selectionHttp = new GestionarSeleccionSimulacroUseCase(seleccion);
    const app = express();
    app.use(express.json());
    app.use('/api/banco-preguntas', crearRutasMaterialAcademico(auth, {} as MaterialAcademicoUseCase, extraccion, promocion));
    app.use('/api/banco-preguntas', crearRutasSeleccionSimulacro(auth, selectionHttp));
    const pathMaterial = `/api/banco-preguntas/materiales/${materialId}/extraccion`;
    const pathPromocion = `${pathMaterial}/candidatas/${candidataId}/incorporar`;

    await request(app).get(pathMaterial).expect(200).then(response => {
      expect(response.body.candidatas[0]).toMatchObject({ incorporada: false, estado: 'SIN_CLAVE' });
    });
    identidad = { id: '1', rol: RolUsuario.Administrador, sedeId: null as unknown as string, alcanceAdministrador: AlcanceAdministrador.General };
    await request(app).get(pathMaterial).expect(200);
    await request(app).post(pathPromocion).send({ claveConfirmada: 'C' }).expect(403);
    identidad = { id: '12', rol: RolUsuario.Administrador, sedeId: '2', alcanceAdministrador: AlcanceAdministrador.Sede };
    await request(app).get(pathMaterial).expect(404);
    await request(app).post(pathPromocion).send({ claveConfirmada: 'C' }).expect(404);
    identidad = { id: '11', rol: RolUsuario.Administrador, sedeId: '1', alcanceAdministrador: AlcanceAdministrador.Sede };
    const promovida = await request(app).post(pathPromocion).send({ claveConfirmada: 'C' }).expect(201);
    expect(promovida.body).toMatchObject({ candidataId, materialId, preguntaId: preguntaPromovida, duplicada: false,
      contenido: { correcta: 'C', temaId: tema, visuales: { enunciado: [{ tipo: 'formula', texto: 'x² + 1' }] } } });
    const duplicada = await request(app).post(pathPromocion).send({ claveConfirmada: 'C' }).expect(201);
    expect(duplicada.body).toMatchObject({ preguntaId: preguntaPromovida, duplicada: true });
    await request(app).get(pathMaterial).expect(200).then(response => {
      expect(response.body.candidatas[0]).toMatchObject({ incorporada: true });
    });
    const versionPromovida = await pool.query(`SELECT p.id,p.habilitada,v.estado,v.contenido,f.material_id::text AS "materialId"
      FROM preguntas_banco p JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual
      JOIN fuentes_versiones_pregunta_material f ON f.pregunta_id=p.id WHERE p.id=$1`, [preguntaPromovida]);
    expect(versionPromovida.rows[0]).toMatchObject({ habilitada: true, estado: 'VALIDADA', materialId });

    // Conserva una selección manual y una parte de Actualidad mientras el job completa el resto.
    await entregas.guardarSeleccionCurso({ simulacroId, sedeId: '1', cursoId: 'literatura', cantidad: 6,
      publicado: false, seleccion: [] }, ['literatura-1']);
    const repoIa = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: job => job.candidatas.slice(0, job.cantidad).map(candidate => candidate.referencia),
    }));
    const endpointSolicitud = `/api/banco-preguntas/simulacros/${simulacroId}/seleccion-automatica`;
    const endpointEstado = (id: string) => `${endpointSolicitud}/${id}?sedeId=1`;
    const alta = await request(app).post(endpointSolicitud).set('Idempotency-Key', 'banco54-integral-1')
      .send({ sedeId: '1', modo: 'IA' }).expect(202);
    expect(alta.body).toMatchObject({ estado: 'PENDIENTE', modo: 'IA' });
    const duplicadaSolicitud = await request(app).post(endpointSolicitud).set('Idempotency-Key', 'banco54-integral-1')
      .send({ sedeId: '1', modo: 'IA' }).expect(202);
    expect(duplicadaSolicitud.body.solicitudId).toBe(alta.body.solicitudId);
    const canal = { sendToQueue: jest.fn((_queue: string, _body: Buffer, _options: object, callback?: (error: Error | null) => void) => {
      callback?.(null); return true;
    }) };
    await repoIa.publicarPendiente(canal as never);
    expect(canal.sendToQueue).toHaveBeenCalledTimes(1);
    expect(JSON.parse(canal.sendToQueue.mock.calls[0][1].toString())).toEqual({ solicitudId: alta.body.solicitudId });
    await repoIa.procesar(alta.body.solicitudId);
    await request(app).get(endpointEstado(alta.body.solicitudId)).expect(200).then(response => {
      expect(response.body).toMatchObject({ estado: 'COMPLETADA', modo: 'IA', proveedor: 'SIMULADO',
        actualidad: { estado: 'COMPLETADA', cantidadSeleccionada: 5 } });
      expect(response.body.cursos.every((course: { estado: string }) => course.estado === 'COMPLETADA')).toBe(true);
    });
    expect(await seleccion.diagnostico(simulacroId, '1')).toMatchObject({ seleccionadas: 100, requeridas: 100,
      faltantes: 0, excedentes: 0, publicable: true });
    expect(await pool.query(`SELECT count(*)::integer AS total,count(DISTINCT pregunta_id)::integer AS unicas
      FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1`, [simulacroId])).toMatchObject({
      rows: [{ total: 95, unicas: 95 }],
    });
    expect((await seleccion.revision(simulacroId, '1') as { preguntas: Array<{ preguntaId: string; contenido: any }> }).preguntas
      .find(question => question.preguntaId === preguntaPromovida)?.contenido).toMatchObject({ correcta: 'C',
        visuales: { enunciado: [{ tipo: 'formula', texto: 'x² + 1' }] } });
    const revision = await seleccion.revision(simulacroId, '1') as { preguntas: Array<{ preguntaId: string }> };
    const manuales = await pool.query("SELECT pregunta_id FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1 AND curso_id='literatura'", [simulacroId]);
    expect(manuales.rows).toContainEqual({ pregunta_id: 'literatura-1' });
    expect(await pool.query('SELECT count(*)::integer AS total FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1', [simulacroId]))
      .toMatchObject({ rows: [{ total: 5 }] });
    expect(await seleccion.diagnostico(simulacroId, '1')).toMatchObject({
      categorias: DISTRIBUCION_SIMULACRO_INTEGRAL.map(category => expect.objectContaining({
        categoriaId: category.codigo, seleccionada: category.cantidad,
      })),
    });

    const correction = await seleccion.corregirPregunta(simulacroId, '1', revision.preguntas[0].preguntaId,
      { enunciado: 'Corrección sintética versionada para revisión integral', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' },
        correcta: 'D', temaId: temas.get('razonamiento-verbal')! }, '11');
    expect(await seleccion.diagnostico(simulacroId, '1')).toMatchObject({ publicable: false });
    await seleccion.aprobarPregunta(simulacroId, '1', revision.preguntas[0].preguntaId, correction.numeroVersion, '11');
    expect(await seleccion.diagnostico(simulacroId, '1')).toMatchObject({ publicable: true });
    const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await expect(new PostgresProgramacionSimulacro(pool).programar({ simulacroId, sedeId: '1', inicioProgramado: start,
      finProgramado: new Date(start.getTime() + 3 * 60 * 60 * 1000) })).resolves.toBe('actualizado');
    await entregas.publicar(simulacroId);
    const snapshotAntes = (await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', [simulacroId])).rows[0].preguntas;
    expect(snapshotAntes).toHaveLength(100);
    expect(snapshotAntes.slice(95).map((question: { preguntaId?: string; id?: string }) => question.preguntaId ?? question.id))
      .toEqual((await pool.query('SELECT pregunta_id AS id FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 ORDER BY orden', [simulacroId]))
        .rows.map((row: { id: string }) => row.id));
    expect(snapshotAntes[0]).toMatchObject({ id: preguntaPromovida, cursoId: 'razonamiento-verbal', correcta: 'D' });
    await expect(entregas.publicar(simulacroId)).rejects.toMatchObject({ tipo: 'conflicto' });
    await expect(entregas.guardarSeleccionCurso({ simulacroId, sedeId: '1', cursoId: 'lenguaje', cantidad: 6,
      publicado: false, seleccion: [] }, ['lenguaje-1'])).rejects.toMatchObject({ tipo: 'conflicto' });
    expect((await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', [simulacroId])).rows[0].preguntas)
      .toEqual(snapshotAntes);
  });
});

describeRabbitPostgres('Banco 54 · RabbitMQ aislado y HTTP JWT real', () => {
  let fixture: Fixture;
  beforeEach(async () => { jest.setTimeout(45_000); fixture = await crearFixture(); });
  afterEach(async () => { if (fixture) await limpiarFixture(fixture); });

  it('procesa el outbox en RabbitMQ real con worker, autentica por JWT y congela RF50 vía HTTP', async () => {
    const etiquetaRabbit = execFileSync('docker', ['inspect', '--format', '{{ index .Config.Labels "evalua-net.scope" }}', rabbitContainer], { encoding: 'utf8' }).trim();
    if (etiquetaRabbit !== 'banco54-recovery') throw new Error('El broker debe ser el contenedor temporal etiquetado banco54-recovery.');
    const { pool, temas } = fixture;
    const claveTemporal = `banco54-${randomUUID()}-${randomUUID()}`;
    const hash = await new BcryptHashAdapter().generarHash(claveTemporal);
    await pool.query(`ALTER TABLE usuarios
      ADD COLUMN IF NOT EXISTS dni varchar(8), ADD COLUMN IF NOT EXISTS correo varchar(255),
      ADD COLUMN IF NOT EXISTS password_hash varchar(255), ADD COLUMN IF NOT EXISTS rol varchar(50),
      ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true, ADD COLUMN IF NOT EXISTS sede_id integer,
      ADD COLUMN IF NOT EXISTS carrera varchar(100), ADD COLUMN IF NOT EXISTS alcance_administrador varchar(50),
      ADD COLUMN IF NOT EXISTS condicion varchar(40), ADD COLUMN IF NOT EXISTS curso_principal_id varchar(80),
      ADD COLUMN IF NOT EXISTS version_sesion integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS password_provisional_hasta timestamptz,
      ADD COLUMN IF NOT EXISTS password_cambio_obligatorio boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS password_cambio_motivo varchar(80)`);
    const cuentas = [
      { id: 11, nombre: 'AS Banco54 Central', correo: 'as-central-banco54@example.test', sede: 1, alcance: 'SEDE' },
      { id: 12, nombre: 'AS Banco54 Hana', correo: 'as-hana-banco54@example.test', sede: 2, alcance: 'SEDE' },
      { id: 1, nombre: 'AG Banco54', correo: 'ag-banco54@example.test', sede: null, alcance: 'GENERAL' },
    ];
    for (const cuenta of cuentas) {
      await pool.query(`INSERT INTO usuarios(id,nombre,correo,password_hash,rol,activo,sede_id,alcance_administrador,
        carrera,condicion,curso_principal_id,version_sesion,password_provisional_hasta,password_cambio_obligatorio)
        VALUES($1,$2,$3,$4,'ADMINISTRADOR',true,$5,$6,NULL,NULL,NULL,0,NULL,false)
        ON CONFLICT(id) DO UPDATE SET nombre=EXCLUDED.nombre,correo=EXCLUDED.correo,password_hash=EXCLUDED.password_hash,
          rol=EXCLUDED.rol,activo=true,sede_id=EXCLUDED.sede_id,alcance_administrador=EXCLUDED.alcance_administrador,
          version_sesion=0,password_provisional_hasta=NULL,password_cambio_obligatorio=false`,
      [cuenta.id, cuenta.nombre, cuenta.correo, hash, cuenta.sede, cuenta.alcance]);
    }

    const usuarios = new UsuariosModule({ pool, jwtSecret: `solo-prueba-${randomUUID()}-${randomUUID()}`, jwtDuracion: '5m' });
    const auth = usuarios.middlewareAutenticacion;
    let llamadasIA = 0;
    const seleccion = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
      seleccionarIdentificadores: job => {
        llamadasIA += 1;
        return job.candidatas.slice(0, job.cantidad).map(candidate => candidate.referencia);
      },
    }));
    const extraccion = new GestionExtraccionMaterialUseCase(new PostgresMaterialExtraccionRepository(pool));
    const candidataId = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000054';
    const materialId = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000054';
    const preguntaPromovida = '00000000-0000-4000-8000-000000000054';
    const tema = temas.get('razonamiento-verbal')!;
    await insertarMaterialDePrueba(fixture,materialId,'razonamiento-verbal',tema,'PROCESADO');
    await pool.query(`INSERT INTO candidatas_extraccion_materiales
      (id,material_id,numero,pagina,estado,contenido,clave_detectada,clave_explicita,observaciones)
      VALUES($1,$2,1,2,'SIN_CLAVE',$3::jsonb,NULL,false,'{}')`, [candidataId, materialId, JSON.stringify({
      enunciado: 'Candidata sintética integrada Banco54',
      alternativas: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' },
      visuales: { enunciado: [{ tipo: 'formula', texto: 'x² + 1' }] },
    })]);
    await pool.query("UPDATE preguntas_banco SET habilitada=false WHERE id='razonamiento-verbal-1'");
    const promocion = new IncorporarCandidataMaterialUseCase(
      new PostgresIncorporarCandidataMaterialRepository(pool), () => preguntaPromovida);
    const app = express();
    app.use(express.json());
    app.use('/api/usuarios', usuarios.router);
    app.use('/api/banco-preguntas', crearRutasMaterialAcademico(auth,
      {} as MaterialAcademicoUseCase, extraccion, promocion));
    app.use('/api/banco-preguntas', crearRutasSeleccionSimulacro(auth,
      new GestionarSeleccionSimulacroUseCase(seleccion)));
    const configuraciones = new GestionarSimulacrosUseCase(new PostgresPreguntaRepository(pool), () => idSimulacro);
    app.use('/api/banco-preguntas', crearRutasSimulacros(configuraciones,
      new ProgramarSimulacroUseCase(new PostgresProgramacionSimulacro(pool))));
    const entregas = new PostgresEntregaPreguntasRepository(pool);
    app.use('/api/banco-preguntas', crearRutasEntregas({} as never,
      new GestionarEntregasPreguntasUseCase(entregas, randomUUID), 1024, auth, {} as never));

    const login = async (correo: string) => {
      const response = await request(app).post('/api/usuarios/login').send({ correo, password: claveTemporal }).expect(200);
      expect(typeof response.body.token).toBe('string');
      return response.body.token as string;
    };
    const tokenAS = await login(cuentas[0].correo);
    const tokenASOtraSede = await login(cuentas[1].correo);
    const tokenAG = await login(cuentas[2].correo);
    const idSimulacro = `banco54-http-${randomUUID()}`;
    const base = `/api/banco-preguntas/simulacros/${idSimulacro}`;
    const materialDetalle = `/api/banco-preguntas/materiales/${materialId}/extraccion`;

    await request(app).get(`${base}/borrador?sedeId=1`).expect(401);
    await request(app).get(`${base}/borrador?sedeId=1`).set('Authorization', 'Bearer token-invalido').expect(401);
    await request(app).post('/api/banco-preguntas/simulacros').set('Authorization', `Bearer ${tokenAG}`)
      .send({ nombre: 'Intento AG no autorizado', duracionMinutos: 180, preguntas: [], sedeId: '1' }).expect(403);
    const creada = await request(app).post('/api/banco-preguntas/simulacros').set('Authorization', `Bearer ${tokenAS}`)
      .send({ nombre: 'Banco54 HTTP sintético', duracionMinutos: 180, preguntas: [], sedeId: '1' }).expect(201);
    expect(creada.body.nombre).toBe('Banco54 HTTP sintético');
    await request(app).put(`${base}/ambito-academico`).set('Authorization', `Bearer ${tokenAS}`)
      .send({ sedeId: '1', cicloId, semana: 1 }).expect(200);
    await request(app).get(materialDetalle).set('Authorization', `Bearer ${tokenASOtraSede}`).expect(404);
    await request(app).post(`${materialDetalle}/candidatas/${candidataId}/incorporar`)
      .set('Authorization', `Bearer ${tokenAG}`).send({ claveConfirmada: 'C' }).expect(403);
    await request(app).get(materialDetalle).set('Authorization', `Bearer ${tokenAG}`).expect(200);
    await request(app).post(`${materialDetalle}/candidatas/${candidataId}/incorporar`)
      .set('Authorization', `Bearer ${tokenASOtraSede}`).send({ claveConfirmada: 'C' }).expect(404);
    const promovida = await request(app).post(`${materialDetalle}/candidatas/${candidataId}/incorporar`)
      .set('Authorization', `Bearer ${tokenAS}`).send({ claveConfirmada: 'C' }).expect(201);
    expect(promovida.body).toMatchObject({ preguntaId: preguntaPromovida, duplicada: false });
    await request(app).post(`${materialDetalle}/candidatas/${candidataId}/incorporar`)
      .set('Authorization', `Bearer ${tokenAS}`).send({ claveConfirmada: 'C' }).expect(201)
      .then(response => expect(response.body).toMatchObject({ preguntaId: preguntaPromovida, duplicada: true }));
    await request(app).put(`${base}/cursos/literatura/seleccion`).set('Authorization', `Bearer ${tokenAS}`)
      .send({ preguntaIds: ['literatura-1'] }).expect(200);
    await request(app).post(`${base}/seleccion-automatica`).set('Idempotency-Key', 'banco54-http-seleccion-1')
      .send({ sedeId: '1', modo: 'IA' }).expect(401);
    await request(app).post(`${base}/seleccion-automatica`).set('Authorization', `Bearer ${tokenAG}`)
      .set('Idempotency-Key', 'banco54-http-ag-denegado').send({ sedeId: '1', modo: 'IA' }).expect(403);
    await request(app).post(`${base}/seleccion-automatica`).set('Authorization', `Bearer ${tokenASOtraSede}`)
      .set('Idempotency-Key', 'banco54-http-as-denegado').send({ sedeId: '1', modo: 'IA' }).expect(403);

    const rabbit = await connect(rabbitUrl!);
    const canal = await rabbit.createConfirmChannel();
    const colaFallos = COLA_SELECCION_SIMULACRO + '.fallos';
    const colaReintentos = COLA_SELECCION_SIMULACRO + '.reintentos';
    await canal.assertQueue(colaFallos, { durable: true });
    await canal.assertQueue(COLA_SELECCION_SIMULACRO, { durable: true,
      deadLetterExchange: '', deadLetterRoutingKey: colaFallos });
    await canal.assertQueue(colaReintentos, { durable: true, messageTtl: 5000,
      deadLetterExchange: '', deadLetterRoutingKey: COLA_SELECCION_SIMULACRO });
    // El broker de prueba es persistente durante esta intervención; limpia solo
    // las tres colas propias de Banco 54 para aislar ejecuciones previas fallidas.
    await canal.purgeQueue(COLA_SELECCION_SIMULACRO);
    await canal.purgeQueue(colaReintentos);
    await canal.purgeQueue(colaFallos);
    await canal.prefetch(1);
    const worker = new EntregaPreguntasWorker(pool, {} as RabbitmqEntregaPreguntasAdapter,
      {} as never, undefined, undefined, undefined, undefined, seleccion);
    const consumir = (worker as unknown as {
      consumirSeleccionSimulacro(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void>;
    }).consumirSeleccionSimulacro.bind(worker);
    const recibidos: Array<number | undefined> = [];
    const erroresWorker: unknown[] = [];
    const finalizacionesConsumo: Promise<void>[] = [];
    let avisarMensaje: (() => void) | undefined;
    const mensajeRecibido = () => new Promise<void>(resolve => { avisarMensaje = resolve; });
    let senal = mensajeRecibido();
    const consumo = await canal.consume(COLA_SELECCION_SIMULACRO, mensaje => {
      if (!mensaje) return;
      recibidos.push(Number(mensaje.properties.headers?.intento) || undefined);
      const completar = avisarMensaje;
      let resolverFin!: () => void;
      finalizacionesConsumo.push(new Promise<void>(resolve => { resolverFin = resolve; }));
      void consumir(canal, mensaje).catch(error => erroresWorker.push(error)).finally(() => {
        completar?.();
        resolverFin();
      });
    });
    const procesarOriginal = seleccion.procesar.bind(seleccion);
    let invocacionesProceso = 0;
    seleccion.procesar = async id => {
      invocacionesProceso += 1;
      if (invocacionesProceso === 1) throw new Error('Fallo transitorio sintético del worker');
      return procesarOriginal(id);
    };

    try {
      const alta = await request(app).post(`${base}/seleccion-automatica`).set('Authorization', `Bearer ${tokenAS}`)
        .set('Idempotency-Key', 'banco54-http-seleccion-1').send({ sedeId: '1', modo: 'IA' }).expect(202);
      expect(alta.body).toMatchObject({ estado: 'PENDIENTE', modo: 'IA' });
      const solicitudId = alta.body.solicitudId as string;
      await request(app).post(`${base}/seleccion-automatica`).set('Authorization', `Bearer ${tokenAS}`)
        .set('Idempotency-Key', 'banco54-http-seleccion-1').send({ sedeId: '1', modo: 'IA' }).expect(202)
        .then(response => expect(response.body.solicitudId).toBe(alta.body.solicitudId));
      const publicador = new PostgresSeleccionSimulacroRepository(pool, randomUUID, new ServicioIASimulado({
        seleccionarIdentificadores: job => job.candidatas.slice(0, job.cantidad).map(candidate => candidate.referencia),
      }));
      await publicador.publicarPendiente(canal);
      await canal.waitForConfirms();
      const limite = Date.now() + 25_000;
      let estado: any;
      while (Date.now() < limite) {
        estado = await seleccion.estado(idSimulacro, '1', solicitudId);
        if (estado.estado === 'COMPLETADA' || estado.estado === 'ERROR') break;
        await senal;
        senal = mensajeRecibido();
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      expect(erroresWorker).toEqual([]);
      expect(recibidos).toEqual([undefined, 1]);
      await finalizacionesConsumo[1];
      expect(estado).toMatchObject({ estado: 'COMPLETADA', modo: 'IA', proveedor: 'SIMULADO',
        actualidad: { estado: 'COMPLETADA', cantidadSeleccionada: 5 } });
      expect(llamadasIA).toBe(18);
      expect(estado.cursos.every((course: { estado: string }) => course.estado === 'COMPLETADA')).toBe(true);
      expect(await seleccion.diagnostico(idSimulacro, '1')).toMatchObject({ seleccionadas: 100, requeridas: 100,
        faltantes: 0, excedentes: 0, publicable: true });
      expect((await seleccion.diagnostico(idSimulacro, '1')).categorias.map(category => category.seleccionada))
        .toEqual(DISTRIBUCION_SIMULACRO_INTEGRAL.map(category => category.cantidad));
      expect(await pool.query(`SELECT pregunta_id FROM seleccion_preguntas_simulacro
        WHERE simulacro_id=$1 AND curso_id='literatura' AND pregunta_id='literatura-1'`, [idSimulacro]))
        .toMatchObject({ rows: [{ pregunta_id: 'literatura-1' }] });
      expect(await pool.query(`SELECT count(*)::integer AS total,count(DISTINCT pregunta_id)::integer AS unicas
        FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1`, [idSimulacro])).toMatchObject({ rows: [{ total: 95, unicas: 95 }] });
      expect(await pool.query('SELECT count(*)::integer AS total FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1',
        [idSimulacro])).toMatchObject({ rows: [{ total: 5 }] });

      const endpointRevision = `${base}/borrador/revision?sedeId=1`;
      const endpointEstado = `${base}/seleccion-automatica/${solicitudId}?sedeId=1`;
      await request(app).get(endpointEstado).set('Authorization', `Bearer ${tokenAS}`).expect(200)
        .then(response => expect(response.body).toMatchObject({ estado: 'COMPLETADA', modo: 'IA' }));
      await request(app).get(endpointEstado).set('Authorization', `Bearer ${tokenAG}`).expect(200);
      await request(app).get(endpointEstado).set('Authorization', `Bearer ${tokenASOtraSede}`).expect(403);
      await request(app).get(endpointRevision).set('Authorization', `Bearer ${tokenASOtraSede}`).expect(403);
      await request(app).get(endpointRevision).set('Authorization', `Bearer ${tokenAG}`).expect(200);
      await request(app).get(endpointRevision).set('Authorization', `Bearer ${tokenAS}`).expect(200)
        .then(response => expect(response.body.preguntas).toHaveLength(100));
      await request(app).put(`${base}/borrador/preguntas/${preguntaPromovida}`)
        .set('Authorization', `Bearer ${tokenAG}`).send({ enunciado: 'AG no modifica', alternativas: {}, correcta: 'A' }).expect(403);
      const inicio = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const fin = new Date(Date.now() + 27 * 60 * 60 * 1000).toISOString();
      const programacionPath = `/api/banco-preguntas/simulacros/${idSimulacro}/programacion`;
      await request(app).put(programacionPath)
        .set('Authorization', `Bearer ${tokenAG}`).send({ inicio, fin }).expect(403);
      await request(app).put(programacionPath)
        .set('Authorization', `Bearer ${tokenASOtraSede}`).send({ inicio, fin }).expect(409);
      await request(app).put(programacionPath)
        .set('Authorization', `Bearer ${tokenAS}`).send({ inicio, fin }).expect(200);
      await request(app).post(`${base}/publicar`).set('Authorization', `Bearer ${tokenASOtraSede}`).expect(403);
      await request(app).post(`${base}/publicar`).set('Authorization', `Bearer ${tokenAS}`).expect(200);
      const congelado = (await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', [idSimulacro])).rows[0].preguntas;
      expect(congelado).toHaveLength(100);
      expect(congelado.slice(0, 95).every((question: { cursoId: string }) => question.cursoId !== 'actualidad')).toBe(true);
      expect(congelado.slice(95).every((question: { cursoId: string }) => question.cursoId === 'actualidad')).toBe(true);
      await request(app).post(`${base}/publicar`).set('Authorization', `Bearer ${tokenAS}`).expect(409);
      await request(app).put(`${base}/cursos/lenguaje/seleccion`).set('Authorization', `Bearer ${tokenAS}`)
        .send({ preguntaIds: ['lenguaje-1'] }).expect(409);
      expect((await pool.query('SELECT preguntas FROM versiones_simulacro WHERE id=$1', [idSimulacro])).rows[0].preguntas)
        .toEqual(congelado);

      const duplicadoConfirmado = new Promise<void>((resolve, reject) => canal.sendToQueue(COLA_SELECCION_SIMULACRO,
        Buffer.from(JSON.stringify({ solicitudId: alta.body.solicitudId })),
        { persistent: true, contentType: 'application/json' }, error => error ? reject(error) : resolve()));
      await duplicadoConfirmado;
      const limiteDuplicado = Date.now() + 5000;
      while (recibidos.length < 3 && Date.now() < limiteDuplicado) await new Promise(resolve => setTimeout(resolve, 25));
      expect(recibidos).toHaveLength(3);
      await finalizacionesConsumo[2];
      expect(invocacionesProceso).toBe(3);
      expect(llamadasIA).toBe(18);
      expect(await pool.query(`SELECT count(*)::integer AS total,count(DISTINCT pregunta_id)::integer AS unicas
        FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1`, [idSimulacro])).toMatchObject({ rows: [{ total: 95, unicas: 95 }] });
    } finally {
      await canal.cancel(consumo.consumerTag).catch(() => {});
      await canal.close().catch(() => {});
      await rabbit.close().catch(() => {});
    }
  }, 45_000);

  it('Banco 54 recupera el outbox tras la caída y reconexión controlada de RabbitMQ aislado', async () => {
    const container = process.env.BANCO54_TEST_RABBITMQ_CONTAINER ?? '';
    if (!/^evalua-banco54-recovery-[a-f0-9]{8}$/.test(container)) {
      throw new Error('La prueba requiere el contenedor temporal Banco 54 identificado por nombre aleatorio.');
    }
    const etiqueta = execFileSync('docker', ['inspect', '--format', '{{ index .Config.Labels "evalua-net.scope" }}', container], { encoding: 'utf8' }).trim();
    if (etiqueta !== 'banco54-recovery') throw new Error('El contenedor RabbitMQ no tiene la etiqueta exclusiva banco54-recovery.');
    const { pool, entregas, seleccion } = fixture;
    const id = 'integral-banco54-reconexion';
    await entregas.guardarSeleccionCurso({ simulacroId: id, sedeId: '1', cursoId: 'literatura', cantidad: 6,
      publicado: false, seleccion: [] }, ['literatura-1']);
    const solicitud = await seleccion.solicitar(id, '1', 'banco54-reconexion-1', 'IA');
    expect(await seleccion.estado(id, '1', solicitud.solicitudId)).toMatchObject({ estado: 'PENDIENTE' });
    expect(await pool.query('SELECT publicado FROM envios_seleccion_simulacro WHERE solicitud_id=$1', [solicitud.solicitudId]))
      .toMatchObject({ rows: [{ publicado: false }] });

    const child = fork(path.resolve(process.cwd(), 'scripts/banco54-worker-reconexion.cjs'), [], {
      execArgv: ['-r', 'ts-node/register'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...process.env, BANCO54_SCHEMA: fixture.schema,
        RABBITMQ_HOST: '127.0.0.1', RABBITMQ_PORT: rabbitPort, RABBITMQ_USER: 'banco54_test',
        RABBITMQ_PASSWORD: 'solo-prueba-banco54', RABBITMQ_VHOST: '/', RABBITMQ_TLS: 'false' },
    });
    const eventos: Array<{ tipo: string; categoria?: string }> = [];
    child.on('message', evento => { if (evento && typeof evento === 'object' && 'tipo' in evento) eventos.push(evento as { tipo: string; categoria?: string }); });
    const esperarEvento = async (tipo: string, limiteMs = 15_000) => {
      const fin = Date.now() + limiteMs;
      while (Date.now() < fin) {
        const encontrado = eventos.find(evento => evento.tipo === tipo);
        if (encontrado) return encontrado;
        if (child.exitCode !== null) throw new Error(`El worker hijo terminó inesperadamente (${child.exitCode}).`);
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error(`Tiempo agotado esperando ${tipo}; eventos recibidos: ${eventos.map(x => x.tipo).join(',')}`);
    };
    const docker = (accion: 'stop' | 'start') => execFileSync('docker', [accion, container], { encoding: 'utf8', timeout: 20_000 }).trim();
    try {
      await esperarEvento('publicador-listo');
      docker('stop');
      child.send({ tipo: 'continuar-publicacion' });
      await esperarEvento('publicacion-interrumpida');
      expect(await seleccion.estado(id, '1', solicitud.solicitudId)).toMatchObject({ estado: 'PENDIENTE' });
      expect(await pool.query('SELECT publicado,intentos FROM envios_seleccion_simulacro WHERE solicitud_id=$1', [solicitud.solicitudId]))
        .toMatchObject({ rows: [{ publicado: false, intentos: 0 }] });
      const conteoDuranteCaida = await pool.query(`SELECT count(*)::integer AS total FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1`, [id]);
      expect(conteoDuranteCaida.rows[0].total).toBe(1);

      docker('start');
      const fin = Date.now() + 55_000;
      let estado: any;
      while (Date.now() < fin) {
        estado = await seleccion.estado(id, '1', solicitud.solicitudId);
        if (estado.estado === 'COMPLETADA' || estado.estado === 'ERROR') break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      expect(estado.estado).toBe('COMPLETADA');
      expect(eventos.some(evento => evento.tipo === 'publicacion-interrumpida')).toBe(true);
      expect(eventos.filter(evento => evento.tipo === 'llamada-ia-simulada')).toHaveLength(18);
      expect(estado.cursos.every((curso: { estado: string }) => curso.estado === 'COMPLETADA')).toBe(true);
      expect(estado.actualidad).toMatchObject({ estado: 'COMPLETADA', cantidadSeleccionada: 5 });
      expect(await seleccion.diagnostico(id, '1')).toMatchObject({ seleccionadas: 100, publicable: true });
      expect(await pool.query(`SELECT count(*)::integer AS total,count(DISTINCT pregunta_id)::integer AS unicas
        FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1`, [id])).toMatchObject({ rows: [{ total: 95, unicas: 95 }] });
      expect(await pool.query(`SELECT pregunta_id FROM seleccion_preguntas_simulacro
        WHERE simulacro_id=$1 AND curso_id='literatura' AND pregunta_id='literatura-1'`, [id]))
        .toMatchObject({ rows: [{ pregunta_id: 'literatura-1' }] });
      expect(await pool.query('SELECT count(*)::integer AS total FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1', [id]))
        .toMatchObject({ rows: [{ total: 5 }] });
      expect(await pool.query('SELECT publicado,intentos FROM envios_seleccion_simulacro WHERE solicitud_id=$1', [solicitud.solicitudId]))
        .toMatchObject({ rows: [{ publicado: true, intentos: 1 }] });
    } finally {
      if (child.exitCode === null) { child.kill('SIGTERM'); await new Promise<void>(resolve => child.once('exit', () => resolve())); }
      // Si una aserción interrumpe la prueba durante la caída, restaura solo el broker temporal etiquetado.
      const estadoContenedor = execFileSync('docker', ['inspect', '--format', '{{.State.Running}}', container], { encoding: 'utf8' }).trim();
      if (estadoContenedor === 'false') docker('start');
    }
  }, 90_000);
});

describePostgres('RF62/CA-BP29 · gestión segura de borradores en PostgreSQL aislado', () => {
  let fixture: Fixture;
  beforeEach(async () => { fixture = await crearFixture(); });
  afterEach(async () => { if (fixture) await limpiarFixture(fixture); });

  it('actualiza nombre y duración de la sede propia y conserva ciclo, semana y preguntas', async () => {
    const lifecycle = new PostgresGestionBorradoresSimulacro(fixture.pool);
    await fixture.pool.query(`UPDATE configuraciones_simulacro SET preguntas='["pregunta-conservada"]'::jsonb,
      ciclo_id=$2::uuid,semana=3 WHERE id=$1`, ['integral-rf62-edicion', cicloId]);
    await expect(lifecycle.actualizar({ id: 'integral-rf62-edicion', sedeId: '1', actorId: '11',
      nombre: 'Borrador corregido', duracionMinutos: 90 })).resolves.toBe('actualizado');
    const { rows } = await fixture.pool.query(`SELECT nombre,duracion_minutos,preguntas,ciclo_id::text AS ciclo_id,semana
      FROM configuraciones_simulacro WHERE id='integral-rf62-edicion'`);
    expect(rows[0]).toMatchObject({ nombre: 'Borrador corregido', duracion_minutos: 90,
      preguntas: ['pregunta-conservada'], ciclo_id: cicloId, semana: 3 });
    await expect(lifecycle.actualizar({ id: 'integral-rf62-edicion', sedeId: '2', actorId: '12',
      nombre: 'No autorizado', duracionMinutos: 10 })).resolves.toBe('no-encontrado');
  });

  it('retira lógicamente un borrador sin intentos, preserva su fila y lo oculta de la lectura', async () => {
    const lifecycle = new PostgresGestionBorradoresSimulacro(fixture.pool);
    const seleccion = ['seleccion-local'];
    await fixture.pool.query('UPDATE configuraciones_simulacro SET preguntas=$2::jsonb WHERE id=$1',
      ['integral-rf62-retiro', JSON.stringify(seleccion)]);
    const repository = new PostgresPreguntaRepository(fixture.pool);
    await expect(repository.buscarSimulacro('integral-rf62-retiro')).resolves.toMatchObject({ preguntas: seleccion });
    await expect(lifecycle.retirar({ id: 'integral-rf62-retiro', sedeId: '1', actorId: '11' })).resolves.toBe('actualizado');
    await expect(repository.buscarSimulacro('integral-rf62-retiro')).resolves.toBeNull();
    const { rows } = await fixture.pool.query(`SELECT eliminado_en IS NOT NULL AS retirado,eliminado_por,preguntas
      FROM configuraciones_simulacro WHERE id='integral-rf62-retiro'`);
    expect(rows).toEqual([{ retirado: true, eliminado_por: 11, preguntas: seleccion }]);
    const opciones = await crearCatalogosBanco(fixture.pool).simulacrosOpciones({ pagina: 1, limite: 100, q: '' }, '1');
    expect(opciones.some(simulacro => simulacro.id === 'integral-rf62-retiro')).toBe(false);
  });

  it('bloquea la edición de snapshots publicados y borradores con intentos', async () => {
    const lifecycle = new PostgresGestionBorradoresSimulacro(fixture.pool);
    await fixture.pool.query(`INSERT INTO versiones_simulacro(id,nombre,duracion_minutos,sede_id,preguntas)
      VALUES('integral-rf62-publicado','Snapshot RF62 sintético',60,1,'[]'::jsonb)`);
    await fixture.pool.query(`INSERT INTO examenes_rendicion(id,postulante_id,simulacro_id,inicio,vence)
      VALUES('intento-rf62','postulante-sintetico','integral-rf62-intento',now(),now()+interval '1 hour')`);
    for (const id of ['integral-rf62-publicado', 'integral-rf62-intento']) {
      await expect(lifecycle.actualizar({ id, sedeId: '1', actorId: '11', nombre: 'No cambiar', duracionMinutos: 30 }))
        .resolves.toBe('conflicto');
      await expect(lifecycle.retirar({ id, sedeId: '1', actorId: '11' })).resolves.toBe('conflicto');
    }
    expect((await fixture.pool.query(`SELECT count(*)::integer AS total FROM configuraciones_simulacro
      WHERE id IN ('integral-rf62-publicado','integral-rf62-intento') AND eliminado_en IS NULL`)).rows[0].total).toBe(2);
  });
});

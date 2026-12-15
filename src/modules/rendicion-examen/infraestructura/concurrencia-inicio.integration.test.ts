import { randomUUID } from 'node:crypto';
import { Client, Pool } from 'pg';
import { IniciarExamenUseCase } from '../aplicacion/iniciar-examen.use-case';
import { ConsultarExamenUseCase } from '../aplicacion/consultar-examen.use-case';
import { FinalizarExamenUseCase } from '../aplicacion/finalizar-examen.use-case';
import { RespuestasTemporales } from '../aplicacion/respuestas-temporales.port';
import { crearTransaccionExamen } from './transaccion-examen';
import { PostgresCierreSimulacro } from './postgres-cierre-simulacro';
import { PostgresVersionSimulacro } from '../../banco-preguntas/infraestructura/postgres-version-simulacro';
import { crearConsultaProgramacionSimulacro } from '../../banco-preguntas/infraestructura/postgres-programacion-simulacro';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../../banco-preguntas/dominio/distribucion-simulacro-integral';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const destino = (() => { try { return new URL(url ?? ''); } catch { return null; } })();
const aislada = destino?.pathname === '/evalua_net_test' &&
  ['localhost', '127.0.0.1', '::1'].includes(destino.hostname) && destino.port === '5434';
const prueba = aislada ? it : it.skip;
const preguntas = DISTRIBUCION_SIMULACRO_INTEGRAL.flatMap(categoria =>
  Array.from({ length: categoria.cantidad }, (_, i) => ({
    id: categoria.codigo + '-' + i, cursoId: categoria.codigo, enunciado: 'Pregunta ' + categoria.codigo + ' ' + i,
    alternativas: { A: 'Uno', B: 'Dos', C: 'Tres', D: 'Cuatro', E: 'Cinco' }, correcta: 'B',
  })));

prueba('inicio concurrente, recuperación, permisos, snapshot y cierre coordinado en PostgreSQL aislado', async () => {
  jest.setTimeout(30_000);
  const esquema = 'inicio_concurrente_' + randomUUID().replace(/-/g, '');
  const admin = new Client({ connectionString: url });
  await admin.connect();
  let pool: Pool | undefined;
  try {
    await admin.query('CREATE SCHEMA ' + esquema);
    await admin.query('SET search_path TO ' + esquema);
    await admin.query(`
      CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY, sede_id int, inicio_programado timestamptz,
        fin_programado timestamptz, eliminado_en timestamptz);
      CREATE TABLE versiones_simulacro(id text PRIMARY KEY, nombre text, duracion_minutos int, sede_id int,
        inicio_programado timestamptz, fin_programado timestamptz, preguntas jsonb, es_demostracion boolean);
      CREATE TABLE transferencias_simulacro_demostracion(destino_simulacro_id text, estado text);
      CREATE TABLE padrones_simulacro_rendicion(simulacro_id text PRIMARY KEY, ciclo_id uuid,
        habilitado_en timestamptz DEFAULT now(), es_demostracion boolean DEFAULT false);
      CREATE TABLE habilitados_simulacro_rendicion(simulacro_id text, postulante_id text, sede_id text,
        carrera text, condicion text, ausente_en timestamptz, PRIMARY KEY(simulacro_id,postulante_id));
      CREATE TABLE cierres_simulacro_rendicion(simulacro_id text PRIMARY KEY, administrador_id text,
        solicitado_en timestamptz DEFAULT now(), cerrado_en timestamptz);
      CREATE TABLE examenes_rendicion(id text PRIMARY KEY, postulante_id text, simulacro_id text,
        inicio timestamptz, vence timestamptz, cierre timestamptz, respuestas jsonb,
        carrera_inicial text, sede_inicial text, condicion_inicial text, es_demostracion boolean DEFAULT false,
        UNIQUE(postulante_id,simulacro_id));
      CREATE TABLE envios_examen_finalizado(examen_id text PRIMARY KEY);
      INSERT INTO configuraciones_simulacro VALUES ('sim',1,now()-interval '1 hour',now()+interval '1 hour',NULL);
      INSERT INTO padrones_simulacro_rendicion(simulacro_id,ciclo_id)
        VALUES ('sim','00000000-0000-0000-0000-000000000001');
      INSERT INTO habilitados_simulacro_rendicion(simulacro_id,postulante_id,sede_id,carrera,condicion)
        VALUES ('sim','alumno','1','Sistemas','MATRICULADO'),('sim','otro','1','Sistemas','MATRICULADO'),
          ('sim','intruso','2','Otra','MATRICULADO');
    `);
    await admin.query(`INSERT INTO versiones_simulacro
      SELECT id,'Integral',1440,sede_id,inicio_programado,fin_programado,$1::jsonb,false
      FROM configuraciones_simulacro WHERE id='sim'`, [JSON.stringify(preguntas)]);
    pool = new Pool({ connectionString: url, options: '-c search_path=' + esquema, max: 12 });
    const transaccion = crearTransaccionExamen(pool, bd => id => new PostgresVersionSimulacro(bd).congelar(id),
      () => async id => id === 'intruso' ? { sedeId: '2', carrera: 'Otra', condicion: 'MATRICULADO' } :
        ['alumno', 'otro'].includes(id) ? { sedeId: '1', carrera: 'Sistemas', condicion: 'MATRICULADO' } : null,
      { requierePadron: () => async () => true, ciclos: () => ({
        bloquearAbierto: async () => undefined, habilitados: async () => [],
        sigueVinculado: async (_ciclo, id) => ['alumno', 'otro', 'intruso'].includes(id),
      }) }, { consultar: crearConsultaProgramacionSimulacro });
    const memoria = new Map<string, { numero: number; alternativa: 'B'; revision: number }[]>();
    const temporales: RespuestasTemporales = {
      inicializar: async id => { memoria.set(id, []); },
      listar: async id => memoria.get(id) ?? [],
      sellar: async (id, cierre) => ({ cierre, respuestas: memoria.get(id) ?? [] }),
      limpiar: async () => undefined,
      registrar: async () => { throw new Error('No utilizado'); },
    };
    let inicializaciones = 0;
    const ahora = new Date();
    const reloj = () => ahora;
    const iniciar = new IniciarExamenUseCase(transaccion, reloj, randomUUID, async id => {
      inicializaciones++;
      await temporales.inicializar(id);
    });
    const consultar = new ConsultarExamenUseCase(transaccion, temporales, reloj);
    const finalizar = new FinalizarExamenUseCase(transaccion, temporales, reloj);
    const intentos = await Promise.all(Array.from({ length: 8 }, () => iniciar.ejecutar('alumno', 'sim')));
    const id = intentos[0].examen.id;
    expect(new Set(intentos.map(i => i.examen.id)).size).toBe(1);
    expect(inicializaciones).toBe(1);
    // Equivalencia en estado estable de la proyección visible ya obtenida y la consulta posterior.
    const { examen, simulacro } = intentos[0];
    const proyectado = { id: examen.id, simulacroId: examen.simulacroId, inicio: examen.inicio,
      vence: examen.vence, cierre: examen.cierre, estado: examen.estado,
      tiempoRestanteMs: examen.tiempoRestante(reloj()), preguntas: simulacro.preguntas,
      respuestas: await temporales.listar(examen.id) };
    expect(await consultar.ejecutar(id, 'alumno')).toEqual(proyectado);
    await expect(iniciar.ejecutar('intruso', 'sim')).rejects.toThrow('no pertenece a la sede');
    await expect(iniciar.ejecutar('sin-matricula', 'sim')).rejects.toThrow('no puede iniciar');
    await expect(consultar.ejecutar(id, 'otro')).rejects.toThrow();
    memoria.set(id, [{ numero: 1, alternativa: 'B', revision: 1 }]);
    const recuperado = await consultar.ejecutar(id, 'alumno');
    expect(recuperado.preguntas).toHaveLength(100);
    expect(recuperado.preguntas.map(p => p.cursoId)).toEqual(preguntas.map(p => p.cursoId));
    expect(recuperado.preguntas.every(p => !('correcta' in p))).toBe(true);
    expect(recuperado.respuestas).toEqual(memoria.get(id));
    await pool.query("UPDATE configuraciones_simulacro SET sede_id=2 WHERE id='sim'");
    expect((await consultar.ejecutar(id, 'alumno')).preguntas).toEqual(recuperado.preguntas);
    await pool.query("UPDATE configuraciones_simulacro SET sede_id=1 WHERE id='sim'");
    const cierres = await Promise.all([finalizar.ejecutar(id, 'alumno'), finalizar.ejecutar(id, 'alumno')]);
    expect(cierres[0]).toEqual(cierres[1]);
    const filas = await pool.query('SELECT count(*)::int AS n FROM envios_examen_finalizado');
    expect(filas.rows[0].n).toBe(1);
    await expect(iniciar.ejecutar('alumno', 'sim')).rejects.toThrow();
    // El cierre exclusivo impide que un inicio simultáneo admita otro intento.
    const tx = await pool.connect();
    try {
      await tx.query('BEGIN');
      await new PostgresCierreSimulacro(tx).solicitar('sim', 'admin');
      const inicio = iniciar.ejecutar('otro', 'sim');
      const rechazo = expect(inicio).rejects.toThrow('no admite nuevos intentos');
      let bloqueado = false;
      for (let i = 0; i < 100 && !bloqueado; i++) {
        const { rows } = await pool.query(`SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
            AND wait_event_type='Lock' AND wait_event='advisory'
            AND query LIKE 'SELECT pg_advisory_xact_lock_shared%') AS bloqueado`);
        bloqueado = rows[0].bloqueado;
        if (!bloqueado) await new Promise(resolve => setTimeout(resolve, 20));
      }
      expect(bloqueado).toBe(true);
      await tx.query('COMMIT');
      await rechazo;
    } finally {
      await tx.query('ROLLBACK');
      tx.release();
    }
    expect((await pool.query('SELECT count(*)::int AS n FROM examenes_rendicion')).rows[0].n).toBe(1);
  } finally {
    await pool?.end();
    await admin.query('DROP SCHEMA IF EXISTS ' + esquema + ' CASCADE');
    await admin.end();
  }
}, 30_000);

import { createHash, randomUUID } from 'node:crypto';
import { Pool, PoolClient } from 'pg';
import { validarDistribucionCompletaSimulacro } from '../modules/banco-preguntas/dominio/distribucion-simulacro-integral';

function idOrigenConfigurado(nombre: string): string {
  const id = process.env[nombre]?.trim();
  if (!id) throw new Error(`Falta ${nombre}`);
  return id;
}

function usuarioDestinoConfigurado(): string {
  const id = process.env.TRANSFERENCIA_DEMO_DESTINO_USUARIO_ID?.trim();
  if (!id) throw new Error('Falta TRANSFERENCIA_DEMO_DESTINO_USUARIO_ID para identificar la cuenta autorizada.');
  return id;
}

interface DatosTransferencia {
  simulacro: {
    id: string; nombre: string; duracion_minutos: number; preguntas: unknown; requiere_padron: boolean;
    inicio_programado: Date; fin_programado: Date; ciclo_id: string; semana: number; sede_id: number;
    ciclo_nombre: string; ciclo_inicia: Date; ciclo_termina: Date;
  };
  snapshot: { id: string; duracion_minutos: number; preguntas: unknown; nombre: string; sede_id: number;
    inicio_programado: Date; fin_programado: Date };
  intento: { id: string; postulante_id: string; simulacro_id: string; inicio: Date; vence: Date; cierre: Date;
    respuestas: unknown; carrera_inicial: string; sede_inicial: string; condicion_inicial: string };
  resultado: { puntaje_centesimos: number; correctas: number; incorrectas: number; omitidas: number;
    por_curso: unknown; detalle: unknown };
  cicloId: string;
  simulacroId: string;
  examenId: string;
  usuarioId: string;
  huella: string;
}

export interface ResultadoTransferenciaDemo {
  simulacroId: string;
  examenId: string;
  postulanteId: string;
  huella: string;
  repetida: boolean;
}

function textoJson(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function comprobarSnapshot(value: unknown): asserts value is Record<string, unknown>[] {
  const preguntas = typeof value === 'string' ? JSON.parse(value) as unknown : value;
  if (!Array.isArray(preguntas) || preguntas.length !== 100) throw new Error('Snapshot DEMO inválido: se requieren 100 preguntas.');
  const ids = new Set<string>();
  for (const pregunta of preguntas) {
    if (!pregunta || typeof pregunta !== 'object') throw new Error('Snapshot DEMO inválido.');
    const item = pregunta as Record<string, unknown>;
    if (typeof item.id !== 'string' || ids.has(item.id) || typeof item.categoriaId !== 'string' ||
        typeof item.correcta !== 'string' || !/^[A-E]$/.test(item.correcta) ||
        !item.alternativas || typeof item.alternativas !== 'object' ||
        Object.keys(item.alternativas as object).sort().join(',') !== 'A,B,C,D,E') {
      throw new Error('Snapshot DEMO inválido: IDs, alternativas o claves no conformes.');
    }
    ids.add(item.id);
  }
  validarDistribucionCompletaSimulacro(preguntas.map(p => ({ categoriaId: String(p.categoriaId), preguntaId: String(p.id) })));
}

async function leerOrigen(origen: Pool, destino: Pool, ids: { simulacroId: string; examenId: string }, usuarioDestinoId: string): Promise<DatosTransferencia> {
  const sim = await origen.query<DatosTransferencia['simulacro'] & { ciclo_nombre: string; ciclo_inicia: Date; ciclo_termina: Date }>(
    `SELECT s.id,s.nombre,s.duracion_minutos,s.preguntas,s.requiere_padron,s.inicio_programado,s.fin_programado,
            s.ciclo_id,s.semana,s.sede_id,c.nombre AS ciclo_nombre,c.inicia_el AS ciclo_inicia,c.termina_el AS ciclo_termina
       FROM configuraciones_simulacro s JOIN ciclos_academicos c ON c.id=s.ciclo_id WHERE s.id=$1`, [ids.simulacroId],
  );
  if (!sim.rows[0]) throw new Error('No se encontró el simulacro de origen.');
  const snapshot = await origen.query<DatosTransferencia['snapshot']>(
    'SELECT id,duracion_minutos,preguntas,nombre,sede_id,inicio_programado,fin_programado FROM versiones_simulacro WHERE id=$1', [ids.simulacroId],
  );
  if (!snapshot.rows[0]) throw new Error('El simulacro de origen no tiene snapshot publicado.');
  comprobarSnapshot(snapshot.rows[0].preguntas);
  const intento = await origen.query<DatosTransferencia['intento']>(
    `SELECT id,postulante_id,simulacro_id,inicio,vence,cierre,respuestas,carrera_inicial,sede_inicial,condicion_inicial
       FROM examenes_rendicion WHERE id=$1 AND simulacro_id=$2`, [ids.examenId, ids.simulacroId],
  );
  if (!intento.rows[0]?.cierre || intento.rows[0].respuestas == null) throw new Error('El intento de origen no está finalizado.');
  const nota = await origen.query<DatosTransferencia['resultado']>(
    'SELECT puntaje_centesimos,correctas,incorrectas,omitidas,por_curso,detalle FROM resultados_examen WHERE examen_id=$1 AND simulacro_id=$2',
    [ids.examenId, ids.simulacroId],
  );
  const resultado = nota.rows[0];
  if (!resultado || resultado.puntaje_centesimos !== 22000 || resultado.correctas !== 22 ||
      resultado.incorrectas !== 78 || resultado.omitidas !== 0) {
    throw new Error('El intento fuente no coincide con el resultado DEMO autorizado de 220 puntos.');
  }
  const usuario = await destino.query<{ id: string; sede_id: number; carrera: string; activo: boolean; rol: string; condicion: string }>(
    `SELECT id::text AS id,sede_id,carrera,activo,rol,condicion FROM usuarios WHERE id::text=$1`, [usuarioDestinoId],
  );
  const persona = usuario.rows[0];
  if (!persona || !persona.activo || persona.rol !== 'POSTULANTE' || persona.sede_id !== 3 ||
      persona.carrera !== 'INGENIERÍA DE SISTEMAS' || persona.condicion !== 'MATRICULADO') {
    throw new Error('La cuenta destino no cumple los requisitos de participación DEMO en Central.');
  }
  const source = sim.rows[0];
  const frozen = snapshot.rows[0];
  const attempt = intento.rows[0];
  const fingerprint = createHash('sha256').update(textoJson({ simulacro: source, snapshot: frozen,
    examen: attempt, resultado })).digest('hex');
  return { simulacro: source, snapshot: frozen, intento: attempt, resultado, cicloId: randomUUID(),
    simulacroId: randomUUID(), examenId: randomUUID(), usuarioId: persona.id, huella: fingerprint };
}

export async function transferirDemo01Aislado(origen: Pool, destino: Pool): Promise<ResultadoTransferenciaDemo> {
  const { rows: origenDB } = await origen.query<{ nombre: string }>('SELECT current_database() AS nombre');
  const { rows: destinoDB } = await destino.query<{ nombre: string }>('SELECT current_database() AS nombre');
  if (!/^evalua_transfer_demo_test_/.test(origenDB[0]?.nombre ?? '') ||
      !/^evalua_transfer_main_test_/.test(destinoDB[0]?.nombre ?? '')) {
    throw new Error('La transferencia de prueba solo acepta las dos bases restauradas y aisladas evalua_transfer_*_test.');
  }
  return ejecutarTransferencia(origen, destino, usuarioDestinoConfigurado());
}

export async function transferirDemo01OperativaAutorizada(
  origen: Pool,
  destino: Pool,
  confirmacion: string | undefined,
): Promise<ResultadoTransferenciaDemo> {
  const { rows: origenDB } = await origen.query<{ nombre: string }>('SELECT current_database() AS nombre');
  const { rows: destinoDB } = await destino.query<{ nombre: string }>('SELECT current_database() AS nombre');
  if (origenDB[0]?.nombre !== 'evalua_net_banco54_demo_20261212' ||
      !destinoOperativoAutorizado(destinoDB[0]?.nombre ?? '', confirmacion)) {
    throw new Error('La transferencia operativa requiere la fuente DEMO exacta, destino evalua_net y confirmación explícita.');
  }
  return ejecutarTransferencia(origen, destino, usuarioDestinoConfigurado());
}

async function ejecutarTransferencia(origen: Pool, destino: Pool, usuarioDestinoId: string): Promise<ResultadoTransferenciaDemo> {
  const SIMULACRO_ORIGEN = idOrigenConfigurado('TRANSFERENCIA_DEMO_SIMULACRO_ORIGEN');
  const INTENTO_ORIGEN = idOrigenConfigurado('TRANSFERENCIA_DEMO_INTENTO_ORIGEN');
  const datos = await leerOrigen(origen, destino, { simulacroId: SIMULACRO_ORIGEN, examenId: INTENTO_ORIGEN }, usuarioDestinoId);
  const client: PoolClient = await destino.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 43))', [`${SIMULACRO_ORIGEN}:${INTENTO_ORIGEN}`]);
    const previo = await client.query<{
      destino_simulacro_id: string; destino_examen_id: string; destino_postulante_id: string;
      sha256_contenido: string; estado: 'ACTIVA' | 'OCULTA';
    }>(`SELECT destino_simulacro_id,destino_examen_id,destino_postulante_id,sha256_contenido,estado
          FROM transferencias_simulacro_demostracion WHERE origen_simulacro_id=$1 AND origen_examen_id=$2 FOR UPDATE`,
    [SIMULACRO_ORIGEN, INTENTO_ORIGEN]);
    if (previo.rows[0]) {
      const row = previo.rows[0];
      if (row.sha256_contenido !== datos.huella || row.destino_postulante_id !== datos.usuarioId || row.estado !== 'ACTIVA') {
        throw new Error('Conflicto: la transferencia previa difiere, cambió de destino o fue ocultada.');
      }
      await client.query('COMMIT');
      return { simulacroId: row.destino_simulacro_id, examenId: row.destino_examen_id,
        postulanteId: row.destino_postulante_id, huella: row.sha256_contenido, repetida: true };
    }
    const { simulacro: s, snapshot: v, intento: e, resultado: r } = datos;
    const ciclo = await client.query<{ id: string }>(
      `INSERT INTO ciclos_academicos (id,nombre,inicia_el,termina_el,es_demostracion)
       VALUES ($1,$2,$3,$4,true) RETURNING id`,
      [datos.cicloId, `DEMOSTRACIÓN · ${s.ciclo_nombre}`, s.ciclo_inicia, s.ciclo_termina],
    );
    await client.query(
      `INSERT INTO configuraciones_simulacro
       (id,duracion_minutos,preguntas,requiere_padron,nombre,sede_id,inicio_programado,fin_programado,ciclo_id,semana,es_demostracion)
       VALUES ($1,$2,$3,true,$4,3,$5,$6,$7,$8,true)`,
      [datos.simulacroId, s.duracion_minutos, textoJson(v.preguntas), `DEMOSTRACIÓN · ${s.nombre}`,
        s.inicio_programado, s.fin_programado, ciclo.rows[0].id, s.semana],
    );
    await client.query(
      `INSERT INTO versiones_simulacro (id,duracion_minutos,preguntas,nombre,sede_id,inicio_programado,fin_programado)
       VALUES ($1,$2,$3,$4,3,$5,$6)`,
      [datos.simulacroId, v.duracion_minutos, textoJson(v.preguntas), `DEMOSTRACIÓN · ${v.nombre}`,
        v.inicio_programado, v.fin_programado],
    );
    await client.query(
      `INSERT INTO padrones_simulacro_rendicion(simulacro_id,ciclo_id,administrador_id,es_demostracion)
       VALUES ($1,$2,'TRANSFERENCIA-DEMO-01',true)`, [datos.simulacroId, ciclo.rows[0].id],
    );
    await client.query(
      `INSERT INTO habilitados_simulacro_rendicion(simulacro_id,postulante_id,sede_id,carrera,condicion)
       VALUES ($1,$2,'3',$3,'MATRICULADO')`, [datos.simulacroId, datos.usuarioId, 'INGENIERÍA DE SISTEMAS'],
    );
    await client.query(
      `INSERT INTO examenes_rendicion
       (id,postulante_id,simulacro_id,inicio,vence,cierre,respuestas,carrera_inicial,sede_inicial,condicion_inicial,es_demostracion)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'3','MATRICULADO',true)`,
      [datos.examenId, datos.usuarioId, datos.simulacroId, e.inicio, e.vence, e.cierre,
        textoJson(e.respuestas), 'INGENIERÍA DE SISTEMAS'],
    );
    await client.query(
      `INSERT INTO resultados_examen
       (examen_id,postulante_id,simulacro_id,sede_id,puntaje_centesimos,correctas,incorrectas,omitidas,por_curso,detalle,es_demostracion)
       VALUES ($1,$2,$3,'3',$4,$5,$6,$7,$8,$9,true)`,
      [datos.examenId, datos.usuarioId, datos.simulacroId, r.puntaje_centesimos, r.correctas, r.incorrectas,
        r.omitidas, textoJson(r.por_curso), textoJson(r.detalle)],
    );
    await client.query(
      `INSERT INTO transferencias_simulacro_demostracion
       (id,origen_simulacro_id,origen_examen_id,destino_simulacro_id,destino_examen_id,destino_postulante_id,
        sha256_contenido,actor_transferencia)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'TRANSFERENCIA-DEMO-01')`,
      [randomUUID(), SIMULACRO_ORIGEN, INTENTO_ORIGEN, datos.simulacroId, datos.examenId, datos.usuarioId, datos.huella],
    );
    await client.query('COMMIT');
    return { simulacroId: datos.simulacroId, examenId: datos.examenId, postulanteId: datos.usuarioId,
      huella: datos.huella, repetida: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function ocultarTransferenciaDemo(origenSimulacroId: string, origenExamenId: string, destino: Pool): Promise<boolean> {
  const { rows } = await destino.query(
    `UPDATE transferencias_simulacro_demostracion SET estado='OCULTA',ocultado_en=clock_timestamp()
      WHERE origen_simulacro_id=$1 AND origen_examen_id=$2 AND estado='ACTIVA' RETURNING id`,
    [origenSimulacroId, origenExamenId],
  );
  return rows.length === 1;
}

// El CLI real se habilitará únicamente tras la aprobación posterior de la base habitual.
export function destinoOperativoAutorizado(nombreBase: string, confirmacion: string | undefined): boolean {
  return nombreBase === 'evalua_net' && confirmacion === 'CONFIRMO-TRANSFERENCIA-DEMO-01';
}

export const CONFIGURACION_TRANSFERENCIA_DEMO = {
  get SIMULACRO_ORIGEN() {
    return idOrigenConfigurado('TRANSFERENCIA_DEMO_SIMULACRO_ORIGEN');
  },
  get INTENTO_ORIGEN() {
    return idOrigenConfigurado('TRANSFERENCIA_DEMO_INTENTO_ORIGEN');
  }
} as const;

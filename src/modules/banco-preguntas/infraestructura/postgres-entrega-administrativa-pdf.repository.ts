import type { Pool } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaAdministrativaPdf, type EntregaAdministrativaPdfRepository } from '../dominio/entrega-administrativa-pdf';
import { transaccionBanco } from './transaccion-banco';
import { validarContenidoPregunta, type ContenidoPregunta } from '../dominio/pregunta';
import { sanitizarVisuales } from './sanitizar-imagen';
import type { PropuestaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';

interface Fila { id: string; sedeId: string; simulacroId: string; administradorId: string; archivo: string; sha256: string; claveIdempotencia: string; estado: 'RECIBIDA'|'EN_PROCESO'|'PENDIENTE_EXTRACCION'|'PENDIENTE_REVISION'|'ERROR' }
export class PostgresEntregaAdministrativaPdfRepository implements EntregaAdministrativaPdfRepository {
  constructor(private readonly bd: Pick<Pool,'query'|'connect'>) {}

  async registrar(entrega: EntregaAdministrativaPdf) {
    const d = entrega.datos;
    return transaccionBanco(this.bd as Pool, async tx => {
      const config = await tx.query<{ sedeId: string; publicado: boolean }>(
        `SELECT c.sede_id::text AS "sedeId", EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=c.id) AS publicado
           FROM configuraciones_simulacro c WHERE c.id=$1 AND c.eliminado_en IS NULL FOR UPDATE`, [d.simulacroId]);
      if (!config.rows[0]) throw new ErrorBancoPreguntas('no-encontrado','Simulacro no encontrado.');
      if (config.rows[0].sedeId !== d.sedeId) throw new ErrorBancoPreguntas('acceso','El simulacro no pertenece a la sede autorizada.');
      if (config.rows[0].publicado) throw new ErrorBancoPreguntas('conflicto','El simulacro publicado no admite nuevas entregas.');
      const r = await tx.query<Fila>(`INSERT INTO entregas_administrativas_pdf
        (id,sede_id,simulacro_id,administrador_id,archivo,sha256,clave_idempotencia)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (sede_id,clave_idempotencia) DO NOTHING
        RETURNING id,sede_id::text AS "sedeId",simulacro_id AS "simulacroId",administrador_id::text AS "administradorId",archivo,sha256,clave_idempotencia AS "claveIdempotencia",estado`,
        [d.id,Number(d.sedeId),d.simulacroId,Number(d.administradorId),d.archivo,d.sha256,d.claveIdempotencia]);
      if (r.rows[0]) {
        await tx.query('INSERT INTO envios_entregas_administrativas_pdf (entrega_id) VALUES ($1)', [d.id]);
        return { entrega: new EntregaAdministrativaPdf(r.rows[0]), duplicada:false };
      }
      const existente = await tx.query<Fila>(`SELECT id,sede_id::text AS "sedeId",simulacro_id AS "simulacroId",administrador_id::text AS "administradorId",archivo,sha256,clave_idempotencia AS "claveIdempotencia",estado
        FROM entregas_administrativas_pdf WHERE sede_id=$1 AND clave_idempotencia=$2 FOR UPDATE`,[Number(d.sedeId),d.claveIdempotencia]);
      const fila=existente.rows[0];
      if (!fila || fila.sha256!==d.sha256 || fila.simulacroId!==d.simulacroId || fila.administradorId!==d.administradorId)
        throw new ErrorBancoPreguntas('conflicto','La clave de idempotencia ya se utilizó con otro documento.');
      return { entrega:new EntregaAdministrativaPdf(fila),duplicada:true };
    });
  }

  async buscar(id:string,sedeIds:string[]|null) {
    const {rows}=await this.bd.query<Fila>(`SELECT id,sede_id::text AS "sedeId",simulacro_id AS "simulacroId",administrador_id::text AS "administradorId",archivo,sha256,clave_idempotencia AS "claveIdempotencia",estado
      FROM entregas_administrativas_pdf WHERE id=$1 AND ($2::integer[] IS NULL OR sede_id=ANY($2::integer[]))`,[id,sedeIds?.map(Number)??null]);
    return rows[0]?new EntregaAdministrativaPdf(rows[0]):null;
  }

  async iniciarProceso(id: string) {
    return transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ archivo: string; sha256: string; sedeId: string; estado: string }>(
        `SELECT archivo, sha256, sede_id::text AS "sedeId", estado
           FROM entregas_administrativas_pdf WHERE id = $1 FOR UPDATE`, [id],
      );
      const fila = rows[0];
      if (!fila || (fila.estado !== 'RECIBIDA' && fila.estado !== 'EN_PROCESO')) return null;
      await tx.query(`UPDATE entregas_administrativas_pdf SET estado = 'EN_PROCESO', motivo_error = NULL,
        actualizada_en = CURRENT_TIMESTAMP WHERE id = $1`, [id]);
      await tx.query(`UPDATE importaciones_examen_integral_pdf SET estado='EN_PROCESO' WHERE entrega_id=$1`,[id]);
      await tx.query(`UPDATE historial_reprocesamientos_importacion_examen SET estado='EN_PROCESO'
        WHERE importacion_id=(SELECT id FROM importaciones_examen_integral_pdf WHERE entrega_id=$1)
          AND estado='EN_COLA'`,[id]);
      return { archivo: fila.archivo, sha256: fila.sha256, sedeId: fila.sedeId };
    });
  }

  async marcarPendienteExtraccion(id: string): Promise<void> {
    const { rowCount } = await this.bd.query(`UPDATE entregas_administrativas_pdf
      SET estado = 'PENDIENTE_EXTRACCION', motivo_error = NULL, actualizada_en = CURRENT_TIMESTAMP
      WHERE id = $1 AND estado = 'EN_PROCESO'`, [id]);
    if (!rowCount) throw new ErrorBancoPreguntas('conflicto', 'La entrega cambió de estado durante el procesamiento.');
  }

  async registrarFalloProcesamiento(id: string): Promise<void> {
    await this.bd.query(`UPDATE entregas_administrativas_pdf
      SET estado = 'ERROR', motivo_error = 'No se pudo recuperar o verificar el documento.', actualizada_en = CURRENT_TIMESTAMP
      WHERE id = $1 AND estado IN ('RECIBIDA','EN_PROCESO')`, [id]);
    await this.bd.query(`UPDATE importaciones_examen_integral_pdf SET estado='ERROR' WHERE entrega_id=$1 AND estado='EN_PROCESO'`,[id]);
    await this.bd.query(`UPDATE historial_reprocesamientos_importacion_examen SET estado='ERROR',terminada_en=clock_timestamp()
      WHERE (importacion_id,generacion)=(SELECT h.importacion_id,h.generacion
        FROM historial_reprocesamientos_importacion_examen h JOIN importaciones_examen_integral_pdf i ON i.id=h.importacion_id
        WHERE i.entrega_id=$1 AND h.estado IN ('EN_COLA','EN_PROCESO') ORDER BY h.generacion DESC LIMIT 1)`,[id]);
  }

  async guardarPropuestasExtraccion(id: string, propuestas: { id: string; numero: number; paginaInicio?: number; numeroDocumento?: number;
    claveDetectada?: 'A'|'B'|'C'|'D'|'E'|null; contenido: Record<string, unknown> }[]): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ estado: string }>(
        'SELECT estado FROM entregas_administrativas_pdf WHERE id=$1 FOR UPDATE', [id]);
      if (rows[0]?.estado !== 'EN_PROCESO') throw new ErrorBancoPreguntas('conflicto', 'La entrega cambió de estado durante la extracción.');
      if (!propuestas.length) {
        await tx.query(`UPDATE entregas_administrativas_pdf SET estado='ERROR',
          motivo_error='No se detectaron preguntas numeradas; conserva el original para revisión manual.', actualizada_en=CURRENT_TIMESTAMP WHERE id=$1`, [id]);
        await tx.query(`UPDATE importaciones_examen_integral_pdf SET estado='ERROR' WHERE entrega_id=$1`,[id]);
        await tx.query(`UPDATE historial_reprocesamientos_importacion_examen SET estado='ERROR',terminada_en=clock_timestamp()
          WHERE (importacion_id,generacion)=(SELECT h.importacion_id,h.generacion
            FROM historial_reprocesamientos_importacion_examen h JOIN importaciones_examen_integral_pdf i ON i.id=h.importacion_id
            WHERE i.entrega_id=$1 AND h.estado IN ('EN_COLA','EN_PROCESO') ORDER BY h.generacion DESC LIMIT 1)`,[id]);
        return;
      }
      for (const propuesta of propuestas) {
        await tx.query(`INSERT INTO propuestas_entregas_administrativas_pdf
          (id, entrega_id, numero, pagina_inicio, contenido, estado, clave_detectada)
          VALUES ($1,$2,$3,$4,$5,'PENDIENTE_VALIDACION',$6)`,
          [propuesta.id, id, propuesta.numero, propuesta.paginaInicio ?? null, JSON.stringify({
            ...propuesta.contenido,
            ...(propuesta.numeroDocumento !== undefined ? { numeroDocumento: propuesta.numeroDocumento } : {}),
          }), propuesta.claveDetectada ?? null]);
      }
      await tx.query(`UPDATE entregas_administrativas_pdf SET estado='PENDIENTE_REVISION', motivo_error=NULL,
        actualizada_en=CURRENT_TIMESTAMP WHERE id=$1`, [id]);
      await tx.query(`UPDATE importaciones_examen_integral_pdf SET estado='PENDIENTE_REVISION',
        procesado_exitosamente_en=clock_timestamp() WHERE entrega_id=$1`,[id]);
      await tx.query(`UPDATE historial_reprocesamientos_importacion_examen SET estado='COMPLETADA',
        cantidad_propuestas_nuevas=$2,terminada_en=clock_timestamp()
        WHERE (importacion_id,generacion)=(SELECT h.importacion_id,h.generacion
          FROM historial_reprocesamientos_importacion_examen h JOIN importaciones_examen_integral_pdf i ON i.id=h.importacion_id
          WHERE i.entrega_id=$1 AND h.estado='EN_PROCESO' ORDER BY h.generacion DESC LIMIT 1)`,[id,propuestas.length]);
    });
  }

  async consultarPropuestas(id: string, sedeIds: string[] | null): Promise<PropuestaAdministrativaPdf[]> {
    const { rows } = await this.bd.query<PropuestaAdministrativaPdf>(
      `SELECT p.id, p.numero, p.curso_id AS "cursoId", p.pagina_inicio AS "paginaInicio", p.estado, p.contenido,
              p.clave_detectada AS "claveDetectada"
         FROM propuestas_entregas_administrativas_pdf p JOIN entregas_administrativas_pdf e ON e.id=p.entrega_id
        WHERE e.id=$1 AND ($2::integer[] IS NULL OR e.sede_id=ANY($2::integer[])) ORDER BY p.numero, p.id`,
      [id, sedeIds?.map(Number) ?? null]);
    return rows;
  }

  async validarPropuesta(id: string, propuestaId: string, sedeIds: string[] | null, administradorId: string,
    cursoId: string, contenido: ContenidoPregunta, preguntaId: string): Promise<void> {
    const validado = validarContenidoPregunta(contenido);
    const normalizado = { ...validado, ...(validado.visuales && { visuales: sanitizarVisuales(validado.visuales) }) };
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows: entregas } = await tx.query<{ sedeId: string; simulacroId: string; estado: string }>(
        `SELECT sede_id::text AS "sedeId", simulacro_id AS "simulacroId", estado FROM entregas_administrativas_pdf
          WHERE id=$1 AND ($2::integer[] IS NULL OR sede_id=ANY($2::integer[])) FOR UPDATE`,
        [id, sedeIds?.map(Number) ?? null]);
      const entrega = entregas[0];
      if (!entrega) throw new ErrorBancoPreguntas('no-encontrado', 'Entrega no encontrada.');
      if (entrega.estado !== 'PENDIENTE_REVISION') throw new ErrorBancoPreguntas('conflicto', 'La entrega no está pendiente de revisión.');
      const { rows: simulacro } = await tx.query<{ id: string }>(
        'SELECT id FROM configuraciones_simulacro WHERE id=$1 AND eliminado_en IS NULL FOR UPDATE', [entrega.simulacroId]);
      if (!simulacro[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
      const { rows: publicada } = await tx.query<{ publicada: boolean }>(
        'SELECT EXISTS(SELECT 1 FROM versiones_simulacro WHERE id=$1) AS publicada', [entrega.simulacroId]);
      if (publicada[0]?.publicada) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado está congelado.');
      const { rows: curso } = await tx.query('SELECT 1 FROM catalogo_oficial_cursos_banco WHERE curso_id=$1', [cursoId]);
      if (!curso[0]) throw new ErrorBancoPreguntas('validacion', 'Selecciona un curso oficial.');
      const { rows: propuestas } = await tx.query<{ estado: string }>(
        `SELECT estado FROM propuestas_entregas_administrativas_pdf WHERE id=$1 AND entrega_id=$2 FOR UPDATE`, [propuestaId, id]);
      if (propuestas[0]?.estado !== 'PENDIENTE_VALIDACION') throw new ErrorBancoPreguntas('conflicto', 'La propuesta ya fue revisada o no pertenece a la entrega.');
      await tx.query(`INSERT INTO preguntas_banco (id, curso_id, contenido, habilitada, sede_id, version_actual)
        VALUES ($1,$2,$3,true,$4,1)`, [preguntaId, cursoId, JSON.stringify(normalizado), Number(entrega.sedeId)]);
      await tx.query(`INSERT INTO versiones_pregunta_banco
        (pregunta_id, numero_version, sede_id, contenido, estado, validada_por, validada_en)
        VALUES ($1,1,$2,$3,'VALIDADA',$4,CURRENT_TIMESTAMP)`,
        [preguntaId, Number(entrega.sedeId), JSON.stringify(normalizado), administradorId]);
      await tx.query(`UPDATE propuestas_entregas_administrativas_pdf SET curso_id=$3, estado='VALIDADA',
        clave_correcta=$4, pregunta_id=$5, validada_por=$6, validada_en=CURRENT_TIMESTAMP
        WHERE id=$1 AND entrega_id=$2`, [propuestaId, id, cursoId, normalizado.correcta, preguntaId, administradorId]);
    });
  }
}

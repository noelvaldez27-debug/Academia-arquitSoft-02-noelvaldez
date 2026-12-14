import type { Pool } from 'pg';
import { ProgramacionSimulacro, ProgramacionSimulacroRepository } from '../aplicacion/programar-simulacro.use-case';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';

const cuotasEsperadas = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(c => c.codigo !== 'actualidad')
  .map(c => `('${c.codigo}',${c.cantidad})`).join(',');

export class PostgresProgramacionSimulacro implements ProgramacionSimulacroRepository {
  constructor(private readonly bd: Pick<Pool, 'query'>) {}

  async programar({ simulacroId, sedeId, inicioProgramado, finProgramado }: ProgramacionSimulacro) {
    const { rowCount } = await this.bd.query(
      `UPDATE configuraciones_simulacro c
          SET sede_id = COALESCE(c.sede_id, $2::integer), inicio_programado = $3, fin_programado = $4
        WHERE c.id = $1 AND c.eliminado_en IS NULL AND (c.sede_id IS NULL OR c.sede_id = $2::integer)
          AND (c.inicio_programado IS NULL OR statement_timestamp() < c.inicio_programado)
          AND NOT EXISTS (SELECT 1 FROM versiones_simulacro v WHERE v.id = c.id)
          AND jsonb_array_length(c.preguntas) = 100
          AND (SELECT count(*) FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=c.id AND s.sede_id=$2::integer)=95
          AND (SELECT count(*) FROM seleccion_preguntas_actualidad_simulacro a WHERE a.simulacro_id=c.id AND a.sede_id=$2::integer)=5
          AND NOT EXISTS (SELECT 1 FROM seleccion_preguntas_simulacro s
            JOIN seleccion_preguntas_actualidad_simulacro a ON a.simulacro_id=s.simulacro_id AND a.pregunta_id=s.pregunta_id
            WHERE s.simulacro_id=c.id)
          AND c.ciclo_id IS NOT NULL AND c.semana IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM (VALUES ${cuotasEsperadas}) esperado(curso_id,cantidad)
            LEFT JOIN (SELECT curso_id,count(*)::integer AS cantidad FROM seleccion_preguntas_simulacro
              WHERE simulacro_id=c.id AND sede_id=$2::integer GROUP BY curso_id) totales USING(curso_id)
            WHERE COALESCE(totales.cantidad,0) <> esperado.cantidad
          )
          AND c.preguntas = (SELECT jsonb_agg(q.pregunta_id ORDER BY q.orden_categoria,q.orden) FROM (
            SELECT pregunta_id,orden,CASE curso_id ${DISTRIBUCION_SIMULACRO_INTEGRAL.filter(x=>x.codigo!=='actualidad').map((x,i)=>`WHEN '${x.codigo}' THEN ${i+1}`).join(' ')} ELSE 99 END AS orden_categoria
              FROM seleccion_preguntas_simulacro WHERE simulacro_id=c.id AND sede_id=$2::integer
            UNION ALL SELECT pregunta_id,orden,18 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=c.id AND sede_id=$2::integer
          ) q)
          AND NOT EXISTS (
            SELECT 1 FROM seleccion_preguntas_simulacro s
            LEFT JOIN preguntas_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id AND p.curso_id=s.curso_id AND p.habilitada
            LEFT JOIN versiones_pregunta_banco v ON v.pregunta_id=s.pregunta_id AND v.numero_version=s.numero_version
              AND v.sede_id=s.sede_id AND v.estado='VALIDADA'
            LEFT JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.curso_id=s.curso_id AND t.vigente
            LEFT JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=c.ciclo_id AND pl.semana=c.semana
            WHERE s.simulacro_id=c.id AND s.sede_id=$2::integer
              AND (p.id IS NULL OR v.pregunta_id IS NULL OR
                ((t.id IS NULL OR pl.id IS NULL) AND NOT EXISTS (
                  SELECT 1 FROM preguntas_importadas_examen_integral pi
                  JOIN importaciones_examen_integral_pdf i ON i.id=pi.importacion_id AND i.estado='CONFIRMADA'
                  WHERE pi.simulacro_id=s.simulacro_id AND pi.sede_id=s.sede_id
                    AND pi.pregunta_id=s.pregunta_id AND pi.numero_version=s.numero_version
                    AND pi.tipo_categoria='ACADEMICA'
                )) OR s.requiere_revision_fuente)
          )
          AND NOT EXISTS (
            SELECT 1 FROM seleccion_preguntas_actualidad_simulacro a
            LEFT JOIN preguntas_actualidad_banco p ON p.id=a.pregunta_id AND p.sede_id=a.sede_id AND p.estado='VALIDADA'
            WHERE a.simulacro_id=c.id AND a.sede_id=$2::integer AND p.id IS NULL
          )
        RETURNING c.id`, [simulacroId, sedeId, inicioProgramado, finProgramado],
    );
    if (rowCount) return 'actualizado' as const;
    const encontrado = await this.bd.query('SELECT 1 FROM configuraciones_simulacro WHERE id = $1 AND eliminado_en IS NULL', [simulacroId]);
    return encontrado.rowCount ? 'conflicto' as const : 'no-encontrado' as const;
  }
}

export function crearConsultaProgramacionSimulacro(bd: Pick<Pool, 'query'>) {
  return async (id: string) => (await bd.query<{ sedeId: string; inicioProgramado: Date; finProgramado: Date }>(
    `SELECT sede_id::text AS "sedeId", inicio_programado AS "inicioProgramado", fin_programado AS "finProgramado"
       FROM configuraciones_simulacro WHERE id = $1 AND eliminado_en IS NULL FOR UPDATE`, [id],
  )).rows[0] ?? null;
}

import type { Pool } from 'pg';
import { ProgramacionSimulacro, ProgramacionSimulacroRepository } from '../aplicacion/programar-simulacro.use-case';

export class PostgresProgramacionSimulacro implements ProgramacionSimulacroRepository {
  constructor(private readonly bd: Pick<Pool, 'query'>) {}

  async programar({ simulacroId, sedeId, inicioProgramado, finProgramado }: ProgramacionSimulacro) {
    const { rowCount } = await this.bd.query(
      `UPDATE configuraciones_simulacro c
          SET sede_id = COALESCE(c.sede_id, $2::integer), inicio_programado = $3, fin_programado = $4
        WHERE c.id = $1 AND (c.sede_id IS NULL OR c.sede_id = $2::integer)
          AND (c.inicio_programado IS NULL OR statement_timestamp() < c.inicio_programado)
          AND NOT EXISTS (SELECT 1 FROM versiones_simulacro v WHERE v.id = c.id)
          AND jsonb_array_length(c.preguntas) > 0
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(c.preguntas) q(pregunta_id)
            LEFT JOIN seleccion_preguntas_simulacro s
              ON s.simulacro_id = c.id AND s.pregunta_id = q.pregunta_id AND s.sede_id = $2::integer
            LEFT JOIN preguntas_banco p
              ON p.id = q.pregunta_id AND p.sede_id = $2::integer AND p.habilitada
            LEFT JOIN versiones_pregunta_banco vp
              ON vp.pregunta_id = s.pregunta_id AND vp.numero_version = s.numero_version
                AND vp.sede_id = s.sede_id AND vp.estado = 'VALIDADA'
            WHERE s.pregunta_id IS NULL OR p.id IS NULL OR vp.pregunta_id IS NULL
          )
        RETURNING c.id`, [simulacroId, sedeId, inicioProgramado, finProgramado],
    );
    if (rowCount) return 'actualizado' as const;
    const encontrado = await this.bd.query('SELECT 1 FROM configuraciones_simulacro WHERE id = $1', [simulacroId]);
    return encontrado.rowCount ? 'conflicto' as const : 'no-encontrado' as const;
  }
}

export function crearConsultaProgramacionSimulacro(bd: Pick<Pool, 'query'>) {
  return async (id: string) => (await bd.query<{ sedeId: string; inicioProgramado: Date; finProgramado: Date }>(
    `SELECT sede_id::text AS "sedeId", inicio_programado AS "inicioProgramado", fin_programado AS "finProgramado"
       FROM configuraciones_simulacro WHERE id = $1 FOR UPDATE`, [id],
  )).rows[0] ?? null;
}

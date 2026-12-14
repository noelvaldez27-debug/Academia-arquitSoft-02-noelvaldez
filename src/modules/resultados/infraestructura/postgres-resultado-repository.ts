import { Pool } from 'pg';
import { Resultado } from '../dominio/resultado';
import { ResultadoRepository } from '../dominio/resultado-repository';

const columnas = `examen_id AS "examenId", postulante_id AS "postulanteId", simulacro_id AS "simulacroId",
  sede_id AS "sedeId", es_demostracion AS "esDemostracion",
  puntaje_centesimos AS "puntajeCentesimos", correctas, incorrectas, omitidas, por_curso AS "porCurso", detalle`;

export class PostgresResultadoRepository implements ResultadoRepository {
  constructor(private readonly bd: Pick<Pool, 'query'>) {}

  async totalesPorSimulacro(sedeId?: string) {
    const { rows } = await this.bd.query<{ id: string; total: number }>(
      `SELECT simulacro_id AS id, count(*)::int AS total FROM resultados_examen
       WHERE ($1::text IS NULL OR sede_id = $1)
         AND NOT EXISTS (SELECT 1 FROM transferencias_simulacro_demostracion t
          WHERE t.destino_simulacro_id = resultados_examen.simulacro_id AND t.estado = 'OCULTA')
       GROUP BY simulacro_id`, [sedeId ?? null],
    );
    return rows;
  }

  async contarCalificados(ids: string[]): Promise<number> {
    const { rows } = await this.bd.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM resultados_examen r WHERE examen_id = ANY($1::text[])
       AND NOT EXISTS (SELECT 1 FROM transferencias_simulacro_demostracion t
        WHERE t.destino_simulacro_id=r.simulacro_id AND t.estado='OCULTA')`, [ids],
    );
    return rows[0].total;
  }

  async existePorExamen(id: string): Promise<boolean> {
    const { rows } = await this.bd.query(`SELECT 1 FROM resultados_examen r WHERE examen_id = $1
      AND NOT EXISTS (SELECT 1 FROM transferencias_simulacro_demostracion t
       WHERE t.destino_simulacro_id=r.simulacro_id AND t.estado='OCULTA')`, [id]);
    return rows.length > 0;
  }

  async guardarSiNoExiste(resultado: Resultado): Promise<void> {
    const { examenId, postulanteId, simulacroId, sedeId, esDemostracion, puntajeCentesimos, correctas, incorrectas, omitidas, porCurso, detalle } = resultado;
    await this.bd.query(
      `INSERT INTO resultados_examen
       (examen_id, postulante_id, simulacro_id, sede_id, puntaje_centesimos, correctas, incorrectas, omitidas, por_curso, detalle, es_demostracion)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (examen_id) DO NOTHING`,
      [examenId, postulanteId, simulacroId, sedeId, puntajeCentesimos, correctas, incorrectas, omitidas,
        JSON.stringify(porCurso), JSON.stringify(detalle), esDemostracion ?? false],
    );
  }

  async buscar(id: string): Promise<Resultado | null> {
    const { rows } = await this.bd.query<Resultado>(
      `SELECT ${columnas} FROM resultados_examen r WHERE examen_id = $1
       AND NOT EXISTS (SELECT 1 FROM transferencias_simulacro_demostracion t
        WHERE t.destino_simulacro_id=r.simulacro_id AND t.estado='OCULTA')`, [id],
    );
    return rows[0] ?? null;
  }

  async listar(campo: 'simulacro_id' | 'postulante_id', id: string, despues = '', sedeId?: string): Promise<Resultado[]> {
    const columna = campo === 'simulacro_id' ? 'simulacro_id' : 'postulante_id';
    const { rows } = await this.bd.query<Resultado>(
      `SELECT ${columnas} FROM resultados_examen r WHERE ${columna} = $1 AND examen_id > $2
       AND ($3::text IS NULL OR sede_id = $3)
       AND NOT EXISTS (SELECT 1 FROM transferencias_simulacro_demostracion t
        WHERE t.destino_simulacro_id=r.simulacro_id AND t.estado='OCULTA') ORDER BY examen_id LIMIT 100`,
      [id, despues, sedeId ?? null],
    );
    return rows;
  }

  async listarParaAnalitica(simulacroId: string | undefined, despues = '', sedeId?: string): Promise<Resultado[]> {
    if (simulacroId !== undefined) return this.listar('simulacro_id', simulacroId, despues, sedeId);
    const { rows } = await this.bd.query<Resultado>(
      `SELECT ${columnas} FROM resultados_examen r WHERE examen_id > $1
       AND ($2::text IS NULL OR sede_id = $2) AND es_demostracion = false
       AND NOT EXISTS (SELECT 1 FROM transferencias_simulacro_demostracion t
        WHERE t.destino_simulacro_id=r.simulacro_id AND t.estado='OCULTA') ORDER BY examen_id LIMIT 100`,
      [despues, sedeId ?? null],
    );
    return rows;
  }
}

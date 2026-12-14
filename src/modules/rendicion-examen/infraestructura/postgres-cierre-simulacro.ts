import type { Pool } from 'pg';

export interface CierreSimulacro {
  administradorId: string;
  solicitadoEn: Date;
  cerradoEn: Date | null;
}

const columnas = 'administrador_id AS "administradorId", solicitado_en AS "solicitadoEn", cerrado_en AS "cerradoEn"';

export class PostgresCierreSimulacro {
  constructor(private readonly bd: Pick<Pool, 'query'>, private readonly pool?: Pick<Pool, 'connect'>) {}

  async coordinarInicio(id: string): Promise<boolean> {
    await this.bloquear(id, true);
    return !!await this.consultar(id);
  }

  async coordinarHabilitacion(id: string): Promise<boolean> {
    await this.bloquear(id, false);
    return !!await this.consultar(id);
  }

  async solicitar(id: string, administradorId: string): Promise<CierreSimulacro> {
    await this.bloquear(id, false);
    await this.bd.query(
      'INSERT INTO cierres_simulacro_rendicion (simulacro_id, administrador_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [id, administradorId],
    );
    return (await this.consultar(id))!;
  }

  async consultar(id: string): Promise<CierreSimulacro | null> {
    const { rows } = await this.bd.query<CierreSimulacro>(
      `SELECT ${columnas} FROM cierres_simulacro_rendicion WHERE simulacro_id = $1`, [id],
    );
    return rows[0] ?? null;
  }

  async pendientes(): Promise<string[]> {
    const { rows } = await this.bd.query<{ id: string }>(
      'SELECT simulacro_id AS id FROM cierres_simulacro_rendicion WHERE cerrado_en IS NULL ORDER BY simulacro_id',
    );
    return rows.map(({ id }) => id);
  }

  async completar(id: string): Promise<boolean> {
    const resultado = await this.bd.query(
      `WITH elegible AS MATERIALIZED (
         SELECT c.simulacro_id
           FROM cierres_simulacro_rendicion c
           JOIN configuraciones_simulacro s ON s.id = c.simulacro_id
          WHERE c.simulacro_id = $1 AND c.cerrado_en IS NULL
            AND s.fin_programado IS NOT NULL AND s.fin_programado <= clock_timestamp()
            AND NOT EXISTS (
              SELECT 1 FROM examenes_rendicion e
              LEFT JOIN resultados_examen r ON r.examen_id = e.id
              WHERE e.simulacro_id = c.simulacro_id AND (e.cierre IS NULL OR r.examen_id IS NULL)
            )
          FOR UPDATE OF c
       ), ausentes AS (
         UPDATE habilitados_simulacro_rendicion h SET ausente_en = clock_timestamp()
           FROM elegible e
          WHERE h.simulacro_id = e.simulacro_id AND h.ausente_en IS NULL
            AND NOT EXISTS (SELECT 1 FROM examenes_rendicion x
                             WHERE x.simulacro_id = h.simulacro_id AND x.postulante_id = h.postulante_id)
          RETURNING h.postulante_id
       )
       UPDATE cierres_simulacro_rendicion c SET cerrado_en = clock_timestamp()
         FROM elegible e
        WHERE c.simulacro_id = e.simulacro_id AND c.cerrado_en IS NULL`,
      [id],
    );
    return resultado.rowCount === 1;
  }

  async registrarCierresVencidos(): Promise<void> {
    if (!this.pool) return;
    const { rows } = await this.bd.query<{ id: string }>(
      `SELECT s.id FROM configuraciones_simulacro s
       JOIN padrones_simulacro_rendicion p ON p.simulacro_id = s.id
       LEFT JOIN cierres_simulacro_rendicion c ON c.simulacro_id = s.id
       WHERE s.fin_programado IS NOT NULL AND s.fin_programado <= clock_timestamp()
         AND c.simulacro_id IS NULL ORDER BY s.fin_programado, s.id LIMIT 100`,
    );
    for (const { id } of rows) {
      const tx = await this.pool.connect();
      try {
        await tx.query('BEGIN');
        await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 16))', [id]);
        await tx.query(
          `INSERT INTO cierres_simulacro_rendicion(simulacro_id,administrador_id)
           SELECT s.id,'SISTEMA' FROM configuraciones_simulacro s
           JOIN padrones_simulacro_rendicion p ON p.simulacro_id=s.id
           WHERE s.id=$1 AND s.fin_programado IS NOT NULL AND s.fin_programado<=clock_timestamp()
           ON CONFLICT (simulacro_id) DO NOTHING`, [id],
        );
        await tx.query('COMMIT');
      } catch (error) {
        await tx.query('ROLLBACK');
        throw error;
      } finally {
        tx.release();
      }
    }
  }

  private async bloquear(id: string, compartido: boolean): Promise<void> {
    const funcion = compartido ? 'pg_advisory_xact_lock_shared' : 'pg_advisory_xact_lock';
    await this.bd.query(`SELECT ${funcion}(hashtextextended($1, 16))`, [id]);
  }
}

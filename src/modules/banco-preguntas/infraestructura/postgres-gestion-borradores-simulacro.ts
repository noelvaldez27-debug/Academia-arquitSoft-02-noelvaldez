import type { Pool, PoolClient } from 'pg';
import { GestionBorradoresSimulacro, ResultadoEdicionBorrador } from '../aplicacion/gestionar-simulacros.use-case';
import { transaccionBanco } from './transaccion-banco';

export class PostgresGestionBorradoresSimulacro implements GestionBorradoresSimulacro {
  constructor(private readonly bd: Pool) {}

  actualizar(entrada: { id: string; sedeId: string; actorId: string; nombre: string; duracionMinutos: number }) {
    return transaccionBanco(this.bd, async tx => {
      const { rows } = await tx.query<{ id: string }>(`SELECT id FROM configuraciones_simulacro
        WHERE id=$1 AND sede_id=$2::integer AND eliminado_en IS NULL FOR UPDATE`, [entrada.id, Number(entrada.sedeId)]);
      if (!rows[0]) return 'no-encontrado' as const;
      if (await this.bloqueado(tx, entrada.id)) return 'conflicto' as const;
      await tx.query(`UPDATE configuraciones_simulacro SET nombre=$3,duracion_minutos=$4
        WHERE id=$1 AND sede_id=$2::integer AND eliminado_en IS NULL`,
      [entrada.id, Number(entrada.sedeId), entrada.nombre, entrada.duracionMinutos]);
      return 'actualizado' as const;
    });
  }

  retirar(entrada: { id: string; sedeId: string; actorId: string }) {
    return transaccionBanco(this.bd, async tx => {
      const { rows } = await tx.query<{ id: string }>(`SELECT id FROM configuraciones_simulacro
        WHERE id=$1 AND sede_id=$2::integer AND eliminado_en IS NULL FOR UPDATE`, [entrada.id, Number(entrada.sedeId)]);
      if (!rows[0]) return 'no-encontrado' as const;
      if (await this.bloqueado(tx, entrada.id)) return 'conflicto' as const;
      await tx.query(`UPDATE configuraciones_simulacro SET eliminado_en=clock_timestamp(),eliminado_por=$3::integer
        WHERE id=$1 AND sede_id=$2::integer AND eliminado_en IS NULL`,
      [entrada.id, Number(entrada.sedeId), Number(entrada.actorId)]);
      return 'actualizado' as const;
    });
  }

  private async bloqueado(tx: Pick<PoolClient, 'query'>, id: string): Promise<boolean> {
    const { rows } = await tx.query<{ bloqueado: boolean }>(`SELECT
      EXISTS(SELECT 1 FROM versiones_simulacro WHERE id=$1) OR
      EXISTS(SELECT 1 FROM examenes_rendicion WHERE simulacro_id=$1) OR
      EXISTS(SELECT 1 FROM resultados_examen WHERE simulacro_id=$1) OR
      EXISTS(SELECT 1 FROM solicitudes_seleccion_simulacro WHERE simulacro_id=$1 AND estado IN ('PENDIENTE','PROCESANDO')) OR
      EXISTS(SELECT 1 FROM importaciones_examen_integral_pdf WHERE simulacro_id=$1 AND estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_REVISION')) OR
      EXISTS(SELECT 1 FROM configuraciones_simulacro WHERE id=$1 AND inicio_programado IS NOT NULL AND inicio_programado<=statement_timestamp())
      AS bloqueado`, [id]);
    return rows[0]?.bloqueado ?? true;
  }
}

export type { ResultadoEdicionBorrador };

import type { Pool } from 'pg';

export function crearConsultaRequierePadron(bd: Pick<Pool, 'query'>) {
  return async (simulacroId: string): Promise<boolean | null> => {
    const { rows } = await bd.query<{ requiere_padron: boolean }>(
      `SELECT c.requiere_padron AND EXISTS (
         SELECT 1 FROM versiones_simulacro v WHERE v.id = c.id
       ) AS requiere_padron
       FROM configuraciones_simulacro c WHERE c.id = $1`, [simulacroId],
    );
    return rows[0]?.requiere_padron ?? null;
  };
}

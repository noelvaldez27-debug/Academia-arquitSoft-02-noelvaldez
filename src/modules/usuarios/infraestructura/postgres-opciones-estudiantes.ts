import type { Pool } from 'pg';
import type { OpcionesEstudiantes, OpcionesEstudiantesPort } from '../aplicacion/listar-opciones-estudiantes.use-case';

export class PostgresOpcionesEstudiantes implements OpcionesEstudiantesPort {
  constructor(private readonly bd: Pick<Pool, 'query'>) {}

  async listar(sedeId?: string): Promise<OpcionesEstudiantes> {
    const sedeNumerica = sedeId === undefined ? undefined : Number(sedeId);
    if (sedeNumerica !== undefined && (!Number.isInteger(sedeNumerica) || sedeNumerica < 1)) {
      return { carreras: [], ciclos: [] };
    }
    const filtroSede = sedeNumerica === undefined ? '' : ' AND u.sede_id = $1';
    const parametros = sedeNumerica === undefined ? [] : [sedeNumerica];
    const carreras = await this.bd.query<{ carrera: string }>(
      `SELECT DISTINCT UPPER(BTRIM(carrera)) AS carrera FROM usuarios u
       WHERE u.rol = 'POSTULANTE' AND u.carrera IS NOT NULL${filtroSede}
       ORDER BY carrera`, parametros,
    );
    const ciclos = await this.bd.query<{ id: string; nombre: string }>(
      `SELECT DISTINCT ca.id::text AS id, ca.nombre FROM ciclos_academicos ca
       JOIN postulantes_ciclo pc ON pc.ciclo_id = ca.id
       JOIN usuarios u ON u.id = pc.postulante_id
       WHERE u.rol = 'POSTULANTE'${filtroSede}
       ORDER BY ca.nombre, ca.id::text`, parametros,
    );
    return { carreras: carreras.rows.map(fila => fila.carrera), ciclos: ciclos.rows };
  }
}

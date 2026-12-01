import type { Pool } from 'pg';
import type { AlcanceDocente, DocenteRepository, ResultadoVinculoDocente } from '../dominio/docente-repository';
import { Usuario } from '../dominio/usuario';
import { ErrorConflicto, ErrorValidacion } from '../dominio/errores';

export class PostgresDocenteRepository implements DocenteRepository {
  constructor(private readonly bd: Pick<Pool, 'query'>) {}

  async registrarNuevo(usuario: Usuario, sedeIds: string[]): Promise<Usuario> {
    const sedes = normalizarSedes(sedeIds);
    const { rows } = await this.bd.query<{ id: string }>(
      `WITH nuevo AS (
         INSERT INTO usuarios (nombre, dni, correo, password_hash, rol, activo, sede_id, carrera,
           alcance_administrador, condicion, curso_principal_id)
         VALUES ($1, $2, $3, $4, 'DOCENTE', $5, NULL, NULL, NULL, NULL, $6)
         ON CONFLICT DO NOTHING
         RETURNING id
       ), vinculo AS (
         INSERT INTO docentes_sedes (docente_id, sede_id)
         SELECT nuevo.id, sedes.sede_id FROM nuevo CROSS JOIN unnest($7::integer[]) AS sedes(sede_id)
         RETURNING docente_id
       )
         SELECT id::text AS id FROM nuevo`, [usuario.nombre, usuario.dni, usuario.correo, usuario.passwordHash,
        usuario.activo, usuario.cursoPrincipalId, sedes]);
    const id = rows[0]?.id;
    if (!id) throw new ErrorConflicto('El DNI o correo ya se encuentra registrado.');
    return Usuario.crearDocente({
      id, nombre: usuario.nombre, dni: usuario.dni!, correo: usuario.correo,
      passwordHash: usuario.passwordHash, cursoPrincipalId: usuario.cursoPrincipalId!, activo: usuario.activo,
    });
  }

  async consultarAlcance(docenteId: string): Promise<AlcanceDocente | null> {
    const id = idEntero(docenteId);
    if (id === null) return null;
    const { rows } = await this.bd.query<{
      docenteId: string; cursoPrincipalId: string | null; activo: boolean; sedesActivas: string[] | null;
    }>(`SELECT u.id::text AS "docenteId", u.curso_principal_id AS "cursoPrincipalId", u.activo,
              COALESCE(array_agg(ds.sede_id::text ORDER BY ds.sede_id)
                FILTER (WHERE ds.desvinculado_en IS NULL), ARRAY[]::text[]) AS "sedesActivas"
         FROM usuarios u LEFT JOIN docentes_sedes ds ON ds.docente_id = u.id
        WHERE u.id = $1 AND u.rol = 'DOCENTE'
        GROUP BY u.id, u.curso_principal_id, u.activo`, [id]);
    const fila = rows[0];
    return fila ? { ...fila, sedesActivas: fila.sedesActivas ?? [] } : null;
  }

  async listarSedesActivas(docenteId: string): Promise<{ id: string; nombre: string }[]> {
    const id = idEntero(docenteId);
    if (id === null) return [];
    const { rows } = await this.bd.query<{ id: string; nombre: string }>(
      `SELECT s.id::text AS id, s.nombre
         FROM docentes_sedes ds
         JOIN usuarios u ON u.id = ds.docente_id
         JOIN sedes s ON s.id = ds.sede_id
        WHERE ds.docente_id = $1 AND ds.desvinculado_en IS NULL
          AND u.rol = 'DOCENTE' AND u.activo
        ORDER BY s.id`, [id],
    );
    return rows;
  }

  async listarIdsPorCurso(cursoId: string): Promise<string[]> {
    const { rows } = await this.bd.query<{ id: string }>(
      `SELECT u.id::text AS id FROM usuarios u
        WHERE u.rol = 'DOCENTE' AND u.curso_principal_id = $1 AND u.activo
          AND EXISTS (SELECT 1 FROM docentes_sedes ds
                       WHERE ds.docente_id = u.id AND ds.desvinculado_en IS NULL)
        ORDER BY u.id`, [cursoId]);
    return rows.map(fila => fila.id);
  }

  async vincularSede(docenteId: string, sedeId: string): Promise<ResultadoVinculoDocente | null> {
    const docente = idEntero(docenteId);
    const sede = idEntero(sedeId);
    if (docente === null || sede === null) return null;
    const { rows } = await this.bd.query<{ existeDocente: boolean; vinculado: boolean }>(
      `WITH docente AS (
         SELECT id FROM usuarios WHERE id = $1 AND rol = 'DOCENTE'
       ), creado AS (
         INSERT INTO docentes_sedes (docente_id, sede_id)
         SELECT id, $2 FROM docente
         ON CONFLICT (docente_id, sede_id) WHERE desvinculado_en IS NULL DO NOTHING
         RETURNING id
       )
       SELECT EXISTS (SELECT 1 FROM docente) AS "existeDocente",
              EXISTS (SELECT 1 FROM creado) AS vinculado`, [docente, sede]);
    const fila = rows[0];
    if (!fila?.existeDocente) return null;
    return fila.vinculado ? 'VINCULADO' : 'YA_VINCULADO';
  }

  async vincularSedes(docenteId: string, sedeIds: string[]): Promise<boolean> {
    const docente = idEntero(docenteId);
    const sedes = normalizarSedes(sedeIds);
    if (docente === null) return false;
    const { rows } = await this.bd.query<{ existeDocente: boolean }>(
      `WITH docente AS (
         SELECT id FROM usuarios WHERE id = $1 AND rol = 'DOCENTE'
       ), creados AS (
         INSERT INTO docentes_sedes (docente_id, sede_id)
         SELECT docente.id, sedes.sede_id FROM docente CROSS JOIN unnest($2::integer[]) AS sedes(sede_id)
         ON CONFLICT (docente_id, sede_id) WHERE desvinculado_en IS NULL DO NOTHING
         RETURNING id
       )
       SELECT EXISTS (SELECT 1 FROM docente) AS "existeDocente"`, [docente, sedes]);
    return rows[0]?.existeDocente === true;
  }

  async desvincularSede(docenteId: string, sedeId: string): Promise<boolean> {
    const docente = idEntero(docenteId);
    const sede = idEntero(sedeId);
    if (docente === null || sede === null) return false;
    const { rowCount } = await this.bd.query(
      `UPDATE docentes_sedes ds SET desvinculado_en = CURRENT_TIMESTAMP
        FROM usuarios u
       WHERE ds.docente_id = u.id AND u.id = $1 AND u.rol = 'DOCENTE'
         AND ds.sede_id = $2 AND ds.desvinculado_en IS NULL`, [docente, sede]);
    return rowCount === 1;
  }

  async cambiarCursoPrincipal(docenteId: string, cursoId: string): Promise<boolean> {
    const id = idEntero(docenteId);
    if (id === null) return false;
    const { rowCount } = await this.bd.query(
      `UPDATE usuarios SET curso_principal_id = $2, actualizado_en = CURRENT_TIMESTAMP
        WHERE id = $1 AND rol = 'DOCENTE'`, [id, cursoId]);
    return rowCount === 1;
  }
}

function idEntero(valor: string): number | null {
  if (!/^\d+$/.test(valor)) return null;
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function normalizarSedes(valores: string[]): number[] {
  if (!Array.isArray(valores) || valores.length === 0) throw new ErrorValidacion('Se requiere al menos una sede docente.');
  const ids = valores.map(idEntero);
  if (ids.some(id => id === null) || new Set(ids).size !== ids.length) throw new ErrorValidacion('La selección de sedes no es válida.');
  return ids as number[];
}

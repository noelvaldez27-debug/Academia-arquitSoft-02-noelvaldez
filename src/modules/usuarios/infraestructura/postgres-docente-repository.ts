import type { Pool } from 'pg';
import type {
  AlcanceDocente, AsignacionDocenteSede, DocenteRepository, ResultadoVinculoDocente,
  TipoAsignacionDocente, TipoAsignacionDocenteActivo,
} from '../dominio/docente-repository';
import { Usuario } from '../dominio/usuario';
import { ErrorConflicto, ErrorValidacion } from '../dominio/errores';
import { enTransaccionUsuarios } from './postgres-registro-ciclo';

type BaseTransaccional = Pick<Pool, 'query' | 'connect'>;
type FilaAsignacion = { id: string; sede_id: number; tipo_asignacion: TipoAsignacionDocente };

export class PostgresDocenteRepository implements DocenteRepository {
  constructor(private readonly bd: BaseTransaccional) {}

  async registrarNuevo(usuario: Usuario, asignaciones: AsignacionDocenteSede[], actorId: string): Promise<Usuario> {
    const normalizadas = normalizarAsignaciones(asignaciones);
    try {
      const creado = await enTransaccionUsuarios(this.bd as Pool, async tx => {
        const { rows } = await tx.query<{ id: string }>(
          `WITH nuevo AS (
             INSERT INTO usuarios (nombre, dni, correo, password_hash, rol, activo, sede_id, carrera,
               alcance_administrador, condicion, curso_principal_id)
             VALUES ($1, $2, $3, $4, 'DOCENTE', $5, NULL, NULL, NULL, NULL, $6)
             ON CONFLICT DO NOTHING RETURNING id
           ), seleccion AS (
             SELECT * FROM unnest($7::integer[], $8::text[]) AS a(sede_id, tipo_asignacion)
           ), vinculos AS (
             INSERT INTO docentes_sedes (docente_id, sede_id, tipo_asignacion)
             SELECT nuevo.id, seleccion.sede_id, seleccion.tipo_asignacion
               FROM nuevo CROSS JOIN seleccion
             RETURNING id, tipo_asignacion
           ), auditoria AS (
             INSERT INTO auditoria_asignaciones_docentes
               (docente_sede_id, actor_id, evento, tipo_anterior, tipo_nuevo)
             SELECT id, $9, 'VINCULADA', NULL, tipo_asignacion FROM vinculos
           ) SELECT id::text AS id FROM nuevo`,
          [usuario.nombre, usuario.dni, usuario.correo, usuario.passwordHash, usuario.activo,
            usuario.cursoPrincipalId, normalizadas.map(a => Number(a.sedeId)),
            normalizadas.map(a => a.tipoAsignacion), enteroObligatorio(actorId)],
        );
        const id = rows[0]?.id;
        if (!id) throw new ErrorConflicto('El DNI o correo ya se encuentra registrado.');
        return id;
      });
      return Usuario.crearDocente({
        id: creado, nombre: usuario.nombre, dni: usuario.dni!, correo: usuario.correo,
        passwordHash: usuario.passwordHash, cursoPrincipalId: usuario.cursoPrincipalId!, activo: usuario.activo,
      });
    } catch (error) {
      throw traducirConflictoTitularidad(error);
    }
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

  async listarSedesActivas(docenteId: string): Promise<{ id: string; nombre: string; tipoAsignacion: TipoAsignacionDocente }[]> {
    const id = idEntero(docenteId);
    if (id === null) return [];
    const { rows } = await this.bd.query<{ id: string; nombre: string; tipoAsignacion: TipoAsignacionDocente }>(
      `SELECT s.id::text AS id, s.nombre, ds.tipo_asignacion AS "tipoAsignacion"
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

  async vincularSede(docenteId: string, sedeId: string, tipo: TipoAsignacionDocenteActivo, actorId: string): Promise<ResultadoVinculoDocente | null> {
    const docente = idEntero(docenteId);
    const asignaciones = normalizarAsignaciones([{ sedeId, tipoAsignacion: tipo }]);
    if (docente === null) return null;
    try {
      const resultado = await enTransaccionUsuarios(this.bd as Pool,
        tx => this.vincularDentro(tx, docente, asignaciones, actorId));
      if (!resultado.existeDocente) return null;
      return resultado.insertados > 0 ? 'VINCULADO' : 'YA_VINCULADO';
    } catch (error) {
      throw traducirConflictoTitularidad(error);
    }
  }

  async vincularSedes(docenteId: string, asignaciones: AsignacionDocenteSede[], actorId: string): Promise<boolean> {
    const docente = idEntero(docenteId);
    const normalizadas = normalizarAsignaciones(asignaciones);
    if (docente === null) return false;
    try {
      return await enTransaccionUsuarios(this.bd as Pool, async tx =>
        (await this.vincularDentro(tx, docente, normalizadas, actorId)).existeDocente);
    } catch (error) {
      throw traducirConflictoTitularidad(error);
    }
  }

  private async vincularDentro(tx: Pick<Pool, 'query'>, docente: number,
    asignaciones: AsignacionDocenteSede[], actorId: string) {
    const { rowCount } = await tx.query(
      `SELECT id FROM usuarios WHERE id = $1 AND rol = 'DOCENTE' FOR UPDATE`, [docente]);
    if (!rowCount) return { existeDocente: false, insertados: 0 };
    const sedes = asignaciones.map(a => Number(a.sedeId));
    const tipos = asignaciones.map(a => a.tipoAsignacion);
    const existentes = await tx.query<FilaAsignacion>(
      `SELECT id::text AS id, sede_id, tipo_asignacion FROM docentes_sedes
        WHERE docente_id = $1 AND sede_id = ANY($2::integer[]) AND desvinculado_en IS NULL
        FOR UPDATE`, [docente, sedes]);
    for (const existente of existentes.rows) {
      const solicitada = asignaciones.find(a => Number(a.sedeId) === existente.sede_id);
      if (solicitada && solicitada.tipoAsignacion !== existente.tipo_asignacion) {
        throw new ErrorConflicto('La sede ya tiene otra responsabilidad para este docente; solicita un cambio explícito.');
      }
    }
    const creados = await tx.query<{ id: string; tipo_asignacion: string }>(
      `WITH seleccion AS (
         SELECT * FROM unnest($2::integer[], $3::text[]) AS a(sede_id, tipo_asignacion)
       ), vinculos AS (
         INSERT INTO docentes_sedes (docente_id, sede_id, tipo_asignacion)
         SELECT $1, sede_id, tipo_asignacion FROM seleccion
         ON CONFLICT (docente_id, sede_id) WHERE desvinculado_en IS NULL DO NOTHING
         RETURNING id, tipo_asignacion
       ), auditoria AS (
         INSERT INTO auditoria_asignaciones_docentes
           (docente_sede_id, actor_id, evento, tipo_anterior, tipo_nuevo)
         SELECT id, $4, 'VINCULADA', NULL, tipo_asignacion FROM vinculos
       ) SELECT id::text AS id, tipo_asignacion FROM vinculos`,
      [docente, sedes, tipos, enteroObligatorio(actorId)],
    );
    return { existeDocente: true, insertados: creados.rowCount ?? creados.rows.length };
  }

  async desvincularSede(docenteId: string, sedeId: string, actorId: string): Promise<boolean> {
    const docente = idEntero(docenteId);
    const sede = idEntero(sedeId);
    if (docente === null || sede === null) return false;
    return enTransaccionUsuarios(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ id: string; tipo_asignacion: TipoAsignacionDocente }>(
        `UPDATE docentes_sedes ds SET desvinculado_en = CURRENT_TIMESTAMP
          FROM usuarios u
         WHERE ds.docente_id = u.id AND u.id = $1 AND u.rol = 'DOCENTE'
           AND ds.sede_id = $2 AND ds.desvinculado_en IS NULL
         RETURNING ds.id::text AS id, ds.tipo_asignacion`, [docente, sede]);
      if (!rows[0]) return false;
      await tx.query(`INSERT INTO auditoria_asignaciones_docentes
        (docente_sede_id, actor_id, evento, tipo_anterior, tipo_nuevo)
        VALUES ($1, $2, 'DESVINCULADA', $3, NULL)`,
      [rows[0].id, enteroObligatorio(actorId), rows[0].tipo_asignacion]);
      return true;
    });
  }

  async cambiarCursoPrincipal(docenteId: string, cursoId: string): Promise<boolean> {
    const id = idEntero(docenteId);
    if (id === null) return false;
    try {
      const { rowCount } = await this.bd.query(
        `UPDATE usuarios SET curso_principal_id = $2, actualizado_en = CURRENT_TIMESTAMP
          WHERE id = $1 AND rol = 'DOCENTE'`, [id, cursoId]);
      return rowCount === 1;
    } catch (error) {
      throw traducirConflictoTitularidad(error);
    }
  }

  cambiarTipoAsignacion(docenteId: string, sedeId: string, tipo: TipoAsignacionDocenteActivo, actorId: string) {
    return this.actualizarTipo(docenteId, sedeId, tipo, actorId, 'CLASIFICADA');
  }

  clasificarAsignacion(docenteId: string, sedeId: string, tipo: TipoAsignacionDocenteActivo, actorId: string) {
    return this.actualizarTipo(docenteId, sedeId, tipo, actorId, 'PENDIENTE_CLASIFICACION');
  }

  private async actualizarTipo(docenteId: string, sedeId: string, tipo: TipoAsignacionDocenteActivo,
    actorId: string, estadoEsperado: 'CLASIFICADA' | 'PENDIENTE_CLASIFICACION'): Promise<boolean> {
    const docente = idEntero(docenteId);
    const sede = idEntero(sedeId);
    if (docente === null || sede === null) return false;
    try {
      return await enTransaccionUsuarios(this.bd as Pool, async tx => {
        const { rows } = await tx.query<{ id: string; tipo_asignacion: TipoAsignacionDocente }>(
          `SELECT ds.id::text AS id, ds.tipo_asignacion FROM docentes_sedes ds
             JOIN usuarios u ON u.id = ds.docente_id AND u.rol = 'DOCENTE'
            WHERE ds.docente_id = $1 AND ds.sede_id = $2 AND ds.desvinculado_en IS NULL
            FOR UPDATE OF ds`, [docente, sede]);
        const vinculo = rows[0];
        if (!vinculo) return false;
        if (estadoEsperado === 'PENDIENTE_CLASIFICACION' && vinculo.tipo_asignacion !== 'PENDIENTE_CLASIFICACION') return false;
        if (estadoEsperado === 'CLASIFICADA' && vinculo.tipo_asignacion === 'PENDIENTE_CLASIFICACION') return false;
        if (vinculo.tipo_asignacion === tipo) return true;
        await tx.query('UPDATE docentes_sedes SET tipo_asignacion = $1 WHERE id = $2', [tipo, vinculo.id]);
        await tx.query(`INSERT INTO auditoria_asignaciones_docentes
          (docente_sede_id, actor_id, evento, tipo_anterior, tipo_nuevo)
          VALUES ($1, $2, $3, $4, $5)`, [vinculo.id, enteroObligatorio(actorId),
          estadoEsperado === 'PENDIENTE_CLASIFICACION' ? 'LEGADO_CLASIFICADO' : 'TIPO_CAMBIADO',
          vinculo.tipo_asignacion, tipo]);
        return true;
      });
    } catch (error) {
      throw traducirConflictoTitularidad(error);
    }
  }
}

function idEntero(valor: string): number | null {
  if (!/^\d+$/.test(valor)) return null;
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function enteroObligatorio(valor: string): number {
  const id = idEntero(valor);
  if (id === null) throw new ErrorValidacion('El identificador del administrador no es válido.');
  return id;
}

function normalizarAsignaciones(valores: AsignacionDocenteSede[]): AsignacionDocenteSede[] {
  if (!Array.isArray(valores) || valores.length === 0) {
    throw new ErrorValidacion('Se requiere al menos una asignación docente por sede.');
  }
  const sedes = new Set<string>();
  return valores.map(asignacion => {
    const sede = idEntero(asignacion?.sedeId ?? '');
    if (sede === null || (asignacion.tipoAsignacion !== 'TITULAR_TEORIA' && asignacion.tipoAsignacion !== 'SEMINARIO_REFUERZO') || sedes.has(String(sede))) {
      throw new ErrorValidacion('La selección de asignaciones docentes no es válida.');
    }
    sedes.add(String(sede));
    return { sedeId: String(sede), tipoAsignacion: asignacion.tipoAsignacion };
  });
}

function traducirConflictoTitularidad(error: unknown): unknown {
  const pg = error as { code?: string; constraint?: string };
  if (pg?.code === '23505' && pg.constraint === 'docentes_titularidades_sede_pkey') {
    return new ErrorConflicto('Ya existe un docente titular activo para el curso y sede indicados.');
  }
  return error;
}

import { Pool } from 'pg';
import type { EmisionProvisional } from '../dominio/emision-provisional';
import {
  Usuario,
  UsuarioRepository,
  FiltrosListadoUsuarios,
  ResultadoPaginadoUsuarios,
  UsuarioListado,
  RolUsuario,
  AlcanceAdministrador,
  ErrorConflicto,
  UsuarioParaAutenticacion,
} from '../dominio';

interface FilaUsuario {
  id: number;
  nombre: string;
  dni: string | null;
  correo: string;
  password_hash: string;
  rol: string;
  activo: boolean;
  version_sesion: number;
  password_provisional_hasta: Date | null;
  password_cambio_obligatorio?: boolean;
  password_cambio_motivo?: Usuario['passwordCambioMotivo'];
  sede_id: number | null;
  carrera: string | null;
  condicion: Usuario['condicion'];
  curso_principal_id?: string | null;
  alcance_administrador: string | null;
}

interface FilaAutenticacion {
  id: number;
  nombre: string;
  correo: string;
  rol: string;
  activo: boolean;
  version_sesion: number;
  password_provisional_hasta: Date | null;
  password_cambio_obligatorio: boolean;
  sede_id: number | null;
  carrera: string | null;
  alcance_administrador: string | null;
}

export class PostgresUsuarioRepository implements UsuarioRepository {
  constructor(private readonly pool: Pick<Pool, 'query'>, private readonly idempotente = false) {}

  async reactivarPostulanteAnterior(id: string, version: number) {
    const { rowCount } = await this.pool.query(
      `UPDATE usuarios SET activo = true, actualizado_en = now()
       WHERE id = $1 AND version_sesion = $2 AND rol = 'POSTULANTE' AND NOT activo
         AND NOT EXISTS (
           SELECT 1 FROM auditoria_postulantes WHERE postulante_id = $1 AND operacion = 'ARCHIVADO'
         )`, [id, version],
    );
    return rowCount === 1;
  }

  private mapearFilaAUsuario(fila: FilaUsuario): Usuario {
    return new Usuario({
      id: String(fila.id),
      nombre: fila.nombre,
      dni: fila.dni,
      correo: fila.correo,
      passwordHash: fila.password_hash,
      rol: fila.rol as RolUsuario,
      activo: fila.activo,
      versionSesion: fila.version_sesion,
      passwordProvisionalHasta: fila.password_provisional_hasta,
      passwordCambioObligatorio: fila.password_cambio_obligatorio,
      passwordCambioMotivo: fila.password_cambio_motivo,
      sedeId: fila.sede_id !== null && fila.sede_id !== undefined ? String(fila.sede_id) : null,
      carrera: fila.carrera,
      condicion: fila.condicion,
      cursoPrincipalId: fila.curso_principal_id ?? null,
      alcanceAdministrador: fila.alcance_administrador
        ? (fila.alcance_administrador as AlcanceAdministrador)
        : null,
    });
  }

  public async guardar(usuario: Usuario, emision?: EmisionProvisional): Promise<Usuario> {
    const sedeIdNumerico = usuario.sedeId ? parseInt(usuario.sedeId, 10) : null;

    const res = await this.pool.query<FilaUsuario>(
      `${emision ? 'WITH alta AS (' : ''}
       INSERT INTO usuarios (nombre, dni, correo, password_hash, rol, activo, sede_id, carrera, alcance_administrador, condicion, curso_principal_id
         ${emision ? ', password_provisional_hasta, password_cambio_obligatorio, password_cambio_motivo' : ''})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11 ${emision ? ", CASE WHEN $16 THEN now() + interval '24 hours' ELSE NULL END, $16, CASE WHEN $16 THEN 'CREDENCIAL_PROVISIONAL_EXISTENTE' ELSE NULL END" : ''})
       ${this.idempotente ? "ON CONFLICT DO NOTHING" : ""}
       RETURNING id, nombre, dni, correo, password_hash, rol, activo, sede_id, carrera, alcance_administrador, condicion, curso_principal_id,
         version_sesion, password_provisional_hasta, password_cambio_obligatorio, password_cambio_motivo
       ${emision ? `), entrega AS (
         INSERT INTO entregas_credenciales_usuarios (usuario_id, administrador_id, carga_id, referencia, version_sesion, vence, tipo_password)
         SELECT id, $12, $13, $14, version_sesion, now() + interval '24 hours', $15 FROM alta
       ), auditoria AS (
         INSERT INTO auditoria_credenciales_usuarios (usuario_id, actor_id, evento)
         SELECT id, $12, 'ASIGNACION_INICIAL' FROM alta
       ) SELECT * FROM alta` : ''};`,
      [
        usuario.nombre,
        usuario.dni || null,
        usuario.correo,
        usuario.passwordHash,
        usuario.rol,
        usuario.activo,
        sedeIdNumerico,
        usuario.carrera || null,
        usuario.alcanceAdministrador || null,
        usuario.condicion ?? null,
        usuario.cursoPrincipalId ?? null,
        ...(emision ? [emision.administradorId, emision.cargaId ?? null, emision.referencia,
          emision.tipoPassword ?? 'ALEATORIA', emision.requiereCambio ?? true] : []),
      ]
    );

    if (this.idempotente && res.rows.length === 0) {
      if (usuario.dni && await this.buscarPorDni(usuario.dni)) {
        throw new ErrorConflicto('El DNI ya se encuentra registrado.');
      }
      throw new Error('No se pudo guardar el postulante por un conflicto de persistencia.');
    }
    return this.mapearFilaAUsuario(res.rows[0]);
  }

  public async actualizar(usuario: Usuario): Promise<void> {
    if (!usuario.id) {
      throw new Error('No se puede actualizar un usuario sin identificador.');
    }

    const idNumerico = parseInt(usuario.id, 10);
    if (isNaN(idNumerico)) {
      throw new Error(`Identificador de usuario no valido: ${usuario.id}`);
    }

    const sedeIdNumerico = usuario.sedeId ? parseInt(usuario.sedeId, 10) : null;

    await this.pool.query(
      `UPDATE usuarios
       SET nombre = $1,
           correo = $2,
           password_hash = $3::varchar(255),
           password_provisional_hasta = CASE WHEN password_hash IS DISTINCT FROM $3::varchar(255) THEN NULL ELSE password_provisional_hasta END,
           password_cambio_obligatorio = CASE WHEN password_hash IS DISTINCT FROM $3::varchar(255) THEN false ELSE password_cambio_obligatorio END,
           password_cambio_motivo = CASE WHEN password_hash IS DISTINCT FROM $3::varchar(255) THEN NULL ELSE password_cambio_motivo END,
           activo = $4,
           sede_id = $5,
           curso_principal_id = $6,
           actualizado_en = CURRENT_TIMESTAMP
       WHERE id = $7;`,
      [
        usuario.nombre,
        usuario.correo,
        usuario.passwordHash,
        usuario.activo,
        sedeIdNumerico,
        usuario.cursoPrincipalId ?? null,
        idNumerico,
      ]
    );
  }

  public async buscarPorId(id: string): Promise<Usuario | null> {
    const idNumerico = parseInt(id, 10);
    if (isNaN(idNumerico)) {
      return null;
    }

    const res = await this.pool.query<FilaUsuario>(
      `SELECT id, nombre, dni, correo, password_hash, rol, activo, sede_id, carrera, alcance_administrador, condicion, curso_principal_id, version_sesion, password_provisional_hasta, password_cambio_obligatorio, password_cambio_motivo
       FROM usuarios
       WHERE id = $1;`,
      [idNumerico]
    );

    if (res.rows.length === 0) {
      return null;
    }

    return this.mapearFilaAUsuario(res.rows[0]);
  }

  public async buscarParaAutenticacion(id: string): Promise<UsuarioParaAutenticacion | null> {
    if (!/^[1-9]\d*$/.test(id)) return null;
    const idNumerico = Number(id);
    if (!Number.isSafeInteger(idNumerico)) return null;

    const res = await this.pool.query<FilaAutenticacion>(
      `SELECT id, nombre, correo, rol, activo, version_sesion, password_provisional_hasta,
              password_cambio_obligatorio, sede_id, carrera, alcance_administrador
       FROM usuarios WHERE id = $1;`,
      [idNumerico],
    );
    const fila = res.rows[0];
    if (!fila) return null;

    return {
      id: String(fila.id),
      nombre: fila.nombre,
      correo: fila.correo,
      rol: fila.rol as RolUsuario,
      activo: fila.activo,
      versionSesion: fila.version_sesion,
      passwordProvisionalHasta: fila.password_provisional_hasta,
      passwordCambioObligatorio: fila.password_cambio_obligatorio,
      sedeId: fila.sede_id === null ? null : String(fila.sede_id),
      carrera: fila.carrera,
      alcanceAdministrador: fila.alcance_administrador
        ? fila.alcance_administrador as AlcanceAdministrador : null,
    };
  }

  public async cambiarPassword(id: string, versionSesion: number, hash: string,
    evento: 'CAMBIO_VOLUNTARIO' | 'CAMBIO_OBLIGATORIO' = 'CAMBIO_VOLUNTARIO'): Promise<boolean> {
    const resultado = await this.pool.query(
      `WITH actualizado AS (
       UPDATE usuarios SET password_hash = $3, password_provisional_hasta = NULL,
         password_cambio_obligatorio = false, password_cambio_motivo = NULL,
         version_sesion = version_sesion + 1, actualizado_en = now()
       WHERE id = $1 AND activo AND version_sesion = $2
         AND (password_provisional_hasta IS NULL OR password_provisional_hasta > now())
       RETURNING id
       ), auditoria AS (
         INSERT INTO auditoria_credenciales_usuarios (usuario_id, actor_id, evento)
         SELECT id, id, $4 FROM actualizado
       ) SELECT id FROM actualizado`,
      [id, versionSesion, hash, evento],
    );
    return resultado.rowCount === 1;
  }

  public async buscarPorDni(dni: string): Promise<Usuario | null> {
    const res = await this.pool.query<FilaUsuario>(
      `SELECT id, nombre, dni, correo, password_hash, rol, activo, sede_id, carrera, alcance_administrador, condicion, curso_principal_id, version_sesion, password_provisional_hasta, password_cambio_obligatorio, password_cambio_motivo
       FROM usuarios
       WHERE dni = $1;`,
      [dni.trim()]
    );

    if (res.rows.length === 0) {
      return null;
    }

    return this.mapearFilaAUsuario(res.rows[0]);
  }

  public async buscarPorCorreo(correo: string): Promise<Usuario | null> {
    const res = await this.pool.query<FilaUsuario>(
      `SELECT id, nombre, dni, correo, password_hash, rol, activo, sede_id, carrera, alcance_administrador, condicion, curso_principal_id, version_sesion, password_provisional_hasta, password_cambio_obligatorio, password_cambio_motivo
       FROM usuarios
       WHERE LOWER(correo) = LOWER($1);`,
      [correo.trim().toLowerCase()]
    );

    if (res.rows.length === 0) {
      return null;
    }

    return this.mapearFilaAUsuario(res.rows[0]);
  }

  public async existeAdministradorGeneral(): Promise<boolean> {
    const res = await this.pool.query(
      `SELECT 1 FROM usuarios WHERE rol = 'ADMINISTRADOR' AND alcance_administrador = 'GENERAL' LIMIT 1;`
    );

    return (res.rowCount ?? 0) > 0;
  }

  public async listar(filtros?: FiltrosListadoUsuarios): Promise<ResultadoPaginadoUsuarios> {
    const pagina = Math.max(1, filtros?.pagina || 1);
    const limitePredeterminado = 15;
    const limite = Math.min(100, Math.max(1, filtros?.limite || limitePredeterminado));
    const auditoria = `LEFT JOIN LATERAL (
      SELECT operacion, creada_en FROM auditoria_postulantes ap
      WHERE ap.postulante_id = u.id ORDER BY ap.id DESC LIMIT 1
    ) ultima ON true`;
    let whereSql = ' WHERE 1=1';
    const params: any[] = [];
    let indiceSedeFiltro: number | undefined;
    whereSql += filtros?.estado && filtros.rol === RolUsuario.Postulante
      ? " AND u.rol = 'POSTULANTE'"
      : filtros?.estado === 'ACTIVO' && filtros.rol !== RolUsuario.Postulante
      ? ' AND u.activo'
      : filtros?.estado === 'INACTIVO' && filtros.rol !== RolUsuario.Postulante
      ? ' AND NOT u.activo'
      : filtros?.soloArchivados
      ? " AND u.rol = 'POSTULANTE' AND NOT u.activo"
      : " AND (u.rol <> 'POSTULANTE' OR u.activo)";

    const cicloActivo = `EXISTS (SELECT 1 FROM postulantes_ciclo pc_estado
      WHERE pc_estado.postulante_id = u.id AND pc_estado.desvinculado_en IS NULL)`;
    const archivadoActual = `ultima.operacion = 'ARCHIVADO' AND (ultima.creada_en IS NULL OR EXISTS (
      SELECT 1 FROM postulantes_ciclo pc_archivado WHERE pc_archivado.postulante_id = u.id
        AND pc_archivado.desvinculado_en IS NOT NULL AND pc_archivado.desvinculado_en >= ultima.creada_en))`;
    if (filtros?.estado === 'ACTIVO' && filtros.rol === RolUsuario.Postulante) {
      whereSql += ` AND u.activo AND ${cicloActivo}`;
    }
    if (filtros?.estado === 'ARCHIVADO' && filtros.rol === RolUsuario.Postulante) {
      whereSql += ` AND NOT u.activo AND NOT ${cicloActivo} AND ${archivadoActual}`;
    }
    if (filtros?.estado === 'INACTIVO' && filtros.rol === RolUsuario.Postulante) {
      whereSql += ` AND NOT u.activo AND NOT ${cicloActivo} AND NOT (${archivadoActual})`;
    }

    if (filtros?.rol) {
      params.push(filtros.rol);
      whereSql += ` AND u.rol = $${params.length}`;
    }

    if (filtros?.sedeId) {
      const sedeIdNumerico = Number(filtros.sedeId);
      if (!Number.isSafeInteger(sedeIdNumerico) || sedeIdNumerico < 1) {
        return { usuarios: [], total: 0, pagina: 1, limite };
      }
      params.push(sedeIdNumerico);
      indiceSedeFiltro = params.length;
      whereSql += filtros.rol === RolUsuario.Docente
        ? ` AND EXISTS (SELECT 1 FROM docentes_sedes ds WHERE ds.docente_id = u.id AND ds.sede_id = $${params.length} AND ds.desvinculado_en IS NULL)`
        : ` AND u.sede_id = $${params.length}`;
    }

    if (filtros?.cursoPrincipalId) {
      params.push(filtros.cursoPrincipalId);
      whereSql += ` AND u.rol = 'DOCENTE' AND u.curso_principal_id = $${params.length}`;
    }

    if (filtros?.tipoAsignacion) {
      params.push(filtros.tipoAsignacion);
      whereSql += ` AND u.rol = 'DOCENTE' AND EXISTS (
        SELECT 1 FROM docentes_sedes ds_tipo WHERE ds_tipo.docente_id = u.id
          AND ds_tipo.desvinculado_en IS NULL AND ds_tipo.tipo_asignacion = $${params.length})`;
    }

    if (filtros?.q) {
      params.push(filtros.q);
      const termino = 'LOWER($' + params.length + '::text)';
      whereSql += ` AND (strpos(LOWER(u.nombre), ${termino}) > 0
        OR strpos(u.dni, ${termino}) > 0 OR strpos(LOWER(u.correo), ${termino}) > 0)`;
    }

    if (filtros?.carrera) {
      params.push(filtros.carrera.trim().replace(/\s+/g, ' ').toLocaleUpperCase('es'));
      whereSql += ` AND UPPER(u.carrera) = $${params.length}`;
    }

    if (filtros?.cicloId) {
      params.push(filtros.cicloId);
      whereSql += ` AND EXISTS (SELECT 1 FROM postulantes_ciclo pc
        WHERE pc.postulante_id = u.id AND pc.ciclo_id = $${params.length}::uuid)`;
    }

    const countSql = `SELECT COUNT(*) AS total FROM usuarios u ${auditoria}${whereSql};`;
    const countRes = await this.pool.query<{ total: string }>(countSql, params);
    const total = parseInt(countRes.rows[0]?.total || '0', 10);
    const ultimaPagina = Math.max(1, Math.ceil(total / limite));
    const paginaEfectiva = Math.min(pagina, ultimaPagina);
    const offset = (paginaEfectiva - 1) * limite;

    const queryParams = [...params];
    let paginacionSql = '';
    if (!filtros?.sinPaginacion) {
      queryParams.push(limite);
      const limitIdx = queryParams.length;
      queryParams.push(offset);
      const offsetIdx = queryParams.length;
      paginacionSql = ` LIMIT $${limitIdx} OFFSET $${offsetIdx}`;
    }
    const orden = filtros?.rol
      ? 'UPPER(BTRIM(u.nombre)) ASC, u.id ASC'
      : 'u.id ASC';
    const filtrarSedesVinculadas = filtros?.rol === RolUsuario.Docente && filtros.sedeVinculadaSoloId && indiceSedeFiltro
      ? ` AND ds.sede_id = $${indiceSedeFiltro}` : '';

    const selectSql = `SELECT u.id, u.nombre, u.dni, u.correo, u.rol, u.activo, u.sede_id::text AS "sedeId",
                 u.carrera, u.condicion, u.alcance_administrador, u.curso_principal_id AS "cursoPrincipalId",
                 COALESCE((SELECT json_agg(json_build_object('id', s.id::text, 'nombre', s.nombre,
                     'tipoAsignacion', ds.tipo_asignacion) ORDER BY s.nombre, s.id)
                   FROM docentes_sedes ds JOIN sedes s ON s.id = ds.sede_id
                   WHERE ds.docente_id = u.id AND ds.desvinculado_en IS NULL${filtrarSedesVinculadas}), '[]'::json) AS sedes,
                 CASE WHEN u.rol <> 'POSTULANTE' AND u.activo THEN 'ACTIVO'
                      WHEN u.rol <> 'POSTULANTE' AND NOT u.activo THEN 'INACTIVO'
                      WHEN u.activo AND ${cicloActivo} THEN 'ACTIVO'
                      WHEN NOT u.activo AND NOT ${cicloActivo} AND ${archivadoActual} THEN 'ARCHIVADO'
                      ELSE 'INACTIVO' END AS estado,
                 COALESCE((SELECT json_agg(json_build_object(
                   'id', ca.id::text, 'nombre', ca.nombre, 'vinculado', pc.desvinculado_en IS NULL
                 ) ORDER BY ca.inicia_el DESC, ca.id)
                   FROM postulantes_ciclo pc JOIN ciclos_academicos ca ON ca.id = pc.ciclo_id
                   WHERE pc.postulante_id = u.id), '[]'::json) AS ciclos
               FROM usuarios u ${auditoria}${whereSql}
                ORDER BY ${orden}${paginacionSql};`;

    const res = await this.pool.query<UsuarioListado>(selectSql, queryParams);
    return {
      usuarios: res.rows.map(fila => ({
        ...fila,
        id: String(fila.id),
        sedeId: fila.sedeId == null ? null : String(fila.sedeId),
        ciclos: Array.isArray(fila.ciclos) ? fila.ciclos : [],
        cursoPrincipalId: fila.cursoPrincipalId ?? null,
        sedes: Array.isArray(fila.sedes) ? fila.sedes : [],
      })),
      total,
      pagina: paginaEfectiva,
      limite,
    };
  }
}

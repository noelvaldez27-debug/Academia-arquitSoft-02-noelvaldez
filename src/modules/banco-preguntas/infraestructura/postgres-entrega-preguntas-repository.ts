import { Pool, PoolClient } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import {
  EntregaPregunta, EntregaPreguntasRepository, PropuestaEntregaPregunta,
} from '../dominio/entrega-preguntas-repository';
import {
  CandidataSeleccion, CursoSimulacroBanco, VersionPregunta,
  seleccionarPreguntasCurso, validarPublicacionBanco, validarVersionPregunta,
} from '../dominio/version-pregunta';
import { ContenidoPregunta, validarContenidoPregunta } from '../dominio/pregunta';
import { transaccionBanco } from './transaccion-banco';
import { sanitizarVisuales } from './sanitizar-imagen';

type Base = Pick<Pool, 'query' | 'connect'>;

export class PostgresEntregaPreguntasRepository implements EntregaPreguntasRepository {
  constructor(private readonly bd: Base) {}

  async permiteEntrega(sedeId: string, cursoId: string, simulacroId: string): Promise<boolean> {
    const { rows } = await this.bd.query<{ permitida: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM configuraciones_simulacro c
         JOIN cantidades_curso_simulacro cc ON cc.simulacro_id = c.id AND cc.curso_id = $2
         WHERE c.id = $3 AND c.sede_id = $1
           AND NOT EXISTS (SELECT 1 FROM versiones_simulacro v WHERE v.id = c.id)
       ) AS permitida`, [Number(sedeId), cursoId, simulacroId],
    );
    return rows[0]?.permitida ?? false;
  }

  async buscarPorClave(sedeId: string, claveIdempotencia: string): Promise<EntregaPregunta | null> {
    const { rows } = await this.bd.query<EntregaPregunta>(
      `SELECT id, sede_id::text AS "sedeId", curso_id AS "cursoId", simulacro_id AS "simulacroId",
              docente_id AS "docenteId", archivo, mime, clave_idempotencia AS "claveIdempotencia",
              huella_sha256 AS "huellaSha256", estado, motivo_error AS "motivoError"
       FROM entregas_preguntas WHERE sede_id = $1 AND clave_idempotencia = $2`,
      [Number(sedeId), claveIdempotencia],
    );
    return rows[0] ?? null;
  }

  async registrar(entrega: EntregaPregunta): Promise<{ entrega: EntregaPregunta; duplicada: boolean }> {
    return transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<EntregaPregunta>(
        `INSERT INTO entregas_preguntas
          (id, sede_id, curso_id, simulacro_id, docente_id, archivo, mime, clave_idempotencia, huella_sha256, estado)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'RECIBIDA')
         ON CONFLICT (sede_id, clave_idempotencia) DO NOTHING
         RETURNING id, sede_id::text AS "sedeId", curso_id AS "cursoId", simulacro_id AS "simulacroId",
                   docente_id AS "docenteId", archivo, mime, clave_idempotencia AS "claveIdempotencia",
                   huella_sha256 AS "huellaSha256", estado, motivo_error AS "motivoError"`,
        [entrega.id, Number(entrega.sedeId), entrega.cursoId, entrega.simulacroId, entrega.docenteId,
          entrega.archivo, entrega.mime, entrega.claveIdempotencia, entrega.huellaSha256],
      );
      if (rows[0]) {
        await tx.query('INSERT INTO envios_entregas_preguntas (entrega_id) VALUES ($1)', [entrega.id]);
        return { entrega: rows[0], duplicada: false };
      }
      const existente = await this.buscarEn(tx, entrega.sedeId, entrega.claveIdempotencia, true);
      if (!existente) throw new ErrorBancoPreguntas('conflicto', 'No se pudo confirmar la idempotencia de la entrega.');
      if (!mismoContenido(existente, entrega)) {
        throw new ErrorBancoPreguntas('conflicto', 'La clave de idempotencia ya se utilizó con otra entrega.');
      }
      return { entrega: existente, duplicada: true };
    });
  }

  async buscar(id: string): Promise<EntregaPregunta | null> {
    const { rows } = await this.bd.query<EntregaPregunta>(
      `SELECT id, sede_id::text AS "sedeId", curso_id AS "cursoId", simulacro_id AS "simulacroId",
              docente_id AS "docenteId", archivo, mime, clave_idempotencia AS "claveIdempotencia",
              huella_sha256 AS "huellaSha256", estado, motivo_error AS "motivoError"
       FROM entregas_preguntas WHERE id = $1`, [id],
    );
    return rows[0] ?? null;
  }

  async listar(sedeIds: string[] | null, simulacroId: string, docenteId?: string): Promise<EntregaPregunta[]> {
    const { rows } = await this.bd.query<EntregaPregunta>(
      `SELECT id, sede_id::text AS "sedeId", curso_id AS "cursoId", simulacro_id AS "simulacroId",
              docente_id AS "docenteId", archivo, mime, clave_idempotencia AS "claveIdempotencia",
              huella_sha256 AS "huellaSha256", estado, motivo_error AS "motivoError"
       FROM entregas_preguntas
       WHERE ($1::integer[] IS NULL OR sede_id = ANY($1::integer[])) AND simulacro_id = $2
         AND ($3::text IS NULL OR docente_id = $3)
       ORDER BY curso_id, creada_en, id`,
      [sedeIds?.map(Number) ?? null, simulacroId, docenteId ?? null],
    );
    return rows;
  }

  async configurarCantidad(sedeId: string, simulacroId: string, cursoId: string, cantidad: number): Promise<void> {
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 500) {
      throw new ErrorBancoPreguntas('validacion', 'La cantidad debe ser un entero entre 1 y 500.');
    }
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ sedeId: string | null }>(
        'SELECT sede_id::text AS "sedeId" FROM configuraciones_simulacro WHERE id = $1 FOR UPDATE', [simulacroId],
      );
      if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
      if (!rows[0].sedeId || rows[0].sedeId !== sedeId) throw new ErrorBancoPreguntas('acceso', 'El simulacro no pertenece a la sede solicitada.');
      if (await this.estaPublicado(tx, simulacroId)) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      await tx.query(
        `INSERT INTO cantidades_curso_simulacro (simulacro_id, curso_id, cantidad) VALUES ($1,$2,$3)
         ON CONFLICT (simulacro_id, curso_id) DO UPDATE SET cantidad = EXCLUDED.cantidad`,
        [simulacroId, cursoId, cantidad],
      );
    });
  }

  async prepararSeleccion(simulacroId: string, cursoId: string): Promise<CursoSimulacroBanco> {
    const { rows: config } = await this.bd.query<{ sedeId: string | null; cantidad: number; publicado: boolean }>(
      `SELECT c.sede_id::text AS "sedeId", cc.cantidad,
        EXISTS (SELECT 1 FROM versiones_simulacro v WHERE v.id = c.id) AS publicado
       FROM configuraciones_simulacro c JOIN cantidades_curso_simulacro cc
         ON cc.simulacro_id = c.id AND cc.curso_id = $2 WHERE c.id = $1`, [simulacroId, cursoId],
    );
    if (!config[0]) throw new ErrorBancoPreguntas('no-encontrado', 'El curso no está configurado para este simulacro.');
    if (!config[0].sedeId) throw new ErrorBancoPreguntas('conflicto', 'El simulacro histórico no tiene sede clasificable.');
    const { rows: seleccion } = await this.bd.query<CursoSimulacroBanco['seleccion'][number]>(
      `SELECT pregunta_id AS "preguntaId", numero_version AS "numeroVersion", orden
         FROM seleccion_preguntas_simulacro WHERE simulacro_id = $1 AND curso_id = $2 ORDER BY orden`,
      [simulacroId, cursoId],
    );
    return { simulacroId, sedeId: config[0].sedeId, cursoId, cantidad: config[0].cantidad,
      publicado: config[0].publicado, seleccion };
  }

  async sedeSimulacro(simulacroId: string): Promise<string | null> {
    const { rows } = await this.bd.query<{ sedeId: string | null }>(
      'SELECT sede_id::text AS "sedeId" FROM configuraciones_simulacro WHERE id = $1', [simulacroId],
    );
    if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    return rows[0].sedeId;
  }

  async simulacrosDisponibles(sedeId: string, cursoId: string) {
    const { rows } = await this.bd.query<{ id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number }>(
      `SELECT c.id, c.nombre, c.duracion_minutos AS "duracionMinutos", cc.cantidad AS "cantidadPreguntas"
         FROM configuraciones_simulacro c JOIN cantidades_curso_simulacro cc
           ON cc.simulacro_id = c.id AND cc.curso_id = $2
        WHERE c.sede_id = $1
          AND NOT EXISTS (SELECT 1 FROM versiones_simulacro v WHERE v.id = c.id)
        ORDER BY c.nombre, c.id`, [Number(sedeId), cursoId],
    );
    return rows;
  }

  async consultarPropuestas(entregaId: string): Promise<PropuestaEntregaPregunta[]> {
    const { rows } = await this.bd.query<PropuestaEntregaPregunta>(
      `SELECT id, contenido, estado FROM propuestas_entrega_preguntas
        WHERE entrega_id = $1 ORDER BY creada_en, id`, [entregaId],
    );
    return rows;
  }

  async validarPropuesta(entregaId: string, propuestaId: string, docenteId: string,
    contenido: ContenidoPregunta, preguntaId: string): Promise<void> {
    const normalizado = validarContenidoPregunta(contenido);
    const contenidoValidado = { ...normalizado,
      ...(normalizado.visuales && { visuales: sanitizarVisuales(normalizado.visuales) }) };
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows: entrega } = await tx.query<{ sedeId: string; cursoId: string; docenteId: string; simulacroId: string; estado: string }>(
        `SELECT sede_id::text AS "sedeId", curso_id AS "cursoId", docente_id AS "docenteId",
                simulacro_id AS "simulacroId", estado FROM entregas_preguntas WHERE id = $1 FOR UPDATE`, [entregaId],
      );
      if (!entrega[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Entrega no encontrada.');
      if (entrega[0].docenteId !== docenteId) throw new ErrorBancoPreguntas('acceso', 'Solo el docente responsable puede validar esta entrega.');
      if (entrega[0].estado !== 'PENDIENTE_REVISION') throw new ErrorBancoPreguntas('conflicto', 'La entrega no está pendiente de revisión.');
      const { rows: propuesta } = await tx.query<{ estado: string }>(
        'SELECT estado FROM propuestas_entrega_preguntas WHERE id = $1 AND entrega_id = $2 FOR UPDATE', [propuestaId, entregaId],
      );
      if (!propuesta[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Propuesta no encontrada.');
      if (propuesta[0].estado !== 'PENDIENTE_VALIDACION') throw new ErrorBancoPreguntas('conflicto', 'La propuesta ya fue revisada.');
      const { rows: config } = await tx.query<{ publicado: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM versiones_simulacro WHERE id = $1) AS publicado', [entrega[0].simulacroId],
      );
      if (config[0]?.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado está congelado.');
      await tx.query(
        `INSERT INTO preguntas_banco (id, curso_id, contenido, habilitada, sede_id, version_actual)
         VALUES ($1,$2,$3,true,$4,1)`,
        [preguntaId, entrega[0].cursoId, JSON.stringify(contenidoValidado), Number(entrega[0].sedeId)],
      );
      await tx.query(
        `INSERT INTO versiones_pregunta_banco
          (pregunta_id, numero_version, sede_id, contenido, estado, autor_docente_id, validada_por, validada_en)
         VALUES ($1,1,$2,$3,'VALIDADA',$4,$4,CURRENT_TIMESTAMP)`,
        [preguntaId, Number(entrega[0].sedeId), JSON.stringify(contenidoValidado), docenteId],
      );
      await tx.query("UPDATE propuestas_entrega_preguntas SET estado = 'VALIDADA' WHERE id = $1", [propuestaId]);
      await this.actualizarEstadoEntrega(tx, entregaId);
    });
  }

  async rechazarPropuesta(entregaId: string, propuestaId: string, docenteId: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows: entrega } = await tx.query<{ docenteId: string; estado: string }>(
        'SELECT docente_id AS "docenteId", estado FROM entregas_preguntas WHERE id = $1 FOR UPDATE', [entregaId],
      );
      if (!entrega[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Entrega no encontrada.');
      if (entrega[0].docenteId !== docenteId) throw new ErrorBancoPreguntas('acceso', 'Solo el docente responsable puede revisar esta entrega.');
      if (entrega[0].estado !== 'PENDIENTE_REVISION') throw new ErrorBancoPreguntas('conflicto', 'La entrega no está pendiente de revisión.');
      const { rowCount } = await tx.query(
        `UPDATE propuestas_entrega_preguntas SET estado = 'RECHAZADA'
          WHERE id = $1 AND entrega_id = $2 AND estado = 'PENDIENTE_VALIDACION'`, [propuestaId, entregaId],
      );
      if (!rowCount) throw new ErrorBancoPreguntas('conflicto', 'La propuesta ya fue revisada o no pertenece a la entrega.');
      await this.actualizarEstadoEntrega(tx, entregaId);
    });
  }

  private async actualizarEstadoEntrega(tx: PoolClient, entregaId: string): Promise<void> {
    await tx.query(
      `UPDATE entregas_preguntas SET estado = 'VALIDADA'
       WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM propuestas_entrega_preguntas
         WHERE entrega_id = $1 AND estado = 'PENDIENTE_VALIDACION')
         AND EXISTS (SELECT 1 FROM propuestas_entrega_preguntas WHERE entrega_id = $1)`, [entregaId],
    );
  }

  async reclamarParaProceso(id: string): Promise<EntregaPregunta | null> {
    return transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<EntregaPregunta>(
        `UPDATE entregas_preguntas SET estado = 'EN_PROCESO', motivo_error = NULL
         WHERE id = $1 AND estado IN ('RECIBIDA', 'EN_PROCESO', 'ERROR')
         RETURNING id, sede_id::text AS "sedeId", curso_id AS "cursoId", simulacro_id AS "simulacroId",
                   docente_id AS "docenteId", archivo, mime, clave_idempotencia AS "claveIdempotencia",
                   huella_sha256 AS "huellaSha256", estado, motivo_error AS "motivoError"`, [id],
      );
      return rows[0] ?? null;
    });
  }

  async guardarPropuestas(id: string, propuestas: PropuestaEntregaPregunta[], textoExtraido?: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ estado: string }>(
        'SELECT estado FROM entregas_preguntas WHERE id = $1 FOR UPDATE', [id],
      );
      if (!rows[0] || !['EN_PROCESO', 'PENDIENTE_REVISION'].includes(rows[0].estado)) {
        throw new ErrorBancoPreguntas('conflicto', 'La entrega no está disponible para registrar propuestas.');
      }
      for (const propuesta of propuestas) {
        const { rows: insertadas } = await tx.query<{ id: string }>(
          `INSERT INTO propuestas_entrega_preguntas (id, entrega_id, contenido, estado)
           VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING RETURNING id`,
          [propuesta.id, id, JSON.stringify(propuesta.contenido), propuesta.estado],
        );
        if (!insertadas[0]) {
          const { rows: existente } = await tx.query<{ entregaId: string; contenido: unknown; estado: string }>(
            `SELECT entrega_id AS "entregaId", contenido, estado FROM propuestas_entrega_preguntas WHERE id = $1`,
            [propuesta.id],
          );
          if (!existente[0] || existente[0].entregaId !== id ||
              JSON.stringify(existente[0].contenido) !== JSON.stringify(propuesta.contenido)) {
            throw new ErrorBancoPreguntas('conflicto', 'La propuesta ya existe con otro contenido.');
          }
        }
      }
      await tx.query(
        `UPDATE entregas_preguntas SET estado = 'PENDIENTE_REVISION', texto_extraido = COALESCE($2, texto_extraido)
          WHERE id = $1`, [id, textoExtraido ?? null],
      );
    });
  }

  async marcarError(id: string, motivoSeguro: string): Promise<void> {
    await this.bd.query(
      `UPDATE entregas_preguntas SET estado = 'ERROR', motivo_error = $2
       WHERE id = $1 AND estado IN ('RECIBIDA', 'EN_PROCESO')`, [id, motivoSeguro],
    );
  }

  async guardarVersionNueva(version: VersionPregunta): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ sedeId: string | null; cursoId: string; versionActual: number }>(
        `SELECT sede_id::text AS "sedeId", curso_id AS "cursoId", version_actual AS "versionActual"
           FROM preguntas_banco WHERE id = $1 FOR UPDATE`, [version.preguntaId],
      );
      if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Pregunta no encontrada.');
      if (!rows[0].sedeId || rows[0].sedeId !== version.sedeId || rows[0].cursoId !== version.cursoId ||
          version.estado !== 'PENDIENTE_VALIDACION') {
        throw new ErrorBancoPreguntas('acceso', 'La nueva versión no corresponde al alcance de la pregunta.');
      }
      const { rows: estado } = await tx.query<{ ultima: number; pendientes: number }>(
        `SELECT COALESCE(MAX(numero_version), 0)::integer AS ultima,
                count(*) FILTER (WHERE estado = 'PENDIENTE_VALIDACION')::integer AS pendientes
           FROM versiones_pregunta_banco WHERE pregunta_id = $1`, [version.preguntaId],
      );
      if (estado[0].pendientes || version.numeroVersion !== estado[0].ultima + 1) {
        throw new ErrorBancoPreguntas('conflicto', 'La pregunta tiene una versión pendiente o cambió de manera concurrente.');
      }
      await tx.query(
        `INSERT INTO versiones_pregunta_banco
          (pregunta_id, numero_version, sede_id, contenido, estado, autor_docente_id)
         VALUES ($1,$2,$3,$4,'PENDIENTE_VALIDACION',$5)`,
        [version.preguntaId, version.numeroVersion, Number(version.sedeId), JSON.stringify(contenidoDe(version)), version.autorDocenteId],
      );
    });
  }

  async validarVersion(preguntaId: string, numeroVersion: number, docenteId: string, fecha: Date): Promise<VersionPregunta> {
    return transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<Omit<VersionPregunta, keyof ContenidoPregunta> & { contenido: ContenidoPregunta }>(
        `SELECT pregunta_id AS "preguntaId", numero_version AS "numeroVersion", sede_id::text AS "sedeId",
                p.curso_id AS "cursoId", contenido, estado, autor_docente_id AS "autorDocenteId",
                validada_por AS "validadaPor", validada_en AS "validadaEn"
           FROM versiones_pregunta_banco v JOIN preguntas_banco p ON p.id = v.pregunta_id
          WHERE pregunta_id = $1 AND numero_version = $2 FOR UPDATE OF v, p`, [preguntaId, numeroVersion],
      );
      if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Versión de pregunta no encontrada.');
      const version = { ...rows[0], ...rows[0].contenido } as VersionPregunta;
      const validada = validarVersionPregunta(version, docenteId, fecha);
      const { rowCount } = await tx.query(
        `UPDATE versiones_pregunta_banco SET estado = 'VALIDADA', validada_por = $3, validada_en = $4
          WHERE pregunta_id = $1 AND numero_version = $2 AND estado = 'PENDIENTE_VALIDACION'
            AND autor_docente_id = $3
            AND numero_version = (SELECT MAX(numero_version) FROM versiones_pregunta_banco WHERE pregunta_id = $1)`,
        [preguntaId, numeroVersion, docenteId, fecha],
      );
      if (!rowCount) throw new ErrorBancoPreguntas('conflicto', 'La versión cambió o ya fue validada.');
      await tx.query(
        `UPDATE preguntas_banco SET contenido = $2, version_actual = $3, habilitada = true
          WHERE id = $1`, [preguntaId, JSON.stringify(contenidoDe(validada)), numeroVersion],
      );
      return validada;
    });
  }

  async guardarSeleccionCurso(curso: CursoSimulacroBanco, ids: string[]): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows: config } = await tx.query<{ id: string; sedeId: string | null }>(
        `SELECT id, sede_id::text AS "sedeId" FROM configuraciones_simulacro WHERE id = $1 FOR UPDATE`,
        [curso.simulacroId],
      );
      if (!config[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
      if (config[0].sedeId !== curso.sedeId) throw new ErrorBancoPreguntas('acceso', 'El simulacro no pertenece a la sede solicitada.');
      if (await this.estaPublicado(tx, curso.simulacroId)) {
        throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      }
      const { rows: cantidad } = await tx.query<{ cantidad: number }>(
        'SELECT cantidad FROM cantidades_curso_simulacro WHERE simulacro_id = $1 AND curso_id = $2',
        [curso.simulacroId, curso.cursoId],
      );
      if (!cantidad[0]) throw new ErrorBancoPreguntas('no-encontrado', 'El curso no está configurado en este simulacro.');
      const { rows: seleccionActual } = await tx.query<CursoSimulacroBanco['seleccion'][number]>(
        `SELECT pregunta_id AS "preguntaId", numero_version AS "numeroVersion", orden
           FROM seleccion_preguntas_simulacro WHERE simulacro_id = $1 AND curso_id = $2 ORDER BY orden`,
        [curso.simulacroId, curso.cursoId],
      );
      const { rows: candidatas } = await tx.query<CandidataSeleccion & { contenido: ContenidoPregunta }>(
        `SELECT p.id AS "preguntaId", p.version_actual AS "numeroVersion", p.sede_id::text AS "sedeId",
                p.curso_id AS "cursoId", p.habilitada, v.contenido, v.estado,
                v.autor_docente_id AS "autorDocenteId", v.validada_por AS "validadaPor", v.validada_en AS "validadaEn"
           FROM preguntas_banco p JOIN versiones_pregunta_banco v
             ON v.pregunta_id = p.id AND v.numero_version = p.version_actual
          WHERE p.id = ANY($1::text[]) FOR SHARE OF p, v`, [ids],
      );
      const disponibles = candidatas.map(({ contenido, ...fila }) => ({ ...contenido, ...fila }));
      const propuesta = seleccionarPreguntasCurso({ ...curso, cantidad: cantidad[0].cantidad, publicado: false,
        seleccion: seleccionActual }, ids, disponibles);
      await tx.query('DELETE FROM seleccion_preguntas_simulacro WHERE simulacro_id = $1 AND curso_id = $2',
        [curso.simulacroId, curso.cursoId]);
      for (const seleccion of propuesta) {
        await tx.query(
          `INSERT INTO seleccion_preguntas_simulacro
            (simulacro_id, sede_id, curso_id, pregunta_id, numero_version, orden)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [curso.simulacroId, Number(curso.sedeId), curso.cursoId, seleccion.preguntaId,
            seleccion.numeroVersion, seleccion.orden],
        );
      }
      await tx.query(
        `UPDATE configuraciones_simulacro SET preguntas = COALESCE(
          (SELECT jsonb_agg(pregunta_id ORDER BY curso_id, orden)
             FROM seleccion_preguntas_simulacro WHERE simulacro_id = $1), '[]'::jsonb)
         WHERE id = $1`, [curso.simulacroId],
      );
    });
  }

  async publicar(simulacroId: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows: config } = await tx.query<{ id: string; nombre: string; duracionMinutos: number; sedeId: string | null;
        inicioProgramado: Date | null; finProgramado: Date | null }>(
        `SELECT id, nombre, duracion_minutos AS "duracionMinutos", sede_id::text AS "sedeId",
                inicio_programado AS "inicioProgramado", fin_programado AS "finProgramado"
           FROM configuraciones_simulacro WHERE id = $1 FOR UPDATE`, [simulacroId],
      );
      if (!config[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
      if (!config[0].sedeId) throw new ErrorBancoPreguntas('conflicto', 'El simulacro histórico no tiene sede clasificable.');
      if (await this.estaPublicado(tx, simulacroId)) throw new ErrorBancoPreguntas('conflicto', 'El simulacro ya fue publicado.');

      const { rows: cantidades } = await tx.query<{ cursoId: string; cantidad: number }>(
        `SELECT curso_id AS "cursoId", cantidad FROM cantidades_curso_simulacro
          WHERE simulacro_id = $1 ORDER BY curso_id`, [simulacroId],
      );
      const { rows: seleccion } = await tx.query<CandidataSeleccion & { orden: number; contenido: ContenidoPregunta }>(
        `SELECT p.id AS "preguntaId", s.numero_version AS "numeroVersion", p.sede_id::text AS "sedeId",
                p.curso_id AS "cursoId", p.habilitada, v.contenido, v.estado,
                v.autor_docente_id AS "autorDocenteId", v.validada_por AS "validadaPor", v.validada_en AS "validadaEn",
                s.orden
           FROM seleccion_preguntas_simulacro s
           JOIN preguntas_banco p ON p.id = s.pregunta_id
           JOIN versiones_pregunta_banco v ON v.pregunta_id = s.pregunta_id AND v.numero_version = s.numero_version
          WHERE s.simulacro_id = $1 ORDER BY p.curso_id, s.orden FOR SHARE OF p, v`, [simulacroId],
      );
      const cursos = cantidades.map(c => ({
        simulacroId, sedeId: config[0].sedeId!, cursoId: c.cursoId, cantidad: c.cantidad,
        publicado: false,
        seleccion: seleccion.filter(p => p.cursoId === c.cursoId)
          .map(p => ({ preguntaId: p.preguntaId, numeroVersion: p.numeroVersion, orden: p.orden })),
      }));
      const todasLasPreguntas = seleccion.map(({ contenido, ...fila }) => ({ ...contenido, ...fila }));
      const { rows: entregas } = await tx.query<{ entregaId: string; estado: 'RECIBIDA' | 'EN_PROCESO' | 'PENDIENTE_REVISION' | 'VALIDADA' | 'ERROR' }>(
        `SELECT id AS "entregaId", estado FROM entregas_preguntas
          WHERE simulacro_id = $1 ORDER BY id FOR SHARE`, [simulacroId],
      );
      validarPublicacionBanco(cursos, todasLasPreguntas, entregas);
      const preguntas = seleccion.map(({ preguntaId, cursoId, contenido }) => ({
        id: preguntaId, cursoId, ...contenido,
      }));
      await tx.query(
        `INSERT INTO versiones_simulacro
           (id, nombre, duracion_minutos, sede_id, inicio_programado, fin_programado, preguntas)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [simulacroId, config[0].nombre, config[0].duracionMinutos, config[0].sedeId,
          config[0].inicioProgramado, config[0].finProgramado, JSON.stringify(preguntas)],
      );
    });
  }

  async listarCandidatas(sedeId: string, cursoId: string): Promise<CandidataSeleccion[]> {
    const { rows } = await this.bd.query<CandidataSeleccion & { contenido: ContenidoPregunta }>(
      `SELECT p.id AS "preguntaId", p.version_actual AS "numeroVersion", p.sede_id::text AS "sedeId",
              p.curso_id AS "cursoId", p.habilitada, v.contenido, v.estado,
              v.autor_docente_id AS "autorDocenteId", v.validada_por AS "validadaPor", v.validada_en AS "validadaEn"
         FROM preguntas_banco p JOIN versiones_pregunta_banco v
           ON v.pregunta_id = p.id AND v.numero_version = p.version_actual
        WHERE p.sede_id = $1 AND p.curso_id = $2 AND p.habilitada
        ORDER BY p.id`, [Number(sedeId), cursoId],
    );
    return rows.map(({ contenido, ...fila }) => ({ ...contenido, ...fila }));
  }

  async versionActualPregunta(id: string): Promise<VersionPregunta | null> {
    const { rows } = await this.bd.query<Omit<VersionPregunta, keyof ContenidoPregunta> & { contenido: ContenidoPregunta }>(
      `SELECT v.pregunta_id AS "preguntaId", v.numero_version AS "numeroVersion", v.sede_id::text AS "sedeId",
              p.curso_id AS "cursoId", v.contenido, v.estado, v.autor_docente_id AS "autorDocenteId",
              v.validada_por AS "validadaPor", v.validada_en AS "validadaEn"
         FROM versiones_pregunta_banco v JOIN preguntas_banco p ON p.id = v.pregunta_id
        WHERE v.pregunta_id = $1 AND v.numero_version = p.version_actual`, [id],
    );
    if (!rows[0]) return null;
    const { contenido, ...version } = rows[0];
    return { ...version, ...contenido };
  }

  private async buscarEn(tx: PoolClient, sedeId: string, claveIdempotencia: string, bloquear: boolean) {
    const { rows } = await tx.query<EntregaPregunta>(
      `SELECT id, sede_id::text AS "sedeId", curso_id AS "cursoId", simulacro_id AS "simulacroId",
              docente_id AS "docenteId", archivo, mime, clave_idempotencia AS "claveIdempotencia",
              huella_sha256 AS "huellaSha256", estado, motivo_error AS "motivoError"
       FROM entregas_preguntas WHERE sede_id = $1 AND clave_idempotencia = $2${bloquear ? ' FOR UPDATE' : ''}`,
      [Number(sedeId), claveIdempotencia],
    );
    return rows[0] ?? null;
  }

  private async estaPublicado(tx: PoolClient, simulacroId: string): Promise<boolean> {
    const { rows } = await tx.query<{ publicado: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM versiones_simulacro WHERE id = $1) AS publicado', [simulacroId],
    );
    return rows[0]?.publicado ?? false;
  }
}

function mismoContenido(actual: EntregaPregunta, nueva: EntregaPregunta): boolean {
  return actual.huellaSha256 === nueva.huellaSha256 && actual.docenteId === nueva.docenteId &&
    actual.cursoId === nueva.cursoId && actual.simulacroId === nueva.simulacroId && actual.mime === nueva.mime;
}

function contenidoDe(pregunta: VersionPregunta): ContenidoPregunta {
  return {
    enunciado: pregunta.enunciado, alternativas: pregunta.alternativas, correcta: pregunta.correcta,
    ...(pregunta.temaId !== undefined && { temaId: pregunta.temaId }),
    ...(pregunta.visuales && { visuales: sanitizarVisuales(pregunta.visuales) }),
  };
}

import { ConfirmChannel } from 'amqplib';
import { Pool, PoolClient } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { ContenidoPregunta, validarContenidoPregunta } from '../dominio/pregunta';
import { crearVersionPreguntaAdministrativa, VersionPregunta } from '../dominio/version-pregunta';
import { crearVersionActualidad, DatosPreguntaActualidad, PreguntaActualidad } from '../dominio/pregunta-actualidad';
import { DISTRIBUCION_SIMULACRO_INTEGRAL, diagnosticarBorradorIntegral } from '../dominio/distribucion-simulacro-integral';
import { DiagnosticoBorrador, SeleccionSimulacroRepository } from '../aplicacion/seleccion-simulacro.port';
import { transaccionBanco } from './transaccion-banco';
import { ServicioIA } from '../../../compartido/aplicacion/servicio-ia';
import { ModoSeleccionSimulacro } from '../aplicacion/seleccion-simulacro.port';
import { validarRespuestaSeleccionIA } from '../aplicacion/validar-respuesta-seleccion-ia';

export const COLA_SELECCION_SIMULACRO = 'banco-preguntas.seleccion-simulacro-integral';
type Base = Pick<Pool, 'query' | 'connect'>;
type Contexto = { id: string; sedeId: string; cicloId: string | null; semana: number | null; publicado: boolean; esDemostracion:boolean };

export class PostgresSeleccionSimulacroRepository implements SeleccionSimulacroRepository {
  constructor(private readonly bd: Base, private readonly generarId: () => string,
    private readonly ia?: Pick<ServicioIA, 'seleccionarIdentificadores'>) {}

  async marcarBorradorDemostracion(simulacroId:string,sedeId:string,actorId:string,motivo:string):Promise<{esDemostracion:true;yaMarcado:boolean}> {
    return transaccionBanco(this.bd as Pool,async tx=>{
      const config=await this.contexto(tx,simulacroId,sedeId,true);
      if(config.publicado) throw new ErrorBancoPreguntas('conflicto','No se puede clasificar como demo un simulacro publicado.');
      if(config.esDemostracion) return {esDemostracion:true,yaMarcado:true};
      if(!motivo.trim()||motivo.trim().length<10||motivo.trim().length>500)
        throw new ErrorBancoPreguntas('validacion','Indica un motivo de demostración de 10 a 500 caracteres.');
      const {rows:selecciones}=await tx.query(`SELECT 1 FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1
        UNION ALL SELECT 1 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 LIMIT 1`,[simulacroId]);
      const {rows:examenes}=await tx.query(`SELECT 1 FROM examenes_rendicion WHERE simulacro_id=$1 LIMIT 1`,[simulacroId]);
      const {rows:resultados}=await tx.query(`SELECT 1 FROM resultados_examen WHERE simulacro_id=$1 LIMIT 1`,[simulacroId]);
      const {rows:activas}=await tx.query(`SELECT 1 FROM solicitudes_seleccion_simulacro WHERE simulacro_id=$1 AND estado IN ('PENDIENTE','PROCESANDO') LIMIT 1`,[simulacroId]);
      if(selecciones.length||examenes.length||resultados.length||activas.length) throw new ErrorBancoPreguntas('conflicto','Solo se puede clasificar un borrador vacío, no publicado y sin procesamiento activo.');
      await tx.query(`UPDATE configuraciones_simulacro SET es_demostracion=true WHERE id=$1 AND sede_id=$2::integer
        AND eliminado_en IS NULL AND NOT es_demostracion`,[simulacroId,Number(sedeId)]);
      await tx.query(`INSERT INTO auditoria_clasificacion_simulacro_demo(simulacro_id,sede_id,actor_id,motivo)
        VALUES($1,$2::integer,$3::integer,$4)`,[simulacroId,Number(sedeId),Number(actorId),motivo.trim()]);
      return {esDemostracion:true,yaMarcado:false};
    });
  }

  async configurarAmbito(simulacroId: string, sedeId: string, cicloId: string, semana: number): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const config = await this.contexto(tx, simulacroId, sedeId, true);
      if (config.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      const { rows: ciclo } = await tx.query('SELECT id FROM ciclos_academicos WHERE id=$1::uuid AND cerrado_en IS NULL FOR SHARE', [cicloId]);
      if (!ciclo[0]) throw new ErrorBancoPreguntas('validacion', 'El ciclo no existe o está cerrado.');
      const { rows: selecciones } = await tx.query(`SELECT 1 FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1
        UNION ALL SELECT 1 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 LIMIT 1`, [simulacroId]);
      const { rows: extra } = await tx.query(`SELECT curso_id FROM cantidades_curso_simulacro WHERE simulacro_id=$1
        AND curso_id <> ALL($2::text[]) LIMIT 1`, [simulacroId,
        DISTRIBUCION_SIMULACRO_INTEGRAL.filter(item => item.codigo !== 'actualidad').map(item => item.codigo)]);
      if (extra[0]) throw new ErrorBancoPreguntas('conflicto', 'El borrador contiene categorías fuera de la distribución aprobada.');
      const mismoAmbito = config.cicloId === cicloId && config.semana === semana;
      if (selecciones[0] && !mismoAmbito) {
        throw new ErrorBancoPreguntas('conflicto', 'No se puede asignar un ciclo/semana a preguntas ya seleccionadas sin revisión administrativa.');
      }
      await tx.query('UPDATE configuraciones_simulacro SET ciclo_id=$2::uuid, semana=$3 WHERE id=$1 AND eliminado_en IS NULL', [simulacroId, cicloId, semana]);
      const cursos = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(item => item.codigo !== 'actualidad');
      for (const curso of cursos) {
        await tx.query(`INSERT INTO cantidades_curso_simulacro(simulacro_id,curso_id,cantidad) VALUES($1,$2,$3)
          ON CONFLICT(simulacro_id,curso_id) DO UPDATE SET cantidad=EXCLUDED.cantidad`, [simulacroId, curso.codigo, curso.cantidad]);
      }
    });
  }

  async diagnostico(simulacroId: string, sedeId: string): Promise<DiagnosticoBorrador> {
    const config = await this.contexto(this.bd, simulacroId, sedeId, false);
    const { rows: seleccionadas } = await this.bd.query<{ categoriaId: string; preguntaId: string; orden: number; elegible: boolean }>(
      `SELECT categoria_id AS "categoriaId", pregunta_id AS "preguntaId", orden, elegible
       FROM (
         SELECT s.curso_id AS categoria_id, s.pregunta_id, s.orden,
           (p.id IS NOT NULL AND p.habilitada AND v.estado='VALIDADA' AND t.id IS NOT NULL AND pl.id IS NOT NULL
             AND NOT s.requiere_revision_fuente) AS elegible
         FROM seleccion_preguntas_simulacro s
         LEFT JOIN preguntas_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id AND p.curso_id=s.curso_id
         LEFT JOIN versiones_pregunta_banco v ON v.pregunta_id=s.pregunta_id AND v.numero_version=s.numero_version
         LEFT JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.vigente
         LEFT JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=$2::uuid AND pl.semana=$3
         WHERE s.simulacro_id=$1 AND s.sede_id=$4
         UNION ALL
         SELECT 'actualidad', a.pregunta_id, a.orden, (p.id IS NOT NULL AND p.estado='VALIDADA') AS elegible
         FROM seleccion_preguntas_actualidad_simulacro a
         LEFT JOIN preguntas_actualidad_banco p ON p.id=a.pregunta_id AND p.sede_id=a.sede_id
         WHERE a.simulacro_id=$1 AND a.sede_id=$4
       ) seleccion_total
       ORDER BY CASE categoria_id ${ordenCursosSql} ELSE 18 END, orden`, [simulacroId, config.cicloId, config.semana, Number(sedeId)],
    );
    const elegiblesIncorrectos = seleccionadas.filter(item => !item.elegible).length;
    const base = diagnosticarBorradorIntegral(seleccionadas);
    const { rows: cuotasFilas } = await this.bd.query<{ cursoId: string; cantidad: number }>(
      'SELECT curso_id AS "cursoId",cantidad FROM cantidades_curso_simulacro WHERE simulacro_id=$1 ORDER BY curso_id', [simulacroId]);
    const cuotasConfiguradas = cuotasOficiales(cuotasFilas);
    const ambitoConfigurado = Boolean(config.cicloId && config.semana);
    return { ...base, simulacroId, sedeId, cicloId: config.cicloId, semana: config.semana,
      ambitoConfigurado, cuotasConfiguradas,
      publicable: base.publicable && ambitoConfigurado && cuotasConfiguradas && elegiblesIncorrectos === 0,
      seleccionesFueraDeSemana: elegiblesIncorrectos };
  }

  async solicitar(simulacroId: string, sedeId: string, claveIdempotencia: string, modo: ModoSeleccionSimulacro = 'DETERMINISTA') {
    return transaccionBanco(this.bd as Pool, async tx => {
      const config = await this.contexto(tx, simulacroId, sedeId, true);
      if (config.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      if (!config.cicloId || !config.semana) throw new ErrorBancoPreguntas('conflicto', 'Configura ciclo y semana antes de seleccionar preguntas.');
      const id = this.generarId();
      const proveedor = modo === 'IA' ? 'SIMULADO' : 'REGLAS';
      const { rows } = await tx.query<{ id: string; estado: string; modo: ModoSeleccionSimulacro }>(`INSERT INTO solicitudes_seleccion_simulacro
        (id,simulacro_id,sede_id,clave_idempotencia,modo,proveedor) VALUES($1::uuid,$2,$3,$4,$5,$6)
        ON CONFLICT(simulacro_id,clave_idempotencia) DO NOTHING RETURNING id,estado,modo`,
      [id, simulacroId, Number(sedeId), claveIdempotencia, modo, proveedor]);
      if (rows[0]) {
        await tx.query('INSERT INTO envios_seleccion_simulacro(solicitud_id) VALUES($1::uuid)', [id]);
        await tx.query(`INSERT INTO resultados_seleccion_simulacro_curso(solicitud_id,curso_id)
          SELECT $1::uuid,curso_id FROM catalogo_oficial_cursos_banco`, [id]);
        await tx.query('INSERT INTO resultados_seleccion_simulacro_actualidad(solicitud_id) VALUES($1::uuid)', [id]);
        return { solicitudId: rows[0].id, estado: rows[0].estado, duplicada: false, modo: rows[0].modo };
      }
      const { rows: existente } = await tx.query<{ id: string; estado: string; modo: ModoSeleccionSimulacro }>(`SELECT id,estado,modo FROM solicitudes_seleccion_simulacro
        WHERE simulacro_id=$1 AND clave_idempotencia=$2 AND sede_id=$3 FOR UPDATE`, [simulacroId, claveIdempotencia, Number(sedeId)]);
      if (!existente[0]) throw new ErrorBancoPreguntas('conflicto', 'La clave de idempotencia pertenece a otra sede o solicitud.');
      if (existente[0].modo !== modo) throw new ErrorBancoPreguntas('conflicto', 'La clave de idempotencia ya fue usada con otro modo de selección.');
      return { solicitudId: existente[0].id, estado: existente[0].estado, duplicada: true, modo: existente[0].modo };
    });
  }

  async estado(simulacroId: string, sedeId: string, solicitudId: string) {
    await this.contexto(this.bd, simulacroId, sedeId, false);
    const { rows } = await this.bd.query(`SELECT s.id AS "solicitudId",s.estado,s.modo,s.proveedor,s.diagnostico,s.motivo_error AS "motivoError",
        s.creada_en AS "creadaEn",s.actualizada_en AS "actualizadaEn",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('cursoId',r.curso_id,'estado',r.estado,'intentos',r.intentos,
          'cantidadCandidatas',r.cantidad_candidatas,'cantidadSeleccionada',r.cantidad_seleccionada,'codigoError',r.codigo_error)
          ORDER BY c.orden) FROM resultados_seleccion_simulacro_curso r JOIN catalogo_oficial_cursos_banco c ON c.curso_id=r.curso_id
          WHERE r.solicitud_id=s.id),'[]'::jsonb) AS cursos,
        (SELECT jsonb_build_object('estado',a.estado,'intentos',a.intentos,'cantidadCandidatas',a.cantidad_candidatas,
          'cantidadSeleccionada',a.cantidad_seleccionada,'codigoError',a.codigo_error)
          FROM resultados_seleccion_simulacro_actualidad a WHERE a.solicitud_id=s.id) AS actualidad
      FROM solicitudes_seleccion_simulacro s
      WHERE s.id=$1::uuid AND s.simulacro_id=$2 AND s.sede_id=$3`, [solicitudId, simulacroId, Number(sedeId)]);
    if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Solicitud de selección no encontrada.');
    return rows[0];
  }

  async revision(simulacroId: string, sedeId?: string): Promise<unknown> {
    const { rows: config } = await this.bd.query(`SELECT id, sede_id::text AS "sedeId", ciclo_id::text AS "cicloId", semana,
      EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=c.id) AS publicado
      FROM configuraciones_simulacro c WHERE c.id=$1 AND c.eliminado_en IS NULL
        AND ($2::integer IS NULL OR c.sede_id=$2)`, [simulacroId, sedeId ? Number(sedeId) : null]);
    if (!config.length) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado en el ámbito solicitado.');
    const { rows: academicas } = await this.bd.query(`SELECT s.sede_id::text AS "sedeId", s.curso_id AS "categoriaId",
      s.pregunta_id AS "preguntaId",s.numero_version AS "numeroVersion",s.orden,s.requiere_revision_fuente AS "requiereRevisionFuente",
      v.estado,v.contenido,v.autor_docente_id AS "autorDocenteId",v.autor_admin_id AS "autorAdminId",
      v.propuesta_id AS "propuestaId",v.validada_por AS "validadaPor",v.validada_en AS "validadaEn",fuentes.datos AS fuentes
      FROM seleccion_preguntas_simulacro s JOIN versiones_pregunta_banco v
      ON v.pregunta_id=s.pregunta_id AND v.numero_version=s.numero_version
      LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('materialId',f.material_id,'estado',m.estado,
        'vinculadaEn',f.vinculada_en) ORDER BY f.vinculada_en,f.material_id) AS datos
        FROM fuentes_versiones_pregunta_material f JOIN materiales_academicos_semanales m ON m.id=f.material_id
        WHERE f.pregunta_id=s.pregunta_id AND f.numero_version=s.numero_version AND f.sede_id=s.sede_id) fuentes ON true
      WHERE s.simulacro_id=$1 AND ($2::integer IS NULL OR s.sede_id=$2)
      ORDER BY CASE s.curso_id ${ordenCursosSql} ELSE 99 END,s.orden`, [simulacroId, sedeId ? Number(sedeId) : null]);
    const { rows: actualidad } = await this.bd.query(`SELECT s.sede_id::text AS "sedeId",'actualidad' AS "categoriaId",
      p.id AS "preguntaId",p.numero_version AS "numeroVersion",s.orden,false AS "requiereRevisionFuente",
      p.estado,p.contenido,p.autor_admin_id AS "autorAdminId",p.validada_por AS "validadaPor",p.validada_en AS "validadaEn",
      p.fuente_url AS "fuenteUrl",p.publicada_en AS "publicadaEn",p.consultada_en AS "consultadaEn",p.sustento
      FROM seleccion_preguntas_actualidad_simulacro s JOIN preguntas_actualidad_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id
      WHERE s.simulacro_id=$1 AND ($2::integer IS NULL OR s.sede_id=$2) ORDER BY s.orden`, [simulacroId, sedeId ? Number(sedeId) : null]);
    return { ...config[0], preguntas: [...academicas, ...actualidad] };
  }

  async corregirPregunta(simulacroId: string, sedeId: string, preguntaId: string, contenido: ContenidoPregunta, actorId: string) {
    return transaccionBanco(this.bd as Pool, async tx => {
      const cfg = await this.contexto(tx, simulacroId, sedeId, true);
      if (cfg.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      const { rows } = await tx.query<VersionPregunta & { contenido: ContenidoPregunta }>(`SELECT p.id AS "preguntaId",p.version_actual AS "numeroVersion",
        p.sede_id::text AS "sedeId",p.curso_id AS "cursoId",v.contenido,v.estado,v.autor_docente_id AS "autorDocenteId",
        v.autor_admin_id AS "autorAdminId",v.validada_por AS "validadaPor",v.validada_en AS "validadaEn"
        FROM seleccion_preguntas_simulacro s JOIN preguntas_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id
        JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual
        WHERE s.simulacro_id=$1 AND s.sede_id=$2 AND s.pregunta_id=$3 FOR UPDATE OF p,v,s`, [simulacroId, Number(sedeId), preguntaId]);
      if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'La pregunta no pertenece al borrador de esta sede.');
      const actual = { ...rows[0], ...rows[0].contenido } as VersionPregunta;
      const version = crearVersionPreguntaAdministrativa(actual, contenido, actorId);
      const { rows: pendiente } = await tx.query(`SELECT 1 FROM versiones_pregunta_banco WHERE pregunta_id=$1 AND estado='PENDIENTE_VALIDACION'`, [preguntaId]);
      if (pendiente.length || version.numeroVersion !== rows[0].numeroVersion + 1) throw new ErrorBancoPreguntas('conflicto', 'La pregunta ya tiene una revisión pendiente.');
      await tx.query(`INSERT INTO versiones_pregunta_banco(pregunta_id,numero_version,sede_id,contenido,estado,autor_admin_id)
        VALUES($1,$2,$3,$4,'PENDIENTE_VALIDACION',$5)`, [preguntaId, version.numeroVersion, Number(sedeId), JSON.stringify(contenidoDe(version)), actorId]);
      await tx.query(`UPDATE seleccion_preguntas_simulacro SET numero_version=$4 WHERE simulacro_id=$1 AND sede_id=$2 AND pregunta_id=$3`,
        [simulacroId, Number(sedeId), preguntaId, version.numeroVersion]);
      return { numeroVersion: version.numeroVersion };
    });
  }

  async aprobarPregunta(simulacroId: string, sedeId: string, preguntaId: string, numeroVersion: number, actorId: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const cfg = await this.contexto(tx, simulacroId, sedeId, true);
      if (cfg.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      const { rows } = await tx.query<{ contenido: ContenidoPregunta; estado: string; autorAdminId: string; cursoId: string }>(
        `SELECT v.contenido,v.estado,v.autor_admin_id AS "autorAdminId",p.curso_id AS "cursoId"
         FROM seleccion_preguntas_simulacro s JOIN versiones_pregunta_banco v
           ON v.pregunta_id=s.pregunta_id AND v.numero_version=s.numero_version
         JOIN preguntas_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id
         WHERE s.simulacro_id=$1 AND s.sede_id=$2 AND s.pregunta_id=$3 AND s.numero_version=$4 FOR UPDATE OF s,v,p`,
        [simulacroId, Number(sedeId), preguntaId, numeroVersion]);
      if (!rows[0] || rows[0].estado !== 'PENDIENTE_VALIDACION' || rows[0].autorAdminId !== actorId) {
        throw new ErrorBancoPreguntas('conflicto', 'La revisión pendiente no pertenece a esta sede o ya fue resuelta.');
      }
      validarContenidoPregunta(rows[0].contenido);
      const actualizado = await tx.query(`UPDATE versiones_pregunta_banco SET estado='VALIDADA',validada_por=$3,validada_en=now()
        WHERE pregunta_id=$1 AND numero_version=$2 AND estado='PENDIENTE_VALIDACION' AND autor_admin_id=$3`, [preguntaId, numeroVersion, actorId]);
      if (!actualizado.rowCount) throw new ErrorBancoPreguntas('conflicto', 'La versión dejó de estar pendiente.');
      await tx.query('UPDATE preguntas_banco SET contenido=$2,version_actual=$3,habilitada=true WHERE id=$1',
        [preguntaId, JSON.stringify(rows[0].contenido), numeroVersion]);
      await tx.query(`UPDATE seleccion_preguntas_simulacro SET requiere_revision_fuente=false
        WHERE simulacro_id=$1 AND sede_id=$2 AND pregunta_id=$3 AND numero_version=$4`, [simulacroId, Number(sedeId), preguntaId, numeroVersion]);
      await this.sincronizarPreguntas(tx, simulacroId);
    });
  }

  async reemplazarPregunta(simulacroId: string, sedeId: string, preguntaId: string, reemplazoId: string, actorId: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const cfg = await this.contexto(tx, simulacroId, sedeId, true);
      if (cfg.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      const { rows: actual } = await tx.query<{ cursoId: string; orden: number; numeroVersion: number }>(`SELECT curso_id AS "cursoId",orden,numero_version AS "numeroVersion" FROM seleccion_preguntas_simulacro
        WHERE simulacro_id=$1 AND sede_id=$2 AND pregunta_id=$3 FOR UPDATE`, [simulacroId, Number(sedeId), preguntaId]);
      if (!actual[0]) throw new ErrorBancoPreguntas('no-encontrado', 'La pregunta no está seleccionada en este borrador.');
      const { rows: candidata } = await tx.query(`SELECT p.version_actual AS "numeroVersion",p.curso_id AS "cursoId"
        FROM preguntas_banco p JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual
        JOIN configuraciones_simulacro c ON c.id=$3 AND c.sede_id=p.sede_id AND c.eliminado_en IS NULL
        JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.curso_id=p.curso_id AND t.vigente
        JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=c.ciclo_id AND pl.semana=c.semana
        WHERE p.id=$1 AND p.sede_id=$2 AND p.habilitada AND v.estado='VALIDADA'
        AND NOT EXISTS(SELECT 1 FROM fuentes_versiones_pregunta_material f JOIN materiales_academicos_semanales m ON m.id=f.material_id
          WHERE f.pregunta_id=p.id AND f.numero_version=v.numero_version AND m.estado='RETIRADO') FOR SHARE OF p,v`, [reemplazoId, Number(sedeId),simulacroId]);
      if (!candidata[0] || candidata[0].cursoId !== actual[0].cursoId) throw new ErrorBancoPreguntas('validacion', 'El reemplazo debe estar validado y pertenecer a la misma sede y categoría.');
      const { rows: duplicada } = await tx.query(`SELECT 1 FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1 AND pregunta_id=$2
        UNION ALL SELECT 1 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 AND pregunta_id=$2 LIMIT 1`, [simulacroId,reemplazoId]);
      if (duplicada.length) throw new ErrorBancoPreguntas('validacion', 'La pregunta ya está seleccionada en este simulacro.');
      await tx.query(`INSERT INTO auditoria_reemplazo_pregunta_simulacro(simulacro_id,sede_id,tipo_categoria,categoria_id,
        pregunta_anterior_id,version_anterior,pregunta_nueva_id,version_nueva,orden,actor_id)
        VALUES($1,$2,'ACADEMICA',$3,$4,$5,$6,$7,$8,$9)`,
        [simulacroId,Number(sedeId),actual[0].cursoId,preguntaId,actual[0].numeroVersion,reemplazoId,candidata[0].numeroVersion,actual[0].orden,actorId]);
      await tx.query(`UPDATE seleccion_preguntas_simulacro SET pregunta_id=$4,numero_version=$5,requiere_revision_fuente=false
        WHERE simulacro_id=$1 AND sede_id=$2 AND pregunta_id=$3`, [simulacroId,Number(sedeId),preguntaId,reemplazoId,candidata[0].numeroVersion]);
      await this.sincronizarPreguntas(tx, simulacroId);
    });
  }

  async corregirActualidad(simulacroId: string, sedeId: string, preguntaId: string, datos: Omit<DatosPreguntaActualidad, 'sedeId'>, actorId: string) {
    return transaccionBanco(this.bd as Pool, async tx => {
      const cfg = await this.contexto(tx, simulacroId, sedeId, true);
      if (cfg.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
      const { rows } = await tx.query<any>(`SELECT p.id,p.sede_id::text AS "sedeId",p.contenido,p.fuente_url AS "fuenteUrl",
        p.publicada_en AS "publicadaEn",p.consultada_en AS "consultadaEn",p.sustento,p.estado,p.numero_version AS "numeroVersion",
        p.version_anterior_id AS "versionAnteriorId",p.ambito FROM seleccion_preguntas_actualidad_simulacro s
        JOIN preguntas_actualidad_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id
        WHERE s.simulacro_id=$1 AND s.sede_id=$2 AND p.id=$3 FOR UPDATE OF s,p`,[simulacroId,Number(sedeId),preguntaId]);
      if(!rows[0]) throw new ErrorBancoPreguntas('no-encontrado','La pregunta de Actualidad no está seleccionada en este borrador.');
      const actual={...rows[0],...rows[0].contenido} as PreguntaActualidad;
      const nueva=crearVersionActualidad(actual,{...datos,sedeId},this.generarId(),new Date());
      await tx.query(`INSERT INTO preguntas_actualidad_banco(id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,estado,
        numero_version,version_anterior_id,autor_admin_id,ambito)
        VALUES($1,$2,$3,$4,$5,$6,$7,'PENDIENTE_VALIDACION',$8,$9,$10,$11)`,
        [nueva.id,Number(sedeId),JSON.stringify(contenidoDeActualidad(nueva)),nueva.fuenteUrl,nueva.publicadaEn,nueva.consultadaEn,
          nueva.sustento,nueva.numeroVersion,preguntaId,actorId,nueva.ambito]);
      const actualizado=await tx.query(`UPDATE seleccion_preguntas_actualidad_simulacro SET pregunta_id=$4
        WHERE simulacro_id=$1 AND sede_id=$2 AND pregunta_id=$3`,[simulacroId,Number(sedeId),preguntaId,nueva.id]);
      if(!actualizado.rowCount) throw new ErrorBancoPreguntas('conflicto','La selección cambió durante la corrección.');
      await this.sincronizarPreguntas(tx,simulacroId);
      return {preguntaId:nueva.id,numeroVersion:nueva.numeroVersion};
    });
  }

  async aprobarActualidad(simulacroId: string, sedeId: string, preguntaId: string, actorId: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const cfg=await this.contexto(tx,simulacroId,sedeId,true);
      if(cfg.publicado) throw new ErrorBancoPreguntas('conflicto','El simulacro publicado no admite cambios.');
      const result=await tx.query(`UPDATE preguntas_actualidad_banco p SET estado='VALIDADA',validada_por=$4,validada_en=now()
        WHERE p.id=$3 AND p.sede_id=$2 AND p.estado='PENDIENTE_VALIDACION' AND p.autor_admin_id=$4
          AND EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro s WHERE s.simulacro_id=$1 AND s.sede_id=$2 AND s.pregunta_id=p.id)`,
        [simulacroId,Number(sedeId),preguntaId,actorId]);
      if(!result.rowCount) throw new ErrorBancoPreguntas('conflicto','La revisión de Actualidad no está pendiente dentro del borrador.');
    });
  }

  async reemplazarActualidad(simulacroId: string, sedeId: string, preguntaId: string, reemplazoId: string, actorId: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const cfg=await this.contexto(tx,simulacroId,sedeId,true);
      if(cfg.publicado) throw new ErrorBancoPreguntas('conflicto','El simulacro publicado no admite cambios.');
      const actual=await tx.query<{orden:number;numeroVersion:number}>(`SELECT s.orden,p.numero_version AS "numeroVersion" FROM seleccion_preguntas_actualidad_simulacro s
        JOIN preguntas_actualidad_banco p ON p.id=s.pregunta_id WHERE s.simulacro_id=$1 AND s.sede_id=$2 AND s.pregunta_id=$3 FOR UPDATE OF s,p`,[simulacroId,Number(sedeId),preguntaId]);
      if(!actual.rowCount||!actual.rows[0]) throw new ErrorBancoPreguntas('no-encontrado','La pregunta de Actualidad no está seleccionada en este borrador.');
      const candidata=await tx.query<{numeroVersion:number}>(`SELECT p.numero_version AS "numeroVersion" FROM preguntas_actualidad_banco p WHERE p.id=$1 AND p.sede_id=$2 AND p.estado='VALIDADA'
        AND NOT EXISTS(SELECT 1 FROM preguntas_actualidad_banco h WHERE h.version_anterior_id=p.id) FOR SHARE`,[reemplazoId,Number(sedeId)]);
      if(!candidata.rowCount||!candidata.rows[0]) throw new ErrorBancoPreguntas('validacion','El reemplazo debe ser una versión validada vigente de Actualidad de la misma sede.');
      const duplicada=await tx.query(`SELECT 1 FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1 AND pregunta_id=$2
        UNION ALL SELECT 1 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 AND pregunta_id=$2 LIMIT 1`,[simulacroId,reemplazoId]);
      if(duplicada.rowCount) throw new ErrorBancoPreguntas('validacion','La pregunta ya está seleccionada en este simulacro.');
      await tx.query(`INSERT INTO auditoria_reemplazo_pregunta_simulacro(simulacro_id,sede_id,tipo_categoria,categoria_id,
        pregunta_anterior_id,version_anterior,pregunta_nueva_id,version_nueva,orden,actor_id)
        VALUES($1,$2,'ACTUALIDAD','actualidad',$3,$4,$5,$6,$7,$8)`,
        [simulacroId,Number(sedeId),preguntaId,actual.rows[0].numeroVersion,reemplazoId,candidata.rows[0].numeroVersion,actual.rows[0].orden,actorId]);
      await tx.query('UPDATE seleccion_preguntas_actualidad_simulacro SET pregunta_id=$4 WHERE simulacro_id=$1 AND sede_id=$2 AND pregunta_id=$3',[simulacroId,Number(sedeId),preguntaId,reemplazoId]);
      await this.sincronizarPreguntas(tx,simulacroId);
    });
  }

  private async sincronizarPreguntas(tx: Pick<PoolClient,'query'>, simulacroId: string) {
    await tx.query(`UPDATE configuraciones_simulacro SET preguntas=COALESCE((SELECT jsonb_agg(pregunta_id ORDER BY orden_categoria,orden) FROM (
      SELECT pregunta_id,orden,CASE curso_id ${ordenCursosSql} ELSE 99 END AS orden_categoria FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1
      UNION ALL SELECT pregunta_id,orden,18 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1) q),'[]'::jsonb) WHERE id=$1`,[simulacroId]);
  }

  async publicarPendiente(canal: ConfirmChannel): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ solicitud_id: string }>(`SELECT e.solicitud_id FROM envios_seleccion_simulacro e
        JOIN solicitudes_seleccion_simulacro s ON s.id=e.solicitud_id
        WHERE NOT e.publicado AND s.estado='PENDIENTE' ORDER BY e.actualizado_en,e.solicitud_id LIMIT 1 FOR UPDATE OF e SKIP LOCKED`);
      if (!rows[0]) return;
      const id = rows[0].solicitud_id;
      await new Promise<void>((resolve, reject) => canal.sendToQueue(COLA_SELECCION_SIMULACRO,
        Buffer.from(JSON.stringify({ solicitudId: id })), { persistent: true, contentType: 'application/json' },
        error => error ? reject(error) : resolve()));
      await tx.query(`UPDATE envios_seleccion_simulacro SET publicado=true,intentos=intentos+1,actualizado_en=now()
        WHERE solicitud_id=$1::uuid`, [id]);
    });
  }

  async procesar(solicitudId: string): Promise<void> {
    // Evita doble selección/proveedor aun cuando el repositorio se invoque concurrentemente
    // fuera del consumidor RabbitMQ (que conserva además su lock de sesión).
    const cliente = await this.bd.connect();
    let tomado = false;
    try {
      await cliente.query("SELECT pg_advisory_lock(hashtextextended('seleccion-procesamiento:' || $1,0))", [solicitudId]);
      tomado = true;
      await this.procesarBajoBloqueo(solicitudId);
    } finally {
      if (tomado) {
        try { await cliente.query("SELECT pg_advisory_unlock(hashtextextended('seleccion-procesamiento:' || $1,0))", [solicitudId]); }
        finally { cliente.release(); }
      } else cliente.release();
    }
  }

  private async procesarBajoBloqueo(solicitudId: string): Promise<void> {
    const { rows } = await this.bd.query<{ modo: ModoSeleccionSimulacro; estado: string }>(
      'SELECT modo,estado FROM solicitudes_seleccion_simulacro WHERE id=$1::uuid', [solicitudId]);
    if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Solicitud de selección no encontrada.');
    if (rows[0].estado === 'COMPLETADA' || rows[0].estado === 'ERROR') return;
    if (rows[0].modo === 'IA') return this.procesarInteligente(solicitudId);
    return this.procesarDeterminista(solicitudId);
  }

  private async procesarDeterminista(solicitudId: string): Promise<void> {
    await transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ simulacroId: string; sedeId: string; cicloId: string | null; semana: number | null; estado: string; publicado: boolean }>(
        `SELECT s.simulacro_id AS "simulacroId",s.sede_id::text AS "sedeId",c.ciclo_id::text AS "cicloId",c.semana,s.estado,
          EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=c.id) AS publicado
         FROM solicitudes_seleccion_simulacro s JOIN configuraciones_simulacro c
           ON c.id=s.simulacro_id AND c.sede_id=s.sede_id AND c.eliminado_en IS NULL
         WHERE s.id=$1::uuid FOR UPDATE OF s,c`, [solicitudId]);
      const trabajo = rows[0];
      if (!trabajo) throw new ErrorBancoPreguntas('no-encontrado', 'Solicitud de selección no encontrada.');
      if (trabajo.estado === 'COMPLETADA') return;
      if (trabajo.publicado || !trabajo.cicloId || !trabajo.semana) throw new ErrorBancoPreguntas('conflicto', 'El borrador no está disponible para selección.');
      const { rows: cuotas } = await tx.query<{ cursoId: string; cantidad: number }>(
        'SELECT curso_id AS "cursoId",cantidad FROM cantidades_curso_simulacro WHERE simulacro_id=$1 ORDER BY curso_id', [trabajo.simulacroId]);
      if (!cuotasOficiales(cuotas)) throw new ErrorBancoPreguntas('conflicto', 'El borrador no tiene las cuotas oficiales de 17 cursos.');
      await tx.query(`UPDATE solicitudes_seleccion_simulacro SET estado='PROCESANDO',actualizada_en=now(),motivo_error=NULL
        WHERE id=$1::uuid`, [solicitudId]);
      for (const categoria of DISTRIBUCION_SIMULACRO_INTEGRAL.filter(item => item.codigo !== 'actualidad')) {
        const { rows: actual } = await tx.query<{ cantidad: number }>(`SELECT count(*)::integer AS cantidad FROM seleccion_preguntas_simulacro
          WHERE simulacro_id=$1 AND curso_id=$2`, [trabajo.simulacroId, categoria.codigo]);
        const faltan = categoria.cantidad - actual[0].cantidad;
        if (faltan < 0) throw new ErrorBancoPreguntas('conflicto', `La categoría ${categoria.nombre} supera su cuota.`);
        if (!faltan) {
          await tx.query(`UPDATE resultados_seleccion_simulacro_curso SET estado='COMPLETADA',
            cantidad_seleccionada=$3,actualizado_en=now() WHERE solicitud_id=$1::uuid AND curso_id=$2`,
          [solicitudId,categoria.codigo,actual[0].cantidad]);
          continue;
        }
        const { rows: candidatas } = await tx.query<{ id: string; version: number }>(`SELECT p.id,p.version_actual AS version
          FROM preguntas_banco p JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual
          JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.curso_id=p.curso_id AND t.vigente
          JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=$3::uuid AND pl.semana=$4
          WHERE p.sede_id=$1 AND p.curso_id=$2 AND p.habilitada AND v.estado='VALIDADA'
            AND ((SELECT COALESCE(es_demostracion,false) FROM configuraciones_simulacro WHERE id=$5) OR NOT p.es_demostracion)
            AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro sx WHERE sx.simulacro_id=$5 AND sx.pregunta_id=p.id)
            AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro ax WHERE ax.simulacro_id=$5 AND ax.pregunta_id=p.id)
            AND NOT EXISTS(SELECT 1 FROM fuentes_versiones_pregunta_material f
              JOIN materiales_academicos_semanales m ON m.id=f.material_id
              WHERE f.pregunta_id=p.id AND f.numero_version=v.numero_version AND m.estado='RETIRADO')
          ORDER BY p.id LIMIT $6 FOR SHARE OF p,v`,
        [Number(trabajo.sedeId), categoria.codigo, trabajo.cicloId, trabajo.semana, trabajo.simulacroId, faltan]);
        for (const [indice, pregunta] of candidatas.entries()) {
          await tx.query(`INSERT INTO seleccion_preguntas_simulacro
            (simulacro_id,sede_id,curso_id,pregunta_id,numero_version,orden) VALUES($1,$2,$3,$4,$5,$6)
            ON CONFLICT(simulacro_id,pregunta_id) DO NOTHING`,
          [trabajo.simulacroId, Number(trabajo.sedeId), categoria.codigo, pregunta.id, pregunta.version, actual[0].cantidad + indice + 1]);
        }
        await tx.query(`UPDATE resultados_seleccion_simulacro_curso SET estado=$3,cantidad_candidatas=$4,
          cantidad_seleccionada=$5,actualizado_en=now() WHERE solicitud_id=$1::uuid AND curso_id=$2`,
        [solicitudId,categoria.codigo,candidatas.length < faltan ? 'SIN_CANDIDATAS' : 'COMPLETADA',candidatas.length,candidatas.length]);
      }
      await this.completarActualidadDeterminista(tx, solicitudId, trabajo.simulacroId, trabajo.sedeId);
      const diagnostico = await this.diagnosticoTx(tx, trabajo.simulacroId, trabajo.sedeId, trabajo.cicloId, trabajo.semana);
      await tx.query(`UPDATE configuraciones_simulacro SET preguntas=COALESCE((SELECT jsonb_agg(pregunta_id ORDER BY orden_categoria,orden)
        FROM (SELECT pregunta_id,orden,CASE curso_id ${ordenCursosSql} ELSE 99 END AS orden_categoria
          FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1 UNION ALL
          SELECT pregunta_id,orden,18 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1) q),'[]'::jsonb)
        WHERE id=$1`, [trabajo.simulacroId]);
      await tx.query(`UPDATE solicitudes_seleccion_simulacro SET estado='COMPLETADA',diagnostico=$2::jsonb,actualizada_en=now()
        WHERE id=$1::uuid`, [solicitudId, JSON.stringify(diagnostico)]);
    });
  }

  private async procesarInteligente(solicitudId: string): Promise<void> {
    if (!this.ia) throw new ErrorBancoPreguntas('conflicto', 'La selección IA no tiene un proveedor simulado configurado.');
    const trabajo = await transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<{ simulacroId:string;sedeId:string;cicloId:string|null;semana:number|null;estado:string;publicado:boolean }>(
        `SELECT s.simulacro_id AS "simulacroId",s.sede_id::text AS "sedeId",c.ciclo_id::text AS "cicloId",c.semana,s.estado,
          EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=c.id) AS publicado
         FROM solicitudes_seleccion_simulacro s JOIN configuraciones_simulacro c
           ON c.id=s.simulacro_id AND c.sede_id=s.sede_id AND c.eliminado_en IS NULL
         WHERE s.id=$1::uuid FOR UPDATE OF s,c`,[solicitudId]);
      if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado','Solicitud de selección no encontrada.');
      const item=rows[0];
      if(item.estado==='COMPLETADA'||item.estado==='ERROR') return item;
      if(item.publicado||!item.cicloId||!item.semana) throw new ErrorBancoPreguntas('conflicto','El borrador no está disponible para selección.');
      const {rows:cuotas}=await tx.query<{cursoId:string;cantidad:number}>(
        'SELECT curso_id AS "cursoId",cantidad FROM cantidades_curso_simulacro WHERE simulacro_id=$1 ORDER BY curso_id',[item.simulacroId]);
      if(!cuotasOficiales(cuotas)) throw new ErrorBancoPreguntas('conflicto','El borrador no tiene las cuotas oficiales de 17 cursos.');
      await tx.query(`UPDATE solicitudes_seleccion_simulacro SET estado='PROCESANDO',actualizada_en=now(),motivo_error=NULL
        WHERE id=$1::uuid`,[solicitudId]);
      return item;
    });
    if(trabajo.estado==='COMPLETADA'||trabajo.estado==='ERROR'||!trabajo.cicloId||!trabajo.semana) return;

    let huboError=false;
    for(const categoria of DISTRIBUCION_SIMULACRO_INTEGRAL.filter(item=>item.codigo!=='actualidad')) {
      const {rows:checkpoint}=await this.bd.query<{estado:string;intentos:number}>(
        'SELECT estado,intentos FROM resultados_seleccion_simulacro_curso WHERE solicitud_id=$1::uuid AND curso_id=$2',[solicitudId,categoria.codigo]);
      if(checkpoint[0]?.estado==='COMPLETADA'||checkpoint[0]?.estado==='SIN_CANDIDATAS') continue;
      const candidatas=await transaccionBanco(this.bd as Pool,async tx=>{
        const {rows:conteo}=await tx.query<{cantidad:number}>(`SELECT count(*)::integer AS cantidad FROM seleccion_preguntas_simulacro
          WHERE simulacro_id=$1 AND curso_id=$2`,[trabajo.simulacroId,categoria.codigo]);
        const faltan=categoria.cantidad-conteo[0].cantidad;
        if(faltan<0) throw new ErrorBancoPreguntas('conflicto',`La categoría ${categoria.nombre} supera su cuota.`);
        if(faltan===0) return {faltan,actual:conteo[0].cantidad,rows:[]};
        const {rows}=await tx.query<{id:string;version:number;enunciado:string;tema:string;dificultad:string|null}>(
          `SELECT p.id,p.version_actual AS version,COALESCE(v.contenido->>'enunciado','') AS enunciado,t.nombre AS tema,
             NULLIF(v.contenido->>'dificultad','') AS dificultad
           FROM preguntas_banco p JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual
           JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.curso_id=p.curso_id AND t.vigente
           JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=$3::uuid AND pl.semana=$4
           WHERE p.sede_id=$1 AND p.curso_id=$2 AND p.habilitada AND v.estado='VALIDADA'
             AND ((SELECT COALESCE(es_demostracion,false) FROM configuraciones_simulacro WHERE id=$5) OR NOT p.es_demostracion)
             AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro sx WHERE sx.simulacro_id=$5 AND sx.pregunta_id=p.id)
             AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro ax WHERE ax.simulacro_id=$5 AND ax.pregunta_id=p.id)
             AND NOT EXISTS(SELECT 1 FROM fuentes_versiones_pregunta_material f JOIN materiales_academicos_semanales m ON m.id=f.material_id
               WHERE f.pregunta_id=p.id AND f.numero_version=v.numero_version AND f.sede_id=$1 AND m.estado='RETIRADO')
           ORDER BY p.id LIMIT 100`,[Number(trabajo.sedeId),categoria.codigo,trabajo.cicloId,trabajo.semana,trabajo.simulacroId]);
        return {faltan,actual:conteo[0].cantidad,rows};
      });
      if(candidatas.faltan===0) {
        await this.actualizarCurso(solicitudId,categoria.codigo,'COMPLETADA',0,0,candidatas.actual);
        continue;
      }
      if(candidatas.rows.length<candidatas.faltan) {
        await this.actualizarCurso(solicitudId,categoria.codigo,'SIN_CANDIDATAS',0,candidatas.rows.length,0);
        continue;
      }
      const referencias=new Map<string,{id:string;version:number}>();
      const candidatasIA=candidatas.rows.map(c=>{
        const referencia=this.generarId();referencias.set(referencia,{id:c.id,version:c.version});
        return {referencia,enunciado:c.enunciado,tema:c.tema,...(c.dificultad?{dificultad:c.dificultad}:{})};
      });
      const solicitudIA={curso:categoria.nombre,temasPlanificados:[...new Set(candidatas.rows.map(c=>c.tema))],
        cantidad:candidatas.faltan,candidatas:candidatasIA};
      if(JSON.stringify(solicitudIA).length>MAX_CARACTERES_SELECCION_IA) {
        huboError=true;
        await this.actualizarCurso(solicitudId,categoria.codigo,'ERROR',0,candidatas.rows.length,0,'LIMITE_CONTENIDO');
        continue;
      }
      let guardado=false;
      for(let intento=0;intento<3&&!guardado;intento+=1) {
        const {rows:actualizados}=await this.bd.query<{intentos:number}>(`UPDATE resultados_seleccion_simulacro_curso
          SET estado='PROCESANDO',intentos=intentos+1,cantidad_candidatas=$3,codigo_error=NULL,actualizado_en=now()
          WHERE solicitud_id=$1::uuid AND curso_id=$2 AND intentos<3 RETURNING intentos`,[solicitudId,categoria.codigo,candidatas.rows.length]);
        if(!actualizados[0]) { huboError=true; await this.actualizarCurso(solicitudId,categoria.codigo,'ERROR',3,candidatas.rows.length,0,'REINTENTOS_AGOTADOS'); break; }
        try {
          const ids=validarRespuestaSeleccionIA(await this.ia.seleccionarIdentificadores(solicitudIA),new Set(referencias.keys()),candidatas.faltan);
          const seleccionadas=ids.map(id=>({id:referencias.get(id)!.id,version:referencias.get(id)!.version}));
          await this.persistirSeleccionIA(solicitudId,trabajo,categoria.codigo,candidatas.faltan,candidatas.rows.length,seleccionadas);
          guardado=true;
        } catch {
          if(intento===2) { huboError=true; await this.actualizarCurso(solicitudId,categoria.codigo,'ERROR',actualizados[0].intentos,candidatas.rows.length,0,'RESPUESTA_O_PROVEEDOR_INVALIDO'); }
        }
      }
    }
    if (await this.completarActualidadInteligente(solicitudId, trabajo)) huboError=true;
    await transaccionBanco(this.bd as Pool,async tx=>{
      const diagnostico=await this.diagnosticoTx(tx,trabajo.simulacroId,trabajo.sedeId,trabajo.cicloId!,trabajo.semana!);
      await tx.query(`UPDATE configuraciones_simulacro SET preguntas=COALESCE((SELECT jsonb_agg(pregunta_id ORDER BY orden_categoria,orden)
        FROM (SELECT pregunta_id,orden,CASE curso_id ${ordenCursosSql} ELSE 99 END AS orden_categoria FROM seleccion_preguntas_simulacro WHERE simulacro_id=$1
          UNION ALL SELECT pregunta_id,orden,18 FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1) q),'[]'::jsonb) WHERE id=$1`,[trabajo.simulacroId]);
      await tx.query(`UPDATE solicitudes_seleccion_simulacro SET estado=$2,diagnostico=$3::jsonb,
        motivo_error=$4,actualizada_en=now() WHERE id=$1::uuid`,[solicitudId,huboError?'ERROR':'COMPLETADA',JSON.stringify(diagnostico),
        huboError?'Una o más categorías requieren un nuevo intento.':null]);
    });
  }

  private async actualizarCurso(solicitudId:string,cursoId:string,estado:string,intentos:number,candidatas:number,seleccionadas:number,codigoError:string|null=null) {
    await this.bd.query(`UPDATE resultados_seleccion_simulacro_curso SET estado=$3,intentos=GREATEST(intentos,$4),
      cantidad_candidatas=$5,cantidad_seleccionada=$6,codigo_error=$7,actualizado_en=now()
      WHERE solicitud_id=$1::uuid AND curso_id=$2`,[solicitudId,cursoId,estado,intentos,candidatas,seleccionadas,codigoError]);
  }

  private async completarActualidadDeterminista(tx:Pick<PoolClient,'query'>,solicitudId:string,simulacroId:string,sedeId:string) {
    const {rows:seleccionadas}=await tx.query<{preguntaId:string;orden:number}>(
      'SELECT pregunta_id AS "preguntaId",orden FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 AND sede_id=$2 ORDER BY orden FOR UPDATE',
      [simulacroId,Number(sedeId)]);
    const faltan=5-seleccionadas.length;
    if(faltan<0) throw new ErrorBancoPreguntas('conflicto','La categoría Actualidad excede su cuota de cinco preguntas.');
    if(faltan===0) {
      await tx.query(`UPDATE resultados_seleccion_simulacro_actualidad SET estado='COMPLETADA',cantidad_candidatas=0,
        cantidad_seleccionada=5,codigo_error=NULL,actualizado_en=now() WHERE solicitud_id=$1::uuid`,[solicitudId]);
      return;
    }
    const candidatas=await this.candidatasActualidad(tx,simulacroId,sedeId);
    if(candidatas.length<faltan) {
      await tx.query(`UPDATE resultados_seleccion_simulacro_actualidad SET estado='SIN_CANDIDATAS',cantidad_candidatas=$2,
        cantidad_seleccionada=$3,codigo_error=NULL,actualizado_en=now() WHERE solicitud_id=$1::uuid`,[solicitudId,candidatas.length,seleccionadas.length]);
      return;
    }
    const variadas=distribuirPorTemaActualidad(candidatas,faltan);
    const puestos=await this.puestosActualidad(tx,simulacroId,sedeId);
    for(let i=0;i<faltan;i++) await tx.query(`INSERT INTO seleccion_preguntas_actualidad_simulacro(simulacro_id,sede_id,pregunta_id,orden)
      VALUES($1,$2,$3,$4)`,[simulacroId,Number(sedeId),variadas[i].id,puestos[i]]);
    await this.sincronizarPreguntas(tx,simulacroId);
    await tx.query(`UPDATE resultados_seleccion_simulacro_actualidad SET estado='COMPLETADA',cantidad_candidatas=$2,
      cantidad_seleccionada=5,codigo_error=NULL,actualizado_en=now() WHERE solicitud_id=$1::uuid`,[solicitudId,candidatas.length]);
  }

  /** @returns true si la solicitud debe terminar en ERROR por una respuesta no utilizable. */
  private async completarActualidadInteligente(solicitudId:string,
    trabajo:{simulacroId:string;sedeId:string;cicloId:string|null;semana:number|null}):Promise<boolean> {
    if(!this.ia) throw new ErrorBancoPreguntas('conflicto','La selección IA no tiene un proveedor simulado configurado.');
    const {rows:checkpoint}=await this.bd.query<{estado:string;intentos:number}>(
      'SELECT estado,intentos FROM resultados_seleccion_simulacro_actualidad WHERE solicitud_id=$1::uuid',[solicitudId]);
    if(checkpoint[0]?.estado==='COMPLETADA'||checkpoint[0]?.estado==='SIN_CANDIDATAS') return false;
    const seleccionadas=await transaccionBanco(this.bd as Pool,async tx=>{
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('seleccion-integral:' || $1,0))",[trabajo.simulacroId]);
      const config=await this.contexto(tx,trabajo.simulacroId,trabajo.sedeId,true);
      if(config.publicado||config.cicloId!==trabajo.cicloId||config.semana!==trabajo.semana)
        throw new ErrorBancoPreguntas('conflicto','El ámbito del borrador cambió durante la selección.');
      const {rows}=await tx.query<{preguntaId:string;orden:number}>(
        'SELECT pregunta_id AS "preguntaId",orden FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 AND sede_id=$2 ORDER BY orden FOR UPDATE',
        [trabajo.simulacroId,Number(trabajo.sedeId)]);
      if(rows.length>5) throw new ErrorBancoPreguntas('conflicto','La categoría Actualidad excede su cuota de cinco preguntas.');
      return rows;
    });
    const deficit=5-seleccionadas.length;
    if(deficit===0) {
      await this.actualizarActualidad(solicitudId,'COMPLETADA',checkpoint[0]?.intentos??0,0,5);
      return false;
    }
    const candidatas=await transaccionBanco(this.bd as Pool,tx=>this.candidatasActualidad(tx,trabajo.simulacroId,trabajo.sedeId));
    if(candidatas.length<deficit) {
      await this.actualizarActualidad(solicitudId,'SIN_CANDIDATAS',checkpoint[0]?.intentos??0,candidatas.length,seleccionadas.length);
      return false;
    }
    const referencias=new Map<string,{id:string}>();
    const candidatasIA=candidatas.map(c=>{
      const referencia=this.generarId(); referencias.set(referencia,{id:c.id});
      return {referencia,enunciado:c.enunciado,tema:c.tema,fechaPublicacion:c.publicadaEn.toISOString(),...(c.ambito?{ambito:c.ambito}:{})};
    });
    const solicitudIA={curso:'Actualidad',temasPlanificados:[...new Set(candidatas.map(c=>c.tema))],cantidad:deficit,candidatas:candidatasIA};
    if(JSON.stringify(solicitudIA).length>MAX_CARACTERES_SELECCION_IA) {
      await this.actualizarActualidad(solicitudId,'ERROR',checkpoint[0]?.intentos??0,candidatas.length,seleccionadas.length,'LIMITE_CONTENIDO');
      return true;
    }
    let intentos=checkpoint[0]?.intentos??0;
    while(intentos<3) {
      const {rows}=await this.bd.query<{intentos:number}>(`UPDATE resultados_seleccion_simulacro_actualidad
        SET estado='PROCESANDO',intentos=intentos+1,cantidad_candidatas=$2,codigo_error=NULL,actualizado_en=now()
        WHERE solicitud_id=$1::uuid AND intentos<3 RETURNING intentos`,[solicitudId,candidatas.length]);
      if(!rows[0]) break;
      intentos=rows[0].intentos;
      let ids:string[];
      try {
        const respuesta=await this.ia.seleccionarIdentificadores(solicitudIA);
        ids=validarRespuestaSeleccionIA(respuesta,new Set(referencias.keys()),deficit);
      } catch {
        if(intentos===3) {
          await this.actualizarActualidad(solicitudId,'ERROR',intentos,candidatas.length,seleccionadas.length,'RESPUESTA_O_PROVEEDOR_INVALIDO');
          return true;
        }
        continue;
      }
      // Los errores PostgreSQL de persistencia salen del ciclo y no se atribuyen al proveedor
      // ni consumen reintentos de una respuesta que ya fue validada.
      await this.persistirActualidadIA(solicitudId,trabajo,deficit,ids.map(id=>referencias.get(id)!.id),candidatas.length);
      return false;
    }
    await this.actualizarActualidad(solicitudId,'ERROR',3,candidatas.length,seleccionadas.length,'REINTENTOS_AGOTADOS');
    return true;
  }

  private async candidatasActualidad(tx:Pick<PoolClient,'query'>,simulacroId:string,sedeId:string) {
    const {rows}=await tx.query<{id:string;enunciado:string;tema:string;publicadaEn:Date;ambito:'REGIONAL'|'NACIONAL'|'INTERNACIONAL'|null}>(
      `SELECT p.id,p.contenido->>'enunciado' AS enunciado,
        COALESCE(NULLIF(p.contenido->>'tema',''),NULLIF(p.contenido->>'temaId',''),'Actualidad') AS tema,
        p.publicada_en AS "publicadaEn",p.ambito
       FROM preguntas_actualidad_banco p
       WHERE p.sede_id=$1 AND p.estado='VALIDADA'
         AND ((SELECT COALESCE(es_demostracion,false) FROM configuraciones_simulacro WHERE id=$2) OR NOT p.es_demostracion)
         AND p.publicada_en<=now() AND p.consultada_en<=now()
         AND NOT EXISTS(SELECT 1 FROM preguntas_actualidad_banco siguiente WHERE siguiente.version_anterior_id=p.id)
         AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro a WHERE a.simulacro_id=$2 AND a.pregunta_id=p.id)
         AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=$2 AND s.pregunta_id=p.id)
       ORDER BY p.publicada_en DESC,p.id LIMIT 100 FOR SHARE OF p`,[Number(sedeId),simulacroId]);
    return rows;
  }

  private async puestosActualidad(tx:Pick<PoolClient,'query'>,simulacroId:string,sedeId:string) {
    const {rows}=await tx.query<{orden:number}>(`SELECT puestos.orden FROM generate_series(1,5) AS puestos(orden)
      WHERE NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro s
        WHERE s.simulacro_id=$1 AND s.sede_id=$2 AND s.orden=puestos.orden) ORDER BY puestos.orden`,[simulacroId,Number(sedeId)]);
    return rows.map(row=>row.orden);
  }

  private async persistirActualidadIA(solicitudId:string,trabajo:{simulacroId:string;sedeId:string;cicloId:string|null;semana:number|null},
    deficitSolicitado:number,ids:string[],cantidadCandidatas:number) {
    await transaccionBanco(this.bd as Pool,async tx=>{
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('seleccion-integral:' || $1,0))",[trabajo.simulacroId]);
      const config=await this.contexto(tx,trabajo.simulacroId,trabajo.sedeId,true);
      if(config.publicado||config.cicloId!==trabajo.cicloId||config.semana!==trabajo.semana)
        throw new ErrorBancoPreguntas('conflicto','El ámbito del borrador cambió durante la selección.');
      const {rows:actuales}=await tx.query<{preguntaId:string;orden:number}>(
        'SELECT pregunta_id AS "preguntaId",orden FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 AND sede_id=$2 ORDER BY orden FOR UPDATE',
        [trabajo.simulacroId,Number(trabajo.sedeId)]);
      const deficitActual=5-actuales.length;
      if(deficitActual<0||deficitActual>deficitSolicitado) throw new ErrorBancoPreguntas('conflicto','La cuota de Actualidad cambió durante la selección.');
      const elegidas=ids.slice(0,deficitActual);
      if(deficitActual===0) {
        await tx.query(`UPDATE resultados_seleccion_simulacro_actualidad SET estado='COMPLETADA',cantidad_candidatas=$2,
          cantidad_seleccionada=5,codigo_error=NULL,actualizado_en=now() WHERE solicitud_id=$1::uuid`,[solicitudId,cantidadCandidatas]);
        return;
      }
      const {rows:validas}=await tx.query<{id:string}>(`WITH esperadas AS (
        SELECT value AS id FROM jsonb_array_elements_text($3::jsonb) AS x(value))
        SELECT p.id FROM esperadas e JOIN preguntas_actualidad_banco p ON p.id=e.id
        WHERE p.sede_id=$1 AND p.estado='VALIDADA'
          AND ((SELECT COALESCE(es_demostracion,false) FROM configuraciones_simulacro WHERE id=$2) OR NOT p.es_demostracion)
          AND p.publicada_en<=now() AND p.consultada_en<=now()
          AND NOT EXISTS(SELECT 1 FROM preguntas_actualidad_banco siguiente WHERE siguiente.version_anterior_id=p.id)
          AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro a WHERE a.simulacro_id=$2 AND a.pregunta_id=p.id)
          AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=$2 AND s.pregunta_id=p.id)
        FOR SHARE OF p`,[Number(trabajo.sedeId),trabajo.simulacroId,JSON.stringify(elegidas)]);
      if(validas.length!==elegidas.length) throw new ErrorBancoPreguntas('conflicto','Una candidata de Actualidad dejó de ser elegible durante el procesamiento.');
      const puestos=await this.puestosActualidad(tx,trabajo.simulacroId,trabajo.sedeId);
      if(puestos.length<elegidas.length) throw new ErrorBancoPreguntas('conflicto','No hay posiciones libres para Actualidad.');
      for(let index=0;index<elegidas.length;index++) await tx.query(`INSERT INTO seleccion_preguntas_actualidad_simulacro
        (simulacro_id,sede_id,pregunta_id,orden) VALUES($1,$2,$3,$4)`,
        [trabajo.simulacroId,Number(trabajo.sedeId),elegidas[index],puestos[index]]);
      await this.sincronizarPreguntas(tx,trabajo.simulacroId);
      await tx.query(`UPDATE resultados_seleccion_simulacro_actualidad SET estado='COMPLETADA',cantidad_candidatas=$2,
        cantidad_seleccionada=5,codigo_error=NULL,actualizado_en=now() WHERE solicitud_id=$1::uuid`,[solicitudId,cantidadCandidatas]);
    });
  }

  private async actualizarActualidad(solicitudId:string,estado:string,intentos:number,candidatas:number,seleccionadas:number,codigoError:string|null=null) {
    await this.bd.query(`UPDATE resultados_seleccion_simulacro_actualidad SET estado=$2,intentos=GREATEST(intentos,$3),
      cantidad_candidatas=$4,cantidad_seleccionada=$5,codigo_error=$6,actualizado_en=now() WHERE solicitud_id=$1::uuid`,
      [solicitudId,estado,intentos,candidatas,seleccionadas,codigoError]);
  }

  private async persistirSeleccionIA(solicitudId:string,trabajo:{simulacroId:string;sedeId:string;cicloId:string|null;semana:number|null},
    cursoId:string,deficitSolicitado:number,candidatas:number,ids:Array<{id:string;version:number}>) {
    await transaccionBanco(this.bd as Pool,async tx=>{
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('seleccion-integral:' || $1,0))",[trabajo.simulacroId]);
      const config=await this.contexto(tx,trabajo.simulacroId,trabajo.sedeId,true);
      if(config.publicado||config.cicloId!==trabajo.cicloId||config.semana!==trabajo.semana)
        throw new ErrorBancoPreguntas('conflicto','El ámbito del borrador cambió durante la selección.');
      const {rows:cuotas}=await tx.query<{cursoId:string;cantidad:number}>(
        'SELECT curso_id AS "cursoId",cantidad FROM cantidades_curso_simulacro WHERE simulacro_id=$1',[trabajo.simulacroId]);
      if(!cuotasOficiales(cuotas)) throw new ErrorBancoPreguntas('conflicto','Las cuotas RF50 cambiaron durante la selección.');
      const cuota=cuotas.find(item=>item.cursoId===cursoId)?.cantidad;
      if(cuota===undefined||cuota!==DISTRIBUCION_SIMULACRO_INTEGRAL.find(c=>c.codigo===cursoId)?.cantidad)
        throw new ErrorBancoPreguntas('conflicto','La cuota del curso cambió durante la selección.');
      const {rows:conteo}=await tx.query<{cantidad:number}>(`SELECT count(*)::integer AS cantidad FROM seleccion_preguntas_simulacro
        WHERE simulacro_id=$1 AND curso_id=$2`,[trabajo.simulacroId,cursoId]);
      const deficitActual=cuota-conteo[0].cantidad;
      if(deficitActual<0) throw new ErrorBancoPreguntas('conflicto','La selección manual excede la cuota de la categoría.');
      const elegidas=ids.slice(0,deficitActual);
      if(elegidas.length!==deficitActual||deficitActual>deficitSolicitado) throw new ErrorBancoPreguntas('conflicto','La cuota cambió durante la selección.');
      const {rows:validas}=await tx.query<{id:string;version:number}>(`WITH esperadas AS (
        SELECT * FROM jsonb_to_recordset($6::jsonb) AS x(id text,version integer))
        SELECT p.id,p.version_actual AS version FROM esperadas e JOIN preguntas_banco p ON p.id=e.id
        JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual AND v.numero_version=e.version AND v.estado='VALIDADA'
        JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.curso_id=p.curso_id AND t.vigente
        JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=$3::uuid AND pl.semana=$4
        WHERE p.sede_id=$1 AND p.curso_id=$2 AND p.habilitada
          AND ((SELECT COALESCE(es_demostracion,false) FROM configuraciones_simulacro WHERE id=$5) OR NOT p.es_demostracion)
          AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=$5 AND s.pregunta_id=p.id)
          AND NOT EXISTS(SELECT 1 FROM seleccion_preguntas_actualidad_simulacro a WHERE a.simulacro_id=$5 AND a.pregunta_id=p.id)
          AND NOT EXISTS(SELECT 1 FROM fuentes_versiones_pregunta_material f JOIN materiales_academicos_semanales m ON m.id=f.material_id
            WHERE f.pregunta_id=p.id AND f.numero_version=v.numero_version AND f.sede_id=$1 AND m.estado='RETIRADO')
        FOR SHARE OF p,v`,[Number(trabajo.sedeId),cursoId,trabajo.cicloId,trabajo.semana,trabajo.simulacroId,JSON.stringify(elegidas)]);
      if(validas.length!==elegidas.length) throw new ErrorBancoPreguntas('conflicto','Una candidata dejó de ser elegible durante el procesamiento.');
      const ordenIds=new Map(elegidas.map((pregunta,index)=>[pregunta.id,index]));
      validas.sort((a,b)=>(ordenIds.get(a.id)??0)-(ordenIds.get(b.id)??0));
      for(const [index,pregunta] of validas.entries()) await tx.query(`INSERT INTO seleccion_preguntas_simulacro
        (simulacro_id,sede_id,curso_id,pregunta_id,numero_version,orden) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(simulacro_id,pregunta_id) DO NOTHING`,[trabajo.simulacroId,Number(trabajo.sedeId),cursoId,pregunta.id,pregunta.version,conteo[0].cantidad+index+1]);
      await tx.query(`UPDATE resultados_seleccion_simulacro_curso SET estado='COMPLETADA',cantidad_candidatas=$3,
        cantidad_seleccionada=$4,codigo_error=NULL,actualizado_en=now() WHERE solicitud_id=$1::uuid AND curso_id=$2`,
      [solicitudId,cursoId,candidatas,validas.length]);
    });
  }

  async fallar(solicitudId: string): Promise<void> {
    await this.bd.query(`UPDATE solicitudes_seleccion_simulacro SET estado='ERROR',motivo_error='No se pudo procesar la selección. Solicita un nuevo intento.',actualizada_en=now()
      WHERE id=$1::uuid AND estado IN ('PENDIENTE','PROCESANDO')`, [solicitudId]);
    await this.bd.query(`UPDATE resultados_seleccion_simulacro_curso SET estado='ERROR',codigo_error='REINTENTOS_AGOTADOS',actualizado_en=now()
      WHERE solicitud_id=$1::uuid AND estado IN ('PENDIENTE','PROCESANDO')`,[solicitudId]);
    await this.bd.query(`UPDATE resultados_seleccion_simulacro_actualidad SET estado='ERROR',codigo_error='REINTENTOS_AGOTADOS',actualizado_en=now()
      WHERE solicitud_id=$1::uuid AND estado IN ('PENDIENTE','PROCESANDO')`,[solicitudId]);
  }

  private async diagnosticoTx(tx: Pick<PoolClient, 'query'>, simulacroId: string, sedeId: string, cicloId: string, semana: number) {
    const { rows } = await tx.query<{ categoriaId: string; preguntaId: string; orden: number; elegible: boolean }>(
      `SELECT categoria_id AS "categoriaId",pregunta_id AS "preguntaId",orden,elegible FROM (
       SELECT s.curso_id AS categoria_id,s.pregunta_id,s.orden,
         (p.id IS NOT NULL AND p.habilitada AND v.estado='VALIDADA' AND t.id IS NOT NULL AND pl.id IS NOT NULL
           AND NOT s.requiere_revision_fuente) AS elegible
       FROM seleccion_preguntas_simulacro s
       LEFT JOIN preguntas_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id AND p.curso_id=s.curso_id
       LEFT JOIN versiones_pregunta_banco v ON v.pregunta_id=s.pregunta_id AND v.numero_version=s.numero_version
       LEFT JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.vigente
       LEFT JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=$2::uuid AND pl.semana=$3
       WHERE s.simulacro_id=$1 AND s.sede_id=$4
       UNION ALL
       SELECT 'actualidad',a.pregunta_id,a.orden,(p.id IS NOT NULL AND p.estado='VALIDADA') AS elegible
       FROM seleccion_preguntas_actualidad_simulacro a
       LEFT JOIN preguntas_actualidad_banco p ON p.id=a.pregunta_id AND p.sede_id=a.sede_id
       WHERE a.simulacro_id=$1 AND a.sede_id=$4
       ) seleccion_total ORDER BY CASE categoria_id ${ordenCursosSql} ELSE 18 END,orden`,
      [simulacroId, cicloId, semana, Number(sedeId)]);
    const base = diagnosticarBorradorIntegral(rows);
    const fueraDeSemana = rows.filter((row: { elegible?: boolean }) => row.elegible === false).length;
    return { ...base, simulacroId, sedeId, cicloId, semana, ambitoConfigurado: true, cuotasConfiguradas: true,
      seleccionesFueraDeSemana: fueraDeSemana, publicable: base.publicable && fueraDeSemana === 0 };
  }

  private async contexto(bd: Pick<PoolClient, 'query'> | Base, simulacroId: string, sedeId: string, bloquear: boolean): Promise<Contexto> {
    const { rows } = await bd.query<Contexto>(`SELECT c.id,c.sede_id::text AS "sedeId",c.ciclo_id::text AS "cicloId",c.semana,c.es_demostracion AS "esDemostracion",
      EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=c.id) AS publicado
        FROM configuraciones_simulacro c WHERE c.id=$1 AND c.sede_id=$2 AND c.eliminado_en IS NULL${bloquear ? ' FOR UPDATE OF c' : ''}`,
    [simulacroId, Number(sedeId)]);
    if (!rows[0]) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    return rows[0];
  }
}

const ordenCursosSql = `WHEN 'razonamiento-verbal' THEN 1 WHEN 'lenguaje' THEN 2 WHEN 'literatura' THEN 3
  WHEN 'razonamiento-matematico' THEN 4 WHEN 'aritmetica' THEN 5 WHEN 'algebra' THEN 6 WHEN 'geometria' THEN 7
  WHEN 'trigonometria' THEN 8 WHEN 'fisica' THEN 9 WHEN 'quimica' THEN 10 WHEN 'biologia' THEN 11
  WHEN 'anatomia' THEN 12 WHEN 'historia-universal' THEN 13 WHEN 'historia-del-peru' THEN 14 WHEN 'geografia' THEN 15
  WHEN 'economia' THEN 16 WHEN 'civica' THEN 17`;

const MAX_CARACTERES_SELECCION_IA = 80_000;

function cuotasOficiales(cuotas: ReadonlyArray<{ cursoId: string; cantidad: number }>): boolean {
  const requeridas = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(item => item.codigo !== 'actualidad');
  return cuotas.length === requeridas.length && requeridas.every(item =>
    cuotas.some(cuota => cuota.cursoId === item.codigo && cuota.cantidad === item.cantidad));
}

function distribuirPorTemaActualidad<T extends { tema:string; publicadaEn:Date; ambito?:string|null }>(candidatas:T[],cantidad:number):T[] {
  const restantes=[...candidatas];
  const elegidas:T[]=[];
  const temas=new Set<string>();
  const ambitos=new Set<string>();
  while(elegidas.length<cantidad&&restantes.length) {
    let indice=restantes.findIndex(c=>Boolean(c.ambito)&&!ambitos.has(c.ambito!)&&!temas.has(c.tema));
    if(indice<0) indice=restantes.findIndex(c=>Boolean(c.ambito)&&!ambitos.has(c.ambito!));
    if(indice<0) indice=restantes.findIndex(c=>!temas.has(c.tema));
    if(indice<0) indice=0;
    const [elegida]=restantes.splice(indice,1);
    elegidas.push(elegida);
    temas.add(elegida.tema);
    if(elegida.ambito) ambitos.add(elegida.ambito);
  }
  return elegidas;
}

function contenidoDeActualidad(pregunta: PreguntaActualidad): ContenidoPregunta {
  const { id: _id, sedeId: _sede, fuenteUrl: _fuente, publicadaEn: _publicada, consultadaEn: _consultada,
    sustento: _sustento, estado: _estado, numeroVersion: _version, versionAnteriorId: _anterior, ...contenido } = pregunta;
  return contenido;
}

function contenidoDe(pregunta: VersionPregunta): ContenidoPregunta {
  const { preguntaId: _id, numeroVersion: _version, sedeId: _sede, cursoId: _curso, estado: _estado,
    autorDocenteId: _docente, autorAdminId: _admin, validadaPor: _validador, validadaEn: _fecha, ...contenido } = pregunta;
  return contenido;
}

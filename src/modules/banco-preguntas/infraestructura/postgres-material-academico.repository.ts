import type { Pool, PoolClient } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import type { ArchivoMaterial, MaterialAcademico } from '../dominio/material-academico';
import type { FiltrosMaterial, MaterialAcademicoRepository, RegistroMaterial } from '../aplicacion/material-academico.port';

const proyeccion = `m.id::text AS id,m.material_logico_id::text AS "materialLogicoId",m.version,
  m.version_anterior_id::text AS "versionAnteriorId",m.docente_id::text AS "docenteId",m.registrado_por::text AS "registradoPor",
  m.origen_carga AS "origenCarga",m.es_demostracion AS "esDemostracion",m.sede_id::text AS "sedeId",
  m.tipo_asignacion AS "tipoAsignacion",m.curso_id AS "cursoId",c.nombre AS "cursoNombre",m.ciclo_id::text AS "cicloId",
  m.semana,m.tema_id::text AS "temaId",t.nombre AS tema,t.version AS "versionTema",m.estado_extraccion AS "estadoExtraccion",m.nombre_archivo AS "nombreArchivo",
  m.mime,m.bytes,m.estado,m.tardio,m.creado_en AS "creadoEn",m.sha256,m.archivo_ruta AS "archivoRuta"`;
const joins = `FROM materiales_academicos_semanales m JOIN cursos_banco c ON c.id=m.curso_id
  JOIN temas_planificados t ON t.id=m.tema_id`;

export class PostgresMaterialAcademicoRepository implements MaterialAcademicoRepository {
  constructor(private readonly pool: Pool, private readonly id: () => string) {}

  async validarTema(cicloId: string, semana: number, temaId: string) {
    const { rows: [row] } = await this.pool.query(`SELECT t.curso_id AS "cursoId",t.nombre AS tema,t.version
      FROM temas_planificados t JOIN planificacion_semanal p ON p.id=t.planificacion_id
      WHERE t.id=$1::uuid AND p.ciclo_id=$2::uuid AND p.semana=$3 AND t.vigente`, [temaId,cicloId,semana]);
    return row ?? null;
  }

  async limite(sedeId: string,cicloId: string,semana: number) {
    const { rows: [row] } = await this.pool.query(`SELECT fecha_limite FROM limites_entrega_planificacion_sede
      WHERE sede_id=$1::integer AND ciclo_id=$2::uuid AND semana=$3`,[Number(sedeId),cicloId,semana]);
    return row?.fecha_limite?.toISOString?.() ?? (row?.fecha_limite ? String(row.fecha_limite) : null);
  }

  crear(id: string,materialLogicoId: string,r: RegistroMaterial) {
    return this.transaccion(async tx => {
      if (!await this.temaVigente(tx,r)) throw new ErrorBancoPreguntas('conflicto','El tema dejó de estar vigente durante la carga.');
      await this.comprobarDuplicado(tx,r);
      const demo=r.esDemostracion??false;const docenteId=r.docenteId===undefined?r.actorId:r.docenteId;
      await tx.query(`INSERT INTO materiales_academicos_semanales
        (id,material_logico_id,version,docente_id,registrado_por,origen_carga,es_demostracion,sede_id,tipo_asignacion,curso_id,ciclo_id,semana,tema_id,
         nombre_archivo,mime,archivo_ruta,sha256,bytes,estado,tardio)
        VALUES($1::uuid,$2::uuid,1,$3::integer,$4::integer,$5,$6,$7::integer,$8,$9,$10::uuid,$11,$12::uuid,$13,$14,$15,$16,$17,'PUBLICADO',$18)`,
      [id,materialLogicoId,docenteId===null?null:Number(docenteId),Number(r.actorId),r.origenCarga??'DOCENTE',demo,Number(r.sedeId),r.tipoAsignacion,
        r.cursoId,r.cicloId,r.semana,r.temaId,r.archivo.nombre,r.archivo.mime,r.archivo.ruta,r.archivo.sha256,r.archivo.bytes,r.tardio]);
      await tx.query(`INSERT INTO auditoria_materiales_academicos(material_id,actor_id,operacion) VALUES($1::uuid,$2::integer,$3)`,
        [id,Number(r.actorId),demo?'DEMO_CARGADO':'PUBLICADO']);
      await tx.query('INSERT INTO envios_extraccion_materiales(material_id) VALUES($1::uuid) ON CONFLICT(material_id) DO NOTHING',[id]);
      return (await this.obtener(tx,id))!;
    });
  }

  reemplazar(id: string,anteriorId: string,r: RegistroMaterial) {
    return this.transaccion(async tx => {
      const anterior = await this.obtener(tx,anteriorId,true);
      if (!anterior || anterior.docenteId !== r.actorId || anterior.estado !== 'PUBLICADO') throw new ErrorBancoPreguntas('conflicto','El material dejó de estar vigente y no puede reemplazarse.');
      if (!await this.temaVigente(tx,r)) throw new ErrorBancoPreguntas('conflicto','El tema dejó de estar vigente durante el reemplazo.');
      await this.comprobarDuplicado(tx,r,anteriorId);
      await tx.query(`UPDATE materiales_academicos_semanales SET estado='REEMPLAZADO',
        estado_extraccion=CASE WHEN estado_extraccion='PROCESANDO' THEN 'PENDIENTE' ELSE estado_extraccion END,
        token_extraccion=NULL,extraccion_bloqueada_hasta=NULL,actualizado_en=now() WHERE id=$1::uuid`,[anteriorId]);
      await this.encolarLimpieza(tx,anteriorId,anterior.archivoRuta,'REEMPLAZO');
      await tx.query(`INSERT INTO auditoria_materiales_academicos(material_id,actor_id,operacion) VALUES($1::uuid,$2::integer,'REEMPLAZADO')`,[anteriorId,Number(r.actorId)]);
      await tx.query(`INSERT INTO materiales_academicos_semanales
        (id,material_logico_id,version,version_anterior_id,docente_id,registrado_por,origen_carga,es_demostracion,sede_id,tipo_asignacion,curso_id,ciclo_id,semana,tema_id,
         nombre_archivo,mime,archivo_ruta,sha256,bytes,estado,tardio)
        VALUES($1::uuid,$2::uuid,$3,$4::uuid,$5::integer,$6::integer,'DOCENTE',false,$7::integer,$8,$9,$10::uuid,$11,$12::uuid,$13,$14,$15,$16,$17,'PUBLICADO',$18)`,
      [id,anterior.materialLogicoId,anterior.version+1,anteriorId,Number(r.docenteId??r.actorId),Number(r.actorId),Number(r.sedeId),r.tipoAsignacion,r.cursoId,r.cicloId,r.semana,r.temaId,
        r.archivo.nombre,r.archivo.mime,r.archivo.ruta,r.archivo.sha256,r.archivo.bytes,r.tardio]);
      await tx.query(`INSERT INTO auditoria_materiales_academicos(material_id,actor_id,operacion) VALUES($1::uuid,$2::integer,'PUBLICADO')`,[id,Number(r.actorId)]);
      await tx.query('INSERT INTO envios_extraccion_materiales(material_id) VALUES($1::uuid) ON CONFLICT(material_id) DO NOTHING',[id]);
      return (await this.obtener(tx,id))!;
    });
  }

  async listar(f: FiltrosMaterial): Promise<MaterialAcademico[]> {
    const condiciones: string[]=[]; const valores: unknown[]=[];
    const agregar=(sql:string,v:unknown)=>{valores.push(v);condiciones.push(sql.replace('?',`$${valores.length}`));};
    if(f.sedeId) agregar('m.sede_id=?::integer',Number(f.sedeId));
    if(f.cicloId) agregar('m.ciclo_id=?::uuid',f.cicloId);
    if(f.semana) agregar('m.semana=?::integer',f.semana);
    if(f.cursoId) agregar('m.curso_id=?',f.cursoId);
    if(f.docenteId) agregar('m.docente_id=?::integer',Number(f.docenteId));
    if(f.tipoAsignacion) agregar('m.tipo_asignacion=?',f.tipoAsignacion);
    // La UI y los consumidores nunca reciben versiones reemplazadas ni retiradas.
    condiciones.push("m.estado IN ('PUBLICADO','OCULTO')");
    if(f.estado) agregar('m.estado=?',f.estado);
    if(f.desde) agregar('m.creado_en>=?::date',f.desde);
    if(f.hasta) agregar('m.creado_en<?::date + interval \'1 day\'',f.hasta);
    if(f.q) agregar('m.nombre_archivo ILIKE ?',`%${f.q.slice(0,100)}%`);
    if(f.rol==='docente') agregar('m.docente_id=?::integer',Number(f.actorId));
    if(f.rol==='postulante') condiciones.push("m.estado='PUBLICADO'");
    const { rows } = await this.pool.query(`SELECT ${proyeccion} ${joins} ${condiciones.length?'WHERE '+condiciones.join(' AND '):''}
      ORDER BY m.semana,m.curso_id,m.creado_en DESC,m.id`,valores);
    return rows;
  }

  async buscar(id: string): Promise<MaterialAcademico|null> { return this.obtener(this.pool,id); }

  async existeDuplicado(docenteId:string,sedeId:string,sha256:string,esDemostracion=false) {
    const {rows} = esDemostracion
      ? await this.pool.query(`SELECT 1 FROM materiales_academicos_semanales WHERE sede_id=$1::integer AND sha256=$2
          AND es_demostracion AND estado IN ('PUBLICADO','OCULTO') LIMIT 1`,[Number(sedeId),sha256])
      : await this.pool.query(`SELECT 1 FROM materiales_academicos_semanales WHERE docente_id=$1::integer AND sede_id=$2::integer
          AND sha256=$3 AND NOT es_demostracion AND estado IN ('PUBLICADO','OCULTO') LIMIT 1`,[Number(docenteId),Number(sedeId),sha256]);
    return rows.length>0;
  }

  async cambiarEstado(id: string,estado: 'PUBLICADO'|'OCULTO'|'RETIRADO',actorId: string) {
    return this.transaccion(async tx => {
      const actual = await this.obtener(tx,id,true);
      if (!actual) return false;
      if (actual.estado === estado) return true;
      const transicionValida = (actual.estado === 'PUBLICADO' && (estado === 'OCULTO' || estado === 'RETIRADO')) ||
        (actual.estado === 'OCULTO' && estado === 'PUBLICADO');
      if (!transicionValida) return false;
      await tx.query(`UPDATE materiales_academicos_semanales SET estado=$2,actualizado_en=now() WHERE id=$1::uuid`,[id,estado]);
      if(estado==='OCULTO'&&(actual.estadoExtraccion==='PROCESANDO'||actual.estadoExtraccion==='PENDIENTE')){
        await tx.query(`UPDATE materiales_academicos_semanales SET estado_extraccion='PENDIENTE',token_extraccion=NULL,
          extraccion_bloqueada_hasta=NULL,extraccion_actualizada_en=now() WHERE id=$1::uuid`,[id]);
        await tx.query(`UPDATE envios_extraccion_materiales SET publicado=false,publicado_en=NULL WHERE material_id=$1::uuid`,[id]);
      }
      if(estado==='PUBLICADO'&&actual.estado==='OCULTO'&&actual.estadoExtraccion==='PENDIENTE'){
        await tx.query(`INSERT INTO envios_extraccion_materiales(material_id,publicado) VALUES($1::uuid,false)
          ON CONFLICT(material_id) DO UPDATE SET publicado=false,creado_en=now(),publicado_en=NULL`,[id]);
      }
      if (estado === 'RETIRADO') {
        await tx.query(`UPDATE materiales_academicos_semanales SET estado_extraccion=CASE WHEN estado_extraccion='PROCESANDO' THEN 'PENDIENTE' ELSE estado_extraccion END,
          token_extraccion=NULL,extraccion_bloqueada_hasta=NULL,extraccion_actualizada_en=now() WHERE id=$1::uuid`,[id]);
        await this.encolarLimpieza(tx,id,actual.archivoRuta,'RETIRO');
      }
      await tx.query(`INSERT INTO auditoria_materiales_academicos(material_id,actor_id,operacion) VALUES($1::uuid,$2::integer,$3)`,[id,Number(actorId),estado]);
      return true;
    });
  }

  async vincularFuentePregunta(materialId: string,preguntaId: string,numeroVersion: number,sedeId: string,actorId: string): Promise<void> {
    await this.transaccion(async tx=>{
      await tx.query(`INSERT INTO fuentes_versiones_pregunta_material(material_id,pregunta_id,numero_version,sede_id,vinculada_por)
        VALUES($1::uuid,$2,$3,$4::integer,$5::integer) ON CONFLICT(material_id,pregunta_id,numero_version) DO NOTHING`,
      [materialId,preguntaId,numeroVersion,Number(sedeId),Number(actorId)]);
    });
  }

  async preguntasAfectadasPorRetiro(materialId: string) {
    const {rows}=await this.pool.query(`SELECT simulacro_id AS "simulacroId",pregunta_id AS "preguntaId",numero_version AS "numeroVersion"
      FROM auditoria_revision_fuente_simulacro WHERE material_id=$1::uuid ORDER BY simulacro_id,pregunta_id,numero_version`,[materialId]);
    return rows;
  }

  async reclamarLimpiezasPendientes(limite: number) {
    return this.transaccion(async tx => {
      const { rows } = await tx.query(`WITH candidatas AS (
          SELECT id FROM limpieza_archivos_materiales_pendiente
          WHERE disponible_en<=now() AND (reservado_hasta IS NULL OR reservado_hasta<now())
          ORDER BY disponible_en,id FOR UPDATE SKIP LOCKED LIMIT $1
        )
        UPDATE limpieza_archivos_materiales_pendiente l SET reservado_hasta=now()+interval '2 minutes'
        FROM candidatas c WHERE l.id=c.id
        RETURNING l.id::text,l.material_id::text AS "materialId",l.archivo_ruta AS "archivoRuta"`,[Math.max(1,Math.min(50,limite))]);
      return rows;
    });
  }

  async archivoCompartido(archivoRuta: string,materialId: string) {
    const { rows } = await this.pool.query(`SELECT 1 FROM materiales_academicos_semanales
      WHERE archivo_ruta=$1 AND id<>$2::uuid AND estado IN ('PUBLICADO','OCULTO')
      UNION ALL SELECT 1 FROM referencias_archivos_materiales r JOIN materiales_academicos_semanales m ON m.id=r.material_id
      WHERE m.archivo_ruta=$1
      UNION ALL SELECT 1 FROM fuentes_versiones_pregunta_material f JOIN materiales_academicos_semanales m ON m.id=f.material_id
      WHERE m.archivo_ruta=$1 LIMIT 1`,[archivoRuta,materialId]);
    return rows.length>0;
  }

  /** Historial interno de versiones; no se expone por una ruta pública. */
  async historial(materialLogicoId: string) {
    const { rows } = await this.pool.query(`SELECT ${proyeccion} ${joins} WHERE m.material_logico_id=$1::uuid
      ORDER BY m.version DESC`,[materialLogicoId]);
    return rows;
  }

  async completarLimpieza(id: string,materialId: string,liberado: boolean) {
    await this.transaccion(async tx => {
      if (liberado) await tx.query(`UPDATE materiales_academicos_semanales SET archivo_liberado=true WHERE id=$1::uuid`,[materialId]);
      await tx.query(`DELETE FROM limpieza_archivos_materiales_pendiente WHERE id=$1::bigint`,[id]);
    });
  }

  async posponerLimpieza(id: string) {
    await this.pool.query(`UPDATE limpieza_archivos_materiales_pendiente SET disponible_en=now()+interval '1 day',
      reservado_hasta=NULL WHERE id=$1::bigint`,[id]);
  }

  async reintentarLimpieza(id: string) {
    await this.pool.query(`UPDATE limpieza_archivos_materiales_pendiente SET intentos=intentos+1,
      disponible_en=now()+LEAST(interval '1 hour',interval '5 seconds'*power(2,LEAST(intentos,9))),
      reservado_hasta=NULL,ultimo_error='ALMACEN_NO_DISPONIBLE' WHERE id=$1::bigint`,[id]);
  }

  private async obtener(bd: Pick<PoolClient,'query'>|Pool,id: string,lock=false): Promise<MaterialAcademico|null> {
    const { rows:[row] } = await bd.query(`SELECT ${proyeccion} ${joins} WHERE m.id=$1::uuid ${lock?'FOR UPDATE OF m':''}`,[id]);
    return row ?? null;
  }
  private async comprobarDuplicado(tx: PoolClient,r: RegistroMaterial,excepto?: string) {
    const demo=r.esDemostracion??false;
    const { rows } = await tx.query(demo
      ? `SELECT 1 FROM materiales_academicos_semanales WHERE sede_id=$1::integer AND sha256=$2 AND es_demostracion
          AND estado IN ('PUBLICADO','OCULTO') AND ($3::uuid IS NULL OR id<>$3::uuid)`
      : `SELECT 1 FROM materiales_academicos_semanales WHERE docente_id=$1::integer AND sede_id=$2::integer
          AND sha256=$3 AND NOT es_demostracion AND estado IN ('PUBLICADO','OCULTO') AND ($4::uuid IS NULL OR id<>$4::uuid)`,
      demo?[Number(r.sedeId),r.archivo.sha256,excepto??null]:[Number(r.docenteId??r.actorId),Number(r.sedeId),r.archivo.sha256,excepto??null]);
    if(rows.length) throw new ErrorBancoPreguntas('conflicto','Este mismo archivo ya fue recibido en la sede.');
  }
  private async temaVigente(tx:PoolClient,r:RegistroMaterial) {
    const {rows} = await tx.query(`SELECT 1 FROM temas_planificados t JOIN planificacion_semanal p ON p.id=t.planificacion_id
      WHERE t.id=$1::uuid AND p.ciclo_id=$2::uuid AND p.semana=$3 AND t.curso_id=$4 AND t.vigente`,[r.temaId,r.cicloId,r.semana,r.cursoId]);
    return rows.length>0;
  }
  private async encolarLimpieza(tx:PoolClient,materialId:string,archivoRuta:string,motivo:'REEMPLAZO'|'RETIRO') {
    await tx.query(`INSERT INTO limpieza_archivos_materiales_pendiente(material_id,archivo_ruta,motivo)
      VALUES($1::uuid,$2,$3) ON CONFLICT(archivo_ruta) DO NOTHING`,[materialId,archivoRuta,motivo]);
  }
  private async transaccion<T>(fn:(tx:PoolClient)=>Promise<T>):Promise<T> {
    const tx=await this.pool.connect(); try { await tx.query('BEGIN'); const r=await fn(tx); await tx.query('COMMIT'); return r; }
    catch(error) { await tx.query('ROLLBACK'); const pg=error as {code?:string}; if(pg.code==='23505') throw new ErrorBancoPreguntas('conflicto','El material ya existe o fue actualizado por otra solicitud.'); throw error; }
    finally { tx.release(); }
  }
}

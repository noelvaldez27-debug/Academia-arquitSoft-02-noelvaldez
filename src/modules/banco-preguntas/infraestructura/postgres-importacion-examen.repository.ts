import type { Pool } from 'pg';
import { transaccionBanco } from './transaccion-banco';
import { ErrorBancoPreguntas } from '../dominio/errores';
import type { ImportacionExamenPort } from '../aplicacion/confirmar-importacion-examen.port';
import type { PreguntaImportadaRevisada } from '../aplicacion/confirmar-importacion-examen.port';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';

export class PostgresImportacionExamenRepository implements ImportacionExamenPort {
  constructor(private readonly bd: Pick<Pool, 'query' | 'connect'>, private readonly generarId: () => string) {}

  async registrar(input: { entregaId: string; simulacroId: string; sedeId: string; administradorId: string; sha256: string; versionExtractor: string }) {
    return transaccionBanco(this.bd as Pool, async tx => {
      const existente = await tx.query<{ id: string; sha256: string }>(
        'SELECT id,sha256 FROM importaciones_examen_integral_pdf WHERE entrega_id=$1 FOR UPDATE', [input.entregaId]);
      if (existente.rows[0]) {
        if (existente.rows[0].sha256 !== input.sha256) throw new ErrorBancoPreguntas('conflicto', 'La entrega ya corresponde a otro PDF.');
        return { id: existente.rows[0].id, duplicada: true };
      }
      await this.validarBorradorVacio(tx, input.simulacroId, input.sedeId);
      const id = this.generarId();
      const entrega = await tx.query<{ ok: number }>(`SELECT 1 AS ok FROM entregas_administrativas_pdf
        WHERE id=$1 AND simulacro_id=$2 AND sede_id=$3 AND administrador_id=$4 AND sha256=$5 AND estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_REVISION') FOR SHARE`,
      [input.entregaId, input.simulacroId, Number(input.sedeId), Number(input.administradorId), input.sha256]);
      if (!entrega.rowCount) throw new ErrorBancoPreguntas('conflicto', 'La carga no pertenece al administrador, borrador o sede autenticados.');
      await tx.query(`INSERT INTO importaciones_examen_integral_pdf
        (id,entrega_id,simulacro_id,sede_id,administrador_id,sha256,version_extractor,estado)
        VALUES($1,$2,$3,$4,$5,$6,$7,'RECIBIDA')`,
      [id, input.entregaId, input.simulacroId, Number(input.sedeId), Number(input.administradorId), input.sha256, input.versionExtractor]);
      return { id, duplicada: false };
    });
  }

  async reprocesar(input:{importacionId:string;sedeId:string;actorId:string;versionExtractor:string}) {
    if(!input.versionExtractor.trim()||input.versionExtractor.length>80)
      throw new ErrorBancoPreguntas('validacion','La versión del extractor no es válida.');
    return transaccionBanco(this.bd as Pool,async tx=>{
      const {rows}=await tx.query<any>(`SELECT i.id,i.entrega_id AS "entregaId",i.sede_id::text AS "sedeId",
        i.administrador_id::text AS "administradorId",i.estado,d.estado AS "estadoEntrega",i.sha256
        FROM importaciones_examen_integral_pdf i JOIN entregas_administrativas_pdf d ON d.id=i.entrega_id
        WHERE i.id=$1 FOR UPDATE OF i,d`,[input.importacionId]);
      const imp=rows[0];
      if(!imp||imp.sedeId!==input.sedeId||imp.administradorId!==input.actorId)
        throw new ErrorBancoPreguntas('no-encontrado','Importación no encontrada.');
      if(['CONFIRMADA','CANCELADA'].includes(imp.estado)||!['PENDIENTE_REVISION','ERROR'].includes(imp.estadoEntrega))
        throw new ErrorBancoPreguntas('conflicto','Solo puede reprocesarse una extracción terminada, vigente y no confirmada.');
      const {rows:referencias}=await tx.query<any>(`SELECT
        EXISTS(SELECT 1 FROM preguntas_importadas_examen_integral WHERE importacion_id=$1) AS confirmada,
        EXISTS(SELECT 1 FROM propuestas_entregas_administrativas_pdf p WHERE p.entrega_id=$2 AND
          (p.estado<>'PENDIENTE_VALIDACION' OR p.revision_explicita_en IS NOT NULL OR p.clave_confirmacion_borrador IS NOT NULL)) AS revisada,
        COALESCE((SELECT max(generacion) FROM historial_reprocesamientos_importacion_examen WHERE importacion_id=$1),1)+1 AS generacion`,
      [input.importacionId,imp.entregaId]);
      if(referencias[0].confirmada||referencias[0].revisada)
        throw new ErrorBancoPreguntas('conflicto','No se puede reprocesar después de revisar o confirmar propuestas.');
      const {rows:previas}=await tx.query<any>(`SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id',p.id,'numero',p.numero,'cursoId',p.curso_id,'paginaInicio',p.pagina_inicio,'contenido',p.contenido,
        'estado',p.estado,'claveDetectada',p.clave_detectada,'creadaEn',p.creada_en) ORDER BY p.numero),'[]'::jsonb) AS propuestas
        FROM propuestas_entregas_administrativas_pdf p WHERE p.entrega_id=$1`,[imp.entregaId]);
      const generacion=Number(referencias[0].generacion);
      await tx.query(`INSERT INTO historial_reprocesamientos_importacion_examen
        (importacion_id,generacion,solicitado_por,sha256_original,version_extractor,propuestas_previas)
        VALUES($1,$2,$3,$4,$5,$6)`,[input.importacionId,generacion,Number(input.actorId),imp.sha256,input.versionExtractor,JSON.stringify(previas[0].propuestas)]);
      // Solo se reemplazan propuestas sin revisión. La extracción anterior y el
      // original quedan retenidos en el historial; nunca se elimina el PDF.
      await tx.query(`DELETE FROM propuestas_entregas_administrativas_pdf
        WHERE entrega_id=$1 AND estado='PENDIENTE_VALIDACION' AND revision_explicita_en IS NULL`,[imp.entregaId]);
      await tx.query(`UPDATE importaciones_examen_integral_pdf SET estado='RECIBIDA',version_extractor=$2,
        procesado_exitosamente_en=NULL WHERE id=$1`,[input.importacionId,input.versionExtractor]);
      await tx.query(`UPDATE entregas_administrativas_pdf SET estado='RECIBIDA',motivo_error=NULL,actualizada_en=clock_timestamp()
        WHERE id=$1`,[imp.entregaId]);
      const outbox=await tx.query(`UPDATE envios_entregas_administrativas_pdf SET publicado=false,actualizado_en=clock_timestamp()
        WHERE entrega_id=$1`,[imp.entregaId]);
      if(!outbox.rowCount)throw new ErrorBancoPreguntas('conflicto','No se encontró el evento pendiente para reanudar el procesamiento.');
      return {generacion,estado:'RECIBIDA' as const};
    });
  }

  async consultar(id: string, sedeIds: string[] | null) {
    const { rows } = await this.bd.query(`SELECT i.id,i.entrega_id AS "entregaId",i.simulacro_id AS "simulacroId",
      i.sede_id::text AS "sedeId",i.sha256,i.version_extractor AS "versionExtractor",i.estado AS "estadoImportacion",
      i.cancelada_por::text AS "canceladaPor",i.cancelada_en AS "canceladaEn",
      i.procesado_exitosamente_en AS "procesadoExitosamenteEn",
      d.estado AS "estadoProcesamiento",p.id AS "propuestaId",p.numero,p.curso_id AS "cursoId",p.pagina_inicio AS "paginaInicio",
      p.estado AS "estadoPregunta",p.contenido,p.categoria_rf50 AS "categoriaId",p.orden_rf50 AS "ordenRf50",
      p.clave_confirmacion_borrador AS "claveConfirmadaBorrador",p.clave_detectada AS "claveDetectada",p.revision_explicita_por AS "revisionExplicitaPor",
      p.revision_explicita_en AS "revisionExplicitaEn",p.advertencias_resueltas AS "advertenciasResueltas"
      FROM importaciones_examen_integral_pdf i JOIN entregas_administrativas_pdf d ON d.id=i.entrega_id
      LEFT JOIN propuestas_entregas_administrativas_pdf p ON p.entrega_id=i.entrega_id
      WHERE i.id=$1 AND ($2::integer[] IS NULL OR i.sede_id=ANY($2::integer[])) ORDER BY p.numero,p.id`,
    [id, sedeIds?.map(Number) ?? null]);
    if (!rows.length) return null;
    const x = rows[0];
    return { id:x.id, entregaId:x.entregaId, simulacroId:x.simulacroId, sedeId:x.sedeId, sha256:x.sha256.trim(),
      versionExtractor:x.versionExtractor, procesadoExitosamenteEn:x.procesadoExitosamenteEn,
      canceladaPor:x.canceladaPor, canceladaEn:x.canceladaEn,
      estado: ['CONFIRMADA','CANCELADA'].includes(x.estadoImportacion)?x.estadoImportacion:x.estadoProcesamiento,
      propuestas: rows.filter(r=>r.propuestaId).map(r=>({id:r.propuestaId,numero:r.numero,cursoId:r.cursoId,
        paginaInicio:r.paginaInicio,estado:r.estadoPregunta,categoriaId:r.categoriaId,orden:r.ordenRf50,
        claveDetectada:r.claveDetectada,claveConfirmadaBorrador:r.claveConfirmadaBorrador,revisionExplicita:Boolean(r.revisionExplicitaEn),
        advertenciasResueltas:Boolean(r.advertenciasResueltas),contenido:r.contenido})) };
  }

  async guardarRevision(input:{importacionId:string;sedeId:string;actorId:string;preguntas:Array<{
    propuestaId:string;categoriaId:string;orden:number;claveConfirmada?:string|null;contenido:Record<string,unknown>;revisionExplicita:boolean;advertenciasResueltas:boolean;
  }>}) {
    return transaccionBanco(this.bd as Pool,async tx=>{
      const {rows}=await tx.query<any>(`SELECT i.entrega_id AS "entregaId",i.estado,i.sede_id::text AS "sedeId",
        i.administrador_id::text AS "administradorId",d.estado AS "estadoEntrega",i.simulacro_id AS "simulacroId"
        FROM importaciones_examen_integral_pdf i JOIN entregas_administrativas_pdf d ON d.id=i.entrega_id
        WHERE i.id=$1 FOR UPDATE OF i,d`,[input.importacionId]);
      const imp=rows[0];
      if(!imp||imp.sedeId!==input.sedeId||imp.administradorId!==input.actorId)
        throw new ErrorBancoPreguntas('no-encontrado','Importación no encontrada.');
      if(imp.estado==='CONFIRMADA'||imp.estadoEntrega!=='PENDIENTE_REVISION')
        throw new ErrorBancoPreguntas('conflicto','La importación no admite guardar revisiones en este estado.');
      const {rows:cfg}=await tx.query<any>(`SELECT EXISTS(SELECT 1 FROM versiones_simulacro WHERE id=c.id) AS publicada,
        (SELECT count(*) FROM seleccion_preguntas_simulacro WHERE simulacro_id=c.id)+
        (SELECT count(*) FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=c.id) AS selecciones
        FROM configuraciones_simulacro c WHERE c.id=$1 AND c.sede_id=$2 AND c.eliminado_en IS NULL FOR UPDATE`,[imp.simulacroId,Number(input.sedeId)]);
      if(!cfg[0]||cfg[0].publicada||Number(cfg[0].selecciones))
        throw new ErrorBancoPreguntas('conflicto','El borrador dejó de estar vacío o ya está publicado.');
      if(new Set(input.preguntas.map(p=>p.propuestaId)).size!==input.preguntas.length)
        throw new ErrorBancoPreguntas('validacion','No repitas propuestas en la revisión.');
      for(const item of input.preguntas){
        if(!DISTRIBUCION_SIMULACRO_INTEGRAL.some(c=>c.codigo===item.categoriaId&&item.orden>=c.desde&&item.orden<=c.hasta))
          throw new ErrorBancoPreguntas('validacion','La categoría y posición deben coincidir con RF50.');
        if(item.claveConfirmada!=null&&!['A','B','C','D','E'].includes(item.claveConfirmada))
          throw new ErrorBancoPreguntas('validacion','La clave confirmada debe ser A, B, C, D o E.');
        if(item.claveConfirmada&&!item.revisionExplicita) throw new ErrorBancoPreguntas('validacion','La clave solo puede guardarse con confirmación explícita de revisión.');
        const {correcta:_claveDetectada,...sinClave}=item.contenido;
        const actualizado=await tx.query(`UPDATE propuestas_entregas_administrativas_pdf p
          SET categoria_rf50=$3,orden_rf50=$4,curso_id=CASE WHEN $3='actualidad' THEN NULL ELSE $3 END,
              clave_detectada=COALESCE(clave_detectada,CASE WHEN contenido->>'correcta' IN ('A','B','C','D','E') THEN contenido->>'correcta' END),
              contenido=$5::jsonb,clave_confirmacion_borrador=$6,
              revision_explicita_por=CASE WHEN $7::boolean THEN $8::integer ELSE NULL END,revision_explicita_en=CASE WHEN $7::boolean THEN clock_timestamp() ELSE NULL END,
              advertencias_resueltas=$9
          FROM importaciones_examen_integral_pdf i
          WHERE i.id=$1 AND p.entrega_id=i.entrega_id AND p.id=$2 AND p.estado='PENDIENTE_VALIDACION'`,
        [input.importacionId,item.propuestaId,item.categoriaId,item.orden,JSON.stringify(sinClave),item.claveConfirmada??null,item.revisionExplicita,Number(input.actorId),item.advertenciasResueltas]);
        if(!actualizado.rowCount)throw new ErrorBancoPreguntas('conflicto','Una propuesta ya no está disponible para edición.');
      }
      await tx.query(`UPDATE importaciones_examen_integral_pdf SET estado='PENDIENTE_REVISION' WHERE id=$1`,[input.importacionId]);
      return {guardadas:input.preguntas.length};
    });
  }

  async descartarPropuestas(input:{importacionId:string;sedeId:string;actorId:string;propuestaIds:string[]}) {
    if (!input.propuestaIds.length || input.propuestaIds.length > 500 || new Set(input.propuestaIds).size !== input.propuestaIds.length)
      throw new ErrorBancoPreguntas('validacion','Indica propuestas únicas para descartar (máximo 500).');
    return transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<any>(`SELECT i.entrega_id AS "entregaId",i.estado,i.sede_id::text AS "sedeId",
        i.administrador_id::text AS "administradorId",d.estado AS "estadoEntrega"
        FROM importaciones_examen_integral_pdf i JOIN entregas_administrativas_pdf d ON d.id=i.entrega_id
        WHERE i.id=$1 FOR UPDATE OF i,d`,[input.importacionId]);
      const imp=rows[0];
      if(!imp||imp.sedeId!==input.sedeId||imp.administradorId!==input.actorId)
        throw new ErrorBancoPreguntas('no-encontrado','Importación no encontrada.');
      if(imp.estado==='CONFIRMADA'||imp.estado==='CANCELADA'||imp.estadoEntrega!=='PENDIENTE_REVISION')
        throw new ErrorBancoPreguntas('conflicto','La importación no admite descartar propuestas en su estado actual.');
      let descartadas=0;
      for(const id of input.propuestaIds){
        const r=await tx.query(`UPDATE propuestas_entregas_administrativas_pdf p
          SET estado='RECHAZADA',revision_explicita_por=$3::integer,revision_explicita_en=clock_timestamp()
          WHERE p.id=$1 AND p.entrega_id=$2 AND p.estado='PENDIENTE_VALIDACION'`,[id,imp.entregaId,Number(input.actorId)]);
        if(!r.rowCount)throw new ErrorBancoPreguntas('conflicto','Una propuesta no está pendiente o no pertenece a esta importación.');
        descartadas+=r.rowCount;
      }
      return {descartadas};
    });
  }

  async cancelar(input:{importacionId:string;sedeId:string;actorId:string}) {
    return transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<any>(`SELECT i.entrega_id AS "entregaId",i.estado,i.sede_id::text AS "sedeId",
        i.administrador_id::text AS "administradorId",d.estado AS "estadoEntrega"
        FROM importaciones_examen_integral_pdf i JOIN entregas_administrativas_pdf d ON d.id=i.entrega_id
        WHERE i.id=$1 FOR UPDATE OF i,d`,[input.importacionId]);
      const imp=rows[0];
      if(!imp||imp.sedeId!==input.sedeId||imp.administradorId!==input.actorId)
        throw new ErrorBancoPreguntas('no-encontrado','Importación no encontrada.');
      if(imp.estado==='CANCELADA')return {cancelada:true as const};
      if(imp.estado==='CONFIRMADA')throw new ErrorBancoPreguntas('conflicto','Una importación confirmada no se puede cancelar.');
      if(!['PENDIENTE_REVISION','ERROR'].includes(imp.estadoEntrega))
        throw new ErrorBancoPreguntas('conflicto','Espera a que termine el procesamiento antes de cancelar esta importación.');
      await tx.query(`UPDATE propuestas_entregas_administrativas_pdf SET estado='RECHAZADA',
        revision_explicita_por=$2::integer,revision_explicita_en=clock_timestamp()
        WHERE entrega_id=$1 AND estado='PENDIENTE_VALIDACION'`,[imp.entregaId,Number(input.actorId)]);
      await tx.query(`UPDATE importaciones_examen_integral_pdf SET estado='CANCELADA',cancelada_por=$2::integer,
        cancelada_en=clock_timestamp() WHERE id=$1`,[input.importacionId,Number(input.actorId)]);
      return {cancelada:true as const};
    });
  }

  async confirmar(input: { importacionId:string; simulacroId:string; sedeId:string; actorId:string; huella:string;
    preguntas:PreguntaImportadaRevisada[] }): Promise<{total:100;duplicada:boolean}> {
    return transaccionBanco(this.bd as Pool, async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('importacion-examen:' || $1,0))",[input.importacionId]);
      const r=await tx.query<any>(`SELECT i.entrega_id AS "entregaId",i.sede_id::text AS "sedeId",i.simulacro_id AS "simulacroId",
        i.estado,i.huella_confirmacion AS "huella",i.administrador_id::text AS "administradorId",d.estado AS "estadoEntrega"
        ,d.sha256 AS "huellaOriginal"
        FROM importaciones_examen_integral_pdf i JOIN entregas_administrativas_pdf d ON d.id=i.entrega_id
        WHERE i.id=$1 FOR UPDATE OF i,d`,[input.importacionId]);
      const imp=r.rows[0];
      if(!imp||imp.sedeId!==input.sedeId||imp.simulacroId!==input.simulacroId||imp.administradorId!==input.actorId)
        throw new ErrorBancoPreguntas('no-encontrado','La importación no está disponible en esta sede.');
      if(imp.estado==='CONFIRMADA') {
        if(imp.huella?.trim()!==input.huella) throw new ErrorBancoPreguntas('conflicto','La importación ya se confirmó con contenido diferente.');
        return {total:100,duplicada:true};
      }
      if(imp.estadoEntrega!=='PENDIENTE_REVISION') throw new ErrorBancoPreguntas('conflicto','La extracción aún no está lista para revisión.');
      await this.validarBorradorVacio(tx,input.simulacroId,input.sedeId);
      const ids: string[]=[];
      for(const p of input.preguntas) {
        const categoria=DISTRIBUCION_SIMULACRO_INTEGRAL.find(c=>p.orden>=c.desde&&p.orden<=c.hasta)!;
        const actual=p.categoriaId==='actualidad';
        const preguntaId=this.generarId(); ids.push(preguntaId);
        const {avisosExtraccion:_avisos, ...contenidoRevisado}=p.contenido;
        const contenido=JSON.stringify(contenidoRevisado);
        const propuesta=await tx.query<any>(`SELECT id,clave_confirmacion_borrador AS "clave",revision_explicita_por AS "revisor",
            advertencias_resueltas AS "advertenciasResueltas",contenido
          FROM propuestas_entregas_administrativas_pdf
          WHERE id=$1 AND entrega_id=$2 AND estado='PENDIENTE_VALIDACION' FOR UPDATE`,[p.propuestaId,imp.entregaId]);
        if(!propuesta.rowCount) throw new ErrorBancoPreguntas('conflicto',`La propuesta ${p.orden} ya no está disponible para revisión.`);
        if(!p.revisionExplicita || propuesta.rows[0].revisor == null || Number(propuesta.rows[0].revisor)!==Number(input.actorId))
          throw new ErrorBancoPreguntas('conflicto',`La pregunta ${p.orden} no tiene revisión explícita persistida por este administrador.`);
        if((propuesta.rows[0].contenido?.avisosExtraccion?.length??0)>0 && (!p.advertenciasResueltas||!propuesta.rows[0].advertenciasResueltas))
          throw new ErrorBancoPreguntas('conflicto',`Las advertencias de la pregunta ${p.orden} no fueron resueltas por revisión del original.`);
        if(propuesta.rows[0].clave!==p.contenido.correcta)
          throw new ErrorBancoPreguntas('conflicto',`La clave de la pregunta ${p.orden} debe guardarse y confirmarse por separado antes de la operación agrupada.`);
        const cursoId=actual?null:p.categoriaId;
        if(actual) {
          await tx.query(`INSERT INTO preguntas_actualidad_banco(id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,
              estado,fuente_importacion_id,autor_admin_id,validada_por,validada_en)
            VALUES($1,$2,$3,NULL,NULL,NULL,$4,'VALIDADA',$5,$6,$6,clock_timestamp())`,
          [preguntaId,Number(input.sedeId),contenido,`Importada y revisada desde el examen PDF ${imp.entregaId}.`,input.importacionId,input.actorId]);
          await tx.query(`INSERT INTO seleccion_preguntas_actualidad_simulacro(simulacro_id,sede_id,pregunta_id,orden)
            VALUES($1,$2,$3,$4)`,[input.simulacroId,Number(input.sedeId),preguntaId,p.orden-categoria.desde+1]);
        } else {
          await tx.query(`INSERT INTO preguntas_banco(id,curso_id,contenido,habilitada,sede_id,version_actual)
            VALUES($1,$2,$3,true,$4,1)`,[preguntaId,cursoId,contenido,Number(input.sedeId)]);
          await tx.query(`INSERT INTO versiones_pregunta_banco(pregunta_id,numero_version,sede_id,contenido,estado,autor_admin_id,validada_por,validada_en)
            VALUES($1,1,$2,$3,'VALIDADA',$4,$4,clock_timestamp())`,[preguntaId,Number(input.sedeId),contenido,input.actorId]);
          const cuota=await tx.query('SELECT 1 FROM cantidades_curso_simulacro WHERE simulacro_id=$1 AND curso_id=$2',[input.simulacroId,cursoId]);
          if(!cuota.rowCount) throw new ErrorBancoPreguntas('conflicto',`El borrador no tiene cuota configurada para ${categoria.nombre}.`);
          await tx.query(`INSERT INTO seleccion_preguntas_simulacro(simulacro_id,sede_id,curso_id,pregunta_id,numero_version,orden)
            VALUES($1,$2,$3,$4,1,$5)`,[input.simulacroId,Number(input.sedeId),cursoId,preguntaId,p.orden-categoria.desde+1]);
        }
        await tx.query(`UPDATE propuestas_entregas_administrativas_pdf SET curso_id=$3,categoria_rf50=$4,orden_rf50=$5,
            contenido=$6,estado='VALIDADA',clave_correcta=$7,
            pregunta_id=CASE WHEN $4='actualidad' THEN NULL ELSE $8 END,
            pregunta_actualidad_id=CASE WHEN $4='actualidad' THEN $8 ELSE NULL END,
            validada_por=$9,validada_en=clock_timestamp()
          WHERE id=$1 AND entrega_id=$2`,[p.propuestaId,imp.entregaId,cursoId,p.categoriaId,p.orden,contenido,p.contenido.correcta,preguntaId,input.actorId]);
        await tx.query(`INSERT INTO preguntas_importadas_examen_integral(importacion_id,simulacro_id,sede_id,propuesta_id,pregunta_id,
            tipo_categoria,categoria_id,orden,numero_version,confirmada_por)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[input.importacionId,input.simulacroId,Number(input.sedeId),p.propuestaId,preguntaId,
          actual?'ACTUALIDAD':'ACADEMICA',p.categoriaId,p.orden,actual?null:1,Number(input.actorId)]);
      }
      await tx.query(`UPDATE configuraciones_simulacro SET preguntas=$2::jsonb WHERE id=$1`,[input.simulacroId,JSON.stringify(ids)]);
      await tx.query(`UPDATE importaciones_examen_integral_pdf SET estado='CONFIRMADA',huella_confirmacion=$2,
          confirmada_por=$3,confirmada_en=clock_timestamp() WHERE id=$1`,[input.importacionId,input.huella,Number(input.actorId)]);
      await tx.query(`INSERT INTO auditoria_confirmacion_importacion_examen(importacion_id,simulacro_id,sede_id,administrador_id,sha256,total_preguntas)
        VALUES($1,$2,$3,$4,$5,100)`,[input.importacionId,input.simulacroId,Number(input.sedeId),Number(input.actorId),String(imp.huellaOriginal).trim()]);
      return {total:100,duplicada:false};
    });
  }

  private async validarBorradorVacio(tx: Pick<Pool,'query'>, simulacroId:string, sedeId:string) {
    const {rows}=await tx.query<any>(`SELECT c.sede_id::text AS "sedeId",c.preguntas,
      EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=c.id) AS publicado,
      (SELECT count(*) FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=c.id) AS academicas,
      (SELECT count(*) FROM seleccion_preguntas_actualidad_simulacro a WHERE a.simulacro_id=c.id) AS actualidad
      FROM configuraciones_simulacro c WHERE c.id=$1 AND c.eliminado_en IS NULL FOR UPDATE`,[simulacroId]);
    const c=rows[0];
    if(!c) throw new ErrorBancoPreguntas('no-encontrado','Simulacro no encontrado.');
    if(c.sedeId!==sedeId) throw new ErrorBancoPreguntas('acceso','El simulacro no pertenece a la sede autenticada.');
    if(c.publicado) throw new ErrorBancoPreguntas('conflicto','El snapshot publicado está congelado.');
    if(Number(c.academicas)||Number(c.actualidad)||JSON.stringify(c.preguntas)!=='[]')
      throw new ErrorBancoPreguntas('conflicto','La importación integral requiere un borrador vacío para conservar toda selección manual existente.');
  }
}

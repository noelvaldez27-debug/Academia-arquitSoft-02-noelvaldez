import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type { MaterialExtraccionRepository, MaterialFuenteExtraccion, CandidataMaterial, ResumenExtraccionMaterial } from '../aplicacion/extraccion-material.port';
import { transaccionBanco } from './transaccion-banco';

export const COLA_EXTRACCION_MATERIALES='banco-preguntas.material-academico.extraccion';
type Base=Pick<Pool,'query'|'connect'>;
const seleccion=`m.id::text AS id,m.sede_id::text AS "sedeId",m.ciclo_id::text AS "cicloId",m.semana,m.curso_id AS "cursoId",
  m.tema_id::text AS "temaId",m.docente_id::text AS "docenteId",m.tipo_asignacion AS "tipoAsignacion",m.mime,m.archivo_ruta AS "archivoRuta",m.estado,
  m.token_extraccion::text AS "tokenExtraccion",m.es_demostracion AS "esDemostracion",m.origen_carga AS "origenCarga"`;
const datos=`m.estado_extraccion AS "estadoExtraccion",m.motivo_extraccion AS "motivoExtraccion",m.intentos_extraccion AS "intentosExtraccion",
  m.version_extractor AS "versionExtractor",m.procesado_exitosamente_en AS "procesadoExitosamenteEn",
  m.nombre_archivo AS "nombreArchivo",c.nombre AS "cursoNombre",t.nombre AS tema,u.nombre AS "docenteNombre",r.nombre AS "registradoPorNombre",s.nombre AS "sedeNombre",
  (SELECT count(*)::integer FROM candidatas_extraccion_materiales p WHERE p.material_id=m.id) AS "cantidadCandidatas",m.creado_en AS "creadoEn"`;
  const seleccionResumen=seleccion.replace(/,\s*m\.archivo_ruta AS "archivoRuta"/,'')
  .replace(/,\s*m\.token_extraccion::text AS "tokenExtraccion"/,'');

export class PostgresMaterialExtraccionRepository implements MaterialExtraccionRepository {
  constructor(private readonly bd:Base){}
  async reclamar(id:string):Promise<MaterialFuenteExtraccion|null>{
    return transaccionBanco(this.bd as Pool,async tx=>{
      const {rows:actual}=await tx.query<{estado:string;estadoExtraccion:string;intentos:number}>(`SELECT estado,estado_extraccion AS "estadoExtraccion",intentos_extraccion AS intentos
        FROM materiales_academicos_semanales WHERE id=$1::uuid AND estado='PUBLICADO'
          AND (estado_extraccion='PENDIENTE' OR (estado_extraccion='PROCESANDO' AND extraccion_bloqueada_hasta<=clock_timestamp())) FOR UPDATE`,[id]);
      if(!actual[0])return null;
      if(actual[0].intentos>=4){await tx.query(`UPDATE materiales_academicos_semanales SET estado_extraccion='ERROR',
        token_extraccion=NULL,extraccion_bloqueada_hasta=NULL,
        motivo_extraccion='No se pudo procesar el material tras los reintentos permitidos. El original se conserva.',extraccion_actualizada_en=now()
        WHERE id=$1::uuid AND estado='PUBLICADO'`,[id]);return null;}
      const token=randomUUID();
      const {rows}=await tx.query<MaterialFuenteExtraccion>(`UPDATE materiales_academicos_semanales m SET estado_extraccion='PROCESANDO',
        token_extraccion=$2::uuid,extraccion_bloqueada_hasta=clock_timestamp()+interval '10 minutes',
        intentos_extraccion=intentos_extraccion+1,extraccion_actualizada_en=now(),motivo_extraccion=NULL
        WHERE m.id=$1::uuid AND m.estado='PUBLICADO' AND (m.estado_extraccion='PENDIENTE' OR
          (m.estado_extraccion='PROCESANDO' AND m.extraccion_bloqueada_hasta<=clock_timestamp())) RETURNING ${seleccion}`,[id,token]);return rows[0]??null;
    });
  }
  async guardar(id:string,token:string,candidatas:CandidataMaterial[],estado:'PROCESADO'|'CON_OBSERVACIONES',motivo:string|null,versionExtractor:string):Promise<void>{
    await transaccionBanco(this.bd as Pool,async tx=>{
      const {rows}=await tx.query(`SELECT id FROM materiales_academicos_semanales WHERE id=$1::uuid AND estado='PUBLICADO'
        AND estado_extraccion='PROCESANDO' AND token_extraccion=$2::uuid AND extraccion_bloqueada_hasta>clock_timestamp() FOR UPDATE`,[id,token]);
      if(!rows[0])return;
      await tx.query('DELETE FROM candidatas_extraccion_materiales WHERE material_id=$1::uuid',[id]);
      for(const c of candidatas)await tx.query(`INSERT INTO candidatas_extraccion_materiales
        (id,material_id,numero,pagina,estado,contenido,clave_detectada,clave_explicita,observaciones)
        VALUES($1,$2::uuid,$3,$4,$5,$6::jsonb,$7,$8,$9) ON CONFLICT(material_id,numero) DO UPDATE SET
          id=EXCLUDED.id,pagina=EXCLUDED.pagina,estado=EXCLUDED.estado,contenido=EXCLUDED.contenido,
          clave_detectada=EXCLUDED.clave_detectada,clave_explicita=EXCLUDED.clave_explicita,observaciones=EXCLUDED.observaciones,creada_en=now()`,
        [c.id,id,c.numero,c.pagina,c.estado,JSON.stringify(c.contenido),c.claveDetectada,c.claveExplicita,c.observaciones]);
      await tx.query(`UPDATE materiales_academicos_semanales SET estado_extraccion=$3,motivo_extraccion=$4,
        version_extractor=$5,procesado_exitosamente_en=clock_timestamp(),token_extraccion=NULL,extraccion_bloqueada_hasta=NULL,extraccion_actualizada_en=now()
        WHERE id=$1::uuid AND estado='PUBLICADO' AND estado_extraccion='PROCESANDO' AND token_extraccion=$2::uuid
          AND extraccion_bloqueada_hasta>clock_timestamp()`,[id,token,estado,motivo,versionExtractor]);
    });
  }
  async fallar(id:string,token:string,motivo:string):Promise<void>{
    await this.bd.query(`UPDATE materiales_academicos_semanales SET estado_extraccion='ERROR',motivo_extraccion=$3,
      token_extraccion=NULL,extraccion_bloqueada_hasta=NULL,extraccion_actualizada_en=now()
      WHERE id=$1::uuid AND estado='PUBLICADO' AND estado_extraccion='PROCESANDO' AND token_extraccion=$2::uuid
        AND extraccion_bloqueada_hasta>clock_timestamp()`,[id,token,motivo.slice(0,500)]);
  }
  async reprogramar(id:string,token:string):Promise<void>{
    await this.bd.query(`UPDATE materiales_academicos_semanales SET estado_extraccion='PENDIENTE',token_extraccion=NULL,
      extraccion_bloqueada_hasta=NULL,extraccion_actualizada_en=now()
      WHERE id=$1::uuid AND estado='PUBLICADO' AND estado_extraccion='PROCESANDO' AND token_extraccion=$2::uuid
        AND extraccion_bloqueada_hasta>clock_timestamp()`,[id,token]);
  }
  async publicarPendiente(canal:{sendToQueue(queue:string,content:Buffer,options:object,callback?:(error:Error|null)=>void):boolean}):Promise<void>{
    await transaccionBanco(this.bd as Pool,async tx=>{
      const {rows}=await tx.query<{materialId:string;recuperar:boolean}>(`SELECT e.material_id::text AS "materialId",
        (m.estado_extraccion='PROCESANDO' AND m.extraccion_bloqueada_hasta<=clock_timestamp()) AS recuperar
        FROM envios_extraccion_materiales e JOIN materiales_academicos_semanales m ON m.id=e.material_id
        WHERE m.estado='PUBLICADO' AND (NOT e.publicado OR
          (m.estado_extraccion='PROCESANDO' AND m.extraccion_bloqueada_hasta<=clock_timestamp()))
        ORDER BY e.creado_en,e.material_id LIMIT 1 FOR UPDATE OF e,m SKIP LOCKED`);
      const id=rows[0]?.materialId;if(!id)return;
      if(rows[0].recuperar)await tx.query(`UPDATE materiales_academicos_semanales SET estado_extraccion='PENDIENTE',
        token_extraccion=NULL,extraccion_bloqueada_hasta=NULL,extraccion_actualizada_en=clock_timestamp()
        WHERE id=$1::uuid AND estado='PUBLICADO' AND estado_extraccion='PROCESANDO'
          AND extraccion_bloqueada_hasta<=clock_timestamp()`,[id]);
      await new Promise<void>((resolve,reject)=>canal.sendToQueue(COLA_EXTRACCION_MATERIALES,Buffer.from(JSON.stringify({materialId:id})),
        {persistent:true},e=>e?reject(e):resolve()));
      await tx.query('UPDATE envios_extraccion_materiales SET publicado=true,publicado_en=now() WHERE material_id=$1::uuid',[id]);
    });
  }
  async listar(f:{rol:'general'|'sede';sedeId?:string;cicloId?:string;semana?:number;cursoId?:string;estado?:string}):Promise<ResumenExtraccionMaterial[]>{
    const values:unknown[]=[];const conditions=["m.estado IN ('PUBLICADO','OCULTO')"];
    const add=(expr:string,v:unknown)=>{values.push(v);conditions.push(expr.replace('?',`$${values.length}`));};
    if(f.rol==='sede')add('m.sede_id=?::integer',Number(f.sedeId)); else if(f.sedeId)add('m.sede_id=?::integer',Number(f.sedeId));
    if(f.cicloId)add('m.ciclo_id=?::uuid',f.cicloId);if(f.semana)add('m.semana=?::integer',f.semana);if(f.cursoId)add('m.curso_id=?',f.cursoId);if(f.estado)add('m.estado_extraccion=?',f.estado);
    const {rows}=await this.bd.query<ResumenExtraccionMaterial>(`SELECT ${seleccionResumen},${datos} FROM materiales_academicos_semanales m
      JOIN cursos_banco c ON c.id=m.curso_id JOIN temas_planificados t ON t.id=m.tema_id LEFT JOIN usuarios u ON u.id=m.docente_id
      LEFT JOIN usuarios r ON r.id=m.registrado_por JOIN sedes s ON s.id=m.sede_id
      WHERE ${conditions.join(' AND ')} ORDER BY m.extraccion_actualizada_en DESC,m.id`,values);return rows;
  }
  async detalle(id:string,f:{rol:'general'|'sede';sedeId?:string}){
    const values:unknown[]=[id];const limit=f.rol==='sede'?' AND m.sede_id=$2::integer':'';if(f.rol==='sede')values.push(Number(f.sedeId));
    const {rows}=await this.bd.query<ResumenExtraccionMaterial>(`SELECT ${seleccionResumen},${datos} FROM materiales_academicos_semanales m
      JOIN cursos_banco c ON c.id=m.curso_id JOIN temas_planificados t ON t.id=m.tema_id LEFT JOIN usuarios u ON u.id=m.docente_id
      LEFT JOIN usuarios r ON r.id=m.registrado_por JOIN sedes s ON s.id=m.sede_id
      WHERE m.id=$1::uuid AND m.estado IN ('PUBLICADO','OCULTO')${limit}`,values);
    if(!rows[0])return null;
    const {rows:propuestas}=await this.bd.query<CandidataMaterial>(`SELECT id,material_id::text AS "materialId",numero,pagina,estado,contenido,
      clave_detectada AS "claveDetectada",clave_explicita AS "claveExplicita",observaciones,
      EXISTS(SELECT 1 FROM incorporaciones_candidatas_materiales i WHERE i.candidata_id=c.id::text AND i.material_id=c.material_id) AS incorporada
      FROM candidatas_extraccion_materiales c
      WHERE c.material_id=$1::uuid ORDER BY c.numero`,[id]);
    return {material:rows[0],candidatas:propuestas};
  }
  async reintentar(id:string,f:{rol:'general'|'sede';sedeId?:string}):Promise<boolean>{
    return transaccionBanco(this.bd as Pool,async tx=>{
      const {rows}=await tx.query<{estadoExtraccion:string;leaseVencido:boolean}>(`SELECT estado_extraccion AS "estadoExtraccion",
        extraccion_bloqueada_hasta<=clock_timestamp() AS "leaseVencido" FROM materiales_academicos_semanales
        WHERE id=$1::uuid AND estado='PUBLICADO' AND ($2::integer IS NULL OR sede_id=$2) FOR UPDATE`,[id,f.rol==='sede'?Number(f.sedeId):null]);
      const estado=rows[0]?.estadoExtraccion;
      if(!estado||(estado==='PROCESANDO'&&!rows[0].leaseVencido))return false;
      // Una repetición mientras ya está pendiente es idempotente: no reinicia
      // el envío ni interfiere con un mensaje que el publicador ya confirmó.
      if(estado==='PENDIENTE')return true;
      await tx.query(`UPDATE materiales_academicos_semanales SET estado_extraccion='PENDIENTE',motivo_extraccion=NULL,intentos_extraccion=0,
        token_extraccion=NULL,extraccion_bloqueada_hasta=NULL,
        extraccion_actualizada_en=now() WHERE id=$1::uuid AND estado='PUBLICADO'
          AND (estado_extraccion<>'PROCESANDO' OR extraccion_bloqueada_hasta<=clock_timestamp())`,[id]);
      await tx.query(`INSERT INTO envios_extraccion_materiales(material_id,publicado) VALUES($1::uuid,false)
        ON CONFLICT(material_id) DO UPDATE SET publicado=false,creado_en=now(),publicado_en=NULL`,[id]);return true;
    });
  }
}

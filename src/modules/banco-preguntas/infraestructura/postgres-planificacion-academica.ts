import type { Pool, PoolClient } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import type { ErrorImportacionPlan, FilaPlanExcel, PlanificacionRepository } from '../aplicacion/planificacion-academica.use-case';

export class PostgresPlanificacionAcademica implements PlanificacionRepository {
  constructor(private readonly pool: Pool, private readonly id: () => string) {}

  async listar(cicloId: string, sedeId: string | null, semana?: number, cursoId?: string, q = '') {
    const { rows } = await this.pool.query(`SELECT plan.id AS "planificacionId", $2::text AS "sedeId",
      p.ciclo_id::text AS "cicloId", p.semana, l.fecha_limite AS "fechaLimite", plan.version AS "versionPlan",
      t.id, t.tema_logico_id AS "temaLogicoId", t.version AS "versionTema", t.curso_id AS "cursoId",
      c.nombre AS "cursoNombre", t.nombre AS "tema", t.creado_en AS "actualizadoEn"
      FROM (
        SELECT ciclo_id,semana FROM planificacion_semanal WHERE ciclo_id=$1::uuid
        UNION SELECT ciclo_id,semana FROM limites_entrega_planificacion_sede WHERE ciclo_id=$1::uuid AND sede_id=$2::integer
      ) p
      LEFT JOIN planificacion_semanal plan ON plan.ciclo_id=p.ciclo_id AND plan.semana=p.semana
      LEFT JOIN LATERAL (
        SELECT DISTINCT ON (x.curso_id,lower(btrim(regexp_replace(x.nombre, '[[:space:]]+', ' ', 'g')))) x.*
        FROM temas_planificados x WHERE x.planificacion_id=plan.id AND x.vigente
          AND ($4::text IS NULL OR x.curso_id=$4) AND ($5::text='' OR lower(x.nombre) LIKE '%' || lower($5) || '%')
        ORDER BY x.curso_id,lower(btrim(regexp_replace(x.nombre, '[[:space:]]+', ' ', 'g'))),x.id
      ) t ON true
      LEFT JOIN catalogo_oficial_cursos_banco c ON c.curso_id=t.curso_id
      LEFT JOIN limites_entrega_planificacion_sede l ON l.ciclo_id=p.ciclo_id AND l.semana=p.semana AND l.sede_id=$2::integer
      WHERE ($3::integer IS NULL OR p.semana=$3)
      ORDER BY p.semana,c.orden,lower(t.nombre),t.id`, [cicloId, sedeId ? Number(sedeId) : null, semana ?? null, cursoId ?? null, q]);
    return rows;
  }

  async crearTema(actorId: string, cicloId: string, semana: number, cursoId: string,
    nombre: string, inicio: string, fin: string) {
    return this.transaccion(async tx => {
      await this.bloquear(tx, cicloId);
      const { rows: [plan] } = await tx.query(`INSERT INTO planificacion_semanal
        (id,ciclo_id,semana,actualizado_por) VALUES ($1,$2,$3,$4)
        ON CONFLICT (ciclo_id,semana) DO UPDATE SET version=planificacion_semanal.version+1,
          actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now() RETURNING id,version`,
      [this.id(), cicloId, semana, Number(actorId)]);
      const repetido = await tx.query(`SELECT 1 FROM temas_planificados WHERE planificacion_id=$1 AND curso_id=$2 AND vigente
        AND lower(btrim(regexp_replace(nombre,'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace($3,'[[:space:]]+',' ','g')))`, [plan.id,cursoId,nombre]);
      if (repetido.rows.length) throw new ErrorBancoPreguntas('conflicto','El tema ya existe en esta semana y curso.');
      const temaLogicoId = this.id();
      const { rows: [tema] } = await tx.query(`INSERT INTO temas_planificados
        (id,planificacion_id,tema_logico_id,version,curso_id,nombre,modificado_por)
        VALUES($1,$2,$3,1,$4,$5,$6) RETURNING id,tema_logico_id AS "temaLogicoId",version,nombre,curso_id AS "cursoId"`,
      [this.id(), plan.id, temaLogicoId, cursoId, nombre, Number(actorId)]);
      await tx.query(`INSERT INTO temas_planificados_lineajes_comunes(tema_logico_id,planificacion_id,curso_id,clave_nombre)
        VALUES($1,$2,$3,lower(btrim(regexp_replace($4,'[[:space:]]+',' ','g'))))`, [temaLogicoId,plan.id,cursoId,nombre]);
      return { ...tema, sedeId: null, cicloId, semana, inicioSemana: inicio, finSemana: fin, versionPlan: plan.version };
    });
  }

  async editarTema(actorId: string, id: string, nombre: string) {
    return this.transaccion(async tx => {
      const { rows: [referencia] } = await tx.query(`SELECT p.ciclo_id FROM temas_planificados t JOIN planificacion_semanal p ON p.id=t.planificacion_id WHERE t.id=$1::uuid`, [id]);
      if (!referencia) throw new ErrorBancoPreguntas('no-encontrado', 'El tema no existe.');
      await this.bloquear(tx, referencia.ciclo_id);
      const { rows: [actual] } = await tx.query(`SELECT t.*,p.ciclo_id,p.semana FROM temas_planificados t
        JOIN planificacion_semanal p ON p.id=t.planificacion_id WHERE t.id=$1::uuid AND t.vigente FOR UPDATE OF t,p`, [id]);
      if (!actual) throw new ErrorBancoPreguntas('no-encontrado', 'El tema no existe.');
      if (actual.nombre.trim().toLocaleLowerCase('es') === nombre.trim().toLocaleLowerCase('es')) return { ...actual, sinCambios: true };
      const repetido = await tx.query(`SELECT 1 FROM temas_planificados WHERE planificacion_id=$1 AND curso_id=$2 AND vigente AND id<>$3::uuid
        AND lower(btrim(regexp_replace(nombre,'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace($4,'[[:space:]]+',' ','g')))`,
      [actual.planificacion_id,actual.curso_id,id,nombre]);
      if (repetido.rows.length) throw new ErrorBancoPreguntas('conflicto','Ya existe ese tema en el curso y semana.');
      await tx.query(`UPDATE temas_planificados SET vigente=false WHERE planificacion_id=$1 AND curso_id=$2 AND vigente
        AND lower(btrim(regexp_replace(nombre,'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace($3,'[[:space:]]+',' ','g')))`,
      [actual.planificacion_id,actual.curso_id,actual.nombre]);
      await tx.query('UPDATE planificacion_semanal SET version=version+1,actualizado_por=$2,actualizado_en=now() WHERE id=$1', [actual.planificacion_id, Number(actorId)]);
      const { rows: [nuevo] } = await tx.query(`INSERT INTO temas_planificados
        (id,planificacion_id,tema_logico_id,version,curso_id,nombre,modificado_por)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,tema_logico_id AS "temaLogicoId",version,nombre,curso_id AS "cursoId"`,
      [this.id(), actual.planificacion_id, actual.tema_logico_id, Number(actual.version) + 1, actual.curso_id, nombre, Number(actorId)]);
      await tx.query(`UPDATE temas_planificados_lineajes_comunes SET clave_nombre=lower(btrim(regexp_replace($4,'[[:space:]]+',' ','g')))
        WHERE planificacion_id=$1 AND curso_id=$2 AND clave_nombre=lower(btrim(regexp_replace($3,'[[:space:]]+',' ','g')))`,
      [actual.planificacion_id,actual.curso_id,actual.nombre,nombre]);
      return { ...nuevo, sedeId: null, cicloId: actual.ciclo_id, semana: actual.semana };
    });
  }

  async cicloTema(id: string): Promise<string | null> {
    const { rows: [row] } = await this.pool.query(`SELECT p.ciclo_id::text AS id FROM temas_planificados t JOIN planificacion_semanal p ON p.id=t.planificacion_id WHERE t.id=$1::uuid AND t.vigente`, [id]);
    return row?.id ?? null;
  }

  async historialTema(id: string) {
    const { rows } = await this.pool.query(`WITH objetivo AS (
        SELECT t.tema_logico_id,l.planificacion_id,l.curso_id,l.clave_nombre FROM temas_planificados t
        LEFT JOIN temas_planificados_lineajes_comunes l ON l.tema_logico_id=t.tema_logico_id WHERE t.id=$1::uuid
      ), linajes AS (
        SELECT l.tema_logico_id FROM temas_planificados_lineajes_comunes l,objetivo o
        WHERE l.planificacion_id=o.planificacion_id AND l.curso_id=o.curso_id AND l.clave_nombre=o.clave_nombre
        UNION SELECT tema_logico_id FROM objetivo
      )
      SELECT t.id,t.tema_logico_id AS "temaLogicoId",t.version,t.curso_id AS "cursoId",t.nombre,t.vigente,
        t.modificado_por AS "modificadoPor",u.nombre AS "responsable",t.creado_en AS "creadoEn"
      FROM temas_planificados t JOIN linajes x ON x.tema_logico_id=t.tema_logico_id JOIN usuarios u ON u.id=t.modificado_por
      ORDER BY t.creado_en DESC,t.id`, [id]);
    return rows;
  }

  async guardarLimite(actorId: string, sedeId: string, cicloId: string, semana: number, limite: Date, inicio: string, fin: string) {
    return this.transaccion(async tx => {
      await this.bloquear(tx, cicloId);
      const { rows: [simulacro] } = await tx.query(`SELECT min(inicio_programado) AS inicio FROM configuraciones_simulacro
        WHERE sede_id=$1 AND inicio_programado >= ($2::date::timestamp AT TIME ZONE 'America/Lima')
          AND inicio_programado < (($3::date + 1)::timestamp AT TIME ZONE 'America/Lima')`, [Number(sedeId), inicio, fin]);
      if (simulacro?.inicio && limite.getTime() >= new Date(simulacro.inicio).getTime()) throw new ErrorBancoPreguntas('validacion', 'La fecha límite debe preceder al inicio del simulacro programado.');
      const { rows: [fila] } = await tx.query(`INSERT INTO limites_entrega_planificacion_sede(sede_id,ciclo_id,semana,fecha_limite,actualizado_por)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(sede_id,ciclo_id,semana) DO UPDATE SET fecha_limite=EXCLUDED.fecha_limite,actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()
        RETURNING sede_id AS "sedeId",ciclo_id AS "cicloId",semana,fecha_limite AS "fechaLimite",actualizado_en AS "actualizadoEn"`,
      [Number(sedeId), cicloId, semana, limite, Number(actorId)]);
      return fila;
    });
  }

  async resolverCurso(nombre: string) {
    const n = "translate(lower(btrim(regexp_replace(nombre,'[[:space:]]+',' ','g'))),'áéíóúüñ','aeiouun')";
    const { rows } = await this.pool.query(`SELECT curso_id AS id,nombre FROM catalogo_oficial_cursos_banco WHERE ${n}=translate(lower(btrim(regexp_replace($1,'[[:space:]]+',' ','g'))),'áéíóúüñ','aeiouun')`, [nombre]);
    return rows[0] ?? null;
  }

  async crearPreview(id: string, actorId: string, cicloId: string, filas: FilaPlanExcel[], semanas: number[], errores: ErrorImportacionPlan[]) {
    return this.transaccion(async tx => {
      for (const f of filas) if (f.estado === 'NUEVO' && f.cursoId) {
        const { rows } = await tx.query(`SELECT 1 FROM temas_planificados t JOIN planificacion_semanal p ON p.id=t.planificacion_id
          WHERE p.ciclo_id=$1::uuid AND p.semana=$2 AND t.curso_id=$3 AND lower(btrim(regexp_replace(t.nombre,'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace($4,'[[:space:]]+',' ','g'))) AND t.vigente LIMIT 1`,
        [cicloId,f.semana,f.cursoId,f.tema]);
        if (rows.length) f.estado='SIN_CAMBIOS';
      }
      const huella=await this.huella(tx,cicloId);
      const { rows:[preview] }=await tx.query(`INSERT INTO previews_planificacion_excel(id,creado_por,sede_id,ciclo_id,datos,huella_version,expira_en)
        VALUES($1,$2,NULL,$3,$4::jsonb,$5,now()+interval '20 minutes') RETURNING id,expira_en AS "expiraEn"`,
      [id,Number(actorId),cicloId,JSON.stringify({filas,semanas,errores}),huella]);
      return {...preview,filas,semanas,errores};
    });
  }

  async confirmarPreview(id: string, actorId: string, cicloId: string) {
    return this.transaccion(async tx=>{
      await this.bloquear(tx,cicloId);
      const {rows:[preview]}=await tx.query('SELECT * FROM previews_planificacion_excel WHERE id=$1::uuid FOR UPDATE',[id]);
      if(!preview||String(preview.creado_por)!==actorId) throw new ErrorBancoPreguntas('no-encontrado','La vista previa no existe.');
      if(String(preview.ciclo_id)!==cicloId) throw new ErrorBancoPreguntas('acceso','La vista previa pertenece a otro ciclo.');
      if(preview.confirmado_en) return {...(preview.resultado??{}),repetida:true};
      if(new Date(preview.expira_en).getTime()<=Date.now()) throw new ErrorBancoPreguntas('conflicto','La vista previa venció; vuelve a cargar el archivo.');
      if(await this.huella(tx,preview.ciclo_id)!==preview.huella_version) throw new ErrorBancoPreguntas('conflicto','La planificación cambió desde la vista previa; vuelve a revisarla.');
      const datos=Array.isArray(preview.datos)?{filas:preview.datos as FilaPlanExcel[],errores:[] as ErrorImportacionPlan[]}:preview.datos as {filas:FilaPlanExcel[];errores?:ErrorImportacionPlan[]};
      const filas=datos.filas;
      if((datos.errores?.length??0)||filas.some(f=>f.estado==='INVALIDO')) throw new ErrorBancoPreguntas('validacion','Corrige todos los errores del archivo antes de confirmar la importación.');
      let creadas=0,sinCambios=0;
      for(const f of filas){
        if(f.estado==='SIN_CAMBIOS'){sinCambios++;continue;}
        if(f.estado!=='NUEVO'||!f.cursoId||!f.semana||!f.tema)continue;
        const {rows:cursos}=await tx.query('SELECT 1 FROM catalogo_oficial_cursos_banco WHERE curso_id=$1',[f.cursoId]);
        if(!cursos.length)throw new ErrorBancoPreguntas('conflicto','El catálogo oficial cambió; vuelve a previsualizar.');
        const {rows:[plan]}=await tx.query(`INSERT INTO planificacion_semanal(id,ciclo_id,semana,actualizado_por) VALUES($1,$2,$3,$4)
          ON CONFLICT(ciclo_id,semana) DO UPDATE SET version=planificacion_semanal.version+1,actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now() RETURNING id`,
        [this.id(),preview.ciclo_id,f.semana,Number(actorId)]);
        const repetido=await tx.query(`SELECT 1 FROM temas_planificados WHERE planificacion_id=$1 AND curso_id=$2 AND vigente
          AND lower(btrim(regexp_replace(nombre,'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace($3,'[[:space:]]+',' ','g')))`,[plan.id,f.cursoId,f.tema]);
        if(repetido.rows.length)throw new ErrorBancoPreguntas('conflicto','El temario cambió desde la vista previa; vuelve a revisarla.');
        const temaLogicoId=this.id();
        await tx.query('INSERT INTO temas_planificados(id,planificacion_id,tema_logico_id,version,curso_id,nombre,modificado_por) VALUES($1,$2,$3,1,$4,$5,$6)',
          [this.id(),plan.id,temaLogicoId,f.cursoId,f.tema,Number(actorId)]);
        await tx.query(`INSERT INTO temas_planificados_lineajes_comunes(tema_logico_id,planificacion_id,curso_id,clave_nombre)
          VALUES($1,$2,$3,lower(btrim(regexp_replace($4,'[[:space:]]+',' ','g'))))`,[temaLogicoId,plan.id,f.cursoId,f.tema]); creadas++;
      }
      const resultado={creadas,sinCambios,invalidas:filas.filter(f=>f.estado==='INVALIDO').length,duplicadas:filas.filter(f=>f.estado==='DUPLICADO').length};
      await tx.query('UPDATE previews_planificacion_excel SET confirmado_en=now(),resultado=$2::jsonb WHERE id=$1',[id,JSON.stringify(resultado)]);
      return {...resultado,repetida:false};
    });
  }

  async listarCursosOficiales(){return (await this.pool.query<{id:string;nombre:string}>('SELECT curso_id AS id,nombre FROM catalogo_oficial_cursos_banco ORDER BY orden')).rows;}
  private async huella(tx:Pick<PoolClient,'query'>,cicloId:string){const {rows:[r]}=await tx.query("SELECT coalesce(string_agg(id::text||':'||version::text,',' ORDER BY semana,id),'') AS huella FROM planificacion_semanal WHERE ciclo_id=$1::uuid",[cicloId]);return r.huella as string;}
  private async bloquear(tx:Pick<PoolClient,'query'>,cicloId:string){await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`planificacion:${cicloId}`]);}
  private async transaccion<T>(accion:(tx:PoolClient)=>Promise<T>):Promise<T>{const tx=await this.pool.connect();try{await tx.query('BEGIN');const r=await accion(tx);await tx.query('COMMIT');return r;}catch(e){await tx.query('ROLLBACK');if((e as {code?:string})?.code==='23505')throw new ErrorBancoPreguntas('conflicto','El tema ya existe en esta semana y curso.');throw e;}finally{tx.release();}}
}

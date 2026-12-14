import type { Pool } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { validarContenidoPregunta, type ContenidoPregunta } from '../dominio/pregunta';
import { sanitizarVisuales } from './sanitizar-imagen';
import { transaccionBanco } from './transaccion-banco';
import type { IncorporarCandidataMaterialEntrada, IncorporarCandidataMaterialRepository, IncorporarCandidataMaterialResultado } from '../aplicacion/incorporar-candidata-material.port';

interface FilaCandidata {
  id: string; materialId: string; pagina: number | null; estado: string; contenido: Record<string, unknown>;
  sedeId: string; cicloId: string; semana: number; cursoId: string; temaId: string; esDemostracion:boolean;
}
interface FilaAuditoria extends FilaCandidata { preguntaId: string; numeroVersion: 1; claveConfirmada: string }

export class PostgresIncorporarCandidataMaterialRepository implements IncorporarCandidataMaterialRepository {
  constructor(private readonly bd: Pick<Pool, 'query' | 'connect'>) {}

  async incorporar(e: IncorporarCandidataMaterialEntrada): Promise<IncorporarCandidataMaterialResultado> {
    return transaccionBanco(this.bd as Pool, async tx => {
      const { rows } = await tx.query<FilaCandidata>(
        `SELECT c.id,c.material_id::text AS "materialId",c.pagina,c.estado,c.contenido,
                m.sede_id::text AS "sedeId",m.ciclo_id::text AS "cicloId",m.semana,
                m.curso_id AS "cursoId",m.tema_id::text AS "temaId",m.es_demostracion AS "esDemostracion"
           FROM candidatas_extraccion_materiales c
           JOIN materiales_academicos_semanales m ON m.id=c.material_id
           JOIN catalogo_oficial_cursos_banco co ON co.curso_id=m.curso_id
           JOIN temas_planificados t ON t.id=m.tema_id AND t.curso_id=m.curso_id AND t.vigente
           JOIN planificacion_semanal p ON p.id=t.planificacion_id AND p.ciclo_id=m.ciclo_id AND p.semana=m.semana
          WHERE c.id=$1 AND c.material_id=$2::uuid AND m.sede_id=$3::integer
            AND m.estado='PUBLICADO' AND NOT m.tardio AND NOT m.archivo_liberado
            AND m.estado_extraccion IN ('PROCESADO','CON_OBSERVACIONES')
          FOR UPDATE OF m,c,t`, [e.candidataId, e.materialId, Number(e.sedeId)]);
      const candidata = rows[0];
      if (!candidata) throw new ErrorBancoPreguntas('no-encontrado', 'La candidata no está disponible dentro de tu sede o su fuente ya no está vigente.');
      if (candidata.estado !== 'COMPLETA' && candidata.estado !== 'SIN_CLAVE') {
        throw new ErrorBancoPreguntas('conflicto', 'Solo se pueden incorporar candidatas completas y no ambiguas.');
      }

      const { rows: previas } = await tx.query<FilaAuditoria>(
        `SELECT a.candidata_id AS id,a.material_id::text AS "materialId",a.pagina,
                c.estado,c.contenido,a.sede_id::text AS "sedeId",a.ciclo_id::text AS "cicloId",
                a.semana,a.curso_id AS "cursoId",a.tema_id::text AS "temaId",
                a.pregunta_id AS "preguntaId",a.numero_version AS "numeroVersion",
                a.clave_confirmada AS "claveConfirmada"
           FROM incorporaciones_candidatas_materiales a
           JOIN candidatas_extraccion_materiales c ON c.id=a.candidata_id AND c.material_id=a.material_id
          WHERE a.candidata_id=$1 AND a.material_id=$2::uuid AND a.sede_id=$3::integer`,
        [e.candidataId, e.materialId, Number(e.sedeId)]);
      if (previas[0]) {
        if (previas[0].claveConfirmada !== e.claveConfirmada) {
          throw new ErrorBancoPreguntas('conflicto', 'La candidata ya se incorporó con otra clave confirmada.');
        }
        return {
          candidataId: e.candidataId, materialId: e.materialId, preguntaId: previas[0].preguntaId,
          numeroVersion: 1, pagina: previas[0].pagina,
          contenido: this.contenido(previas[0].contenido, e.claveConfirmada, previas[0].temaId), duplicada: true,
        };
      }

      const contenido = this.contenido(candidata.contenido, e.claveConfirmada, candidata.temaId);
      await tx.query(
        `INSERT INTO preguntas_banco(id,curso_id,contenido,habilitada,sede_id,version_actual,es_demostracion)
         VALUES($1,$2,$3::jsonb,true,$4::integer,1,$5)`,
        [e.preguntaId, candidata.cursoId, JSON.stringify(contenido), Number(candidata.sedeId),candidata.esDemostracion]);
      await tx.query(
        `INSERT INTO versiones_pregunta_banco
           (pregunta_id,numero_version,sede_id,contenido,estado,validada_por,validada_en,autor_admin_id,es_demostracion)
         VALUES($1,1,$2::integer,$3::jsonb,'VALIDADA',$4::text,clock_timestamp(),$4::text,$5)`,
        [e.preguntaId, Number(candidata.sedeId), JSON.stringify(contenido), e.administradorId,candidata.esDemostracion]);
      // La relación existente valida en PostgreSQL sede/curso/tema y estado publicado.
      await tx.query(
        `INSERT INTO fuentes_versiones_pregunta_material(material_id,pregunta_id,numero_version,sede_id,vinculada_por,es_demostracion)
         VALUES($1::uuid,$2,1,$3::integer,$4::integer,$5)`,
        [e.materialId, e.preguntaId, Number(candidata.sedeId), Number(e.administradorId),candidata.esDemostracion]);
      await tx.query(
        `INSERT INTO incorporaciones_candidatas_materiales
           (candidata_id,material_id,pregunta_id,numero_version,sede_id,ciclo_id,semana,curso_id,tema_id,pagina,clave_confirmada,promovida_por)
         VALUES($1,$2::uuid,$3,1,$4::integer,$5::uuid,$6::smallint,$7,$8::uuid,$9,$10::char(1),$11::integer)`,
        [e.candidataId,e.materialId,e.preguntaId,Number(candidata.sedeId),candidata.cicloId,candidata.semana,
          candidata.cursoId,candidata.temaId,candidata.pagina,e.claveConfirmada,Number(e.administradorId)]);
      return { candidataId:e.candidataId,materialId:e.materialId,preguntaId:e.preguntaId,numeroVersion:1,
        pagina:candidata.pagina,contenido,duplicada:false };
    });
  }

  private contenido(raw: Record<string, unknown>, clave: string, temaId: string): ContenidoPregunta {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ErrorBancoPreguntas('validacion', 'El contenido de la candidata no es válido.');
    }
    const { enunciado, alternativas, visuales } = raw;
    if (visuales && typeof visuales === 'object' && !Array.isArray(visuales)) {
      const secciones = visuales as Record<string, unknown>;
      const listas = [secciones.enunciado, ...Object.values((secciones.alternativas as Record<string, unknown>) ?? {})];
      if (listas.some(lista => Array.isArray(lista) && lista.some(item => !item || typeof item !== 'object' ||
        !['formula','diagrama-textual','tabla','imagen','diagrama'].includes(String((item as {tipo?:unknown}).tipo))))) {
        throw new ErrorBancoPreguntas('conflicto', 'La candidata tiene referencias visuales sin resolver; no se puede incorporar conservando su contenido.');
      }
    }
    let contenido: ContenidoPregunta;
    try {
      contenido = validarContenidoPregunta({
        enunciado: enunciado as string,
        alternativas: alternativas as ContenidoPregunta['alternativas'],
        correcta: clave as ContenidoPregunta['correcta'],
        temaId,
        visuales: visuales as ContenidoPregunta['visuales'],
      });
    } catch (error) {
      if (error instanceof ErrorBancoPreguntas) throw error;
      throw new ErrorBancoPreguntas('validacion', 'El contenido visual de la candidata no es válido.');
    }
    // Elementos sin estructura soportada (p. ej. referencia visual ambigua) fallan
    // validación antes de esta copia; los visuales válidos se preservan/sanitizan.
    try {
      return { ...contenido, ...(contenido.visuales && { visuales: sanitizarVisuales(contenido.visuales) }) };
    } catch {
      throw new ErrorBancoPreguntas('validacion', 'No se pudieron validar los recursos visuales de la candidata.');
    }
  }
}

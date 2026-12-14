import type { Pool } from 'pg';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import { ErrorBancoPreguntas } from '../dominio/errores';
import type { CargaTextoSimulacroPort, PreguntaTextoSimulacro } from '../aplicacion/carga-texto-simulacro.port';
import { transaccionBanco } from './transaccion-banco';

function canonico(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonico).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${JSON.stringify(k)}:${canonico(v)}`).join(',')}}`;
  return JSON.stringify(value);
}

export class PostgresCargaTextoSimulacroRepository implements CargaTextoSimulacroPort {
  constructor(private readonly bd: Pick<Pool, 'query' | 'connect'>, private readonly generarId: () => string) {}

  cargar(input: { simulacroId: string; sedeId: string; actorId: string; preguntas: PreguntaTextoSimulacro[] }) {
    return transaccionBanco(this.bd as Pool, async tx => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`carga-texto-simulacro:${input.simulacroId}`]);
      const { rows } = await tx.query<any>(`SELECT c.id,c.nombre,c.sede_id::text AS "sedeId",c.duracion_minutos AS "duracionMinutos",c.preguntas,
          EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=c.id) AS publicado,
          EXISTS(SELECT 1 FROM examenes_rendicion e WHERE e.simulacro_id=c.id) AS "tieneIntentos",
          (SELECT count(*) FROM seleccion_preguntas_simulacro s WHERE s.simulacro_id=c.id) AS academicas,
          (SELECT count(*) FROM seleccion_preguntas_actualidad_simulacro a WHERE a.simulacro_id=c.id) AS actualidad
        FROM configuraciones_simulacro c WHERE c.id=$1 AND c.eliminado_en IS NULL FOR UPDATE`, [input.simulacroId]);
      const sim = rows[0];
      if (!sim) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
      if (sim.sedeId !== input.sedeId) throw new ErrorBancoPreguntas('acceso', 'El simulacro no pertenece a la sede autenticada.');
      if (sim.publicado || sim.tieneIntentos) throw new ErrorBancoPreguntas('conflicto', 'Solo se puede cargar contenido en un borrador sin snapshot ni intentos.');

      const seleccionadas = Number(sim.academicas) + Number(sim.actualidad);
      if (seleccionadas === 100 && Array.isArray(sim.preguntas) && sim.preguntas.length === 100) {
        const previas = await this.leerSeleccion(tx, input.simulacroId, input.sedeId, sim.preguntas as string[]);
        const coincide = input.preguntas.every((p, i) => {
          const actual = previas[i];
          return actual?.categoriaId === p.categoriaId && canonico(actual.contenido) === canonico(p.contenido);
        });
        if (coincide) return { total: 100 as const, duracionMinutos: Number(sim.duracionMinutos), preguntaIds: sim.preguntas as string[], duplicada: true };
        throw new ErrorBancoPreguntas('conflicto', 'El simulacro ya contiene preguntas distintas; se conservó la selección existente.');
      }
      if (seleccionadas || !Array.isArray(sim.preguntas) || sim.preguntas.length) {
        throw new ErrorBancoPreguntas('conflicto', 'La carga agrupada requiere un borrador vacío para no reemplazar preguntas existentes.');
      }

      const cuotas = await tx.query<{ cursoId: string; cantidad: number }>(
        'SELECT curso_id AS "cursoId",cantidad FROM cantidades_curso_simulacro WHERE simulacro_id=$1', [input.simulacroId]);
      const esperadas = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(c => c.codigo !== 'actualidad');
      if (cuotas.rows.length !== esperadas.length || esperadas.some(c => Number(cuotas.rows.find(q => q.cursoId === c.codigo)?.cantidad) !== c.cantidad)) {
        throw new ErrorBancoPreguntas('conflicto', 'Las cuotas académicas del borrador no coinciden con RF50.');
      }

      const preguntaIds: string[] = [];
      for (const p of input.preguntas) {
        const id = this.generarId(); preguntaIds.push(id);
        const contenido = JSON.stringify(p.contenido);
        if (p.categoriaId === 'actualidad') {
          const fuente = p.actualidad!;
          await tx.query(`INSERT INTO preguntas_actualidad_banco
            (id,sede_id,contenido,fuente_url,publicada_en,consultada_en,sustento,estado,autor_admin_id,validada_por,validada_en)
            VALUES($1,$2::integer,$3::jsonb,$4,$5,clock_timestamp(),$6,'VALIDADA',$7,$7,clock_timestamp())`,
          [id, Number(input.sedeId), contenido, fuente.fuenteUrl, fuente.publicadaEn, fuente.sustento, input.actorId]);
          await tx.query(`INSERT INTO seleccion_preguntas_actualidad_simulacro(simulacro_id,sede_id,pregunta_id,orden)
            VALUES($1,$2::integer,$3,$4)`, [input.simulacroId, Number(input.sedeId), id, p.orden - 95]);
        } else {
          await tx.query(`INSERT INTO preguntas_banco(id,curso_id,contenido,habilitada,sede_id,version_actual)
            VALUES($1,$2,$3::jsonb,true,$4::integer,1)`, [id, p.categoriaId, contenido, Number(input.sedeId)]);
          await tx.query(`INSERT INTO versiones_pregunta_banco
            (pregunta_id,numero_version,sede_id,contenido,estado,autor_admin_id,validada_por,validada_en)
            VALUES($1,1,$2::integer,$3::jsonb,'VALIDADA',$4,$4,clock_timestamp())`,
          [id, Number(input.sedeId), contenido, input.actorId]);
          const categoria = DISTRIBUCION_SIMULACRO_INTEGRAL.find(c => c.codigo === p.categoriaId)!;
          await tx.query(`INSERT INTO seleccion_preguntas_simulacro(simulacro_id,sede_id,curso_id,pregunta_id,numero_version,orden)
            VALUES($1,$2::integer,$3,$4,1,$5)`, [input.simulacroId, Number(input.sedeId), p.categoriaId, id, p.orden - categoria.desde + 1]);
        }
      }
      await tx.query('UPDATE configuraciones_simulacro SET preguntas=$2::jsonb,duracion_minutos=1440 WHERE id=$1',
        [input.simulacroId, JSON.stringify(preguntaIds)]);
      return { total: 100 as const, duracionMinutos: 1440, preguntaIds, duplicada: false };
    });
  }

  private async leerSeleccion(tx: Pick<Pool, 'query'>, simulacroId: string, sedeId: string, ids: string[]) {
    const { rows } = await tx.query<any>(`SELECT q.id,q."categoriaId",q.orden,q.contenido FROM (
        SELECT p.id,s.curso_id AS "categoriaId",(SELECT v.d FROM (VALUES
          ('razonamiento-verbal',1),('lenguaje',7),('literatura',13),('razonamiento-matematico',19),('aritmetica',25),
          ('algebra',31),('geometria',35),('trigonometria',39),('fisica',43),('quimica',49),('biologia',55),
          ('anatomia',61),('historia-universal',67),('historia-del-peru',73),('geografia',79),('economia',85),('civica',91)) v(c,d)
          WHERE v.c=s.curso_id) + s.orden - 1 AS orden,p.contenido
        FROM seleccion_preguntas_simulacro s JOIN preguntas_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id
        WHERE s.simulacro_id=$1 AND s.sede_id=$2::integer
        UNION ALL
        SELECT p.id,'actualidad',95+s.orden,p.contenido FROM seleccion_preguntas_actualidad_simulacro s
        JOIN preguntas_actualidad_banco p ON p.id=s.pregunta_id AND p.sede_id=s.sede_id
        WHERE s.simulacro_id=$1 AND s.sede_id=$2::integer) q ORDER BY q.orden`, [simulacroId, sedeId]);
    if (rows.length !== ids.length || rows.some((row: any, i: number) => row.id !== ids[i])) return [];
    return rows;
  }
}

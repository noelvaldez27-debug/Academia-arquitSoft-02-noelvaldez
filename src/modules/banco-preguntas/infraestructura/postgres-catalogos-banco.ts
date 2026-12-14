import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { CacheConsultas } from '../../../compartido/aplicacion/cache-consultas.port';
import { consultarCatalogo } from '../../../compartido/infraestructura/cache-catalogo';
import type { OpcionesPagina, ResumenSeparata } from '../aplicacion/consultar-catalogos-banco';
import type { ConfiguracionSimulacro, Curso } from '../dominio/pregunta';

export function crearCatalogosBanco(bd: Pick<Pool, 'query'>, cache?: CacheConsultas) {
  const parametros = ({ pagina, limite, q }: OpcionesPagina) => [q, limite + 1, (pagina - 1) * limite];
  return {
    async cursoOficial(id: string) {
      const { rows } = await bd.query<Curso>(
        `SELECT c.id, oficial.nombre FROM catalogo_oficial_cursos_banco oficial
          JOIN cursos_banco c ON c.id = oficial.curso_id WHERE oficial.curso_id = $1`, [id],
      );
      return rows[0] ?? null;
    },
    async existeCursoOficial(id: string) {
      const { rows } = await bd.query<{ existe: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM catalogo_oficial_cursos_banco WHERE curso_id = $1) AS existe', [id],
      );
      return rows[0]?.existe === true;
    },
    async separatas(docenteId: string | null, cursoId: string, estado: string, opciones: OpcionesPagina) {
      const [, limite, desplazamiento] = parametros(opciones);
      return (await bd.query<ResumenSeparata>(
        `SELECT id, curso_id AS "cursoId", estado, mime FROM separatas
        WHERE ($1::text IS NULL OR docente_id = $1)
          AND ($2 = '' OR curso_id = $2) AND ($3 = '' OR estado = $3)
        ORDER BY id LIMIT $4 OFFSET $5`, [docenteId, cursoId, estado, limite, desplazamiento],
      )).rows;
    },
    cursos(opciones: OpcionesPagina) {
      const args = parametros(opciones);
      return consultarCatalogo(bd, cache, {
        catalogo: 'cursos',
        filtro: 'listado:' + createHash('sha256').update(JSON.stringify(args)).digest('hex'),
        ttl: 300,
        validarFila: fila => typeof fila.id === 'string',
      }, async () => (await bd.query<Curso>(
        `SELECT c.id, oficial.nombre FROM catalogo_oficial_cursos_banco oficial
        JOIN cursos_banco c ON c.id = oficial.curso_id
        WHERE $1 = '' OR strpos(lower(oficial.nombre), lower($1)) > 0
        ORDER BY oficial.orden, c.id LIMIT $2 OFFSET $3`, args,
      )).rows);
    },
    async simulacros(opciones: OpcionesPagina) {
      return (await bd.query<ConfiguracionSimulacro>(
        `SELECT id, nombre, duracion_minutos AS "duracionMinutos", preguntas, sede_id::text AS "sedeId",
                inicio_programado AS "inicioProgramado", fin_programado AS "finProgramado"
          FROM configuraciones_simulacro WHERE eliminado_en IS NULL AND ($1 = '' OR strpos(id, $1) > 0)
        ORDER BY id LIMIT $2 OFFSET $3`, parametros(opciones),
      )).rows;
    },
    async simulacrosDocente(cursoId: string, opciones: OpcionesPagina) {
      const [, limite, desplazamiento] = parametros(opciones);
      return (await bd.query<{ id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number }>(
        `SELECT c.id, c.nombre, c.duracion_minutos AS "duracionMinutos", count(p.id)::integer AS "cantidadPreguntas"
         FROM configuraciones_simulacro c
         CROSS JOIN LATERAL jsonb_array_elements_text(c.preguntas) seleccion(pregunta_id)
         JOIN preguntas_banco p ON p.id = seleccion.pregunta_id AND p.curso_id = $1
           WHERE c.eliminado_en IS NULL AND ($2 = '' OR strpos(lower(c.nombre), lower($2)) > 0)
         GROUP BY c.id
         ORDER BY c.nombre, c.id LIMIT $3 OFFSET $4`, [cursoId, opciones.q, limite, desplazamiento],
      )).rows;
    },
    async simulacrosOpciones(opciones: OpcionesPagina, sedeId?: string) {
      const args = parametros(opciones);
      return (await bd.query<{ id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number; sedeId: string;
          inicioProgramado: Date | null; finProgramado: Date | null; cicloId: string | null; semana: number | null;
          puedeEditar: boolean; puedeEliminar: boolean }>(
        `SELECT id, nombre, sede_id::text AS "sedeId", duracion_minutos AS "duracionMinutos",
                inicio_programado AS "inicioProgramado", fin_programado AS "finProgramado",
                  ciclo_id::text AS "cicloId", semana, jsonb_array_length(preguntas)::integer AS "cantidadPreguntas",
                  (NOT EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=configuraciones_simulacro.id)
                   AND NOT EXISTS(SELECT 1 FROM examenes_rendicion e WHERE e.simulacro_id=configuraciones_simulacro.id)
                   AND NOT EXISTS(SELECT 1 FROM resultados_examen r WHERE r.simulacro_id=configuraciones_simulacro.id)
                   AND NOT EXISTS(SELECT 1 FROM solicitudes_seleccion_simulacro s WHERE s.simulacro_id=configuraciones_simulacro.id AND s.estado IN ('PENDIENTE','PROCESANDO'))
                   AND NOT EXISTS(SELECT 1 FROM importaciones_examen_integral_pdf i WHERE i.simulacro_id=configuraciones_simulacro.id AND i.estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_REVISION'))
                   AND (inicio_programado IS NULL OR inicio_programado>statement_timestamp())) AS "puedeEditar",
                  (NOT EXISTS(SELECT 1 FROM versiones_simulacro v WHERE v.id=configuraciones_simulacro.id)
                   AND NOT EXISTS(SELECT 1 FROM examenes_rendicion e WHERE e.simulacro_id=configuraciones_simulacro.id)
                   AND NOT EXISTS(SELECT 1 FROM resultados_examen r WHERE r.simulacro_id=configuraciones_simulacro.id)
                   AND NOT EXISTS(SELECT 1 FROM solicitudes_seleccion_simulacro s WHERE s.simulacro_id=configuraciones_simulacro.id AND s.estado IN ('PENDIENTE','PROCESANDO'))
                   AND NOT EXISTS(SELECT 1 FROM importaciones_examen_integral_pdf i WHERE i.simulacro_id=configuraciones_simulacro.id AND i.estado IN ('RECIBIDA','EN_PROCESO','PENDIENTE_REVISION'))
                   AND (inicio_programado IS NULL OR inicio_programado>statement_timestamp())) AS "puedeEliminar"
           FROM configuraciones_simulacro
            WHERE eliminado_en IS NULL AND ($1 = '' OR strpos(lower(nombre), lower($1)) > 0) AND sede_id IS NOT NULL
            AND ($4::integer IS NULL OR sede_id = $4)
          ORDER BY nombre, id LIMIT $2 OFFSET $3`, [...args, sedeId ? Number(sedeId) : null])).rows;
    },
    async nombresSimulacros(ids: string[]) {
      if (!ids.length) return [];
      return (await bd.query<{ id: string; nombre: string }>(
        'SELECT id, nombre FROM configuraciones_simulacro WHERE eliminado_en IS NULL AND id = ANY($1::text[])', [ids],
      )).rows;
    },
    async programacionesSimulacro(ids: string[]) {
      if (!ids.length) return [];
      return (await bd.query<{ id: string; sedeId: string; inicioProgramado: Date; finProgramado: Date }>(
        `SELECT id, sede_id::text AS "sedeId", inicio_programado AS "inicioProgramado",
                fin_programado AS "finProgramado"
           FROM configuraciones_simulacro WHERE id = ANY($1::text[])
             AND eliminado_en IS NULL AND sede_id IS NOT NULL AND inicio_programado IS NOT NULL AND fin_programado IS NOT NULL`, [ids],
      )).rows;
    },
    async temasDocente(cursoId: string) {
      return (await bd.query<{ id: string; nombre: string }>(
        `SELECT id, nombre FROM temas_banco WHERE curso_id = $1 AND activo ORDER BY nombre, id`, [cursoId],
      )).rows;
    },
    async preguntasDocente(cursoId: string) {
      return (await bd.query<{ id: string; enunciado: string; temaId: string | null }>(
        `SELECT id, contenido->>'enunciado' AS enunciado, contenido->>'temaId' AS "temaId"
           FROM preguntas_banco WHERE curso_id = $1 ORDER BY id`, [cursoId],
      )).rows;
    },
  };
}

import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { CacheConsultas } from '../../../compartido/aplicacion/cache-consultas.port';
import { consultarCatalogo } from '../../../compartido/infraestructura/cache-catalogo';
import type { OpcionesPagina, ResumenSeparata } from '../aplicacion/consultar-catalogos-banco';
import type { ConfiguracionSimulacro, Curso } from '../dominio/pregunta';

export function crearCatalogosBanco(bd: Pick<Pool, 'query'>, cache?: CacheConsultas) {
  const parametros = ({ pagina, limite, q }: OpcionesPagina) => [q, limite + 1, (pagina - 1) * limite];
  return {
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
        `SELECT id, duracion_minutos AS "duracionMinutos", preguntas
        FROM configuraciones_simulacro WHERE $1 = '' OR strpos(id, $1) > 0
        ORDER BY id LIMIT $2 OFFSET $3`, parametros(opciones),
      )).rows;
    },
    async docentes(curso: string, opciones: OpcionesPagina) {
      return (await bd.query<{ id: string }>(
        `SELECT docente_id::text AS id FROM asignaciones_docentes_banco WHERE curso_id = $1
        ORDER BY docente_id LIMIT $2 OFFSET $3`, [curso, opciones.limite + 1, (opciones.pagina - 1) * opciones.limite],
      )).rows;
    },
  };
}

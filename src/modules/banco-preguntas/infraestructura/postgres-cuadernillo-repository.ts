import { Pool, PoolClient } from 'pg';
import { Cuadernillo, CursoCuadernillo, PreguntaCuadernillo, RepositorioCuadernillo } from '../dominio/cuadernillo';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import { transaccionBanco } from './transaccion-banco';

interface Configuracion {
  id: string;
  nombre: string;
  sedeId: string;
  publicado: boolean;
  snapshot: { id: string; cursoId: string; categoriaId?: string; enunciado: string; alternativas: PreguntaCuadernillo['alternativas'];
    visuales?: PreguntaCuadernillo['visuales']; tema?: { nombre: string } | null }[] | null;
}

interface PreguntaFila {
  cursoId: string;
  cursoNombre: string;
  enunciado: string;
  alternativas: PreguntaCuadernillo['alternativas'];
  tema: string | null;
  visuales?: PreguntaCuadernillo['visuales'];
}

export class PostgresCuadernilloRepository implements RepositorioCuadernillo {
  constructor(private readonly bd: Pool) {}

  consultar(simulacroId: string, sedeId?: string) {
    return transaccionBanco(this.bd, async tx => {
      const { rows: configuraciones } = await tx.query<Configuracion>(
        `SELECT c.id, c.nombre, c.sede_id::text AS "sedeId", v.id IS NOT NULL AS publicado,
                v.preguntas AS snapshot
           FROM configuraciones_simulacro c
           LEFT JOIN versiones_simulacro v ON v.id = c.id
          WHERE c.id = $1 AND c.sede_id IS NOT NULL
            AND ($2::integer IS NULL OR c.sede_id = $2::integer)
          FOR SHARE OF c`, [simulacroId, sedeId === undefined ? null : sedeId],
      );
      const configuracion = configuraciones[0];
      if (!configuracion) return null;
      const filas = configuracion.publicado
        ? await this.preguntasSnapshot(tx, configuracion)
        : await this.preguntasSeleccionadas(tx, configuracion);
      return {
        simulacroId: configuracion.id,
        nombre: configuracion.nombre,
        sedeId: configuracion.sedeId,
        publicado: configuracion.publicado,
        cursos: agrupar(filas),
      } satisfies Cuadernillo;
    });
  }

  private async preguntasSeleccionadas(tx: PoolClient, configuracion: Configuracion): Promise<PreguntaFila[]> {
    const { rows } = await tx.query<PreguntaFila>(
      `SELECT s.curso_id AS "cursoId", oficial.nombre AS "cursoNombre",
              v.contenido->>'enunciado' AS enunciado,
              v.contenido->'alternativas' AS alternativas, t.nombre AS tema,
              v.contenido->'visuales' AS visuales
         FROM seleccion_preguntas_simulacro s
         JOIN preguntas_banco p ON p.id = s.pregunta_id AND p.sede_id = s.sede_id AND p.curso_id = s.curso_id
         JOIN versiones_pregunta_banco v ON v.pregunta_id = s.pregunta_id
              AND v.numero_version = s.numero_version AND v.sede_id = s.sede_id AND v.estado = 'VALIDADA'
         JOIN catalogo_oficial_cursos_banco oficial ON oficial.curso_id = s.curso_id
         LEFT JOIN temas_banco t ON t.id = v.contenido->>'temaId' AND t.curso_id = s.curso_id
        WHERE s.simulacro_id = $1 AND s.sede_id = $2
        ORDER BY array_position($3::text[], s.curso_id), s.orden`,
      [configuracion.id, Number(configuracion.sedeId), DISTRIBUCION_SIMULACRO_INTEGRAL
        .filter(item => item.codigo !== 'actualidad').map(item => item.codigo)],
    );
    const { rows: actualidad } = await tx.query<PreguntaFila>(
      `SELECT 'actualidad' AS "cursoId", 'Actualidad' AS "cursoNombre",
              p.contenido->>'enunciado' AS enunciado, p.contenido->'alternativas' AS alternativas,
              NULL::text AS tema, p.contenido->'visuales' AS visuales
         FROM seleccion_preguntas_actualidad_simulacro s
         JOIN preguntas_actualidad_banco p ON p.id = s.pregunta_id AND p.sede_id = s.sede_id
        WHERE s.simulacro_id = $1 AND s.sede_id = $2 AND p.estado = 'VALIDADA'
        ORDER BY s.orden`, [configuracion.id, Number(configuracion.sedeId)],
    );
    return [...rows, ...actualidad];
  }

  private async preguntasSnapshot(tx: PoolClient, configuracion: Configuracion): Promise<PreguntaFila[]> {
    const preguntas = configuracion.snapshot ?? [];
    const cursos = [...new Set(preguntas.map(pregunta => pregunta.cursoId).filter(id => id !== 'actualidad'))];
    if (!cursos.length) return [];
    const { rows: catalogo } = await tx.query<{ id: string; nombre: string; orden: number }>(
      `SELECT curso_id AS id, nombre, orden FROM catalogo_oficial_cursos_banco
        WHERE curso_id = ANY($1::text[]) ORDER BY orden, curso_id`, [cursos],
    );
    const nombres = new Map(catalogo.map(curso => [curso.id, curso.nombre]));
    return preguntas.flatMap(pregunta => {
      const cursoNombre = pregunta.categoriaId === 'actualidad' || pregunta.cursoId === 'actualidad'
        ? 'Actualidad' : nombres.get(pregunta.cursoId);
      return cursoNombre ? [{ cursoId: pregunta.cursoId, cursoNombre, enunciado: pregunta.enunciado,
        alternativas: pregunta.alternativas, tema: pregunta.tema?.nombre ?? null, visuales: pregunta.visuales }] : [];
    });
  }
}

function agrupar(filas: PreguntaFila[]): CursoCuadernillo[] {
  const cursos = new Map<string, CursoCuadernillo>();
  for (const fila of filas) {
    let curso = cursos.get(fila.cursoId);
    if (!curso) {
      curso = { id: fila.cursoId, nombre: fila.cursoNombre, preguntas: [] };
      cursos.set(fila.cursoId, curso);
    }
    curso.preguntas.push({
      enunciado: fila.enunciado,
      alternativas: fila.alternativas,
      tema: fila.tema,
      ...(fila.visuales && { visuales: fila.visuales }),
    });
  }
  return [...cursos.values()];
}

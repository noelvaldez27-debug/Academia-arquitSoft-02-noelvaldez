import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { ClaveAlternativa } from '../dominio/pregunta';
import { SimulacroParaRendicion } from '../aplicacion/gestionar-simulacros.use-case';

import type { CacheConsultas } from '../../../compartido/aplicacion/cache-consultas.port';
import { consultarCatalogo } from '../../../compartido/infraestructura/cache-catalogo';

type PreguntaCongelada = SimulacroParaRendicion['preguntas'][number] & {
  correcta: ClaveAlternativa;
  tema?: { id: string; nombre: string } | null;
};
type Version = Omit<SimulacroParaRendicion, 'preguntas'> & { preguntas: PreguntaCongelada[] };

export function crearConsultaNombresCursos(bd: Pick<Pool, 'query'>, cache?: CacheConsultas) {
  return async (ids: string[]): Promise<{ id: string; nombre: string }[]> => {
    if (!ids.length) return [];
    const solicitados = new Set(ids);
    const filtro = createHash('sha256').update(JSON.stringify([...solicitados].sort())).digest('hex');
    return consultarCatalogo(bd, cache, {
      catalogo: 'cursos', filtro, ttl: 300,
      validarFila: fila => typeof fila.id === 'string' && solicitados.has(fila.id),
    }, async () => (await bd.query<{ id: string; nombre: string }>(
      'SELECT id, nombre FROM cursos_banco WHERE id = ANY($1::text[])', [ids],
    )).rows);
  };
}

export function crearConsultaPreguntasHistoricas(bd: Pick<Pool, 'query'>) {
  return async (ids: string[]) => {
    if (!ids.length) return [];
    const { rows } = await bd.query<Version>(
      'SELECT id, preguntas FROM versiones_simulacro WHERE id = ANY($1::text[])',
      [ids],
    );
    return rows.flatMap(({ id: simulacroId, preguntas }) =>
      preguntas.map(({ id: preguntaId, cursoId, enunciado, alternativas, correcta, tema }) => {
        const contenido = [enunciado, alternativas.A, alternativas.B, alternativas.C, alternativas.D,
          alternativas.E, correcta];
        return {
          simulacroId, preguntaId, cursoId, enunciado, tema: tema ?? null,
          // Incluye la clave para distinguir versiones. Solo se usa para agrupación interna.
          huellaInterna: createHash('sha256').update(JSON.stringify(contenido)).digest('hex'),
        };
      }));
  };
}

export function crearConsultaClavesCongeladas(bd: Pick<Pool, 'query'>) {
  const versiones = new PostgresVersionSimulacro(bd);
  return { clave: (id: string) => versiones.claveCongelada(id) };
}

export class PostgresVersionSimulacro {
  constructor(private readonly bd: Pick<Pool, 'query'>) {}

  private async buscar(id: string): Promise<Version | undefined> {
    const { rows } = await this.bd.query<Version>(
      `SELECT id, nombre, duracion_minutos AS "duracionMinutos", sede_id::text AS "sedeId",
              inicio_programado AS "inicioProgramado", fin_programado AS "finProgramado", preguntas
         FROM versiones_simulacro WHERE id = $1`, [id],
    );
    return rows[0];
  }

  async congelar(id: string): Promise<SimulacroParaRendicion> {
    // Rendición proporciona una transacción compartida; esta fila serializa la congelación con los cambios de selección.
    await this.bd.query('SELECT id FROM configuraciones_simulacro WHERE id = $1 FOR UPDATE', [id]);
    let version = await this.buscar(id);
    if (!version) {
      const { rows } = await this.bd.query<Version>(
        `INSERT INTO versiones_simulacro (id, nombre, duracion_minutos, sede_id, inicio_programado, fin_programado, preguntas)
         SELECT c.id, c.nombre, c.duracion_minutos, c.sede_id, c.inicio_programado, c.fin_programado,
           jsonb_agg(jsonb_build_object('id', v.pregunta_id, 'cursoId', s.curso_id,
             'enunciado', v.contenido->'enunciado', 'alternativas', v.contenido->'alternativas',
             'visuales', v.contenido->'visuales', 'correcta', v.contenido->'correcta',
             'tema', CASE WHEN t.id IS NOT NULL THEN jsonb_build_object('id', t.id, 'nombre', t.nombre) END
           ) ORDER BY q.orden)
         FROM configuraciones_simulacro c
         CROSS JOIN LATERAL jsonb_array_elements_text(c.preguntas) WITH ORDINALITY q(id, orden)
         JOIN seleccion_preguntas_simulacro s ON s.simulacro_id = c.id AND s.pregunta_id = q.id AND s.sede_id = c.sede_id
         JOIN preguntas_banco p ON p.id = s.pregunta_id AND p.sede_id = s.sede_id AND p.curso_id = s.curso_id AND p.habilitada
         JOIN versiones_pregunta_banco v ON v.pregunta_id = s.pregunta_id AND v.numero_version = s.numero_version
              AND v.sede_id = s.sede_id AND v.estado = 'VALIDADA'
         LEFT JOIN temas_banco t ON t.id = v.contenido->>'temaId' AND t.curso_id = s.curso_id
         WHERE c.id = $1 AND c.sede_id IS NOT NULL GROUP BY c.id
         HAVING count(*) = jsonb_array_length(c.preguntas)
         ON CONFLICT (id) DO NOTHING
         RETURNING id, nombre, duracion_minutos AS "duracionMinutos", sede_id::text AS "sedeId",
           inicio_programado AS "inicioProgramado", fin_programado AS "finProgramado", preguntas`, [id],
      );
      version = rows[0] ?? await this.buscar(id);
    }
    if (!version) {
      const { rowCount } = await this.bd.query('SELECT 1 FROM configuraciones_simulacro WHERE id = $1', [id]);
      if (!rowCount) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
      throw new ErrorBancoPreguntas('conflicto', 'El simulacro contiene preguntas no disponibles.');
    }
    return {
      id: version.id, nombre: version.nombre, duracionMinutos: version.duracionMinutos,
      sedeId: version.sedeId, inicioProgramado: version.inicioProgramado, finProgramado: version.finProgramado,
      preguntas: version.preguntas.map(({ id, cursoId, enunciado, alternativas, visuales }) => ({
        id, cursoId, enunciado, alternativas, ...(visuales && { visuales }),
      })),
    };
  }

  async clave(id: string) {
    const version = await this.buscar(id);
    return version?.preguntas.map(({ id: preguntaId, correcta }) => ({ preguntaId, correcta }));
  }

  async claveCongelada(id: string) {
    const version = await this.buscar(id);
    return version?.preguntas.map(({ id: preguntaId, cursoId, correcta }) => ({ preguntaId, cursoId, correcta })) ?? null;
  }
}

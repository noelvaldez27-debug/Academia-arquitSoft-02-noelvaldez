import { acumular, ConteosCurso, IntentoCerrado, porcentaje, ResultadoAcademico, totalEvaluado } from '../dominio/estadisticas';
import { paginar } from './paginar';

export class ConsultarHistorialUseCase {
  constructor(
    private readonly resultados: (postulanteId: string, cursor?: string) => Promise<ResultadoAcademico[]>,
    private readonly intentos: (ids: string[], postulanteId: string) => Promise<IntentoCerrado[]>,
    private readonly nombresSimulacros: (ids: string[]) => Promise<{ id: string; nombre: string }[]> = async () => [],
  ) {}

  async ejecutar(postulanteId: string, opciones?: { simulacroId?: string; incluirDemostracion?: boolean }) {
    const historial: {
      simulacroId: string; simulacroNombre?: string; fecha: string; puntaje: number; correctas: number; incorrectas: number; omitidas: number;
      esDemostracion?: boolean;
    }[] = [];
    const cursos = new Map<string, ConteosCurso>();
    const resultados = [];
    for await (const lote of paginar(cursor => this.resultados(postulanteId, cursor), resultado => resultado.examenId)) {
      const intentos = new Map((await this.intentos(lote.map(fila => fila.examenId), postulanteId))
        .map(intento => [intento.id, intento]));
      for (const fila of lote) {
        if (opciones?.simulacroId && fila.simulacroId !== opciones.simulacroId) continue;
        const intento = intentos.get(fila.examenId);
        if (!intento || fila.postulanteId !== postulanteId || intento.postulanteId !== postulanteId ||
            intento.simulacroId !== fila.simulacroId) continue;
        const { simulacroId, puntajeCentesimos, correctas, incorrectas, omitidas } = fila;
        historial.push({
          simulacroId, fecha: intento.cierre.toISOString(), puntaje: puntajeCentesimos / 100,
          correctas, incorrectas, omitidas, esDemostracion: fila.esDemostracion ?? false,
        });
        const demostracionSolicitada = opciones?.incluirDemostracion === true && Boolean(opciones.simulacroId);
        if (demostracionSolicitada ? !fila.esDemostracion : Boolean(fila.esDemostracion)) continue;
        resultados.push({ examenId: fila.examenId, simulacroId });
        for (const conteos of fila.porCurso) {
          if (!totalEvaluado(conteos)) continue;
          const curso = cursos.get(conteos.cursoId);
          if (curso) acumular(curso, conteos);
          else cursos.set(conteos.cursoId, { ...conteos });
        }
      }
    }
    historial.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.simulacroId.localeCompare(b.simulacroId));
    const nombres = new Map((await this.nombresSimulacros([...new Set(historial.map(fila => fila.simulacroId))]))
      .map(({ id, nombre }) => [id, nombre]));
    for (const fila of historial) fila.simulacroNombre = nombres.get(fila.simulacroId) ?? fila.simulacroId;
    const porCurso = [...cursos.values()].sort((a, b) => a.cursoId.localeCompare(b.cursoId)).map(curso => {
      const total = totalEvaluado(curso);
      return { ...curso, total, desempeno: porcentaje(curso.correctas, total) };
    });
    return { historial, porCurso, resultados };
  }
}

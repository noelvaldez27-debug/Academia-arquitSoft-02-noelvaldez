import type { AmbitoRanking } from '../dominio/clasificacion';
import type { ProyeccionRanking } from '../dominio/proyeccion-ranking';
import { ActorRanking, ErrorConsultaRanking, limitarAmbito, seleccionarFilas } from './consultar-ranking.use-case';

/** Proyección mínima del puerto de alcance docente consumido en la composición. */
interface AlcanceDocenteConsultado {
  docenteId: string;
  cursoPrincipalId: string | null;
  activo: boolean;
  sedesActivas: string[];
}

export interface FiltrosReporte extends AmbitoRanking {
  condicion?: 'MATRICULADO' | 'LIBRE' | 'NO_DETERMINADA';
  desde?: string;
  hasta?: string;
}

export type TipoReporte = 'participacion' | 'resultados' | 'meritos';
interface MiembroPadron {
  postulanteId: string;
  sedeId: string;
  carrera: string;
  condicion: string | null;
  esDemostracion?: boolean;
}

export class ConsultarReporteUseCase {
  constructor(
    private readonly consultar: (id: string) => Promise<ProyeccionRanking | null>,
    private readonly consultarAlcanceDocente: (id: string) => Promise<AlcanceDocenteConsultado | null>,
    private readonly consultarPadron: (id: string) => Promise<MiembroPadron[] | null> = async () => null,
  ) {}

  async administrativo(actor: ActorRanking, simulacroId: string, filtros: FiltrosReporte, tipo: TipoReporte) {
    const ambito = limitarAmbito(actor, { carrera: filtros.carrera, sedeId: filtros.sedeId });
    if (tipo === 'participacion') return this.participacion(simulacroId, { ...filtros, ...ambito });
    const proyeccion = await this.obtener(simulacroId);
    const estado = proyeccion.definitiva ? 'DEFINITIVO' : 'PROVISIONAL';
    const intentos = this.intentosFiltrados(proyeccion, { ...filtros, ...ambito });
    const resultados = new Map(proyeccion.calificaciones.map(nota => [nota.examenId, nota]));
    const intentosPorId = new Map(intentos.map(intento => [intento.id, intento]));
    const filas = seleccionarFilas(proyeccion, ambito).flatMap(fila => {
      const intento = intentosPorId.get(fila.examenId);
      const nota = resultados.get(fila.examenId);
      if (!intento || !nota) return [];
      return [{
        simulacroId, postulanteId: fila.postulanteId, carrera: intento.carrera, sedeId: intento.sedeId,
        condicion: intento.condicion ?? 'NO_DETERMINADA', puntaje: fila.puntajeCentesimos / 100,
        correctas: nota.correctas, incorrectas: nota.incorrectas, omitidas: nota.omitidas, puesto: fila.puesto, estado,
      }];
    });
    return { simulacroId, estado, esDemostracion: proyeccion.esDemostracion ?? false, filas };
  }

  private async participacion(simulacroId: string, filtros: FiltrosReporte) {
    const [padron, proyeccion] = await Promise.all([this.consultarPadron(simulacroId), this.consultar(simulacroId)]);
    if (!padron && !proyeccion) throw new ErrorConsultaRanking(404, 'Reporte no disponible.');
    const sujetos = padron && new Set(padron.filter(fila =>
      (!filtros.carrera || fila.carrera === filtros.carrera) &&
      (!filtros.sedeId || fila.sedeId === filtros.sedeId) &&
      (!filtros.condicion || (fila.condicion ?? 'NO_DETERMINADA') === filtros.condicion),
    ).map(fila => fila.postulanteId));
    const intentos = !proyeccion ? [] : sujetos
      ? proyeccion.intentos.filter(fila => sujetos.has(fila.postulanteId) &&
        (!filtros.desde || fila.inicio >= filtros.desde) && (!filtros.hasta || fila.inicio <= filtros.hasta))
      : this.intentosFiltrados(proyeccion, filtros);
    const inscritos = sujetos?.size ?? null;
    const participantes = intentos.length;
    const finalizados = intentos.filter(intento => intento.cierre !== null).length;
    const calificaciones = new Set(proyeccion?.calificaciones.map(nota => nota.examenId));
    return { simulacroId, estado: proyeccion?.definitiva ? 'DEFINITIVO' : 'PROVISIONAL',
      esDemostracion: proyeccion?.esDemostracion ?? padron?.some(fila => fila.esDemostracion) ?? false, resumen: {
      inscritos, participantes, noParticipantes: inscritos === null ? null : inscritos - participantes,
      porcentajeParticipacion: inscritos ? Math.round(participantes * 10000 / inscritos) / 100 : null,
      enCurso: participantes - finalizados, finalizados,
      calificados: intentos.filter(intento => calificaciones.has(intento.id)).length,
    } };
  }

  async docente(actor: ActorRanking, simulacroId: string, cursoId: string, sedeId?: string) {
    if (actor.rol !== 'docente') {
      throw new ErrorConsultaRanking(403, 'El curso solicitado no está asignado al docente.');
    }
    const alcance = await this.consultarAlcanceDocente(actor.id);
    const sedes = alcance?.sedesActivas ?? [];
    if (!alcance?.activo || !alcance.cursoPrincipalId || !sedes.length || alcance.cursoPrincipalId !== cursoId ||
        (sedeId !== undefined && !sedes.includes(sedeId))) {
      throw new ErrorConsultaRanking(403, 'El curso o sede solicitados no están asignados al docente.');
    }
    const proyeccion = await this.obtener(simulacroId);
    const sedesPermitidas = new Set(sedeId ? [sedeId] : sedes);
    const examenesPermitidos = new Set(proyeccion.intentos
      .filter(intento => intento.sedeId !== null && sedesPermitidas.has(intento.sedeId))
      .map(intento => intento.id));
    const resumen = { calificados: 0, correctas: 0, incorrectas: 0, omitidas: 0 };
    for (const nota of proyeccion.calificaciones) {
      if (!examenesPermitidos.has(nota.examenId)) continue;
      const curso = nota.porCurso.find(item => item.cursoId === cursoId);
      if (!curso) continue;
      resumen.calificados++;
      resumen.correctas += curso.correctas;
      resumen.incorrectas += curso.incorrectas;
      resumen.omitidas += curso.omitidas;
    }
    return { simulacroId, cursoId, definitiva: proyeccion.definitiva, resumen };
  }

  private async obtener(id: string) {
    const proyeccion = await this.consultar(id);
    if (!proyeccion) throw new ErrorConsultaRanking(404, 'Reporte no disponible.');
    return proyeccion;
  }

  private intentosFiltrados(proyeccion: ProyeccionRanking, filtros: FiltrosReporte) {
    return proyeccion.intentos.filter(intento =>
      (!filtros.carrera || intento.carrera === filtros.carrera) &&
      (!filtros.sedeId || intento.sedeId === filtros.sedeId) &&
      (!filtros.condicion || (intento.condicion ?? 'NO_DETERMINADA') === filtros.condicion) &&
      (!filtros.desde || intento.inicio >= filtros.desde) &&
      (!filtros.hasta || intento.inicio <= filtros.hasta));
  }
}

export type ActorSolucionario = {
  id: string;
  rol: 'POSTULANTE' | 'DOCENTE' | 'ADMINISTRADOR';
  alcanceAdministrador: 'GENERAL' | 'SEDE' | null;
  sedeId: string | null;
};

export interface AccesoSolucionario {
  sedeId: string;
  cerrado: boolean;
  participo: boolean;
}

export interface SolucionarioCongelado {
  simulacroId: string;
  nombre: string;
  sedeId: string;
  fechaSimulacro?: string | Date | null;
  esDemostracion?: boolean;
  preguntas: Array<{
    numero: number;
    preguntaId: string;
    categoriaId: string;
    categoria: string;
    enunciado: string;
    alternativas: Record<'A' | 'B' | 'C' | 'D' | 'E', string>;
    correcta: string;
    sustento?: string;
    visuales?: unknown;
  }>;
}

export type ConsultarAccesoSolucionario = (simulacroId: string, postulanteId: string) => Promise<AccesoSolucionario | null>;
export type ConsultarSnapshotSolucionario = (simulacroId: string) => Promise<SolucionarioCongelado | null>;

export class ErrorSolucionario extends Error {
  constructor(readonly codigo: 'no-encontrado' | 'acceso' | 'no-cerrado' | 'snapshot-invalido', message: string) {
    super(message);
    this.name = 'ErrorSolucionario';
  }
}

export class ConsultarSolucionarioUseCase {
  constructor(
    private readonly acceso: ConsultarAccesoSolucionario,
    private readonly snapshot: ConsultarSnapshotSolucionario,
  ) {}

  async ejecutar(simulacroId: string, actor: ActorSolucionario): Promise<SolucionarioCongelado> {
    const esPostulante = actor.rol === 'POSTULANTE';
    const esGeneral = actor.rol === 'ADMINISTRADOR' && actor.alcanceAdministrador === 'GENERAL';
    const esAdministradorDeSede = actor.rol === 'ADMINISTRADOR' && actor.alcanceAdministrador === 'SEDE';
    if (!esPostulante && !esGeneral && !esAdministradorDeSede) {
      throw new ErrorSolucionario('acceso', 'No tienes permiso para consultar este solucionario.');
    }
    const estado = await this.acceso(simulacroId, actor.id);
    if (!estado) throw new ErrorSolucionario('no-encontrado', 'Solucionario no encontrado.');
    if (esAdministradorDeSede && actor.sedeId !== estado.sedeId) {
      throw new ErrorSolucionario('acceso', 'No tienes permiso para consultar este solucionario.');
    }
    if (esPostulante && !estado.participo) throw new ErrorSolucionario('no-encontrado', 'Solucionario no encontrado.');
    if (!estado.cerrado) throw new ErrorSolucionario('no-cerrado', 'El solucionario estará disponible después del cierre global.');

    const solucionario = await this.snapshot(simulacroId);
    if (!solucionario) throw new ErrorSolucionario('no-encontrado', 'Solucionario no encontrado.');
    if (solucionario.sedeId !== estado.sedeId || solucionario.preguntas.length !== 100 ||
        solucionario.preguntas.some((pregunta, indice) => pregunta.numero !== indice + 1)) {
      throw new ErrorSolucionario('snapshot-invalido', 'El snapshot no cumple la distribución publicada.');
    }
    return solucionario;
  }
}

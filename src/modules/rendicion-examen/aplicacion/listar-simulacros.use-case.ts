export interface OpcionRendicion {
  simulacroId: string;
  simulacroNombre?: string;
  intentoId: string | null;
  cicloId: string | null;
  habilitadoEn: Date | null;
  cierre: Date | null;
}

interface VentanaDisponible {
  id: string; sedeId: string; inicioProgramado: Date; finProgramado: Date;
}

export class ListarSimulacrosUseCase {
  constructor(
    private readonly opciones: (postulanteId: string) => Promise<OpcionRendicion[]>,
    private readonly sigueVinculado: (cicloId: string, postulanteId: string) => Promise<boolean>,
    private readonly nombres: (ids: string[]) => Promise<{ id: string; nombre: string }[]> = async () => [],
    private readonly programaciones: (ids: string[]) => Promise<VentanaDisponible[]> = async () => [],
    private readonly sedePostulante: (id: string) => Promise<string | null> = async () => null,
    private readonly reloj = () => new Date(),
  ) {}

  async ejecutar(postulanteId: string) {
    const entradas = await this.opciones(postulanteId);
    const ciclos = new Map<string, Promise<boolean>>();
    const autorizadas = await Promise.all(entradas.map(async entrada => {
      if (entrada.intentoId) return entrada;
      if (!entrada.cicloId) return null;
      const permiso = ciclos.get(entrada.cicloId) ?? this.sigueVinculado(entrada.cicloId, postulanteId);
      ciclos.set(entrada.cicloId, permiso);
      return await permiso ? entrada : null;
    }));
    const permitidas = autorizadas.flatMap(entrada => entrada ? [entrada] : []);
    const conIntento = permitidas.filter(entrada => entrada.intentoId !== null);
    const sinIntento = permitidas.filter(entrada => entrada.intentoId === null);
    const ventanas = new Map((await this.programaciones([...new Set(sinIntento.map(e => e.simulacroId))]))
      .map(ventana => [ventana.id, ventana]));
    const sede = sinIntento.length ? await this.sedePostulante(postulanteId) : null;
    const disponibles = sinIntento.filter(entrada => {
      const ventana = ventanas.get(entrada.simulacroId);
      const ahora = this.reloj();
      return ventana && sede === ventana.sedeId && ahora >= ventana.inicioProgramado && ahora < ventana.finProgramado;
    });
    const visibles = [...conIntento, ...disponibles];
    const nombres = new Map((await this.nombres([...new Set(visibles.map(entrada => entrada.simulacroId))]))
      .map(({ id, nombre }) => [id, nombre]));
    return visibles.map(entrada => ({
      simulacroId: entrada.simulacroId, simulacroNombre: nombres.get(entrada.simulacroId) ?? entrada.simulacroId,
      intentoId: entrada.intentoId,
      habilitadoEn: entrada.habilitadoEn,
      estado: entrada.cierre ? 'FINALIZADO' : entrada.intentoId ? 'EN_CURSO' : 'DISPONIBLE',
    }));
  }
}

import { ActorSolucionario, ConsultarSolucionarioUseCase } from './consultar-solucionario.use-case';
import { GenerarSolucionarioPdfPort } from './generar-solucionario-pdf.port';

/** Reutiliza exactamente la autorización y snapshot del solucionario interactivo. */
export class GenerarSolucionarioPdfUseCase {
  constructor(private readonly consultar: ConsultarSolucionarioUseCase, private readonly pdf: GenerarSolucionarioPdfPort) {}

  async ejecutar(simulacroId: string, actor: ActorSolucionario): Promise<NodeJS.ReadableStream> {
    const snapshot = await this.consultar.ejecutar(simulacroId, actor);
    return this.pdf.generar(snapshot);
  }
}

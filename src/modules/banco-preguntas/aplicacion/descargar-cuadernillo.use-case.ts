import { ErrorBancoPreguntas } from '../dominio/errores';
import { GeneradorCuadernillo, RepositorioCuadernillo } from '../dominio/cuadernillo';
import { ActorBanco } from './actor-banco';

export class DescargarCuadernilloUseCase {
  constructor(
    private readonly repositorio: RepositorioCuadernillo,
    private readonly generador: GeneradorCuadernillo,
  ) {}

  async ejecutar(actor: ActorBanco, simulacroId: string) {
    if (actor.permiso !== 'general' && actor.permiso !== 'sede') {
      throw new ErrorBancoPreguntas('acceso', 'Solo administradores pueden descargar el cuadernillo.');
    }
    const sedeId = actor.permiso === 'sede' ? actor.sedeId ?? '' : undefined;
    const cuadernillo = await this.repositorio.consultar(simulacroId, sedeId);
    if (!cuadernillo) throw new ErrorBancoPreguntas('no-encontrado', 'Cuadernillo no encontrado.');
    if (!cuadernillo.cursos.length || cuadernillo.cursos.some(curso => curso.preguntas.length === 0)) {
      throw new ErrorBancoPreguntas('conflicto', 'El simulacro aún no tiene preguntas seleccionadas para el cuadernillo.');
    }
    return this.generador.generar(cuadernillo);
  }
}

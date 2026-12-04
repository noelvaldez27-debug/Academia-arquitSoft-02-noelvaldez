import { randomUUID } from 'node:crypto';
import { ErrorBancoPreguntas } from '../dominio/errores';
import type { EntregaAdministrativaPdfRepository, PropuestaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';
import type { ContenidoPregunta } from '../dominio/pregunta';
import type { ActorBanco } from './actor-banco';

export class GestionarEntregaAdministrativaPdfUseCase {
  constructor(private readonly repo: EntregaAdministrativaPdfRepository, private readonly generarId: () => string = randomUUID) {}

  async consultar(actor: ActorBanco, id: string) {
    const sedes = this.alcance(actor);
    const entrega = await this.repo.buscar(id, sedes);
    if (!entrega) throw new ErrorBancoPreguntas('no-encontrado', 'Entrega no encontrada.');
    const propuestas = await this.repo.consultarPropuestas(id, sedes);
    return { id: entrega.datos.id, sedeId: entrega.datos.sedeId, simulacroId: entrega.datos.simulacroId,
      estado: entrega.estado, propuestas: propuestas.map(p => this.propuestaSegura(p)) };
  }

  async archivoOriginal(actor: ActorBanco, id: string) {
    const entrega = await this.repo.buscar(id, this.alcance(actor));
    if (!entrega) throw new ErrorBancoPreguntas('no-encontrado', 'Entrega no encontrada.');
    return { ruta: entrega.datos.archivo };
  }

  async validar(actor: ActorBanco, id: string, propuestaId: string, entrada: {
    cursoId: string; enunciado: string; alternativas: Record<'A'|'B'|'C'|'D'|'E', string>;
    correcta: 'A'|'B'|'C'|'D'|'E'; visuales?: ContenidoPregunta['visuales'];
  }) {
    const sedes = this.alcance(actor);
    const contenido: ContenidoPregunta = { enunciado: entrada.enunciado, alternativas: entrada.alternativas,
      correcta: entrada.correcta, visuales: entrada.visuales };
    await this.repo.validarPropuesta(id, propuestaId, sedes, actor.id, entrada.cursoId, contenido, this.generarId());
    return { id: propuestaId, estado: 'VALIDADA' as const };
  }

  private alcance(actor: ActorBanco): string[] | null {
    if (actor.permiso === 'general') return null;
    if (actor.permiso === 'sede' && actor.sedeId) return [actor.sedeId];
    throw new ErrorBancoPreguntas('acceso', 'Solo administradores pueden gestionar entregas PDF.');
  }

  private propuestaSegura(propuesta: PropuestaAdministrativaPdf) {
    const { correcta: _clave, clave_correcta: _claveGuardada, ...contenido } = propuesta.contenido;
    return { id: propuesta.id, numero: propuesta.numero, cursoId: propuesta.cursoId,
      paginaInicio: propuesta.paginaInicio, estado: propuesta.estado, contenido };
  }
}

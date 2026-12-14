import { ErrorBancoPreguntas } from '../dominio/errores';
import type { ClaveAlternativa } from '../dominio/pregunta';
import type { ActorBanco } from './actor-banco';
import type { IncorporarCandidataMaterialRepository } from './incorporar-candidata-material.port';

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const CLAVES: readonly string[] = ['A', 'B', 'C', 'D', 'E'];

export class IncorporarCandidataMaterialUseCase {
  constructor(
    private readonly repo: IncorporarCandidataMaterialRepository,
    private readonly generarId: () => string,
  ) {}

  async ejecutar(actor: ActorBanco, materialId: string, candidataId: string, clave: unknown) {
    if (actor.permiso !== 'sede' || !actor.sedeId || !/^\d+$/.test(actor.sedeId) || !/^\d+$/.test(actor.id)) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede incorporar candidatas dentro de su sede.');
    }
    if (!UUID.test(materialId) || !UUID.test(candidataId)) {
      throw new ErrorBancoPreguntas('validacion', 'El identificador de material o candidata no es válido.');
    }
    if (typeof clave !== 'string' || !CLAVES.includes(clave)) {
      throw new ErrorBancoPreguntas('validacion', 'Confirma una clave correcta entre A y E.');
    }

    const resultado = await this.repo.incorporar({
      materialId, candidataId, sedeId: actor.sedeId, administradorId: actor.id,
      claveConfirmada: clave as ClaveAlternativa, preguntaId: this.generarId(),
    });
    return resultado;
  }
}

import type { ActorBanco } from './actor-banco';
import type { ConfirmarImportacionExamenRepository, PreguntaImportadaRevisada } from './confirmar-importacion-examen.port';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import { validarContenidoPregunta } from '../dominio/pregunta';
import type { HuellaContenidoPort } from './subir-entrega-preguntas.use-case';

/** Requiere una revisión explícita de las 100 preguntas. Nunca completa ni infiere campos. */
export class ConfirmarImportacionExamenUseCase {
  constructor(private readonly repo: ConfirmarImportacionExamenRepository, private readonly huella: HuellaContenidoPort) {}

  async ejecutar(actor: ActorBanco, importacionId: string, simulacroId: string, preguntas: PreguntaImportadaRevisada[]) {
    if (actor.permiso !== 'sede' || !actor.sedeId) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede confirmar una importación de su sede.');
    }
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(importacionId) || !simulacroId) {
      throw new ErrorBancoPreguntas('validacion', 'La importación o el simulacro no son válidos.');
    }
    if (!Array.isArray(preguntas) || preguntas.length !== 100 || new Set(preguntas.map(p => p.propuestaId)).size !== 100) {
      throw new ErrorBancoPreguntas('conflicto', 'La confirmación requiere 100 propuestas distintas y completas.');
    }
    const revisadas: PreguntaImportadaRevisada[] = [];
    const firmas = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const item = preguntas[i];
      const categoria = DISTRIBUCION_SIMULACRO_INTEGRAL.find(c => i + 1 >= c.desde && i + 1 <= c.hasta)!;
      if (item.orden !== i + 1 || item.categoriaId !== categoria.codigo) {
        throw new ErrorBancoPreguntas('conflicto', `La posición ${i + 1} debe pertenecer a ${categoria.nombre} según RF50.`);
      }
      try { revisadas.push({ ...item, contenido: validarContenidoPregunta(item.contenido) }); }
      catch { throw new ErrorBancoPreguntas('validacion', `La pregunta ${i + 1} está incompleta o requiere revisión.`); }
      const validada = revisadas.at(-1)!;
      if (!validada.revisionExplicita) throw new ErrorBancoPreguntas('validacion', `La pregunta ${i + 1} requiere confirmación explícita de revisión del original.`);
      if ((item.contenido.avisosExtraccion?.length ?? 0) > 0 && !validada.advertenciasResueltas)
        throw new ErrorBancoPreguntas('validacion', `La pregunta ${i + 1} conserva advertencias de extracción sin resolver.`);
      const normalizar = (valor:string) => valor.normalize('NFKC').toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
      const firma = [validada.contenido.enunciado,...(['A','B','C','D','E'] as const).map(letra=>validada.contenido.alternativas[letra])].map(normalizar).join('|');
      if (firmas.has(firma)) throw new ErrorBancoPreguntas('conflicto', 'El examen contiene preguntas duplicadas. Revisa el original antes de confirmar.');
      firmas.add(firma);
    }
    const huella = this.huella.sha256(Buffer.from(JSON.stringify(revisadas)));
    return this.repo.confirmar({ importacionId, simulacroId, sedeId: actor.sedeId, actorId: actor.id, huella, preguntas: revisadas });
  }
}

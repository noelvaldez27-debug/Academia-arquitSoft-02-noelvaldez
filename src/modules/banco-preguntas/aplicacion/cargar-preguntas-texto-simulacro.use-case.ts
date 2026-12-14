import { ErrorBancoPreguntas } from '../dominio/errores';
import { validarContenidoPregunta } from '../dominio/pregunta';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import type { ActorBanco } from './actor-banco';
import type { CargaTextoSimulacroPort, PreguntaTextoSimulacro } from './carga-texto-simulacro.port';

const normalizar = (s: string) => s.normalize('NFKC').toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export class CargarPreguntasTextoSimulacroUseCase {
  constructor(private readonly repo: CargaTextoSimulacroPort) {}

  async ejecutar(actor: ActorBanco, simulacroId: string, entrada: unknown) {
    if (actor.permiso !== 'sede' || !actor.sedeId) throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede cargar preguntas en su simulacro.');
    if (!/^\d+$/.test(actor.id) || !/^\d+$/.test(actor.sedeId)) throw new ErrorBancoPreguntas('acceso', 'La identidad del administrador de sede no es válida.');
    if (!simulacroId?.trim()) throw new ErrorBancoPreguntas('validacion', 'El simulacro es obligatorio.');
    if (!Array.isArray(entrada) || entrada.length !== 100) throw new ErrorBancoPreguntas('validacion', 'La carga requiere exactamente las 100 preguntas RF50.');

    const preguntas: PreguntaTextoSimulacro[] = [];
    const firmas = new Set<string>();
    const claves = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    let racha = 0;
    let anterior = '';
    for (let indice = 0; indice < 100; indice += 1) {
      const raw = entrada[indice] as any;
      const categoria = DISTRIBUCION_SIMULACRO_INTEGRAL.find(c => indice + 1 >= c.desde && indice + 1 <= c.hasta)!;
      if (!raw || raw.orden !== indice + 1 || raw.categoriaId !== categoria.codigo || raw.revisionExplicita !== true) {
        throw new ErrorBancoPreguntas('conflicto', `La pregunta ${indice + 1} debe estar revisada explícitamente y cumplir la categoría y posición RF50 (${categoria.nombre}).`);
      }
      let contenido;
      try { contenido = validarContenidoPregunta(raw.contenido); }
      catch { throw new ErrorBancoPreguntas('validacion', `La pregunta ${indice + 1} requiere enunciado, cinco alternativas válidas y una clave A–E.`); }
      if (raw.contenido.visuales !== undefined || contenido.enunciado.length > 12_000 ||
          Object.values(contenido.alternativas).some(opcion => opcion.length > 2_000)) {
        throw new ErrorBancoPreguntas('validacion', `La pregunta ${indice + 1} debe ser texto y respetar los límites de contenido.`);
      }
      const opciones = ['A', 'B', 'C', 'D', 'E'].map(k => normalizar(contenido.alternativas[k as keyof typeof contenido.alternativas]));
      if (new Set(opciones).size !== 5) throw new ErrorBancoPreguntas('validacion', `Las cinco alternativas de la pregunta ${indice + 1} deben ser distintas.`);
      const firma = normalizar(contenido.enunciado);
      if (firmas.has(firma)) throw new ErrorBancoPreguntas('conflicto', `La pregunta ${indice + 1} duplica un enunciado del lote.`);
      firmas.add(firma);
      claves[contenido.correcta] += 1;
      racha = contenido.correcta === anterior ? racha + 1 : 1;
      anterior = contenido.correcta;
      if (racha > 3) throw new ErrorBancoPreguntas('validacion', 'Distribuye las claves: no se permiten más de tres respuestas iguales consecutivas.');
      const actualidad = categoria.codigo === 'actualidad' ? raw.actualidad : undefined;
      if (categoria.codigo === 'actualidad') {
        if (!actualidad || typeof actualidad.fuenteUrl !== 'string' || !/^https:\/\//i.test(actualidad.fuenteUrl) ||
            !(actualidad.publicadaEn instanceof Date) || Number.isNaN(actualidad.publicadaEn.getTime()) ||
            actualidad.publicadaEn.getTime() > Date.now() || typeof actualidad.sustento !== 'string' || !actualidad.sustento.trim()) {
          throw new ErrorBancoPreguntas('validacion', `Actualidad ${indice + 1} requiere fuente HTTPS verificable, fecha y sustento.`);
        }
      } else if (raw.actualidad !== undefined) {
        throw new ErrorBancoPreguntas('validacion', `La pregunta ${indice + 1} no pertenece a Actualidad.`);
      }
      preguntas.push({ orden: indice + 1, categoriaId: categoria.codigo, contenido,
        revisionExplicita: true, ...(actualidad && { actualidad: { ...actualidad, publicadaEn: actualidad.publicadaEn } }) });
    }
    if (Object.values(claves).some(cantidad => cantidad < 10)) {
      throw new ErrorBancoPreguntas('validacion', 'Distribuye las claves entre A, B, C, D y E (al menos diez de cada una).');
    }
    return this.repo.cargar({ simulacroId, sedeId: actor.sedeId, actorId: actor.id, preguntas });
  }
}

import type { HuellaContenidoPort } from './subir-entrega-preguntas.use-case';
import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import type { EntregaAdministrativaPdfRepository } from '../dominio/entrega-administrativa-pdf';
import { proponerPreguntasDesdeTextoLocal } from './procesar-entrega-preguntas.use-case';
import type { PropuestaEntregaPregunta } from '../dominio/entrega-preguntas-repository';

export interface ExtractorPdfAdministrativo { extraer(contenido: Buffer): Promise<string> }

/** Quita cabeceras/pies repetidos y las tablas de clave antes de reconocer preguntas.
 * Las claves explícitas se conservan aparte como sugerencias, nunca como validación. */
export function prepararExamenIntegral(texto: string): { texto: string; claves: Map<number, string> } {
  type Pagina = { marcador: string; lineas: string[] };
  const paginas: Pagina[] = [];
  let pagina: Pagina = { marcador: '', lineas: [] };
  for (const linea of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const esPagina = /^\[\[EVALUA-REVISION:([A-Za-z0-9+/=]+)\]\]$/.exec(linea.trim());
    if (esPagina) {
      try {
        const dato = JSON.parse(Buffer.from(esPagina[1], 'base64').toString('utf8')) as { tipo?: string };
        if (dato.tipo === 'pagina') { if (pagina.marcador || pagina.lineas.length) paginas.push(pagina); pagina = { marcador: linea, lineas: [] }; continue; }
      } catch { /* Un marcador inválido se conserva como contenido del original. */ }
    }
    pagina.lineas.push(linea);
  }
  if (pagina.marcador || pagina.lineas.length) paginas.push(pagina);

  const canon = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es').replace(/\bp[aá]gina\s+\d+\b/g, 'pagina #').replace(/\s+/g, ' ').trim();
  const repeticiones = new Map<string, Set<number>>();
  paginas.forEach((p, indice) => {
    const significativas = p.lineas.map((l, posicion) => ({ texto:l.trim(), posicion })).filter(x => x.texto);
    for (const x of [...significativas.slice(0, 6), ...significativas.slice(-6)]) {
      if (/^\d{1,3}\s*[.)\-:]|^[A-E]\s*[).:\-]/i.test(x.texto)) continue;
      const clave = canon(x.texto); if (clave.length < 4) continue;
      const set = repeticiones.get(clave) ?? new Set<number>(); set.add(indice); repeticiones.set(clave, set);
    }
  });
  const cabeceras = new Set([...repeticiones].filter(([, paginasConLinea]) => paginasConLinea.size >= 2).map(([clave]) => clave));
  const claves = new Map<number, string>();
  const lineasLimpias: string[] = [];
  let enTablaClaves = false;
  let preguntaActual = 0;
  const encabezadoClaves = /^(?:claves?(?:\s+(?:de\s+)?(?:respuestas?|correctas?))?|respuestas?(?:\s+correctas?)?|solucionario(?:\s+de\s+(?:respuestas?|examen))?)(?:\s*[:=-].*)?$/i;
  const pregunta = /^(?:pregunta\s*)?(\d{1,3})(?:(?:\s*[.)\-:]\s*|\s+(?=(?:pregunta|enunciado)\b))(.*)|\s*)$/i;
  const filaClave = /^(?:\s*\d{1,3}\s*[.)=:\-]?\s*[A-E]\s*[,;]?)+$/i;
  const registrarFilasClave = (linea: string) => {
    const pares = [...linea.matchAll(/(?:^|[\s,;|])([1-9]\d{0,2})\s*[.)=:\-]?\s*([A-E])(?=$|[\s,;|])/gi)];
    for (const par of pares) claves.set(Number(par[1]), par[2].toUpperCase());
    return pares.length > 0;
  };

  paginas.forEach((p, indicePagina) => {
    const noVacias = p.lineas.map((l, i) => ({ texto: l.trim(), indice: i })).filter(x => x.texto);
    const piesNumericos = new Set(noVacias.slice(-2).filter(x => /^\d{1,3}$/.test(x.texto)).map(x => x.indice));
    if (p.marcador) lineasLimpias.push(p.marcador);
    p.lineas.forEach((original, indice) => {
      const linea = original.trim();
      if (!linea) { lineasLimpias.push(original); return; }
      if (piesNumericos.has(indice)) return;
      const posicionesSignificativas = noVacias.filter(x => x.indice <= indice + 5 || x.indice >= p.lineas.length - 6).some(x => x.indice === indice);
      const encabezadoRepetido = cabeceras.has(canon(linea)) && posicionesSignificativas;
      if (encabezadoRepetido) return;
      if (encabezadoClaves.test(linea)) { enTablaClaves = true; preguntaActual = 0; return; }
      if (enTablaClaves) {
        if (registrarFilasClave(linea) || filaClave.test(linea)) return;
        const inicioPregunta = pregunta.exec(linea);
        // Una fila numerada con solo letra es una clave, no el comienzo de una pregunta.
        if (inicioPregunta && inicioPregunta[2]?.trim() && !/^[A-E]$/i.test(inicioPregunta[2].trim())) enTablaClaves = false;
        else return;
      }
      const claveEnLinea = /^(?:clave(?:\s+correcta)?|respuesta\s+correcta)\s*[:=\-]\s*([A-E])\s*$/i.exec(linea);
      if (claveEnLinea) { if (preguntaActual) claves.set(preguntaActual, claveEnLinea[1].toUpperCase()); return; }
      const inicio = pregunta.exec(linea);
      if (inicio) preguntaActual = Number(inicio[1]);
      lineasLimpias.push(original);
    });
  });
  return { texto: lineasLimpias.join('\n'), claves };
}

/** Adaptador de propuestas para exámenes integrales. Las claves detectadas quedan
 * separadas en `correcta` solo para mostrarlas como detección; el AS debe confirmarlas. */
export function proponerPreguntasExamenLocal(texto: string, generarId: () => string): PropuestaEntregaPregunta[] {
  const preparado = prepararExamenIntegral(texto);
  return proponerPreguntasDesdeTextoLocal(preparado.texto, generarId).map(propuesta => {
    const valor=propuesta.numeroDocumento?preparado.claves.get(propuesta.numeroDocumento):undefined;
    const claveDetectada=valor&&['A','B','C','D','E'].includes(valor)?valor as 'A'|'B'|'C'|'D'|'E':null;
    return {...propuesta,
      // La clave detectada se conserva como sugerencia separada; `correcta`
      // permanece nula hasta que el AS la confirme explícitamente.
      claveDetectada,contenido:{...propuesta.contenido,correcta:null}};
  });
}

/** Recupera y verifica el original. La extracción se implementa en una etapa posterior. */
export class ProcesarEntregaAdministrativaPdfUseCase {
  constructor(private readonly repo: EntregaAdministrativaPdfRepository, private readonly almacen: Pick<AlmacenArchivos, 'obtener'>,
    private readonly extractor: ExtractorPdfAdministrativo | undefined, private readonly huella: HuellaContenidoPort,
    private readonly generarId: () => string) {}

  async ejecutar(id: string): Promise<void> {
    const documento = await this.repo.iniciarProceso(id);
    if (!documento) return; // Desconocido o ya terminal: ACK idempotente, sin reprocesar.
    if (documento.archivo !== `entregas-administrativas/${documento.sedeId}/${id}.pdf`) {
      throw new Error('La referencia del documento no corresponde a su sede.');
    }
    const contenido = await this.almacen.obtener(documento.archivo);
    const sha256 = this.huella.sha256(contenido);
    if (sha256 !== documento.sha256) throw new Error('La integridad del documento no coincide.');
    if (!this.extractor) throw new Error('El extractor PDF administrativo no está configurado.');
    const texto = await this.extractor.extraer(contenido);
    const propuestas = proponerPreguntasExamenLocal(texto, this.generarId);
    if (propuestas.length > 500) throw new Error('El documento supera el límite de 500 preguntas por entrega.');
    await this.repo.guardarPropuestasExtraccion(id, propuestas.map((propuesta, indice) => ({
      id: propuesta.id, numero: indice + 1,
      paginaInicio: typeof propuesta.contenido.paginaInicio === 'number' ? propuesta.contenido.paginaInicio : undefined,
      numeroDocumento: propuesta.numeroDocumento,
      claveDetectada: propuesta.claveDetectada ?? null,
      contenido: propuesta.contenido,
    })));
  }

  async registrarFallo(id: string): Promise<void> {
    await this.repo.registrarFalloProcesamiento(id);
  }
}

import { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaPreguntasRepository, PropuestaEntregaPregunta } from '../dominio/entrega-preguntas-repository';
import { ExtractorDeTextoPort } from './extractor-de-texto.port';

export function proponerPreguntasDesdeTextoLocal(texto: string, generarId: () => string): PropuestaEntregaPregunta[] {
  const resultado: PropuestaEntregaPregunta[] = [];
  let paginaActual: number | undefined;
  let borrador: { enunciado: string[]; alternativas: Partial<Record<'A' | 'B' | 'C' | 'D' | 'E', string>>;
    numeroDocumento?: number;
    marcadoresAlternativaNoReconocidos: number;
    alternativaActual?: 'A' | 'B' | 'C' | 'D' | 'E';
    visuales: import('../../../compartido/dominio/elementos-visuales').VisualesPregunta;
    avisosExtraccion: string[]; paginaInicio?: number } | null = null;
  const avisosPrevios: string[] = [];
  let ignorarClaveSolucion = false;

  const guardar = () => {
    if (!borrador) return;
    const alternativas = Object.fromEntries(Object.entries(borrador.alternativas)
      .map(([clave, valor]) => [clave, valor?.trim()])) as Record<string, string | undefined>;
    resultado.push({
      id: generarId(), numeroDocumento: borrador.numeroDocumento, estado: 'PENDIENTE_VALIDACION', contenido: {
        enunciado: borrador.enunciado.join('\n').trim(), alternativas, correcta: null,
        ...(borrador.paginaInicio !== undefined ? { paginaInicio: borrador.paginaInicio } : {}),
        ...(Object.keys(borrador.visuales).length ? { visuales: borrador.visuales } : {}),
        ...(borrador.avisosExtraccion.length ? { avisosExtraccion: borrador.avisosExtraccion } : {}),
      },
    });
  };

  for (const original of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const linea = original.trim();
    const marcadorPagina = /^\[\[EVALUA-REVISION:([A-Za-z0-9+/=]+)\]\]$/.exec(linea);
    if (marcadorPagina) {
      try {
        const visual = JSON.parse(Buffer.from(marcadorPagina[1], 'base64').toString('utf8'));
        if (visual.tipo === 'pagina' && Number.isInteger(visual.numero) && visual.numero > 0) {
          paginaActual = visual.numero;
          continue;
        }
      } catch { /* Marcador inválido: no afecta al texto extraído. */ }
    }
      // OCR suele perder el punto separador. Solo aceptamos el espacio si sigue
      // el rótulo explícito "Pregunta/Enunciado", o si el número quedó aislado.
    const pregunta = /^(?:pregunta\s*)?(\d{1,3})(?:(?:\s*[.)-:]\s*|\s+(?=(?:pregunta|enunciado)\b))(.*)|\s*)$/i.exec(linea);
    if (pregunta) {
      const numero = Number(pregunta[1]);
      const alternativasReconocidas = borrador ? Object.keys(borrador.alternativas).length : 0;
      // Los OCR de alternativas suelen convertir B) en 8) y D) en 0). Un
      // encabezado numérico solo cierra la pregunta cuando ya hay una estructura
      // de opciones suficiente y el número avanza; así no se crean preguntas a
      // partir de valores que encabezan una alternativa.
      const esEncabezado = numero >= 1 && numero <= 100 && (!borrador ||
        (numero > (borrador.numeroDocumento ?? 0) && (borrador.alternativaActual === 'E' ||
          (numero !== 8 && alternativasReconocidas + borrador.marcadoresAlternativaNoReconocidos >= 2 &&
            numero - (borrador.numeroDocumento ?? 0) <= 3))));
      if (esEncabezado) {
        guardar();
        ignorarClaveSolucion = false;
        borrador = { numeroDocumento: numero, enunciado: pregunta[2] ? [pregunta[2]] : [], alternativas: {}, visuales: {},
          marcadoresAlternativaNoReconocidos: 0,
          avisosExtraccion: avisosPrevios.splice(0), paginaInicio: paginaActual };
        continue;
      }
    }
    if (/^(?:claves?|respuestas?|soluciones?)(?:\s+(?:correct[ao]s?|del\s+(?:examen|simulacro)))?\s*[:=-]?.*$/i.test(linea) ||
        /^(?:clave|respuesta(?:\s+correcta)?|soluci[oó]n)\s*[:=-]/i.test(linea)) {
      ignorarClaveSolucion = true;
      continue;
    }
    if (ignorarClaveSolucion) continue;
    const marcador = /^\[\[EVALUA-REVISION:([A-Za-z0-9+/=]+)\]\]$/.exec(linea);
    if (borrador && marcador) {
      try {
        const visual = JSON.parse(Buffer.from(marcador[1], 'base64').toString('utf8'));
        if (visual.tipo === 'aviso' && typeof visual.texto === 'string') {
          (borrador?.avisosExtraccion ?? avisosPrevios).push(visual.texto);
        } else if (visual.tipo === 'imagen' && ['image/png', 'image/jpeg'].includes(visual.mime) &&
            typeof visual.datos === 'string' && typeof visual.textoAlternativo === 'string') {
          const elemento = { tipo: 'imagen' as const, mime: visual.mime, datos: visual.datos,
            textoAlternativo: visual.textoAlternativo };
          if (visual.seccion !== 'enunciado' && borrador.alternativaActual) {
            const clave = borrador.alternativaActual;
            borrador.visuales.alternativas ??= {};
            borrador.visuales.alternativas[clave] = [...(borrador.visuales.alternativas[clave] ?? []), elemento];
          } else borrador.visuales.enunciado = [...(borrador.visuales.enunciado ?? []), elemento];
        } else if (visual.tipo === 'tabla' && Array.isArray(visual.filas)) {
          const elemento = { tipo: 'tabla' as const, filas: visual.filas };
          if (visual.seccion !== 'enunciado' && borrador.alternativaActual) {
            const clave = borrador.alternativaActual;
            borrador.visuales.alternativas ??= {};
            borrador.visuales.alternativas[clave] = [...(borrador.visuales.alternativas[clave] ?? []), elemento];
          } else borrador.visuales.enunciado = [...(borrador.visuales.enunciado ?? []), elemento];
        }
      } catch { /* Marcadores malformados no se convierten en contenido publicable. */ }
      continue;
    }
    if (!borrador || !linea) continue;
    const opcion = /^([A-E])\s*[).:-]\s*(.*)$/i.exec(linea);
    if (opcion) {
      const clave = opcion[1].toUpperCase() as 'A' | 'B' | 'C' | 'D' | 'E';
      borrador.alternativas[clave] = opcion[2].trim();
      borrador.alternativaActual = clave;
    } else if (borrador.alternativaActual) {
      if (/^\d{1,2}\s*[).:-]\s*\S/.test(linea)) borrador.marcadoresAlternativaNoReconocidos += 1;
      const clave = borrador.alternativaActual;
      borrador.alternativas[clave] = [borrador.alternativas[clave], linea].filter(Boolean).join('\n');
    } else {
      borrador.enunciado.push(linea);
    }
  }
  guardar();
  for (const propuesta of resultado) {
    const alternativas = propuesta.contenido.alternativas as Record<string, string | undefined>;
    const faltantes = ['A', 'B', 'C', 'D', 'E'].filter(clave => !alternativas[clave]?.trim());
    if (faltantes.length) {
      const avisos = propuesta.contenido.avisosExtraccion as string[] | undefined;
      propuesta.contenido.avisosExtraccion = [...(avisos ?? []), `Faltan alternativas ${faltantes.join(', ')}; completa la revisión desde el original.`];
    }
  }
  return resultado;
}

export class ProcesarEntregaPreguntasUseCase {
  constructor(
    private readonly entregas: Pick<EntregaPreguntasRepository,
      'buscar' | 'reclamarParaProceso' | 'guardarPropuestas' | 'marcarError'>,
    private readonly archivos: Pick<AlmacenArchivos, 'obtener'>,
    private readonly extractores: Record<string, ExtractorDeTextoPort>,
    private readonly generarId: () => string,
  ) {}

  async ejecutar(id: string): Promise<void> {
    const entrega = await this.entregas.reclamarParaProceso(id);
    if (!entrega) return;
    const extractor = this.extractores[entrega.mime];
    if (!extractor) throw new ErrorBancoPreguntas('validacion', 'Formato documental no disponible.');
    const original = await this.archivos.obtener(entrega.archivo);
    const textoPreguntas = extractor.extraerParaPreguntas
      ? await extractor.extraerParaPreguntas(original) : await extractor.extraer(original);
    const textoPersistido = textoPreguntas.replace(/^\[\[EVALUA-REVISION:[A-Za-z0-9+/=]+\]\]$/gm, '').trim();
    const propuestas = proponerPreguntasDesdeTextoLocal(textoPreguntas, this.generarId);
    await this.entregas.guardarPropuestas(entrega.id, propuestas, textoPersistido);
  }

  async registrarFallo(id: string): Promise<void> {
    await this.entregas.marcarError(id, 'No se pudo procesar el documento; revisa el original o vuelve a enviarlo.');
  }
}

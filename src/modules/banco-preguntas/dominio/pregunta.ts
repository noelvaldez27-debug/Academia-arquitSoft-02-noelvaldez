import { ErrorBancoPreguntas } from './errores';
import { ElementoVisualPregunta, VisualesPregunta } from '../../../compartido/dominio/elementos-visuales';

export const CLAVES_ALTERNATIVAS = ['A', 'B', 'C', 'D', 'E'] as const;
export type ClaveAlternativa = typeof CLAVES_ALTERNATIVAS[number];

export { ElementoVisualPregunta, VisualesPregunta } from '../../../compartido/dominio/elementos-visuales';

export interface ContenidoPregunta {
  enunciado: string;
  alternativas: Record<ClaveAlternativa, string>;
  correcta: ClaveAlternativa;
  temaId?: string | null;
  visuales?: VisualesPregunta;
}

export function validarContenidoPregunta(contenido: ContenidoPregunta): ContenidoPregunta {
  const enunciado = typeof contenido?.enunciado === 'string' ? contenido.enunciado.trim() : '';
  const claves = Object.keys(contenido?.alternativas ?? {});
  const temaId = contenido?.temaId;
  if (temaId != null && (typeof temaId !== 'string' || !temaId.trim())) {
    throw new ErrorBancoPreguntas('validacion', 'Identificador de tema no válido.');
  }
  if (!enunciado || claves.length !== CLAVES_ALTERNATIVAS.length ||
      !CLAVES_ALTERNATIVAS.every(clave => typeof contenido.alternativas[clave] === 'string' &&
        contenido.alternativas[clave].trim()) || !CLAVES_ALTERNATIVAS.includes(contenido.correcta)) {
    throw new ErrorBancoPreguntas('validacion', 'Se requiere un enunciado, cinco alternativas A a E y una clave correcta.');
  }
  const visuales = validarVisuales(contenido?.visuales);
  return {
    enunciado,
    alternativas: Object.fromEntries(CLAVES_ALTERNATIVAS.map(clave =>
      [clave, contenido.alternativas[clave].trim()])) as ContenidoPregunta['alternativas'],
    correcta: contenido.correcta,
    ...(temaId !== undefined && { temaId }),
    ...(visuales && { visuales }),
  };
}

function validarVisuales(visuales: VisualesPregunta | undefined): VisualesPregunta | undefined {
  if (visuales === undefined) return undefined;
  if (!visuales || typeof visuales !== 'object') throw new ErrorBancoPreguntas('validacion', 'Los elementos visuales no son válidos.');
  if (visuales.alternativas !== undefined && (!visuales.alternativas || typeof visuales.alternativas !== 'object' || Array.isArray(visuales.alternativas))) {
    throw new ErrorBancoPreguntas('validacion', 'La ubicación de los elementos visuales no es válida.');
  }
  let imagenes = 0;
  let bytesImagen = 0;
  const validarLista = (lista: ElementoVisualPregunta[] | undefined): ElementoVisualPregunta[] | undefined => {
    if (lista === undefined) return undefined;
    if (!Array.isArray(lista) || lista.length > 20) throw new ErrorBancoPreguntas('validacion', 'La cantidad de elementos visuales no es válida.');
    return lista.map(elemento => {
      if (!elemento || typeof elemento !== 'object') throw new ErrorBancoPreguntas('validacion', 'Elemento visual no válido.');
      if (elemento.tipo === 'formula' || elemento.tipo === 'diagrama-textual') {
        if (typeof elemento.texto !== 'string' || !elemento.texto.trim() || elemento.texto.length > 4000) {
          throw new ErrorBancoPreguntas('validacion', 'El texto de la fórmula o diagrama no es válido.');
        }
        return { tipo: elemento.tipo, texto: elemento.texto.trim() };
      }
      if (elemento.tipo === 'tabla') {
        if (!Array.isArray(elemento.filas) || !elemento.filas.length || elemento.filas.length > 30 ||
            elemento.filas.some(fila => !Array.isArray(fila) || !fila.length || fila.length > 12 ||
              fila.some(celda => typeof celda !== 'string' || celda.length > 1000))) {
          throw new ErrorBancoPreguntas('validacion', 'La tabla debe tener hasta 30 filas y 12 columnas con texto válido.');
        }
        return { tipo: 'tabla', filas: elemento.filas.map(fila => fila.map(celda => celda.trim())) };
      }
      if (elemento.tipo === 'imagen' || elemento.tipo === 'diagrama') {
        imagenes += 1;
        bytesImagen += elemento.datos?.length ?? 0;
        if (imagenes > 8 || !['image/png', 'image/jpeg'].includes(elemento.mime) ||
            typeof elemento.datos !== 'string' || elemento.datos.length % 4 !== 0 ||
            !/^[A-Za-z0-9+/]+={0,2}$/.test(elemento.datos) ||
            elemento.datos.length > 700_000 || typeof elemento.textoAlternativo !== 'string' ||
            !elemento.textoAlternativo.trim() || elemento.textoAlternativo.length > 240) {
          throw new ErrorBancoPreguntas('validacion', 'La imagen debe ser PNG o JPEG, incluir descripción y no superar el límite permitido.');
        }
        if ((elemento.mime === 'image/png' && !elemento.datos.startsWith('iVBORw0KGgo')) ||
            (elemento.mime === 'image/jpeg' && !elemento.datos.startsWith('/9j/'))) {
          throw new ErrorBancoPreguntas('validacion', 'El contenido de imagen no coincide con su tipo declarado.');
        }
        if ((elemento.mime === 'image/png' && !elemento.datos.startsWith('iVBORw0KGgo')) ||
            (elemento.mime === 'image/jpeg' && !elemento.datos.startsWith('/9j/'))) {
          throw new ErrorBancoPreguntas('validacion', 'El contenido de imagen no coincide con su tipo declarado.');
        }
        if (bytesImagen > 1_400_000) throw new ErrorBancoPreguntas('validacion', 'El conjunto de imágenes supera el tamaño máximo permitido.');
        return { ...elemento, textoAlternativo: elemento.textoAlternativo.trim() };
      }
      throw new ErrorBancoPreguntas('validacion', 'Tipo de elemento visual no admitido.');
    });
  };
  const enunciado = validarLista(visuales.enunciado);
  const alternativas: VisualesPregunta['alternativas'] = {};
  for (const clave of CLAVES_ALTERNATIVAS) {
    const lista = validarLista(visuales.alternativas?.[clave]);
    if (lista) alternativas[clave] = lista;
  }
  if (visuales.alternativas && Object.keys(visuales.alternativas).some(clave => !CLAVES_ALTERNATIVAS.includes(clave as ClaveAlternativa))) {
    throw new ErrorBancoPreguntas('validacion', 'La alternativa asociada al elemento visual no es válida.');
  }
  return { ...(enunciado && { enunciado }), ...(Object.keys(alternativas).length && { alternativas }) };
}

export interface Pregunta extends ContenidoPregunta {
  id: string;
  cursoId: string;
  sedeId?: string | null;
  habilitada: boolean;
  propuestaId: string | null;
}

export interface Curso {
  id: string;
  nombre: string;
}

export interface ConfiguracionSimulacro {
  id: string;
  nombre: string;
  duracionMinutos: number;
  preguntas: string[];
  sedeId?: string | null;
  inicioProgramado?: Date | null;
  finProgramado?: Date | null;
  cicloId?: string | null;
  semana?: number | null;
}

import { ElementoVisualPregunta, VisualesPregunta } from '../../../compartido/dominio/elementos-visuales';

export function sanitizarVisuales(visuales?: VisualesPregunta): VisualesPregunta | undefined {
  if (!visuales) return undefined;
  const limpiar = (lista?: ElementoVisualPregunta[]) => lista?.map(elemento => {
    if (elemento.tipo !== 'imagen' && elemento.tipo !== 'diagrama') return elemento;
    const imagenLimpia = sanitizarImagen(elemento.mime, Buffer.from(elemento.datos, 'base64'));
    return { ...elemento, datos: imagenLimpia.toString('base64') };
  });
  const alternativas: VisualesPregunta['alternativas'] = {};
  for (const letra of ['A', 'B', 'C', 'D', 'E'] as const) {
    const lista = limpiar(visuales.alternativas?.[letra]);
    if (lista) alternativas[letra] = lista;
  }
  return { ...(visuales.enunciado && { enunciado: limpiar(visuales.enunciado) }),
    ...(Object.keys(alternativas).length && { alternativas }) };
}

export function sanitizarImagen(mime: 'image/png' | 'image/jpeg', datos: Buffer): Buffer {
  const firmaValida = mime === 'image/jpeg'
    ? datos[0] === 0xff && datos[1] === 0xd8 && datos[2] === 0xff
    : datos.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!firmaValida) throw new Error('La firma binaria de la imagen no coincide con el MIME declarado.');
  return mime === 'image/jpeg' ? quitarMetadatosJpeg(datos) : quitarMetadatosPng(datos);
}

export function quitarMetadatosJpeg(datos: Buffer): Buffer {
  const partes = [datos.subarray(0, 2)];
  let posicion = 2;
  while (posicion + 4 <= datos.length && datos[posicion] === 0xff) {
    const inicio = posicion;
    while (datos[posicion] === 0xff) posicion += 1;
    const marcador = datos[posicion++];
    if (marcador === 0xda) { partes.push(datos.subarray(inicio)); return Buffer.concat(partes); }
    if (marcador === 0xd9 || (marcador >= 0xd0 && marcador <= 0xd8)) {
      partes.push(datos.subarray(inicio, posicion));
      continue;
    }
    const longitud = datos.readUInt16BE(posicion);
    const fin = posicion + longitud;
    if (longitud < 2 || fin > datos.length) return datos;
    if (marcador !== 0xe1 && marcador !== 0xed && marcador !== 0xfe) partes.push(datos.subarray(inicio, fin));
    posicion = fin;
  }
  return Buffer.concat(partes);
}

export function quitarMetadatosPng(datos: Buffer): Buffer {
  const firma = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!datos.subarray(0, 8).equals(firma)) return datos;
  const partes = [datos.subarray(0, 8)];
  let posicion = 8;
  const preservar = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'gAMA', 'cHRM', 'iCCP', 'sRGB', 'pHYs']);
  while (posicion + 12 <= datos.length) {
    const inicio = posicion;
    const longitud = datos.readUInt32BE(posicion);
    const fin = posicion + longitud + 12;
    if (fin > datos.length) return datos;
    const tipo = datos.toString('ascii', posicion + 4, posicion + 8);
    if (preservar.has(tipo)) partes.push(datos.subarray(inicio, fin));
    posicion = fin;
    if (tipo === 'IEND') break;
  }
  return Buffer.concat(partes);
}

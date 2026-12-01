import { quitarMetadatosJpeg, quitarMetadatosPng, sanitizarVisuales } from './sanitizar-imagen';

test('CA-BP11 elimina metadatos EXIF/IPTC/comentarios JPEG conservando el flujo de imagen', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 6, 69, 88, 73, 70,
    0xff, 0xed, 0, 4, 1, 2, 0xff, 0xda, 0, 2, 9, 8, 0xff, 0xd9]);
  const limpio = quitarMetadatosJpeg(jpeg);
  expect(limpio.includes(Buffer.from('EXIF'))).toBe(false);
  expect(limpio.includes(Buffer.from([0xff, 0xed]))).toBe(false);
  expect(limpio.subarray(-4)).toEqual(Buffer.from([9, 8, 0xff, 0xd9]));
});

test('CA-BP11 elimina chunks PNG de texto y conserva el contenido comprimido', () => {
  const chunk = (tipo: string, datos: string) => {
    const bytes = Buffer.from(datos);
    const resultado = Buffer.alloc(bytes.length + 12);
    resultado.writeUInt32BE(bytes.length, 0); resultado.write(tipo, 4, 'ascii'); bytes.copy(resultado, 8);
    return resultado;
  };
  const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', 'head'),
    chunk('tEXt', 'private metadata'), chunk('IDAT', 'pixels'), chunk('IEND', '')]);
  const limpio = quitarMetadatosPng(png);
  expect(limpio.includes(Buffer.from('private metadata'))).toBe(false);
  expect(limpio.includes(Buffer.from('pixels'))).toBe(true);
});

test('CA-BP11 sanitiza cada recurso visual de enunciado y alternativa', () => {
  const imagen = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=';
  const visuales = sanitizarVisuales({ enunciado: [{ tipo: 'imagen', mime: 'image/png', datos: imagen, textoAlternativo: 'Gráfico sintético' }],
    alternativas: { A: [{ tipo: 'formula', texto: 'x+1' }] } });
  expect(visuales).toMatchObject({ enunciado: [{ tipo: 'imagen', textoAlternativo: 'Gráfico sintético' }],
    alternativas: { A: [{ tipo: 'formula', texto: 'x+1' }] } });
});

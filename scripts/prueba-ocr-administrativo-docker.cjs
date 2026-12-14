const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { execFile } = require('node:child_process');
const { mkdtemp, rm, writeFile, stat } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { loadImage } = require('@napi-rs/canvas');

const appRequire = createRequire('/app/package.json');
const PDFDocument = appRequire('pdfkit');
const { createCanvas } = appRequire('@napi-rs/canvas');
const { PDFParse } = appRequire('pdf-parse');
const standardFontDataPath = `${path.resolve(path.dirname(appRequire.resolve('pdfjs-dist/legacy/build/pdf.mjs')), '../../standard_fonts').split(path.sep).join('/')}/`;
const { ExtractorPdfAdministrativoAdapter } = appRequire('/app/dist/modules/banco-preguntas/infraestructura/extractor-pdf-administrativo.adapter.js');
const { TesseractOcrAdapter } = appRequire('/app/dist/modules/banco-preguntas/infraestructura/tesseract-ocr.adapter.js');
const { proponerPreguntasDesdeTextoLocal } = appRequire('/app/dist/modules/banco-preguntas/aplicacion/procesar-entrega-preguntas.use-case.js');

function crearPdf(dibujar) {
  return new Promise((resolve, reject) => {
    const documento = new PDFDocument({ autoFirstPage: false });
    const partes = [];
    documento.on('data', parte => partes.push(parte));
    documento.once('end', () => resolve(Buffer.concat(partes)));
    documento.once('error', reject);
    dibujar(documento);
    documento.end();
  });
}

function ejecutar(archivo, argumentos, timeout = 20000) {
  return new Promise(resolve => execFile(archivo, argumentos, {
    timeout, env: { ...process.env, OMP_THREAD_LIMIT: '1', OMP_NUM_THREADS: '1' },
  }, (error, stdout = '', stderr = '') => resolve({
    stdout: String(stdout), stderr: String(stderr), codigo: error?.code ?? 0,
    senal: error?.signal ?? null, mensaje: error?.message ?? null,
  })));
}

async function diagnosticarImagen(png) {
  const temporal = await mkdtemp(path.join(os.tmpdir(), 'evalua-ocr-diagnostico-'));
  const archivo = path.join(temporal, 'pagina.png');
  try {
    await writeFile(archivo, png, { flag: 'wx' });
    if (process.env.OCR_DIAGNOSTICO_DIR) {
      const { mkdir } = require('node:fs/promises');
      await mkdir(process.env.OCR_DIAGNOSTICO_DIR, { recursive: true });
      await writeFile(path.join(process.env.OCR_DIAGNOSTICO_DIR, 'pagina-sintetica.png'), png);
    }
    const [version, idiomas, imagen, datos, statArchivo] = await Promise.all([
      ejecutar('tesseract', ['--version'], 5000), ejecutar('tesseract', ['--list-langs'], 5000),
      loadImage(png), ejecutar('tesseract', [archivo, 'stdout', '-l', 'spa', '--psm', '3']), stat(archivo),
    ]);
    return {
      version: version.stdout.split(/\r?\n/, 1)[0], idiomas: idiomas.stdout.trim().split(/\r?\n/),
      tessdataPrefix: process.env.TESSDATA_PREFIX ?? null, imagen: { ancho: imagen.width, alto: imagen.height,
        bytes: statArchivo.size, firma: png.subarray(0, 8).toString('hex') },
      ejecucion: { codigo: datos.codigo, senal: datos.senal, caracteres: datos.stdout.trim().length,
        muestra: datos.stdout.trim().slice(0, 300).replace(/\s+/g, ' '), stderr: datos.stderr.trim().slice(0, 1200),
        error: datos.mensaje },
    };
  } finally { await rm(temporal, { recursive: true, force: true }); }
}

async function crearExamenDigital() {
  return crearPdf(documento => {
    for (let pagina = 0; pagina < 5; pagina += 1) {
      documento.addPage({ size: 'LETTER', margin: 0 });
      documento.font('Helvetica-Bold').fontSize(10).text(`EXAMEN SINTETICO - PAGINA ${pagina + 1}`, 24, 16);
      if (pagina === 0) {
        documento.font('Helvetica').fontSize(7).text('FIGURA: triangulo y tabla sintetica de valores', 24, 30);
        documento.moveTo(260, 31).lineTo(270, 15).lineTo(280, 31).closePath().stroke();
        documento.rect(300, 22, 12, 10).stroke();
      }
      for (let columna = 0; columna < 2; columna += 1) {
        const x = columna === 0 ? 24 : 315;
        let y = 48;
        for (let indice = 1; indice <= 10; indice += 1) {
          const numero = pagina * 20 + columna * 10 + indice;
          documento.font('Helvetica-Bold').fontSize(8).text(`${numero}. Pregunta sintetica numero ${numero}`, x, y, { width: 270, lineBreak: false });
          y += 11;
          for (const alternativa of ['A', 'B', 'C', 'D', 'E']) {
            documento.font('Helvetica').fontSize(8).text(`${alternativa}) Alternativa ${alternativa} sintetica ${numero}`, x + 8, y, { width: 260, lineBreak: false });
            y += 9;
          }
          y += 3;
        }
      }
    }
  });
}

async function crearEscaneo(originalDigital) {
  // Rasterizar las páginas PDF ya compuestas con texto/figuras. @napi-rs/canvas en Alpine
  // puede carecer de fuentes del sistema; pintar texto con fillText produjo PNG blancos.
  const parser = new PDFParse({ data: new Uint8Array(originalDigital), isEvalSupported: false,
    standardFontDataUrl: standardFontDataPath });
  let imagenes;
  try {
    const captura = await parser.getScreenshot({ partial: [1, 2, 3, 4, 5], desiredWidth: 1600, imageBuffer: true });
    imagenes = captura.pages.map(pagina => Buffer.from(pagina.data));
  } finally { await parser.destroy(); }
  assert.equal(imagenes.length, 5, 'la rasterización debe producir las cinco páginas escaneadas');
  if (process.env.OCR_DIAGNOSTICO_DIR) {
    const { mkdir } = require('node:fs/promises');
    await mkdir(process.env.OCR_DIAGNOSTICO_DIR, { recursive: true });
    for (let indice = 0; indice < imagenes.length; indice += 1)
      await writeFile(path.join(process.env.OCR_DIAGNOSTICO_DIR, `pagina-${indice + 1}.png`), imagenes[indice]);
  }
  const pdf = await crearPdf(documento => imagenes.forEach(imagen => {
      documento.addPage({ size: 'LETTER', margin: 0 });
      documento.image(imagen, 0, 0, { width: 612, height: 792 });
    }));
  const primera = await loadImage(imagenes[0]);
  const canvasJpg = createCanvas(primera.width, primera.height);
  canvasJpg.getContext('2d').drawImage(primera, 0, 0);
  return { paginaPng: imagenes[0], paginaJpg: canvasJpg.toBuffer('image/jpeg'), pdf };
}

async function main() {
  const { stdout, stderr, codigo } = await ejecutar('tesseract', ['--list-langs'], 5000);
  assert.equal(codigo, 0, `No se pudo ejecutar Tesseract: ${stderr}`);
  assert.match(stdout, /\bspa\b/, `la imagen debe tener instalado el idioma español spa; idiomas: ${stdout}; stderr: ${stderr}`);

  const originalDigital = await crearExamenDigital();
  const { pdf: originalEscaneado, paginaPng, paginaJpg } = await crearEscaneo(originalDigital);
  assert.ok(originalEscaneado.length > 0, 'se conserva el PDF sintético original');
  assert.deepEqual([...paginaPng.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'la rasterización debe entregar PNG real');
  const textoDirecto = await new TesseractOcrAdapter().reconocer(paginaPng);
  if (!textoDirecto.length) {
    const diagnostico = await diagnosticarImagen(paginaPng);
    throw new Error(`Tesseract no produjo texto desde la PNG sintética. Diagnóstico: ${JSON.stringify(diagnostico)}`);
  }
  assert.match(textoDirecto, /Pregunta sintetica numero 1/i, 'Tesseract debe reconocer la pregunta sintética en PNG');
  const textoJpg = await new TesseractOcrAdapter().reconocer(paginaJpg);
  assert.match(textoJpg, /Pregunta sintetica numero 1/i, 'Tesseract debe reconocer la pregunta sintética en JPG');
  const parserDigital = new PDFParse({ data: new Uint8Array(originalDigital), isEvalSupported: false,
    standardFontDataUrl: standardFontDataPath });
  let caracteresDigitales;
  try { caracteresDigitales = (await parserDigital.getText({ partial: [1] })).pages[0]?.text.length ?? 0; }
  finally { await parserDigital.destroy(); }
  assert.ok(caracteresDigitales > 0, 'PDF digital sintético contiene texto extraíble antes de rasterizar');
  const unaColumna = createCanvas(760, 2070);
  unaColumna.getContext('2d').drawImage(await loadImage(paginaPng), 0, 0, 760, 2070, 0, 0, 760, 2070);
  const textoUnaColumna = await new TesseractOcrAdapter().reconocer(unaColumna.toBuffer('image/png'));
  assert.match(textoUnaColumna, /Pregunta sintetica numero 1/i, 'Tesseract debe reconocer una columna sintética');
  const propuestasUnaColumna = proponerPreguntasDesdeTextoLocal(textoUnaColumna, () => 'una-columna');
  const incompletasUnaColumna = propuestasUnaColumna.filter(propuesta => ['A','B','C','D','E'].some(letra =>
    !propuesta.contenido.alternativas?.[letra]?.trim()));
  assert.equal(propuestasUnaColumna.length, 10, `la página de una columna produjo ${propuestasUnaColumna.length}/10 preguntas`);
  assert.equal(incompletasUnaColumna.length, 0, 'las diez preguntas de una columna deben conservar A–E');
  console.log(`Tesseract directo: ${textoDirecto.slice(0, 180).replace(/\s+/g, ' ')}`);
  const inicio = Date.now();
  const texto = await new ExtractorPdfAdministrativoAdapter(new TesseractOcrAdapter()).extraer(originalEscaneado);
  if (process.env.OCR_DIAGNOSTICO_DIR) await writeFile(path.join(process.env.OCR_DIAGNOSTICO_DIR, 'texto-ocr.txt'), texto);
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => `pregunta-${Math.random()}`);
  const incompletas = propuestas.filter(propuesta => ['A', 'B', 'C', 'D', 'E'].some(letra =>
    !propuesta.contenido.alternativas?.[letra]?.trim()));
  const avisosVisuales = propuestas.filter(propuesta => propuesta.contenido.avisosExtraccion?.some(aviso =>
    /visual|gr[aá]fic|original|OCR/i.test(aviso)));
  const fieles = propuestas.filter(propuesta => {
    const numero = Number(/numero\s+(\d+)/i.exec(propuesta.contenido.enunciado)?.[1] ?? 0);
    const alternativas = propuesta.contenido.alternativas;
    return numero > 0 && ['A','B','C','D','E'].every(letra =>
      String(alternativas?.[letra] ?? '').includes(`Alternativa ${letra} sintetica ${numero}`));
  });
  const erroresFidelidad = propuestas.filter(propuesta => !fieles.includes(propuesta)).slice(0, 5).map(propuesta => ({
    enunciado: propuesta.contenido.enunciado.slice(0, 90),
    alternativas: Object.fromEntries(Object.entries(propuesta.contenido.alternativas ?? {}).map(([k,v]) => [k, String(v).slice(0, 60)])),
  }));
  const diagnosticoPropuestas = propuestas.filter(propuesta => incompletas.includes(propuesta)).map(propuesta => ({
    numero: /numero\s+(\d+)/i.exec(propuesta.contenido.enunciado)?.[1] ?? '?',
    presentes: Object.keys(propuesta.contenido.alternativas ?? {}),
    campos: Object.fromEntries(Object.entries(propuesta.contenido.alternativas ?? {}).map(([k,v]) => [k, String(v).slice(0, 45)])),
  }));
  console.log(JSON.stringify({ paginasPDF: 5, textoOCRCaracteres: texto.length,
    propuestas: propuestas.length,
    detectadas: propuestas.map(propuesta => /numero\s+(\d+)/i.exec(propuesta.contenido.enunciado)?.[1] ?? propuesta.contenido.enunciado.slice(0, 30)),
    incompletas: diagnosticoPropuestas }));

  if (propuestas.length !== 100) {
    console.error(`OCR reconoció ${texto.length} caracteres; muestra de líneas:\n${texto.split('\n').filter(Boolean).slice(0, 30).join('\n')}`);
  }
  assert.equal(propuestas.length, 100, `el OCR produjo ${propuestas.length}/100 preguntas`);
  assert.equal(incompletas.length, 0, `${incompletas.length} propuestas carecen de alguna alternativa A-E`);
  assert.equal(fieles.length, 100, `solo ${fieles.length}/100 propuestas son fieles: ${JSON.stringify(erroresFidelidad)}`);
  assert.ok(avisosVisuales.length > 0, 'debe advertir que el gráfico/tabla rasterizados requieren contraste con el original');
  assert.ok(propuestas.every(propuesta => propuesta.contenido.correcta === null), 'el OCR no asigna claves correctas');
  console.log(JSON.stringify({ resultado: 'PASS', tesseract: '5.5.1', idioma: 'spa', pdfDigitalCaracteres: caracteresDigitales,
    OCRpngCaracteres: textoDirecto.length, OCRjpgCaracteres: textoJpg.length, OCRunaColumnaCaracteres: textoUnaColumna.length,
    preguntasUnaColumna: propuestasUnaColumna.length, incompletasUnaColumna: incompletasUnaColumna.length,
    paginas: 5, columnas: 2, preguntasEsperadas: 100, preguntasExtraidas: propuestas.length,
    propuestasFieles: fieles.length, incompletas: incompletas.length, erroresFidelidad,
    propuestasConAvisoVisualOCR: avisosVisuales.length, clavesInventadas: 0,
    milisegundos: Date.now() - inicio, memoriaRssBytes: process.memoryUsage().rss,
    pdfOriginalConservadoBytes: originalEscaneado.length }));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

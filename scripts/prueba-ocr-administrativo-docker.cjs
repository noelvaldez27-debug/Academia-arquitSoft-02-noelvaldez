const assert = require('node:assert/strict');
const { createRequire } = require('node:module');

const appRequire = createRequire('/app/package.json');
const PDFDocument = appRequire('pdfkit');
const { PDFParse } = appRequire('pdf-parse');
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

async function crearEscaneo(pdfDigital) {
  const renderizador = new PDFParse({ data: new Uint8Array(pdfDigital), isEvalSupported: false });
  try {
    const info = await renderizador.getInfo();
    assert.equal(info.total, 5, 'el corpus sintético debe tener cinco páginas y dos columnas por página');
    const imagenes = [];
    for (let pagina = 1; pagina <= info.total; pagina += 1) {
      const render = (await renderizador.getScreenshot({ partial: [pagina], desiredWidth: 1600, imageBuffer: true })).pages[0];
      assert.ok(render?.data?.length, `no se rasterizó la página ${pagina}`);
      imagenes.push(Buffer.from(render.data));
    }
    return { paginaPng: imagenes[0], pdf: await crearPdf(documento => imagenes.forEach(imagen => {
      documento.addPage({ size: 'LETTER', margin: 0 });
      documento.image(imagen, 0, 0, { width: 612, height: 792 });
    })) };
  } finally {
    await renderizador.destroy();
  }
}

async function main() {
  const { stdout } = await new Promise((resolve, reject) => {
    const { execFile } = require('node:child_process');
    execFile('tesseract', ['--list-langs'], { timeout: 5000 }, (error, stdout, stderr) => {
      if (error) reject(new Error(`No se pudo ejecutar Tesseract: ${stderr || error.message}`));
      else resolve({ stdout });
    });
  });
  assert.match(stdout, /\bspa\b/, 'la imagen debe tener instalado el idioma español spa');

  const originalDigital = await crearExamenDigital();
  const { pdf: originalEscaneado, paginaPng } = await crearEscaneo(originalDigital);
  assert.ok(originalEscaneado.length > 0, 'se conserva el PDF sintético original');
  assert.deepEqual([...paginaPng.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'la rasterización debe entregar PNG real');
  const textoDirecto = await new TesseractOcrAdapter().reconocer(paginaPng);
  assert.ok(textoDirecto.length > 0, 'Tesseract debe ejecutarse y reconocer texto de la imagen PNG antes del flujo PDF');
  console.log(`Tesseract directo: ${textoDirecto.slice(0, 180).replace(/\s+/g, ' ')}`);
  const inicio = Date.now();
  const texto = await new ExtractorPdfAdministrativoAdapter(new TesseractOcrAdapter()).extraer(originalEscaneado);
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => `pregunta-${Math.random()}`);
  const incompletas = propuestas.filter(propuesta => ['A', 'B', 'C', 'D', 'E'].some(letra =>
    !propuesta.contenido.alternativas?.[letra]?.trim()));
  const avisosVisuales = propuestas.filter(propuesta => propuesta.contenido.avisosExtraccion?.some(aviso =>
    /visual|gr[aá]fic|original|OCR/i.test(aviso)));

  if (propuestas.length !== 100) {
    console.error(`OCR reconoció ${texto.length} caracteres; muestra de líneas:\n${texto.split('\n').filter(Boolean).slice(0, 30).join('\n')}`);
  }
  assert.equal(propuestas.length, 100, `el OCR produjo ${propuestas.length}/100 preguntas`);
  assert.equal(incompletas.length, 0, `${incompletas.length} propuestas carecen de alguna alternativa A-E`);
  assert.ok(avisosVisuales.length > 0, 'debe advertir que el gráfico/tabla rasterizados requieren contraste con el original');
  assert.ok(propuestas.every(propuesta => propuesta.contenido.correcta === null), 'el OCR no asigna claves correctas');
  console.log(JSON.stringify({ resultado: 'PASS', paginas: 5, columnas: 2, preguntasEsperadas: 100,
    preguntasExtraidas: propuestas.length, alternativasCompletas: propuestas.length - incompletas.length,
    propuestasConAvisoVisualOCR: avisosVisuales.length, clavesInventadas: 0,
    milisegundos: Date.now() - inicio, memoriaRssBytes: process.memoryUsage().rss,
    pdfOriginalConservadoBytes: originalEscaneado.length }));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

const fs = require('node:fs');
const path = require('node:path');

// Ejecuta el mismo caso de uso del endpoint antes de escribir el lote. El repositorio
// falso evita toda persistencia: aquí solo se ejercitan las validaciones de aplicación.
require('ts-node/register/transpile-only');
const { CargarPreguntasTextoSimulacroUseCase } = require('../src/modules/banco-preguntas/aplicacion/cargar-preguntas-texto-simulacro.use-case');

const archivo = path.resolve(__dirname, '../pruebas/fixtures/preguntas-practica-unsch-2027-i.json');
const salida = path.resolve(__dirname, '../pruebas/fixtures/preguntas-unsch-corregido-final.json');
const distribucion = [
  ['razonamiento-verbal', 6], ['lenguaje', 6], ['literatura', 6], ['razonamiento-matematico', 6],
  ['aritmetica', 6], ['algebra', 4], ['geometria', 4], ['trigonometria', 4], ['fisica', 6],
  ['quimica', 6], ['biologia', 6], ['anatomia', 6], ['historia-universal', 6],
  ['historia-del-peru', 6], ['geografia', 6], ['economia', 6], ['civica', 5], ['actualidad', 5],
];
// IDs leídos en modo READ ONLY de evalua_net mediante Docker Compose el 2026-12-14.
// Corresponden al plan común 858c8587-e853-46ad-84a2-e26983277273,
// ciclo Verano Enero - Marzo 2027 y semana 1. El esquema vigente no asigna
// sede a esta planificación común; los límites de entrega sí siguen por sede.
const temasPlanificados = {
  'razonamiento-verbal': 'fecdf41c-fba5-45b4-ac4f-8c3823a44c4b',
  lenguaje: '6fb2d9e6-7b87-4706-ad00-d02cf04ec937',
  literatura: '7ef96734-6929-4ec3-9e6c-a31b682fd0e1',
  'razonamiento-matematico': 'f0dc9b3e-8297-42c6-bb38-c497c4fcd807',
  aritmetica: '9701d020-f2c2-4cd7-8393-d1bd4bb84204',
  algebra: '12f7d2f5-28ac-4b88-94cc-59cc3f360a48',
  geometria: '6853d4e6-66ad-4b2f-98f2-2261cd16e9b8',
  trigonometria: '4d5e918e-74e1-49fd-92b8-7f93a9a4238c',
  fisica: 'c7ef7fba-0fe7-40ef-b52b-26dad293bc54',
  quimica: '7d36b1cf-a68f-400e-a35c-31f89a4b8bb1',
  biologia: '73404ed4-e6ed-4db9-8610-c4035b66971d',
  anatomia: '0cfb9898-ce20-4184-a0fb-55e79f66cc3a',
  'historia-universal': '5f75d2f2-9e78-4597-977d-1fade12fe83e',
  'historia-del-peru': '4485f578-0b7b-46e5-93db-a1cff24cd1aa',
  geografia: '79e55eba-b243-47c3-8646-dc8f4ffa8418',
  economia: 'a1b88971-a8ad-48ef-8fa2-8560c5a29dcd',
  civica: '562e6f10-004e-43b9-baa4-ff6d3dd0e205',
};

function normalizar(texto) {
  return texto.normalize('NFKC').toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function validar(preguntas) {
  if (!Array.isArray(preguntas) || preguntas.length !== 100) throw new Error('El lote debe contener exactamente 100 preguntas.');
  const categorias = [];
  for (const [codigo, cantidad] of distribucion) for (let i = 0; i < cantidad; i += 1) categorias.push(codigo);
  const claves = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  const enunciados = new Set();
  let racha = 0;
  let anterior = '';

  preguntas.forEach((pregunta, indice) => {
    const numero = indice + 1;
    if (pregunta.orden !== numero || pregunta.categoriaId !== categorias[indice] || pregunta.revisionExplicita !== true) {
      throw new Error(`Pregunta ${numero}: orden, categoría RF50 o revisión explícita inválidos.`);
    }
    const contenido = pregunta.contenido;
    const temaEsperado = pregunta.categoriaId === 'biologia' && [57, 58].includes(numero)
      ? '1432fb2b-f8c7-4985-953e-8126a38e929c'
      : temasPlanificados[pregunta.categoriaId];
    if (numero <= 95 && contenido?.temaId !== temaEsperado) {
      throw new Error(`Pregunta ${numero}: falta el tema planificado válido para ${pregunta.categoriaId}.`);
    }
    if (numero > 95 && contenido?.temaId !== undefined) {
      throw new Error(`Actualidad ${numero}: no debe llevar tema académico.`);
    }
    if (!contenido || typeof contenido.enunciado !== 'string' || !contenido.enunciado.trim() ||
        !contenido.alternativas || Object.keys(contenido.alternativas).length !== 5 ||
        !['A', 'B', 'C', 'D', 'E'].every(letra => typeof contenido.alternativas[letra] === 'string' && contenido.alternativas[letra].trim()) ||
        !['A', 'B', 'C', 'D', 'E'].includes(contenido.correcta)) {
      throw new Error(`Pregunta ${numero}: enunciado, cinco alternativas o clave inválidos.`);
    }
    if (pregunta.contenido.visuales !== undefined || contenido.enunciado.trim().length > 12_000 ||
        Object.values(contenido.alternativas).some(opcion => opcion.trim().length > 2_000)) {
      throw new Error(`Pregunta ${numero}: este endpoint acepta solo texto y limita enunciado/alternativas.`);
    }
    const opciones = ['A', 'B', 'C', 'D', 'E'].map(letra => normalizar(contenido.alternativas[letra]));
    if (new Set(opciones).size !== 5) throw new Error(`Pregunta ${numero}: las alternativas no son distintas según la normalización backend.`);
    const firma = normalizar(contenido.enunciado);
    if (enunciados.has(firma)) throw new Error(`Pregunta ${numero}: enunciado duplicado según la normalización backend.`);
    enunciados.add(firma);

    claves[contenido.correcta] += 1;
    racha = contenido.correcta === anterior ? racha + 1 : 1;
    anterior = contenido.correcta;
    if (racha > 3) throw new Error(`Pregunta ${numero}: más de tres claves iguales consecutivas.`);

    if (numero >= 96) {
      const actualidad = pregunta.actualidad;
      const fecha = Date.parse(actualidad?.publicadaEn ?? '');
      if (!actualidad || typeof actualidad.fuenteUrl !== 'string' || !/^https:\/\//i.test(actualidad.fuenteUrl) ||
          !Number.isFinite(fecha) || fecha > Date.now() || typeof actualidad.sustento !== 'string' || !actualidad.sustento.trim()) {
        throw new Error(`Actualidad ${numero}: fuente HTTPS, fecha válida y sustento son obligatorios.`);
      }
    } else if (pregunta.actualidad !== undefined) {
      throw new Error(`Pregunta ${numero}: metadatos de Actualidad fuera de su categoría RF50.`);
    }
  });

  if (Object.values(claves).some(cantidad => cantidad < 10)) throw new Error('Se requieren al menos diez respuestas correctas por letra.');
  return claves;
}

async function validarConCasoDeUsoBackend(preguntas) {
  let recibido;
  const repositorioSinPersistencia = {
    async cargar(input) {
      recibido = input;
      return { total: 100, duracionMinutos: 1440, preguntaIds: Array.from({ length: 100 }, (_, i) => `validacion-${i + 1}`), duplicada: false };
    },
  };
  const loteBackend = preguntas.map(pregunta => ({
    ...pregunta,
    ...(pregunta.actualidad && {
      actualidad: { ...pregunta.actualidad, publicadaEn: new Date(pregunta.actualidad.publicadaEn) },
    }),
  }));
  await new CargarPreguntasTextoSimulacroUseCase(repositorioSinPersistencia)
    .ejecutar({ id: '12', permiso: 'sede', sedeId: '3' }, 'validacion-local-sin-persistencia', loteBackend);
  if (!recibido || recibido.preguntas.length !== 100) throw new Error('El caso de uso backend no aceptó el lote completo.');
}

const preguntas = JSON.parse(fs.readFileSync(archivo, 'utf8'));

// Corrige los ítems cuyo tema semanal no quedaba representado por su enunciado.
const corregidas = {
  25: ['En el conjunto A = {2, 4, 6, 8}, ¿cuántos elementos tiene A?', ['4', '2', '3', '5', '8']],
  26: ['¿Cuántos subconjuntos tiene un conjunto con 5 elementos?', ['32', '10', '16', '25', '64']],
  27: ['Si A={1,2,3} y B={3,4}, ¿cuál es A∩B?', ['{3}', '{1,2}', '{3,4}', '{1,2,3,4}', '∅']],
  28: ['Si A={a,b,c,d} y B={c,d,e}, ¿cuántos elementos tiene A∪B?', ['5', '3', '4', '6', '7']],
  29: ['Si A={1,2,3,4} y B={2,4}, ¿cuál es A−B?', ['{1,3}', '{2,4}', '{1,2,3,4}', '{3,4}', '∅']],
  30: ['Si n(A)=12, n(B)=9 y n(A∩B)=4, ¿cuánto vale n(A∪B)?', ['17', '13', '15', '16', '21']],
  31: ['¿Cuál es el desarrollo de (x + 3)(x + 2)?', ['x² + 5x + 6', 'x² + 6x + 5', 'x² + x + 6', 'x² + 5', 'x² + 6']],
  32: ['¿Qué expresión es equivalente a x² − 9?', ['(x − 3)(x + 3)', '(x − 9)(x + 1)', '(x − 3)²', '(x + 9)(x − 1)', 'x(x − 9)']],
  33: ['Al reducir 3a + 2a − a + 4, se obtiene:', ['4a + 4', '5a + 4', '6a + 4', '4a + 6', 'a + 4']],
  34: ['¿Cuál es el valor de 2x + 3y cuando x=2 e y=1?', ['7', '5', '6', '8', '9']],
  36: ['El segmento AB mide 14 cm y M es su punto medio. ¿Cuánto mide AM?', ['7 cm', '5 cm', '6 cm', '8 cm', '14 cm']],
  38: ['Dos ángulos adyacentes forman una línea recta. Si uno mide 112°, ¿cuánto mide el otro?', ['68°', '58°', '62°', '72°', '78°']],
  49: ['Un material conserva su volumen, pero adopta la forma del recipiente. ¿En qué estado está?', ['Líquido', 'Sólido', 'Gaseoso', 'Plasma', 'Coloidal']],
  53: ['¿Qué cambio de la materia es un fenómeno físico?', ['Fusión del hielo', 'Oxidación del hierro', 'Combustión de papel', 'Fermentación', 'Digestión']],
  54: ['Una muestra tiene masa de 30 g y volumen de 10 cm³. ¿Cuál es su densidad?', ['3 g/cm³', '1 g/cm³', '2 g/cm³', '10 g/cm³', '20 g/cm³']],
  69: ['¿Qué característica distingue principalmente al Paleolítico?', ['Herramientas de piedra tallada', 'Agricultura intensiva', 'Escritura alfabética', 'Moneda acuñada', 'Ciudades industriales']],
  70: ['¿Qué práctica se asocia al proceso de sedentarización del Neolítico?', ['Agricultura y domesticación', 'Caza exclusiva de megafauna', 'Uso de escritura cuneiforme', 'Metalurgia del hierro', 'Navegación oceánica']],
  71: ['¿Qué expresión cultural aparece en numerosas sociedades prehistóricas?', ['Pintura rupestre', 'Imprenta', 'Periódico', 'Fotografía', 'Cine sonoro']],
  73: ['La teoría de Alex Hrdlička relaciona el poblamiento americano con el ingreso desde Asia por:', ['Estrecho de Bering', 'Canal de Suez', 'Estrecho de Gibraltar', 'Canal de Panamá', 'Mar Mediterráneo']],
  74: ['Durante las glaciaciones, el descenso del nivel del mar favoreció la migración por:', ['Un puente terrestre en Beringia', 'Una ruta ferroviaria', 'Un canal artificial', 'La corriente del Golfo', 'El istmo de Suez']],
  75: ['¿Qué modo de vida se atribuye a los primeros grupos humanos que llegaron a América?', ['Cazador y recolector', 'Industrial y urbano', 'Agricultor mecanizado', 'Comerciante marítimo estatal', 'Escriba de ciudades']],
  76: ['¿Qué conjunto de evidencias ayuda a estudiar el poblamiento temprano de América?', ['Restos arqueológicos y fechados', 'Crónicas digitales contemporáneas', 'Registros de imprenta', 'Mapas satelitales antiguos', 'Censos coloniales exclusivamente']],
  77: ['La ruta de Beringia conectaba, durante periodos de bajo nivel marino:', ['Siberia y Alaska', 'Europa y África', 'Australia y Japón', 'India y Madagascar', 'Antártida y Patagonia']],
  78: ['Al estudiar teorías sobre el poblamiento americano, una explicación científica debe contrastarse con:', ['Evidencias arqueológicas y cronológicas', 'Preferencias personales', 'Leyendas sin contexto', 'Opiniones sin fuente', 'Únicamente mapas modernos']],
  82: ['En un mapa, ¿qué elemento explica el significado de los símbolos usados?', ['La leyenda', 'La escala numérica', 'El meridiano de origen', 'La coordenada UTM', 'La equidistancia']],
  83: ['¿Para qué sirve una proyección cartográfica?', ['Representar la superficie curva terrestre en un plano', 'Medir directamente la profundidad oceánica', 'Determinar la hora local sin coordenadas', 'Sustituir todos los símbolos de la leyenda', 'Eliminar toda distorsión del mapa']],
  85: ['Una necesidad humana se entiende como:', ['Una carencia que impulsa a buscar satisfacción', 'Un recurso natural ilimitado', 'Un precio fijado por el Estado', 'Una mercancía siempre gratuita', 'Una actividad exclusiva de empresas']],
  86: ['¿Cuál es un ejemplo de necesidad primaria?', ['Alimentación', 'Coleccionar obras de lujo', 'Viajar por ocio', 'Comprar un artículo decorativo', 'Asistir a un espectáculo']],
  87: ['Las necesidades humanas suelen considerarse múltiples porque:', ['Las personas pueden experimentar diversos deseos y carencias', 'Cada persona tiene exactamente una necesidad', 'No cambian con el contexto', 'Solo existen cuando hay dinero', 'Son idénticas en importancia para todos']],
  88: ['La clasificación de necesidades en primarias y secundarias considera principalmente:', ['Su importancia para la subsistencia y bienestar', 'El color de los bienes', 'El número de productores', 'La distancia al mercado', 'La moneda de pago']],
  89: ['¿Qué ejemplo corresponde a una necesidad secundaria?', ['Acceder a actividades recreativas', 'Beber agua para evitar la deshidratación', 'Respirar aire', 'Alimentarse para subsistir', 'Protegerse del frío extremo']],
  90: ['La satisfacción de una necesidad puede variar entre personas y sociedades porque depende, entre otros factores, de:', ['La cultura y las circunstancias', 'Una regla idéntica e inmutable', 'La ausencia total de preferencias', 'El mismo ingreso para todos', 'La eliminación de toda escasez']],
  91: ['La persona es considerada un ser social porque:', ['Se desarrolla mediante relaciones e interacción con otras personas', 'Vive siempre aislada de la comunidad', 'Carece de identidad cultural', 'No aprende normas de convivencia', 'No participa en grupos']],
  92: ['¿Cuál suele ser el primer agente de socialización de una persona?', ['La familia', 'La bolsa de valores', 'El tribunal electoral', 'El banco central', 'El municipio exclusivamente']],
  93: ['Las normas de convivencia en una sociedad sirven principalmente para:', ['Orientar conductas y facilitar la vida común', 'Eliminar toda diversidad personal', 'Sustituir los vínculos sociales', 'Impedir cualquier cooperación', 'Garantizar que no existan conflictos nunca']],
  94: ['La identidad personal se forma, entre otros elementos, mediante:', ['La interacción social y la cultura', 'El aislamiento absoluto', 'La ausencia de experiencias', 'La negación de toda pertenencia', 'La falta de comunicación']],
  95: ['¿Cuál es un ejemplo de responsabilidad en la convivencia social?', ['Respetar acuerdos comunes y los derechos ajenos', 'Impedir la participación de otros', 'Ignorar todas las normas compartidas', 'Excluir a quien piensa distinto', 'Evitar toda cooperación']],
};
for (const [numeroTexto, [enunciado, opciones]] of Object.entries(corregidas)) {
  const pregunta = preguntas[Number(numeroTexto) - 1];
  const letras = ['A', 'B', 'C', 'D', 'E'];
  const correcta = pregunta.contenido.correcta;
  const respuestas = opciones.slice();
  const correctaTexto = respuestas.shift();
  const alternativas = {};
  let indice = 0;
  for (const letra of letras) alternativas[letra] = letra === correcta ? correctaTexto : respuestas[indice++];
  pregunta.contenido = { enunciado, alternativas, correcta };
}
for (const pregunta of preguntas.slice(0, 95)) {
  pregunta.contenido.temaId = pregunta.categoriaId === 'biologia' && [57, 58].includes(pregunta.orden)
    ? '1432fb2b-f8c7-4985-953e-8126a38e929c'
    : temasPlanificados[pregunta.categoriaId];
}

// El validador backend elimina signos de operación al comparar alternativas.
// Se ajustan distractores que eran diferentes visualmente, pero colisionaban tras esa normalización.
preguntas[31].contenido.alternativas.A = '(x − 9)(x + 2)';
preguntas[33].contenido.alternativas.C = '9a + 4';
preguntas[47].contenido.alternativas.A = 'F es el cociente de m entre a.';
preguntas[47].contenido.alternativas.B = 'F es el cociente de a entre m.';
preguntas[47].contenido.alternativas.D = 'F es la suma de m y a.';
preguntas[47].contenido.alternativas.E = 'F es la diferencia de m y a.';

const claves = validar(preguntas);
validarConCasoDeUsoBackend(preguntas).then(() => {
  fs.writeFileSync(salida, `${JSON.stringify(preguntas, null, 2)}\n`, 'utf8');
  console.log(`Archivo final escrito tras validar el caso de uso backend: ${salida}; ${preguntas.length} preguntas RF50; claves ${JSON.stringify(claves)}.`);
}).catch(error => {
  console.error(`El backend rechazó el lote; el JSON no se escribió: ${error.message}`);
  process.exitCode = 1;
});

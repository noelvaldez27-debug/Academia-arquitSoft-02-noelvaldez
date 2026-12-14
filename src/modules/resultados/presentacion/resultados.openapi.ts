const texto = { type: 'string' };
const conteo = { type: 'integer', minimum: 0 };
const totales = { correctas: conteo, incorrectas: conteo, omitidas: conteo };

function json(properties: Record<string, object>) {
  return { 'application/json': { schema: { type: 'object', required: Object.keys(properties), properties } } };
}

const curso = json({ cursoId: texto, cursoNombre: { ...texto, nullable: true }, ...totales })['application/json'].schema;

export const rutasOpenApiResultados = {
  '/api/v1/resultados/simulacros/{id}/solucionario': {
    get: {
      tags: ['Procesamiento de Resultados'],
      summary: 'Consultar el solucionario integral después del cierre global',
      description: 'Disponible para participantes y personal autorizado por rol y sede. Usa exclusivamente el snapshot publicado, con 100 preguntas en orden RF50. Nunca se incluye en el examen ni antes del cierre global.',
      security: [{ bearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: texto }],
      responses: {
        200: { description: 'Solucionario congelado con alternativas, claves, sustento y elementos visuales cuando existan', content: json({
          simulacroId: texto, nombre: texto, sedeId: texto,
          preguntas: { type: 'array', minItems: 100, maxItems: 100, items: { type: 'object', required: [
            'numero','preguntaId','categoriaId','categoria','enunciado','alternativas','correcta',
          ], properties: { numero: { type: 'integer', minimum: 1, maximum: 100 }, preguntaId: texto,
            categoriaId: texto, categoria: texto, enunciado: texto,
            alternativas: { type: 'object', required: ['A','B','C','D','E'], properties: { A: texto, B: texto, C: texto, D: texto, E: texto } },
            correcta: { ...texto, enum: ['A','B','C','D','E'] }, sustento: texto, visuales: { type: 'object' },
          } } },
        }) },
        401: { description: 'Sesión inválida o cuenta inactiva' },
        403: { description: 'Rol o sede sin autorización' },
        404: { description: 'Simulacro inexistente o estudiante sin intento calificado' },
        409: { description: 'Periodo o cierre global pendiente, o snapshot inválido' },
        503: { description: 'Consulta temporalmente no disponible' },
      },
    },
  },
  '/api/v1/resultados/simulacros/{id}/solucionario/pdf': {
    get: {
      tags: ['Procesamiento de Resultados'],
      summary: 'Descargar el solucionario autorizado en PDF A4',
      description: 'Genera el archivo bajo demanda desde el snapshot congelado, únicamente después del cierre global y con las mismas reglas de participación, rol y sede que el solucionario interactivo. No se almacena en caché.',
      security: [{ bearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: texto }],
      responses: {
        200: { description: 'Archivo PDF con las 100 preguntas RF50, claves y resumen', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } }, headers: { 'Cache-Control': { schema: texto } } },
        401: { description: 'Sesión inválida o cuenta inactiva' },
        403: { description: 'Rol o sede sin autorización' },
        404: { description: 'Simulacro inexistente o estudiante sin intento' },
        409: { description: 'Cierre global pendiente o snapshot inválido' },
        503: { description: 'Generación temporalmente no disponible' },
      },
    },
  },
  '/api/v1/resultados/{id}': {
    get: {
      tags: ['Procesamiento de Resultados'],
      summary: 'Consultar la calificación propia por identificador del examen',
      security: [{ bearerAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: texto }],
      responses: {
        200: { description: 'Calificación individual', content: json({
          estado: { ...texto, enum: ['PROCESADO'] }, examenId: texto, simulacroId: texto,
          esDemostracion: { type: 'boolean', description: 'Marca explícita de resultado de demostración.' },
          puntaje: { type: 'number', minimum: 0, maximum: 1000, multipleOf: 0.01 },
          ...totales, porCurso: { type: 'array', items: curso },
        }) },
        202: { description: 'Calificación pendiente', headers: { 'Retry-After': { schema: { type: 'integer' } } },
          content: json({ estado: { ...texto, enum: ['PENDIENTE'] }, examenId: texto }) },
        401: { description: 'Sesión inválida o cuenta inactiva' },
        403: { description: 'La consulta requiere el rol postulante' },
        404: { description: 'Examen sin cierre, ajeno o inexistente' },
        503: { description: 'Consulta temporalmente no disponible' },
      },
    },
  },
};

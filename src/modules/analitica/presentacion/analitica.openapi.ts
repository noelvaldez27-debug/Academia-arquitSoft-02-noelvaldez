const texto = { type: 'string' };
const entero = { type: 'integer', minimum: 0 };
const fecha = { ...texto, format: 'date-time' };
const conteos = { correctas: entero, incorrectas: entero, omitidas: entero };
const tasa = { type: 'number', minimum: 0, maximum: 100, multipleOf: 0.01 };
const indicadores = { ...conteos, total: entero, tasaAciertos: tasa, tasaErrores: tasa, tasaOmisiones: tasa };
const listaTexto = { type: 'array', items: texto };

export const esquemaCursos = {
  type: 'object',
  properties: { cursoId: texto, ...conteos, total: entero, desempeno: tasa },
};

export function operacionAnalitica(summary: string, schema: object) {
  return {
    summary,
    tags: ['Analitica del Estudiante'],
    security: [{ bearerAuth: [] }],
    responses: {
      200: { description: 'Consulta completada', content: { 'application/json': { schema } } },
      400: { description: 'Parametros invalidos' },
      401: { description: 'Sesion invalida o ausente' },
      403: { description: 'Permiso insuficiente' },
      500: { description: 'Error interno' },
    },
  };
}

const baseRecomendacionDemostracion = operacionAnalitica('Consultar recomendación separada para un resultado de demostración propio', {
  type: 'object', properties: {
    estado: { ...texto, enum: ['vigente', 'sin_prioridades', 'evidencia_insuficiente'] },
    esDemostracion: { type: 'boolean', enum: [true] }, origen: { ...texto, enum: ['ia', 'local'] },
    proveedor: { ...texto, enum: ['GEMINI', 'SIMULADO', 'LOCAL', 'DESCONOCIDO'] },
    cursos: { type: 'array', items: texto }, contenido: texto, generadaEn: fecha, versionReglas: entero,
  },
});
const operacionRecomendacionDemostracion = {
  ...baseRecomendacionDemostracion,
  responses: { ...baseRecomendacionDemostracion.responses,
    404: { description: 'No existe una calificación de demostración propia para el simulacro.' } },
};

export const rutasOpenApiAnalitica = {
  '/api/v1/analitica/estadisticas': {
    get: {
      ...operacionAnalitica('Consultar exposiciones evaluadas por curso, tema y versión histórica de pregunta', {
        type: 'object',
        properties: {
          esDemostracion: { type: 'boolean', description: 'Verdadero si la consulta explícita incluye un simulacro de demostración; las agregaciones generales omiten esas filas.' },
          intentosSinSedeHistorica: entero,
          porCurso: lista({ cursoId: texto, ...indicadores }),
          porTema: lista({ cursoId: texto, temaId: { ...texto, nullable: true },
            nombresHistoricos: listaTexto, ...indicadores }),
          porPregunta: lista({ cursoId: texto, preguntaId: texto, enunciado: { ...texto, nullable: true },
            versionesSimulacro: listaTexto, ...indicadores }),
        },
      }),
      parameters: ['simulacroId', 'cursoId', 'temaId', 'preguntaId', 'sedeId'].map(name => ({
        name, in: 'query', schema: texto, ...(name === 'temaId' && { description: 'Usa sin-clasificar para temas desconocidos.' }),
      })),
    },
  },
  '/api/v1/analitica/mi-historial': {
    get: operacionAnalitica('Consultar historial y desempeno propios', {
      type: 'object',
      properties: {
        historial: { type: 'array', items: { type: 'object', properties: {
          simulacroId: texto, simulacroNombre: texto, esDemostracion: { type: 'boolean' }, fecha,
          puntaje: { type: 'number', minimum: 0, maximum: 1000 }, ...conteos,
        } } },
        porCurso: { type: 'array', items: esquemaCursos },
      },
    }),
  },
  '/api/v1/analitica/mi-recomendacion': {
    post: operacionAnalitica('Obtener o generar la recomendacion propia', {
      type: 'object',
      properties: {
        estado: { ...texto, enum: ['vigente', 'sin_prioridades', 'evidencia_insuficiente'] },
        origen: { ...texto, enum: ['ia', 'local'] },
        proveedor: { ...texto, enum: ['GEMINI', 'SIMULADO', 'LOCAL', 'DESCONOCIDO'] },
        cursos: { type: 'array', items: texto },
        contenido: texto, generadaEn: fecha, versionReglas: entero,
      },
    }),
  },
  '/api/v1/analitica/mi-recomendacion/demostracion/{simulacroId}': {
    post: {
      ...operacionRecomendacionDemostracion,
      parameters: [{ name: 'simulacroId', in: 'path', required: true, schema: texto }],
    },
  },
};

function lista(properties: object) {
  return { type: 'array', items: { type: 'object', properties } };
}

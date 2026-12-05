const texto = { type: 'string' };
const alternativas = {
  type: 'object',
  required: ['A', 'B', 'C', 'D', 'E'],
  additionalProperties: false,
  properties: { A: texto, B: texto, C: texto, D: texto, E: texto },
};
const elementoVisual = {
  oneOf: [
    { type: 'object', required: ['tipo', 'texto'], properties: { tipo: { type: 'string', enum: ['formula', 'diagrama-textual'] }, texto } },
    { type: 'object', required: ['tipo', 'filas'], properties: { tipo: { type: 'string', enum: ['tabla'] }, filas: { type: 'array', maxItems: 30, items: { type: 'array', maxItems: 12, items: texto } } } },
    { type: 'object', required: ['tipo', 'mime', 'datos', 'textoAlternativo'], properties: {
      tipo: { type: 'string', enum: ['imagen', 'diagrama'] }, mime: { type: 'string', enum: ['image/png', 'image/jpeg'] },
      datos: { type: 'string', format: 'byte', maxLength: 700000 }, textoAlternativo: { ...texto, maxLength: 240 },
    } },
  ],
};
const visuales = { type: 'object', properties: {
  enunciado: { type: 'array', maxItems: 20, items: elementoVisual },
  alternativas: { type: 'object', properties: Object.fromEntries(['A','B','C','D','E'].map(k => [k, { type: 'array', maxItems: 20, items: elementoVisual }])) },
} };
const contenidoPregunta = {
  type: 'object',
  required: ['enunciado', 'alternativas', 'correcta'],
  properties: { enunciado: texto, alternativas, correcta: { ...texto, enum: alternativas.required }, visuales,
    temaId: { ...texto, nullable: true, description: 'Tema activo del mismo curso. El valor null retira la clasificación.' } },
};

export function operacionBanco(
  summary: string, codigo: number, parametros: string[] = [], body?: object, respuesta?: object,
) {
  return {
    tags: ['Banco de Preguntas'],
    summary,
    security: [{ bearerAuth: [] }],
    parameters: parametros.map(name => ({ name, in: 'path', required: true, schema: texto })),
    ...(body && { requestBody: { required: true, content: { 'application/json': { schema: body } } } }),
    responses: {
      [codigo]: {
        description: 'Operación completada',
        ...(respuesta && { content: { 'application/json': { schema: respuesta } } }),
      },
      400: { description: 'Solicitud inválida' },
      401: { description: 'Sesión inválida o ausente' },
      403: { description: 'Permiso insuficiente' },
      404: { description: 'Recurso no encontrado' },
      409: { description: 'Conflicto con el estado actual' },
      500: { description: 'Error interno' },
    },
  };
}

const curso = { type: 'object', required: ['nombre'], properties: { nombre: texto } };
const pregunta = {
  ...contenidoPregunta,
  properties: { ...contenidoPregunta.properties, id: texto, cursoId: texto,
    habilitada: { type: 'boolean' }, propuestaId: { ...texto, nullable: true } },
};
const autorizacion = {
  type: 'object',
  required: ['estado'],
  properties: {
    estado: { ...texto, enum: ['AUTORIZADA', 'REVOCADA'] },
    alcance: { type: 'array', items: { ...texto, enum: ['texto', 'adjunto'] } },
    contenidoApto: { type: 'boolean', description: 'El administrador verificó permisos y ausencia de datos personales, credenciales y contenido confidencial.' },
  },
};
const configuracionSimulacro = {
  type: 'object',
  required: ['nombre', 'duracionMinutos', 'preguntas'],
  properties: { nombre: { type: 'string', minLength: 1 }, duracionMinutos: { type: 'integer', minimum: 1 },
    sedeId: { type: 'string', pattern: '^[1-9]\\d*$' },
    preguntas: { type: 'array', uniqueItems: true, items: texto } },
};
function listadoBanco(titulo: string, propiedades: object, parametros: string[] = [], busqueda = false) {
  const operacion = operacionBanco(titulo, 200, parametros, undefined, {
    type: 'object', properties: {
      datos: { type: 'array', items: { type: 'object', properties: propiedades } },
      pagina: { type: 'integer' }, hayMas: { type: 'boolean' },
    },
  });
  return { ...operacion, parameters: [...operacion.parameters,
    { name: 'pagina', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 10000 } },
    { name: 'limite', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    ...(busqueda ? [{ name: 'q', in: 'query', schema: { type: 'string', maxLength: 160 } }] : []),
  ] };
}

const listadoSeparatas = listadoBanco('Consultar separatas según autoría o alcance general', {
  id: texto, cursoId: texto, estado: texto, mime: texto,
});
const rutasOpenApiBancoCompleto = {
  '/api/banco-preguntas/mi-curso': {
    get: operacionBanco('Consultar el curso oficial principal del docente autenticado', 200, [], undefined, {
      type: 'object', required: ['id', 'nombre'], properties: { id: texto, nombre: texto },
    }),
  },
  '/api/banco-preguntas/separatas': {
    get: { ...listadoSeparatas, parameters: [...listadoSeparatas.parameters,
      { name: 'cursoId', in: 'query', schema: texto },
      { name: 'estado', in: 'query', schema: { ...texto, enum: ['SUBIDA', 'EN_EXTRACCION', 'TEXTO_EXTRAIDO', 'PREGUNTAS_PROPUESTAS', 'ERROR_EXTRACCION'] } },
    ] },
  },
  '/api/banco-preguntas/cursos/{cursoId}/docentes': {
    get: listadoBanco('Listar docentes asignados como administrador general', { id: texto }, ['cursoId']),
  },
  '/api/banco-preguntas/cursos/{cursoId}/temas': {
    get: operacionBanco('Listar temas activos del curso', 200, ['cursoId']),
    post: operacionBanco('Crear un tema como administrador general', 201, ['cursoId'], curso),
  },
  '/api/banco-preguntas/temas/{id}': {
    put: operacionBanco('Cambiar el nombre del tema como administrador general', 200, ['id'], curso),
  },
  '/api/banco-preguntas/temas/{id}/desactivar': {
    patch: operacionBanco('Desactivar el tema como administrador general', 200, ['id']),
  },
  '/api/banco-preguntas/simulacros': {
    get: listadoBanco('Listar simulacros con nombre sin claves como administrador general', {
      id: texto, ...configuracionSimulacro.properties,
      inicioProgramado: { type: 'string', format: 'date-time', nullable: true },
      finProgramado: { type: 'string', format: 'date-time', nullable: true },
    }, [], true),
    post: operacionBanco('Crear configuración de simulacro', 201, [], configuracionSimulacro),
  },
  '/api/banco-preguntas/simulacros/mi-curso': {
    get: listadoBanco('Listar opciones de simulacro del curso principal del docente autenticado', {
      id: texto, nombre: texto, duracionMinutos: { type: 'integer' }, cantidadPreguntas: { type: 'integer' },
    }, [], true),
  },
  '/api/banco-preguntas/simulacros/opciones': {
    get: listadoBanco('Listar nombres de simulacro para AG global o AS según su sede autenticada', {
      id: texto, nombre: texto, sedeId: texto, duracionMinutos: { type: 'integer' }, cantidadPreguntas: { type: 'integer' },
      inicioProgramado: { type: 'string', format: 'date-time', nullable: true },
      finProgramado: { type: 'string', format: 'date-time', nullable: true },
    }, [], true),
  },
  '/api/banco-preguntas/mi-curso/temas': {
    get: operacionBanco('Listar temas activos del curso propio del docente', 200, [], undefined, {
      type: 'array', items: { type: 'object', required: ['id', 'nombre'], properties: { id: texto, nombre: texto } },
    }),
  },
  '/api/banco-preguntas/mi-curso/preguntas': {
    get: operacionBanco('Listar identificadores y enunciados propios del curso del docente sin alternativas ni claves', 200, [], undefined, {
      type: 'array', items: { type: 'object', required: ['id', 'enunciado'], properties: {
        id: texto, enunciado: texto, temaId: { ...texto, nullable: true },
      } },
    }),
  },
  '/api/banco-preguntas/simulacros/{id}': {
    get: operacionBanco('Consultar simulacro sin clave de respuestas', 200, ['id']),
    put: operacionBanco('Actualizar configuración de simulacro', 200, ['id'], configuracionSimulacro),
  },
  '/api/banco-preguntas/simulacros/{id}/programacion': {
    put: {
      ...operacionBanco('Programar una ventana futura por sede (AG global; AS solo su sede)', 200, ['id'], {
        type: 'object', required: ['inicio', 'fin'], properties: {
          sedeId: { type: 'string', pattern: '^[1-9]\\d*$' },
          inicio: { type: 'string', format: 'date-time' }, fin: { type: 'string', format: 'date-time' },
        },
      }),
      responses: { 200: { description: 'Ventana programada' }, 400: { description: 'Ventana inválida' },
        401: { description: 'Sesión inválida o ausente' },
        403: { description: 'Sede fuera del alcance del administrador' }, 404: { description: 'Simulacro no encontrado' },
        409: { description: 'Simulacro congelado, iniciado o con selección incompleta' } },
    },
  },
  '/api/banco-preguntas/separatas/{id}/archivo': {
    get: operacionBanco('Descargar el original para verificar permisos y contenido', 200, ['id']),
  },
  '/api/banco-preguntas/separatas/{id}': {
    get: operacionBanco('Consultar estado, motivo, autorización y propuestas de la separata', 200, ['id']),
  },
  '/api/banco-preguntas/separatas/{id}/autorizacion': {
    put: operacionBanco('Autorizar o revocar la transferencia al proveedor externo', 200, ['id'], autorizacion),
  },
  '/api/banco-preguntas/propuestas/{id}': {
    put: operacionBanco('Corregir propuesta y requerir una nueva validación docente', 200, ['id'], contenidoPregunta),
  },
  '/api/banco-preguntas/propuestas/{id}/aprobar': {
    post: operacionBanco('Aprobar propuesta como docente responsable', 200, ['id']),
  },
  '/api/banco-preguntas/propuestas/{id}/descartar': {
    post: operacionBanco('Descartar propuesta', 200, ['id']),
  },
  '/api/banco-preguntas/cursos/{cursoId}/separatas': {
    post: {
      ...operacionBanco('Subir separata (DOCX, PDF, JPG, JPEG o PNG)', 202, ['cursoId'], undefined, {
        type: 'object', properties: { id: texto, estado: texto },
      }),
      requestBody: { required: true, content: { 'multipart/form-data': { schema: {
        type: 'object', required: ['archivo'], properties: { archivo: { type: 'string', format: 'binary' } },
      } } } },
    },
  },
  '/api/banco-preguntas/cursos': {
    get: listadoBanco('Listar el catálogo oficial de 17 cursos para administrador general, administrador de sede y docentes', { id: texto, nombre: texto }, [], true),
    post: operacionBanco('Crear curso', 201, [], curso, { ...curso, properties: { ...curso.properties, id: texto } }),
  },
  '/api/banco-preguntas/cursos/{cursoId}/preguntas': {
    get: operacionBanco('Listar preguntas del curso', 200, ['cursoId'], undefined, { type: 'array', items: pregunta }),
    post: operacionBanco('Crear pregunta manual', 201, ['cursoId'], contenidoPregunta, pregunta),
  },
  '/api/banco-preguntas/preguntas/{id}': {
    put: operacionBanco('Editar pregunta manual', 200, ['id'], {
      ...contenidoPregunta,
      properties: { ...contenidoPregunta.properties, habilitada: { type: 'boolean' } },
    }, pregunta),
  },
  '/api/banco-preguntas/preguntas/{id}/versiones': {
    post: operacionBanco('Crear una versión nueva y pendiente de validación docente', 201, ['id'], contenidoPregunta),
  },
  '/api/banco-preguntas/preguntas/{id}/versiones/{numero}/validar': {
    post: operacionBanco('Validar la versión nueva como docente titular vigente', 200, ['id', 'numero']),
  },
  '/api/banco-preguntas/entregas': {
    post: {
      ...operacionBanco('Recibir una entrega confidencial del docente titular con clave idempotente', 202),
      parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', minLength: 8, maxLength: 100 } }],
      requestBody: { required: true, content: { 'multipart/form-data': { schema: {
        type: 'object', required: ['sedeId', 'cursoId', 'simulacroId', 'archivo'], properties: {
          sedeId: texto, cursoId: texto, simulacroId: texto, archivo: { type: 'string', format: 'binary' },
        },
      } } } },
      responses: { 202: { description: 'Entrega aceptada para procesamiento asíncrono' }, 400: { description: 'Archivo o datos inválidos' },
        401: { description: 'Sesión inválida o ausente' }, 403: { description: 'No es titular vigente para la sede y curso' },
        409: { description: 'Clave idempotente reutilizada con otro contenido' } },
    },
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/entregas': {
    get: { ...listadoBanco('Listar entregas por simulacro dentro del alcance del actor', { id: texto, sedeId: texto,
      cursoId: texto, docenteId: texto, mime: texto, estado: texto, motivoError: { ...texto, nullable: true } }, ['simulacroId']),
      parameters: [...listadoBanco('Listar entregas', {}, ['simulacroId']).parameters,
        { name: 'sedeId', in: 'query', schema: texto }],
    },
  },
  '/api/banco-preguntas/entregas/{id}': {
    get: operacionBanco('Consultar estado y propuestas propias de una entrega sin exponer archivo, hash o claves', 200, ['id']),
  },
  '/api/banco-preguntas/entregas/{id}/archivo': {
    get: operacionBanco('Descargar el original de una entrega dentro del alcance autorizado, sin caché', 200, ['id']),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/entregas-administrativas-pdf': {
    post: {
      ...operacionBanco('Registrar un PDF administrativo para un simulacro del ámbito de sede (AG indica sedeId; AS usa su sede)', 202, ['simulacroId']),
      parameters: [...listadoBanco('Registrar entrega', {}, ['simulacroId']).parameters,
        { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', minLength: 8, maxLength: 100 } }],
      requestBody: { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['archivo'], properties: {
        sedeId: { ...texto, description: 'Obligatorio para administrador general; el administrador de sede queda limitado a su sede asignada.' },
        archivo: { type: 'string', format: 'binary', description: 'PDF sujeto al límite configurado en el servidor.' },
      } } } } },
      responses: { 202: { description: 'Documento recibido o solicitud idempotente ya registrada', content: { 'application/json': { schema: {
        type: 'object', required: ['id', 'estado', 'duplicada'], properties: { id: texto, estado: texto, duplicada: { type: 'boolean' } },
      } } } }, 400: { description: 'PDF, tamaño o datos no válidos' },
        401: { description: 'Sesión ausente o inválida' }, 403: { description: 'Rol o sede sin autorización' },
        404: { description: 'Simulacro no encontrado' }, 409: { description: 'Simulacro publicado o clave idempotente en conflicto' } },
    },
  },
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}': {
    get: { ...operacionBanco('Consultar estado y propuestas sin clave dentro del ámbito de sede; la respuesta no expone ruta ni hash', 200, ['id'], undefined,
      { type: 'object', required: ['id', 'sedeId', 'simulacroId', 'estado'], properties: { id: texto, sedeId: texto, simulacroId: texto,
        estado: { ...texto, enum: ['RECIBIDA', 'EN_PROCESO', 'PENDIENTE_EXTRACCION', 'PENDIENTE_REVISION', 'ERROR'] },
        propuestas: { type: 'array', items: { type: 'object', required: ['id','numero','estado','contenido'], properties: {
          id: texto, numero: { type: 'integer', minimum: 1 }, cursoId: { ...texto, nullable: true }, paginaInicio: { type: 'integer', nullable: true },
          estado: { ...texto, enum: ['PENDIENTE_VALIDACION','VALIDADA','RECHAZADA'] }, contenido: { type: 'object', description: 'Propuesta extraída sin clave correcta; contiene avisos y referencias visuales.' },
        } } },
      } }),
      responses: { 200: { description: 'Estado de recepción del documento' }, 401: { description: 'Sesión ausente o inválida' },
        403: { description: 'Rol sin autorización' }, 404: { description: 'Entrega inexistente o fuera del ámbito de sede' } } },
  },
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}/archivo': {
    get: { ...operacionBanco('Descargar el PDF original para revisión dentro del ámbito autorizado, sin caché', 200, ['id']),
      responses: { 200: { description: 'Documento original confidencial', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
        401: { description: 'Sesión ausente o inválida' }, 403: { description: 'Rol sin autorización' },
        404: { description: 'Entrega inexistente o fuera del ámbito de sede' } } },
  },
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}/propuestas/{propuestaId}': {
    put: { ...operacionBanco('Validar propuesta administrativa, asignar curso y registrar clave proporcionada por AG/AS', 200,
      ['id', 'propuestaId'], { type: 'object', required: ['cursoId', 'enunciado', 'alternativas', 'correcta'], properties: {
        cursoId: texto, enunciado: texto, alternativas: { type: 'object', required: ['A','B','C','D','E'], properties:
          Object.fromEntries(['A','B','C','D','E'].map(letra => [letra, texto])) },
        correcta: { type: 'string', enum: ['A','B','C','D','E'] }, visuales: { type: 'object' },
      } }), responses: { 200: { description: 'Pregunta validada y añadida al banco de la sede/curso' },
        401: { description: 'Sesión ausente o inválida' }, 403: { description: 'Rol o sede sin autorización' },
        404: { description: 'Entrega/propuesta inexistente o fuera del ámbito' }, 409: { description: 'Propuesta revisada o simulacro publicado' } } },
  },
  '/api/banco-preguntas/mi-curso/sedes': {
    get: operacionBanco('Listar sedes titulares vigentes del docente autenticado', 200, [], undefined, {
      type: 'array', items: { type: 'object', required: ['id', 'nombre'], properties: { id: texto, nombre: texto } },
    }),
  },
  '/api/banco-preguntas/mi-curso/simulacros': {
    get: { ...operacionBanco('Listar simulacros no publicados con cupo del curso y sede titular', 200),
      parameters: [{ name: 'sedeId', in: 'query', required: true, schema: { ...texto, pattern: '^[1-9][0-9]*$' } }] },
  },
  '/api/banco-preguntas/entregas/{id}/propuestas/{propuestaId}/validar': {
    post: operacionBanco('Validar una pregunta y proporcionar la clave correcta como docente responsable', 201,
      ['id', 'propuestaId'], contenidoPregunta),
  },
  '/api/banco-preguntas/entregas/{id}/propuestas/{propuestaId}/rechazar': {
    post: operacionBanco('Rechazar una propuesta como docente responsable', 200, ['id', 'propuestaId']),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/cursos/{cursoId}/cantidad': {
    put: operacionBanco('Configurar cantidad de preguntas por curso y sede como administrador', 200,
      ['simulacroId', 'cursoId'], { type: 'object', required: ['sedeId', 'cantidad'], properties: {
        sedeId: { ...texto, pattern: '^[1-9][0-9]*$' }, cantidad: { type: 'integer', minimum: 1, maximum: 500 },
      } }),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/cursos/{cursoId}/candidatas': {
    get: operacionBanco('Listar preguntas validadas disponibles de la misma sede y curso', 200, ['simulacroId', 'cursoId']),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/cursos/{cursoId}/seleccion': {
    put: operacionBanco('Seleccionar exactamente las preguntas requeridas, sin duplicados, como administrador', 200,
      ['simulacroId', 'cursoId'], { type: 'object', required: ['preguntaIds'], properties: {
        preguntaIds: { type: 'array', uniqueItems: true, items: texto },
      } }),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/publicar': {
    post: operacionBanco('Publicar una selección completa y congelar su versión como administrador', 200, ['simulacroId']),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/cuadernillo.pdf': {
    get: { ...operacionBanco('Descargar el cuadernillo por sede sin claves ni soluciones', 200, ['simulacroId']),
      responses: {
        200: { description: 'Cuadernillo de preguntas', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
        400: { description: 'Solicitud inválida' }, 401: { description: 'Sesión inválida o ausente' },
        403: { description: 'Permiso insuficiente' }, 404: { description: 'Simulacro no encontrado' },
        409: { description: 'El simulacro aún no tiene preguntas seleccionadas' }, 500: { description: 'Error interno' },
      } },
  },
};

const rutasPdfAdministrativo = [
  '/api/banco-preguntas/simulacros/{simulacroId}/entregas-administrativas-pdf',
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}',
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}/archivo',
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}/propuestas/{propuestaId}',
];
export function crearRutasOpenApiBanco(habilitarPdfAdministrativo = process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true') {
  if (habilitarPdfAdministrativo) return rutasOpenApiBancoCompleto;
  return Object.fromEntries(Object.entries(rutasOpenApiBancoCompleto).filter(([ruta]) => !rutasPdfAdministrativo.includes(ruta)));
}
export const rutasOpenApiBanco = crearRutasOpenApiBanco();

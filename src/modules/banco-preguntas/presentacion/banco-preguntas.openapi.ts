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
const estadoSeleccionSimulacro = {
  type: 'object',
  required: ['solicitudId','estado','modo','proveedor','cursos','actualidad'],
  properties: {
    solicitudId: { ...texto, format: 'uuid' },
    estado: { type: 'string', enum: ['PENDIENTE', 'PROCESANDO', 'COMPLETADA', 'ERROR'] },
    modo: { type: 'string', enum: ['IA', 'DETERMINISTA'] },
    proveedor: { type: 'string', enum: ['SIMULADO', 'REGLAS'] },
    diagnostico: { type: 'object' },
    motivoError: { ...texto, nullable: true },
    cursos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cursoId: texto,
          estado: { type: 'string', enum: ['PENDIENTE', 'PROCESANDO', 'COMPLETADA', 'SIN_CANDIDATAS', 'ERROR'] },
          intentos: { type: 'integer', maximum: 3 },
          cantidadCandidatas: { type: 'integer' },
          cantidadSeleccionada: { type: 'integer' },
          codigoError: { ...texto, nullable: true },
        },
      },
    },
    actualidad: {
      type: 'object', required: ['estado','intentos','cantidadCandidatas','cantidadSeleccionada'],
      properties: {
        estado: { type: 'string', enum: ['PENDIENTE','PROCESANDO','COMPLETADA','SIN_CANDIDATAS','ERROR'] },
        intentos: { type: 'integer', minimum: 0, maximum: 3 },
        cantidadCandidatas: { type: 'integer', minimum: 0 },
        cantidadSeleccionada: { type: 'integer', minimum: 0, maximum: 5 },
        codigoError: { ...texto, nullable: true },
      },
    },
  },
};
const configuracionSimulacro = {
  type: 'object',
  required: ['nombre', 'duracionMinutos', 'preguntas'],
  properties: { nombre: { type: 'string', minLength: 1 }, duracionMinutos: { type: 'integer', minimum: 1 },
    sedeId: { type: 'string', pattern: '^[1-9]\\d*$', description: 'El AS no necesita enviarla: el servidor obtiene la sede de la sesión. Si se incluye, debe coincidir con ella.' },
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
const listadoPreguntasCurso = listadoBanco(
  'Listar preguntas por curso; AG global y AS limitado a preguntas cuya sede coincide con su sesión',
  pregunta.properties, ['cursoId'], true,
);
listadoPreguntasCurso.parameters.push(
  { name: 'temaId', in: 'query', schema: { ...texto, maxLength: 160 } } as (typeof listadoPreguntasCurso.parameters)[number],
  { name: 'habilitada', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } } as unknown as (typeof listadoPreguntasCurso.parameters)[number],
);
listadoPreguntasCurso.responses[200] = {
  description: 'Preguntas paginadas tras aplicar alcance de sede y filtros; total limitado al mismo alcance.',
  content: { 'application/json': { schema: { type: 'object', properties: {
    datos: { type: 'array', items: pregunta }, pagina: { type: 'integer' }, limite: { type: 'integer' },
    total: { type: 'integer' }, hayMas: { type: 'boolean' },
  } } } },
};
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
    get: operacionBanco('Listar temas activos del curso: AG y AS consultan temas comunes; docentes solo su curso asignado', 200, ['cursoId']),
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
    post: operacionBanco('Crear un borrador de simulacro con nombre obligatorio como administrador de sede; la sede se deriva de la sesión autenticada. AG solo consulta globalmente.', 201, [], configuracionSimulacro),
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
    get: operacionBanco('Consultar configuración sin claves: AG global o AS dentro de su sede', 200, ['id']),
    put: {
      ...operacionBanco('Actualizar nombre y duración de un borrador editable de la sede autenticada; conserva las selecciones', 200, ['id'], configuracionSimulacro),
      responses: { 200: { description: 'Configuración actualizada' }, 400: { description: 'Configuración inválida' },
        401: { description: 'Sesión inválida o ausente' }, 403: { description: 'Solo AS puede modificar borradores de su sede' },
        404: { description: 'Simulacro no encontrado en el alcance autorizado' }, 409: { description: 'Publicado, rendido o con operación activa' } },
    },
    delete: {
      ...operacionBanco('Retirar lógicamente un borrador sin snapshot, intentos, resultados ni procesamiento activo (solo AS de la sede)', 200, ['id']),
      responses: { 200: { description: 'Borrador retirado lógicamente; se conservan referencias y auditoría' },
        401: { description: 'Sesión inválida o ausente' }, 403: { description: 'Solo AS puede retirar borradores de su sede' },
        404: { description: 'Simulacro no encontrado en el alcance autorizado' }, 409: { description: 'Publicado, rendido o con operación activa' } },
    },
  },
  '/api/banco-preguntas/simulacros/{id}/programacion': {
    put: {
      ...operacionBanco('Programar una ventana futura únicamente con borrador integral completo, validado y de la sede autenticada (solo AS)', 200, ['id'], {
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
    get: listadoPreguntasCurso,
    post: operacionBanco('Crear pregunta manual como administrador general', 201, ['cursoId'], contenidoPregunta, pregunta),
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
  '/api/banco-preguntas/simulacros/{simulacroId}/importaciones-examen-pdf': {
    post: {
      tags:['Banco de Preguntas'],summary:'AS carga un examen integral PDF para su borrador; extracción local asíncrona',security:[{bearerAuth:[]}],
      parameters:[{name:'simulacroId',in:'path',required:true,schema:texto},{name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',minLength:8,maxLength:100}}],
      requestBody:{required:true,content:{'multipart/form-data':{schema:{type:'object',required:['archivo'],properties:{archivo:{type:'string',format:'binary',description:'PDF digital o escaneado; máximo 20 MiB. Extracción local, sin Gemini.'}}}}}},
      responses:{202:{description:'Importación recibida o repetición idempotente'},400:{description:'PDF, tamaño o clave idempotente inválidos'},401:{description:'Sesión ausente o inválida'},403:{description:'Solo AS puede mutar en su sede'},404:{description:'Borrador inexistente'},409:{description:'Borrador no vacío/publicado o idempotencia en conflicto'}},
    },
  },
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/reprocesar': {
    post:{...operacionBanco('AS reprocesa el PDF original sin recargarlo; archiva la extracción anterior no revisada y registra versión/resultado',202,['id']),
      responses:{202:{description:'Reprocesamiento incorporado al outbox'},401:{description:'Sesión ausente o inválida'},403:{description:'Solo AS de la sede propietaria'},404:{description:'Importación fuera de sede'},409:{description:'Extracción activa, revisada, confirmada o cancelada'}}},
  },
  '/api/banco-preguntas/importaciones-examen-pdf/{id}': {
    delete:{...operacionBanco('AS cancela una importación terminada sin borrar el original ni sus evidencias',200,['id']),
      responses:{200:{description:'Importación cancelada'},401:{description:'Sesión ausente o inválida'},403:{description:'Solo AS en su sede'},404:{description:'Importación fuera de sede'},409:{description:'El procesamiento sigue activo o la importación fue confirmada'}}},
    get: { ...operacionBanco('Consultar estado/propuestas; AG global y AS de su sede',200,['id']),responses:{
      200:{description:'Estado, hash, versión y propuestas. La clave detectada se entrega como dato no validado, separada de la clave confirmada.',content:{'application/json':{schema:{type:'object',required:['id','simulacroId','sedeId','estado','sha256','versionExtractor','propuestas'],properties:{
        id:{type:'string',format:'uuid'},simulacroId:texto,sedeId:texto,estado:texto,sha256:{type:'string',pattern:'^[a-f0-9]{64}$'},versionExtractor:texto,
        procesadoExitosamenteEn:{type:'string',format:'date-time',nullable:true},
        canceladaPor:{...texto,nullable:true},canceladaEn:{type:'string',format:'date-time',nullable:true},
        propuestas:{type:'array',items:{type:'object',required:['id','numero','estado','contenido'],properties:{id:texto,numero:{type:'integer'},cursoId:{...texto,nullable:true},paginaInicio:{type:'integer',nullable:true},estado:texto,
          categoriaId:{...texto,nullable:true},orden:{type:'integer',nullable:true},claveDetectada:{type:'string',enum:['A','B','C','D','E'],nullable:true},claveConfirmadaBorrador:{type:'string',enum:['A','B','C','D','E'],nullable:true},
          revisionExplicita:{type:'boolean'},advertenciasResueltas:{type:'boolean'},contenido:{type:'object',required:['enunciado','alternativas'],properties:{enunciado:texto,alternativas,visuales,avisosExtraccion:{type:'array',items:texto}}}}}}}}}}},
      401:{description:'Sesión ausente o inválida'},403:{description:'Solo administración'},404:{description:'Importación inexistente o fuera de sede'},
    }},
  },
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/propuestas': {
    delete:{...operacionBanco('AS descarta propuestas incorrectas registrando el actor y la fecha',200,['id']),
      requestBody:{required:true,content:{'application/json':{schema:{type:'object',required:['propuestaIds'],properties:{propuestaIds:{type:'array',minItems:1,maxItems:500,items:texto}}}}}},
      responses:{200:{description:'Propuestas descartadas; el PDF original se conserva'},401:{description:'Sesión ausente o inválida'},403:{description:'Solo AS en su sede'},404:{description:'Importación fuera de sede'},409:{description:'La propuesta no está pendiente'}}},
  },
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/archivo': {
    get: { ...operacionBanco('Consultar el PDF original con control de sede y no-cache',200,['id']),responses:{200:{description:'Documento PDF original',content:{'application/pdf':{schema:{type:'string',format:'binary'}}}},401:{description:'Sesión ausente o inválida'},403:{description:'Solo administración'},404:{description:'Fuera de sede'}} },
  },
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/revision': {
    put: {
      ...operacionBanco('Guardar/reanudar correcciones parciales del AS sin incorporarlas',200,['id']),
      requestBody: {
        required:true, content:{'application/json':{schema:{type:'object',required:['preguntas'],properties:{
          preguntas:{type:'array',maxItems:500,items:{type:'object',required:['propuestaId','categoriaId','orden','revisionExplicita','advertenciasResueltas','contenido'],properties:{
            propuestaId:texto,categoriaId:texto,orden:{type:'integer',minimum:1,maximum:100},revisionExplicita:{type:'boolean'},
            advertenciasResueltas:{type:'boolean'},claveConfirmada:{type:'string',enum:['A','B','C','D','E'],nullable:true},contenido:{type:'object'},
          }}},
        }}}},
      },
      responses:{200:{description:'Borrador de revisión guardado'},401:{description:'Sesión ausente o inválida'},403:{description:'AG no puede modificar; AS solo su sede'},404:{description:'Fuera de sede'},409:{description:'Extracción terminal o borrador no vacío/publicado'}},
    },
  },
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/confirmar': {
    post: {
      ...operacionBanco('Confirmar agrupadamente 100 propuestas revisadas según RF50',201,['id']),
      requestBody: {
        required:true, content:{'application/json':{schema:{type:'object',additionalProperties:false,required:['preguntas'],properties:{
          preguntas:{type:'array',minItems:100,maxItems:100,items:{type:'object',required:['propuestaId','orden','categoriaId','claveConfirmada'],properties:{
            propuestaId:texto,orden:{type:'integer',minimum:1,maximum:100},categoriaId:texto,claveConfirmada:{type:'string',enum:['A','B','C','D','E']},
          }}},
        }}}},
      },
      responses:{201:{description:'Preguntas incorporadas al borrador con versiones, claves y procedencia auditadas'},400:{description:'Preguntas incompletas o cuotas inválidas'},401:{description:'Sesión ausente o inválida'},403:{description:'Solo AS puede confirmar en su sede'},404:{description:'Importación fuera de sede'},409:{description:'No cumple RF50 o el borrador cambió'}},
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
    put: operacionBanco('Guardar progresivamente hasta la cuota de preguntas validadas, únicas y de la misma sede/curso como administrador; la publicación exige la cuota completa', 200,
      ['simulacroId', 'cursoId'], { type: 'object', required: ['preguntaIds'], properties: {
        preguntaIds: { type: 'array', uniqueItems: true, items: texto },
      } }),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/actualidad/preguntas': {
    get: operacionBanco('Consultar preguntas de Actualidad por sede: AG supervisa globalmente en lectura y AS consulta su sede', 200, ['simulacroId']),
    post: operacionBanco('Registrar pregunta de Actualidad con cinco alternativas, clave, fuente y sustento en su sede (solo AS; fuente ingresada y revisada manualmente, sin consulta externa)', 201,
      ['simulacroId'], { type: 'object', required: ['enunciado','alternativas','correcta','fuenteUrl','publicadaEn','sustento'], properties: {
        enunciado: texto, alternativas, correcta: { ...texto, enum: ['A','B','C','D','E'] }, visuales,
        fuenteUrl: { type: 'string', format: 'uri', description: 'Fuente aportada por el administrador; no se consulta ningún proveedor externo.' },
        publicadaEn: { type: 'string', format: 'date-time' }, sustento: { ...texto, minLength: 1, maxLength: 4000 },
        ambito: { type: 'string', nullable: true, enum: ['REGIONAL','NACIONAL','INTERNACIONAL'], description: 'Clasificación explícita opcional; no se infiere.' },
      } }),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/actualidad/preguntas/demostracion': {
    post: operacionBanco('Registrar Actualidad marcada demo y atribuida al AS autenticado; opt-in DEMO_ACADEMICO_HABILITADO, sin proveedores externos',201,
      ['simulacroId'],{type:'object',required:['enunciado','alternativas','correcta','fuenteUrl','publicadaEn','sustento'],properties:{
        enunciado:texto,alternativas,correcta:{...texto,enum:['A','B','C','D','E']},visuales,fuenteUrl:{type:'string',format:'uri'},
        publicadaEn:{type:'string',format:'date-time'},sustento:{...texto,minLength:1,maxLength:4000},
        ambito:{type:'string',nullable:true,enum:['REGIONAL','NACIONAL','INTERNACIONAL']},
      }}),
  },
  '/api/banco-preguntas/actualidad/preguntas/{preguntaId}/ambito': {
    put: operacionBanco('Clasificar explícitamente una pregunta vigente de Actualidad para su sede (solo AS; no asigna cobertura por inferencia)', 200,
      ['preguntaId'], { type:'object', required:['ambito'], properties:{
        ambito:{ type:'string', nullable:true, enum:['REGIONAL','NACIONAL','INTERNACIONAL'], description:'El valor null retira la clasificación explícita.' },
      } }),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/actualidad/seleccion': {
    put: operacionBanco('Guardar selección progresiva de hasta cinco preguntas únicas de Actualidad para posiciones 96–100 (solo AS)', 200,
      ['simulacroId'], { type: 'object', required: ['preguntaIds'], properties: {
        preguntaIds: { type: 'array', maxItems: 5, uniqueItems: true, items: texto,
          description: 'Se permiten selecciones parciales durante la preparación; publicar exige las cinco.' },
      } }),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/ambito-academico': {
    put: operacionBanco('Asociar un borrador nuevo con ciclo y semana; inicializa las cuotas oficiales de los 17 cursos (solo AS de la sede)', 200,
      ['simulacroId'], { type:'object', required:['sedeId','cicloId','semana'], properties: {
        sedeId:{ ...texto, pattern:'^[1-9][0-9]*$' }, cicloId:{ ...texto, format:'uuid' }, semana:{ type:'integer', minimum:1, maximum:60 },
      } }),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/demostracion': { post: operacionBanco(
    'Marcar un borrador vacío y no publicado como demo, solo para la sede del AS y con motivo auditado; no reclasifica el ciclo; opt-in DEMO_ACADEMICO_HABILITADO',
    200,['simulacroId'],{type:'object',required:['motivo'],properties:{motivo:{type:'string',minLength:10,maxLength:500}}}) },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador': {
    get: { ...operacionBanco('Consultar el diagnóstico de las 18 categorías, faltantes/excedentes, avance /100 y aptitud de publicación (AG global, AS propia sede)', 200,
      ['simulacroId'], undefined, { type:'object', required:['categorias','seleccionadas','requeridas','publicable'], properties: {
        categorias:{ type:'array', items:{ type:'object', required:['categoriaId','nombre','requerida','seleccionada','faltante','excedente'], properties: {
          categoriaId:texto,nombre:texto,requerida:{type:'integer'},seleccionada:{type:'integer'},faltante:{type:'integer'},excedente:{type:'integer'},
        } } }, seleccionadas:{type:'integer'},requeridas:{type:'integer',enum:[100]},faltantes:{type:'integer'},excedentes:{type:'integer'},
        avancePorcentaje:{type:'integer'},ambitoConfigurado:{type:'boolean'},cuotasConfiguradas:{type:'boolean'},seleccionesFueraDeSemana:{type:'integer'},
        duplicadas:{type:'array',items:texto},ordenValido:{type:'boolean'},publicable:{type:'boolean'},
      } }), parameters:[{name:'simulacroId',in:'path',required:true,schema:texto},{name:'sedeId',in:'query',required:true,schema:texto}] },
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador/revision': {
    get: { ...operacionBanco('Consultar preguntas, contenido, clave, procedencia y estado de revisión del borrador. AG tiene lectura global; AS solo su sede.', 200,
      ['simulacroId'],undefined,{type:'object',required:['simulacroId','sedeId','publicado','preguntas'],properties:{
        simulacroId:texto,sedeId:texto,cicloId:{...texto,nullable:true},semana:{type:'integer',nullable:true},publicado:{type:'boolean'},
        preguntas:{type:'array',items:{type:'object',required:['categoriaId','preguntaId','numeroVersion','orden','estado','contenido'],properties:{
          categoriaId:texto,preguntaId:texto,numeroVersion:{type:'integer'},orden:{type:'integer'},estado:{type:'string',enum:['PENDIENTE_VALIDACION','VALIDADA','RECHAZADA','LEGADO_NO_CLASIFICADO']},
          requiereRevisionFuente:{type:'boolean'},contenido:contenidoPregunta,fuentes:{type:'array',items:{type:'object',properties:{materialId:texto,estado:texto,vinculadaEn:{type:'string',format:'date-time'}}}},
          fuenteUrl:{...texto,format:'uri'},publicadaEn:{type:'string',format:'date-time'},consultadaEn:{type:'string',format:'date-time'},sustento:texto,
        } } },
      } }), parameters:[{name:'simulacroId',in:'path',required:true,schema:texto},{name:'sedeId',in:'query',required:false,schema:texto}] },
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador/preguntas/{preguntaId}': {
    put: operacionBanco('Crear una versión pendiente de revisión para corregir una pregunta académica seleccionada (solo AS de la sede)', 200,
      ['simulacroId','preguntaId'], {type:'object',required:['enunciado','alternativas','correcta'],properties:{enunciado:texto,alternativas,correcta:{type:'string',enum:['A','B','C','D','E']},visuales,temaId:texto}}),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador/preguntas/{preguntaId}/versiones/{numero}/aprobar': {
    post: operacionBanco('Aprobar la versión administrativa pendiente y habilitarla para la selección del borrador (solo AS de la sede)', 200,
      ['simulacroId','preguntaId','numero']),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador/preguntas/{preguntaId}/reemplazo': {
    put: operacionBanco('Reemplazar en su posición una pregunta por otra versión validada del mismo curso y sede (solo AS)', 200,
      ['simulacroId','preguntaId'], {type:'object',required:['reemplazoId'],properties:{reemplazoId:texto}}),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador/actualidad/{preguntaId}': {
    put: operacionBanco('Crear una versión pendiente con nuevo contenido y procedencia para Actualidad (solo AS de la sede)', 200,
      ['simulacroId','preguntaId'], {type:'object',required:['enunciado','alternativas','correcta','fuenteUrl','publicadaEn','sustento'],properties:{
        enunciado:texto,alternativas,correcta:{type:'string',enum:['A','B','C','D','E']},visuales,
        fuenteUrl:{type:'string',format:'uri'},publicadaEn:{type:'string',format:'date-time'},sustento:{...texto,maxLength:4000},
      }}),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador/actualidad/{preguntaId}/aprobar': {
    post: operacionBanco('Aprobar la versión pendiente de Actualidad dentro del borrador (solo AS de la sede)', 200,['simulacroId','preguntaId']),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/borrador/actualidad/{preguntaId}/reemplazo': {
    put: operacionBanco('Reemplazar Actualidad por una versión validada de la misma sede, conservando el puesto (solo AS)', 200,
      ['simulacroId','preguntaId'],{type:'object',required:['reemplazoId'],properties:{reemplazoId:texto}}),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/preguntas-texto': {
    post: operacionBanco('Cargar atómicamente 100 preguntas de texto revisadas por el AS en su borrador vacío, según RF50; fija 1440 minutos iniciales, sin programar ni publicar', 201,
      ['simulacroId'], {type:'object',required:['preguntas'],properties:{preguntas:{type:'array',minItems:100,maxItems:100,items:{type:'object',required:['orden','categoriaId','revisionExplicita','contenido'],properties:{
        orden:{type:'integer',minimum:1,maximum:100},categoriaId:texto,revisionExplicita:{type:'boolean',enum:[true]},contenido:contenidoPregunta,
        actualidad:{type:'object',required:['fuenteUrl','publicadaEn','sustento'],properties:{fuenteUrl:{type:'string',format:'uri'},publicadaEn:{type:'string',format:'date-time'},sustento:{...texto,minLength:1,maxLength:4000}}},
      }}}}}, {type:'object',required:['total','duracionMinutos','preguntaIds','duplicada'],properties:{total:{type:'integer',enum:[100]},duracionMinutos:{type:'integer',enum:[1440]},preguntaIds:{type:'array',minItems:100,maxItems:100,items:texto},duplicada:{type:'boolean'}}}),
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/seleccion-automatica': {
    post: { ...operacionBanco('Solicitar selección asíncrona/idempotente de preguntas académicas elegibles para completar déficits RF50 (solo AS de su sede)', 202,
      ['simulacroId'], {type:'object',required:['sedeId'],properties:{sedeId:{...texto,pattern:'^[1-9][0-9]*$'},
        modo:{type:'string',enum:['IA','DETERMINISTA'],default:'DETERMINISTA',description:'IA usa el adaptador simulado habilitado; proveedor externo bloqueado. Omisión conserva clientes previos en modo determinista.'}}},
      {type:'object',required:['solicitudId','estado','duplicada','modo'],properties:{solicitudId:{...texto,format:'uuid'},estado:{type:'string',enum:['PENDIENTE','PROCESANDO','COMPLETADA','ERROR']},duplicada:{type:'boolean'},modo:{type:'string',enum:['IA','DETERMINISTA']}}}),
      parameters:[{name:'simulacroId',in:'path',required:true,schema:texto},{name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',minLength:1,maxLength:128} }],
    },
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/seleccion-automatica/{solicitudId}': {
    get: { ...operacionBanco('Consultar estado idempotente, modo, proveedor y resultado por curso de selección asíncrona (AG/AS por sede)', 200,
      ['simulacroId','solicitudId'],undefined,estadoSeleccionSimulacro),
      parameters:[{name:'simulacroId',in:'path',required:true,schema:texto},{name:'solicitudId',in:'path',required:true,schema:{...texto,format:'uuid'}},{name:'sedeId',in:'query',required:true,schema:texto}] },
  },
  '/api/banco-preguntas/simulacros/{simulacroId}/publicar': {
    post: operacionBanco('Publicar una selección completa de 100 preguntas, congelar la versión y consolidar atómicamente el padrón de estudiantes activos de su sede y ciclo (solo AS de su sede; no requiere aprobación de AG)', 200, ['simulacroId']),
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
  '/api/banco-preguntas/planificacion/ciclos': { get: operacionBanco('Listar ciclos disponibles para consultar planificación', 200) },
  '/api/banco-preguntas/planificacion': { get: { ...operacionBanco('Consultar temario común por ciclo/semana/curso; los límites se proyectan por sede de sesión', 200), parameters: [
    { name: 'cicloId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
    { name: 'semana', in: 'query', schema: { type: 'integer', minimum: 1 } },
    { name: 'cursoId', in: 'query', schema: texto }, { name: 'q', in: 'query', schema: texto },
    { name: 'sedeId', in: 'query', description: 'Solo docente: sede de vínculo activo para consultar su fecha límite. AG no filtra temario por sede; AS queda restringido a su sede.', schema: texto },
  ] } },
  '/api/banco-preguntas/planificacion/temas': { post: operacionBanco('Registrar tema del temario común (solo AG)', 201, [], { type: 'object', required: ['cicloId','semana','cursoId','nombre'], properties: {
    cicloId: { type: 'string', format: 'uuid' }, semana: { type: 'integer', minimum: 1 }, cursoId: texto, nombre: { ...texto, minLength: 1, maxLength: 240 },
  } }) },
  '/api/banco-preguntas/planificacion/temas/{id}': { put: operacionBanco('Crear una nueva versión del tema común (solo AG)', 200, ['id'], { type: 'object', required: ['nombre'], properties: { nombre: { ...texto, minLength: 1, maxLength: 240 } } }) },
  '/api/banco-preguntas/planificacion/temas/{id}/historial': { get: operacionBanco('Consultar versiones con fecha y nombre del responsable dentro del alcance administrativo', 200, ['id'], undefined, {
    type: 'array', items: { type: 'object', required: ['version','nombre','vigente','creadoEn','responsable'], properties: {
      version: { type: 'integer' }, nombre: texto, vigente: { type: 'boolean' }, creadoEn: { type: 'string', format: 'date-time' }, responsable: texto,
    } },
  }) },
  '/api/banco-preguntas/planificacion/limite': { put: operacionBanco('Configurar la fecha límite semanal propia de la sede autenticada (solo AS)', 200, [], { type: 'object', required: ['cicloId','semana','fechaHora'], properties: {
    cicloId: { type: 'string', format: 'uuid' }, semana: { type: 'integer', minimum: 1 }, fechaHora: { type: 'string', format: 'date-time', description: 'Fecha/hora local America/Lima dentro de la semana.' },
  } }) },
  '/api/banco-preguntas/planificacion/plantilla.xlsx': { get: { ...operacionBanco('Descargar plantilla matricial de una hoja con los 17 cursos oficiales y semanas del ciclo', 200), parameters: [
    { name: 'cicloId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
  ], responses: { 200: { description: 'Libro XLSX matricial para el ciclo seleccionado', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } },
    401: { description: 'Sesión inválida o ausente' },
    400: { description: 'Ciclo inválido o no seleccionable' }, 403: { description: 'Solo el administrador general puede descargar la plantilla' },
    404: { description: 'Ciclo no encontrado' }, 409: { description: 'Catálogo oficial incompleto o ciclo cerrado' } } } },
  '/api/banco-preguntas/planificacion/excel/previsualizar': { post: {
    ...operacionBanco('El administrador general valida archivo XLSX o XLS matricial para el temario común y obtiene celda de origen sin escribir temas de negocio', 200),
    requestBody: { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['archivo','cicloId'], properties: {
      archivo: { type: 'string', format: 'binary', description: 'Libro .xlsx o .xls real, máximo 5 MB. Hoja única Planificación; cada tema ocupa una línea en Curso | Semana 1…N. Las plantillas descargadas son .xlsx.' }, cicloId: { type: 'string', format: 'uuid' },
    } } } } },
  } },
  '/api/banco-preguntas/planificacion/excel/{id}/confirmar': { post: operacionBanco('Confirmar de forma transaccional e idempotente una vista previa vigente, sin reemplazar versiones', 200, ['id'], {
    type: 'object', required: ['cicloId'], properties: { cicloId: { type: 'string', format: 'uuid' } },
  }) },
  '/api/banco-preguntas/materiales': {
    get: { ...operacionBanco('Consultar materiales por ciclo y filtros dentro del alcance del perfil',200), parameters: [
      {name:'cicloId',in:'query',required:false,description:'Obligatorio para roles administrativos/docente; para estudiante se deriva del ciclo de matrícula activo.',schema:{type:'string',format:'uuid'}},
      ...['sedeId','semana','cursoId','docenteId','tipoAsignacion','estado','desde','hasta','q'].map(name=>({name,in:'query',schema:texto})),
    ] },
    post: { ...operacionBanco('Publicar material semanal tras validar el vínculo, tema, formato y almacenamiento',201), requestBody:{required:true,content:{'multipart/form-data':{schema:{type:'object',required:['archivo','sedeId','cicloId','semana','temaId'],properties:{
      archivo:{type:'string',format:'binary',description:'PDF, DOCX, JPG/JPEG o PNG; máximo 20 MiB.'},sedeId:texto,cicloId:{type:'string',format:'uuid'},semana:{type:'integer',minimum:1},temaId:{type:'string',format:'uuid'},
    }}}}} },
  },
  '/api/banco-preguntas/materiales/seguimiento': { get: { ...operacionBanco('Consultar entrega observada por docente-sede-curso; ausencias se nombran como falta de material, sin inferir actividad docente',200),parameters:[
    {name:'cicloId',in:'query',required:true,schema:{type:'string',format:'uuid'}},...['sedeId','semana','cursoId','docenteId','tipoAsignacion','estado','desde','hasta','q'].map(name=>({name,in:'query',schema:texto})),
  ] } },
  '/api/banco-preguntas/materiales/sede-asignada': { get: operacionBanco('Consultar solo el identificador y nombre de la sede asociada a la sesión del administrador de sede',200) },
  '/api/banco-preguntas/materiales/demostracion': { post:{...operacionBanco(
    'Subir PDF demo al ciclo/semana/tema de la sede autenticada del AS; no crea ni suplanta docente, audita actor/procedencia y usa RabbitMQ/worker. Opt-in DEMO_ACADEMICO_HABILITADO=false por defecto.',
    201,[],undefined),requestBody:{required:true,content:{'multipart/form-data':{schema:{type:'object',required:['archivo','cicloId','semana','temaId'],properties:{
      archivo:{type:'string',format:'binary',description:'PDF compatible con el extractor; máximo 20 MiB.'},cicloId:{type:'string',format:'uuid'},
      semana:{type:'integer',minimum:1,maximum:60},temaId:{type:'string',format:'uuid'},
    }}}}}}},
  '/api/banco-preguntas/materiales/extracciones': { get: { ...operacionBanco('Supervisar estado, versión del extractor y fecha del último procesamiento exitoso dentro del alcance AG global o AS propio',200),parameters:[
    ...['sedeId','cicloId','semana','cursoId','estado'].map(name=>({name,in:'query',schema:texto}))] } },
  '/api/banco-preguntas/materiales/{id}/extraccion': { get: operacionBanco('Consultar candidatos, referencias visuales, indicador de incorporación, versión del extractor y fecha del último procesamiento exitoso; solo administración dentro del alcance de sede',200,['id'],undefined,{type:'object',required:['material','candidatas'],properties:{material:{type:'object'},candidatas:{type:'array',items:{type:'object',properties:{id:texto,numero:{type:'integer'},pagina:{type:'integer',nullable:true},estado:{type:'string',enum:['COMPLETA','INCOMPLETA','AMBIGUA','SIN_CLAVE']},claveDetectada:{...texto,nullable:true},claveExplicita:{type:'boolean'},observaciones:{type:'array',items:texto},incorporada:{type:'boolean',description:'Indica si esta candidata ya fue incorporada de forma idempotente al banco.'},contenido:{type:'object'}}}}}}) },
  '/api/banco-preguntas/materiales/{id}/extraccion/reintentar': { post: operacionBanco('Reprocesar idempotentemente la extracción de un material publicado en alcance autorizado; no admite leases activos y conserva original, fecha y propuestas hasta guardar el nuevo resultado',200,['id']) },
  '/api/banco-preguntas/materiales/{id}/extraccion/candidatas/{candidataId}/incorporar': { post: operacionBanco(
    'AS revisa e incorpora explícitamente una candidata completa o sin clave detectada de un material publicado de su sede; confirma clave A–E. AG, docentes y estudiantes no pueden promover.',201,['id','candidataId'],
    {type:'object',required:['claveConfirmada'],additionalProperties:false,properties:{claveConfirmada:{type:'string',enum:['A','B','C','D','E']}}},
    {type:'object',required:['candidataId','materialId','preguntaId','numeroVersion','pagina','contenido','duplicada'],properties:{
      candidataId:texto,materialId:{type:'string',format:'uuid'},preguntaId:texto,numeroVersion:{type:'integer',const:1},pagina:{type:'integer',nullable:true},
      contenido:contenidoPregunta,duplicada:{type:'boolean'},
    }} ) },
  '/api/banco-preguntas/materiales/{id}': {
    delete: operacionBanco('Retirar un material propio; sus metadatos se conservan y el archivo entra en limpieza recuperable tras comprobar referencias',200,['id']),
  },
  '/api/banco-preguntas/materiales/{id}/archivo': { get: operacionBanco('Visualizar PDF/imagen o descargar DOCX de material autorizado sin caché',200,['id']) },
  '/api/banco-preguntas/materiales/{id}/vista-texto': { get: operacionBanco('Extraer texto DOCX bajo demanda para vista de solo lectura; no conserva fidelidad completa de tablas ni imágenes',200,['id']) },
  '/api/banco-preguntas/materiales/{id}/reemplazo': { post: { ...operacionBanco('Crear versión de reemplazo y encolar la versión anterior para liberación segura si no tiene referencias vigentes',201,['id']),requestBody:{required:true,content:{'multipart/form-data':{schema:{type:'object',required:['archivo'],properties:{archivo:{type:'string',format:'binary',description:'PDF, DOCX, JPG/JPEG o PNG; máximo 20 MiB.'}}}}}} } },
  '/api/banco-preguntas/materiales/{id}/preguntas/{preguntaId}/versiones/{numero}/fuente': { post: operacionBanco('Vincular explícitamente una fuente publicada a una versión validada del mismo ámbito sede/curso/tema; el retiro invalida su revisión solo en borradores editables',201,['id','preguntaId','numero']) },
  '/api/banco-preguntas/materiales/{id}/ocultar': { post: operacionBanco('Ocultar material de estudiantes sin eliminar su registro (AG global, AS propia sede)',200,['id']) },
  '/api/banco-preguntas/materiales/{id}/publicar': { post: operacionBanco('Volver a publicar un material oculto, con auditoría y preservando la entrega original (AG global, AS propia sede)',200,['id']) },
};

const rutasPdfAdministrativo = [
  '/api/banco-preguntas/simulacros/{simulacroId}/entregas-administrativas-pdf',
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}',
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}/archivo',
  '/api/banco-preguntas/entregas-administrativas-pdf/{id}/propuestas/{propuestaId}',
  '/api/banco-preguntas/simulacros/{simulacroId}/importaciones-examen-pdf',
  '/api/banco-preguntas/importaciones-examen-pdf/{id}',
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/archivo',
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/reprocesar',
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/revision',
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/propuestas',
  '/api/banco-preguntas/importaciones-examen-pdf/{id}/confirmar',
];
export function crearRutasOpenApiBanco(habilitarPdfAdministrativo = process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true') {
  if (habilitarPdfAdministrativo) return rutasOpenApiBancoCompleto;
  return Object.fromEntries(Object.entries(rutasOpenApiBancoCompleto).filter(([ruta]) => !rutasPdfAdministrativo.includes(ruta)));
}
export const rutasOpenApiBanco = crearRutasOpenApiBanco();

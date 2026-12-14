import request from 'supertest';
import { Pool } from 'pg';
import { crearApp } from '../../../compartido/infraestructura/servidor';
import { AlcanceAdministrador, RolUsuario, UsuariosModule } from '../../usuarios';
import { BancoPreguntasModule, crearRutasOpenApiBanco, rutasOpenApiBanco } from '..';

interface CapaRouter {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: CapaRouter[] };
}

const prefijo = '/api/banco-preguntas';

function inventario(capas: CapaRouter[]): string[] {
  return capas.flatMap(({ route, handle }) => {
    if (!route) return inventario(handle?.stack ?? []);
    const ruta = route.path.replace(/:(\w+)/g, '{$1}');
    return Object.keys(route.methods).map(metodo => metodo + ' ' + prefijo + ruta);
  });
}

test('CA-BP06 el Swagger servido documenta todas las operaciones reales de Banco de Preguntas', async () => {
  const pool = { query: jest.fn() } as unknown as Pool;
  const usuarios = new UsuariosModule({ pool, jwtSecret: 'jwt-de-prueba' });
  const modulo = new BancoPreguntasModule(pool, usuarios.middlewareAutenticacion, {
    guardar: jest.fn(), obtener: jest.fn(),
  }, 20 * 1024 * 1024);
  const app = crearApp({ rutasBancoPreguntas: modulo.rutas, rutasOpenApiAdicionales: rutasOpenApiBanco });
  const operaciones = Object.entries(rutasOpenApiBanco).flatMap(([ruta, metodos]) =>
    Object.keys(metodos).map(metodo => metodo + ' ' + ruta),
  );
  expect(inventario(modulo.rutas.stack as unknown as CapaRouter[]).sort()).toEqual(operaciones.sort());
  const swagger = await request(app).get('/api-docs/swagger-ui-init.js').expect(200);
  for (const ruta of Object.keys(rutasOpenApiBanco)) expect(swagger.text).toContain(ruta);
  await request(app).get(prefijo + '/mi-curso').expect(401);
  await request(app).get(prefijo + '/simulacros/mi-curso').expect(401);
  await request(app).get(prefijo + '/mi-curso/temas').expect(401);
  await request(app).get(prefijo + '/mi-curso/preguntas').expect(401);
  await request(app).get(prefijo + '/separatas/prueba').expect(401);
  await request(app).post(prefijo + '/entregas').expect(401);
  await request(app).get(prefijo + '/entregas/prueba').expect(401);
  await request(app).get(prefijo + '/simulacros/prueba/entregas').expect(401);
  await request(app).post(prefijo + '/preguntas/prueba/versiones').expect(401);
  await request(app).post(prefijo + '/simulacros/prueba/publicar').expect(401);
  await request(app).get(prefijo + '/mi-curso/sedes').expect(401);
  await request(app).get(prefijo + '/mi-curso/simulacros?sedeId=4').expect(401);
  await request(app).get(prefijo + '/simulacros/prueba/cuadernillo.pdf').expect(401);
  expect(pool.query).not.toHaveBeenCalled();
});

test('RF39 documenta creación de simulacro solo por AS y sede derivada de la sesión', () => {
  const operacion = (rutasOpenApiBanco['/api/banco-preguntas/simulacros'] as unknown as {
    post: { summary: string; requestBody: unknown };
  }).post;
  expect(operacion.summary).toContain('administrador de sede');
  expect(operacion.summary).toContain('AG solo consulta');
  expect(operacion.requestBody).toMatchObject({ content: { 'application/json': { schema: {
    required: ['nombre', 'duracionMinutos', 'preguntas'],
    properties: { sedeId: { description: expect.stringContaining('sede de la sesión') } },
  } } } });
});

test('RF59/CA-BP28 expone la modalidad PDF solo cuando el opt-in está habilitado y protege sus rutas',async()=>{
  const paths=['/api/banco-preguntas/simulacros/{simulacroId}/importaciones-examen-pdf',
    '/api/banco-preguntas/importaciones-examen-pdf/{id}','/api/banco-preguntas/importaciones-examen-pdf/{id}/archivo',
    '/api/banco-preguntas/importaciones-examen-pdf/{id}/reprocesar',
    '/api/banco-preguntas/importaciones-examen-pdf/{id}/revision','/api/banco-preguntas/importaciones-examen-pdf/{id}/confirmar',
    '/api/banco-preguntas/importaciones-examen-pdf/{id}/propuestas'];
  expect(paths.every(path=>path in rutasOpenApiBanco)).toBe(false);
  const anteriores=process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS;
  process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS='true';
  try {
    const pool={query:jest.fn()} as unknown as Pool;
    const modulo=new BancoPreguntasModule(pool,new UsuariosModule({pool,jwtSecret:'jwt-de-prueba'}).middlewareAutenticacion,
      {guardar:jest.fn(),obtener:jest.fn()},20*1024*1024);
    const documentado=crearRutasOpenApiBanco(true);
    const inventarioHabilitado=inventario(modulo.rutas.stack as unknown as CapaRouter[]);
    for(const ruta of paths)expect(documentado).toHaveProperty(ruta);
    expect(inventarioHabilitado).toEqual(expect.arrayContaining([
      `post ${paths[0]}`,`get ${paths[1]}`,`get ${paths[2]}`,`post ${paths[3]}`,`put ${paths[4]}`,`post ${paths[5]}`,
      `delete ${paths[1]}`,`delete ${paths[6]}`,
    ]));
    expect((documentado as any)[paths[4]].put.requestBody.content['application/json'].schema.properties.preguntas.maxItems).toBe(500);
    expect((documentado as any)[paths[5]].post.requestBody.content['application/json'].schema.properties.preguntas.minItems).toBe(100);
    const app=crearApp({rutasBancoPreguntas:modulo.rutas,rutasOpenApiAdicionales:documentado});
    await request(app).get(`${prefijo}/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012`).expect(401);
    await request(app).put(`${prefijo}/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012/revision`).send({preguntas:[]}).expect(401);
    await request(app).post(`${prefijo}/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012/confirmar`).send({preguntas:[]}).expect(401);
  } finally {if(anteriores===undefined)delete process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS;else process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=anteriores;}
});

test('RF41/CA-BP10 documenta consulta de temas comunes y preguntas AS limitadas por sede, filtros y paginación', () => {
  const temas = rutasOpenApiBanco['/api/banco-preguntas/cursos/{cursoId}/temas'] as { get: { summary: string }; post: { summary: string } };
  const preguntas = rutasOpenApiBanco['/api/banco-preguntas/cursos/{cursoId}/preguntas'] as { get: {
    summary: string; parameters: Array<{ name: string }>; responses: Record<number, { content?: { 'application/json'?: { schema?: { properties?: Record<string, unknown> } } } }>;
  }; post: { summary: string } };
  expect(temas.get.summary).toContain('AG y AS consultan temas comunes');
  expect(preguntas.get.summary).toContain('AS limitado a preguntas cuya sede coincide con su sesión');
  expect(preguntas.get.parameters.map(parametro => parametro.name)).toEqual(expect.arrayContaining([
    'cursoId', 'pagina', 'limite', 'q', 'temaId', 'habilitada',
  ]));
  expect(preguntas.get.responses[200].content?.['application/json']?.schema?.properties)
    .toEqual(expect.objectContaining({ total: expect.any(Object), hayMas: expect.any(Object), datos: expect.any(Object) }));
  expect(preguntas.post.summary).toContain('administrador general');
});

test('la API distingue administrador general, de sede y docente en las operaciones protegidas', async () => {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('FROM catalogo_oficial_cursos_banco oficial')) return { rows: [{ id: 'curso', nombre: 'Biología' }] };
    if (sql.includes('FROM cursos_banco')) return { rows: [{ id: 'curso', nombre: 'Matemática' }] };
    if (sql.includes('FROM usuarios u LEFT JOIN docentes_sedes ds')) return { rows: [{
      docenteId: '1', cursoPrincipalId: 'curso', activo: true, sedesActivas: ['2'],
    }] };
    return { rows: [] };
  });
  const pool = { query, connect: async () => ({ query, release: jest.fn() }) } as unknown as Pool;
  const usuarios = new UsuariosModule({ pool, jwtSecret: 'jwt-de-prueba' });
  jest.spyOn(usuarios.middlewareAutenticacion, 'autenticar').mockImplementation(async (req, _res, next) => {
    const tipo = req.header('x-actor');
    req.usuario = {
      id: '1', nombre: 'Actor sintético', correo: 'prueba@ejemplo.invalid', activo: true,
      rol: tipo === 'docente' ? RolUsuario.Docente : RolUsuario.Administrador,
      alcanceAdministrador: tipo === 'general' ? AlcanceAdministrador.General : AlcanceAdministrador.Sede,
      sedeId: tipo === 'sede' ? '2' : null, carrera: null,
    };
    next();
  });
  const guardar = jest.fn().mockResolvedValue('separata');
  const modulo = new BancoPreguntasModule(pool, usuarios.middlewareAutenticacion, { guardar, obtener: jest.fn() }, 20,
    usuarios.servicioConsultaUsuarios);
  const app = crearApp({ rutasBancoPreguntas: modulo.rutas });
  const curso = prefijo + '/cursos';
  const subida = curso + '/curso/separatas';
  await request(app).post(curso).set('x-actor', 'sede').send({ nombre: 'Matemática' }).expect(403);
  await request(app).post(curso).set('x-actor', 'general').send({ nombre: ' ' }).expect(400);
  await request(app).post(curso).set('x-actor', 'general').send({ nombre: 'Matemática' }).expect(201);
  await request(app).get(prefijo + '/mi-curso').set('x-actor', 'docente').expect(200).expect({ id: 'curso', nombre: 'Biología' });
  await request(app).get(prefijo + '/mi-curso').set('x-actor', 'general').expect(403);
  await request(app).get(prefijo + '/mi-curso').set('x-actor', 'sede').expect(403);
  await request(app).get(prefijo + '/simulacros/mi-curso').set('x-actor', 'docente').expect(200)
    .expect({ datos: [], pagina: 1, hayMas: false });
  await request(app).get(prefijo + '/simulacros/mi-curso').set('x-actor', 'general').expect(403);
  await request(app).get(prefijo + '/simulacros/opciones').set('x-actor', 'sede').expect(200)
    .expect({ datos: [], pagina: 1, hayMas: false });
  await request(app).get(prefijo + '/mi-curso/temas').set('x-actor', 'docente').expect(200).expect([]);
  await request(app).get(prefijo + '/mi-curso/preguntas').set('x-actor', 'docente').expect(200).expect([]);
  await request(app).get(prefijo + '/mi-curso/preguntas').set('x-actor', 'general').expect(403);
  await request(app).get(prefijo + '/cursos/curso/temas').set('x-actor', 'sede').expect(200).expect([]);
  await request(app).get(prefijo + '/cursos/curso/preguntas?pagina=2&limite=5&q=fraccion&temaId=t1&habilitada=true&sedeId=99')
    .set('x-actor', 'sede').expect(200).expect({ datos: [], pagina: 2, limite: 5, total: 0, hayMas: false });
  const consultaAs = (query.mock.calls as unknown as [string, unknown[]][]).map(([sql, parametros]) => ({ sql, parametros }));
  const conteoAs = consultaAs.find(consulta => String(consulta.sql).includes('SELECT COUNT(*) AS total FROM preguntas_banco'));
  const filasAs = consultaAs.find(consulta => String(consulta.sql).includes('ORDER BY id LIMIT'));
  expect(conteoAs?.sql).toContain('sede_id = $2::integer');
  expect(conteoAs?.parametros).toEqual(['curso', '2', '%fraccion%', 't1', true]);
  expect(filasAs?.sql).toContain('sede_id = $2::integer');
  expect(filasAs?.parametros).toEqual(['curso', '2', '%fraccion%', 't1', true, 5, 5]);
  await request(app).get(prefijo + '/cursos/curso/preguntas?habilitada=si').set('x-actor', 'sede').expect(400);
  await request(app).post(prefijo + '/cursos/curso/preguntas').set('x-actor', 'sede').send({}).expect(403);
  await request(app).post(prefijo + '/cursos/curso/temas').set('x-actor', 'sede').send({ nombre: 'tema' }).expect(403);
  await request(app).post(subida).set('x-actor', 'general').expect(403);
  await request(app).post(subida).set('x-actor', 'docente').expect(400);
  await request(app).post(subida).set('x-actor', 'docente').attach('archivo', Buffer.alloc(21), 'a.pdf').expect(400);
  await request(app).post(subida).set('x-actor', 'docente').attach('archivo', Buffer.from('%PDF-1.7'), 'a.pdf').expect(202);
  await request(app).get(prefijo + '/separatas/desconocida').set('x-actor', 'general').expect(404);
  expect(guardar).toHaveBeenCalledTimes(1);
});

test('Swagger y rutas administrativas PDF siguen ambos estados de la bandera y permanecen deshabilitadas por defecto', async () => {
  const anteriores = process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS;
  try {
    for (const habilitada of [false, true]) {
      if (habilitada) process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS = 'true';
      else delete process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS;
      const pool = { query: jest.fn() } as unknown as Pool;
      const usuarios = new UsuariosModule({ pool, jwtSecret: 'jwt-de-prueba' });
      const modulo = new BancoPreguntasModule(pool, usuarios.middlewareAutenticacion, { guardar: jest.fn(), obtener: jest.fn() }, 1000);
      const admin = '/api/banco-preguntas/entregas-administrativas-pdf/';
      const paths = Object.keys(crearRutasOpenApiBanco());
      const reales = inventario(modulo.rutas.stack as unknown as CapaRouter[]);
      expect(paths.some(path => path.startsWith(admin))).toBe(habilitada);
      expect(reales.some(path => path.includes('entregas-administrativas-pdf'))).toBe(habilitada);
      const app = crearApp({ rutasBancoPreguntas: modulo.rutas, rutasOpenApiAdicionales: crearRutasOpenApiBanco() });
      const swagger = await request(app).get('/api-docs/swagger-ui-init.js').expect(200);
      expect(swagger.text.includes('/api/banco-preguntas/entregas-administrativas-pdf/{id}')).toBe(habilitada);
    }
  } finally {
    if (anteriores === undefined) delete process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS;
    else process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS = anteriores;
  }
});

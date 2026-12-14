import express from 'express';
import request from 'supertest';
import { crearApp } from '../../../compartido/infraestructura';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import { ConsultarSolucionarioUseCase, SolucionarioCongelado } from '../aplicacion/consultar-solucionario.use-case';
import { crearRutasSolucionario } from './solucionario.routes';
import { rutasOpenApiResultados } from './resultados.openapi';
import { GenerarSolucionarioPdfUseCase } from '../aplicacion/generar-solucionario-pdf.use-case';
import { PdfKitSolucionarioAdapter } from '../infraestructura/pdfkit-solucionario.adapter';

const body: SolucionarioCongelado = { simulacroId: 's', nombre: 'Simulacro sintético', sedeId: '1',
  preguntas: Array.from({ length: 100 }, (_, i) => ({ numero: i + 1, preguntaId: `p-${i + 1}`, categoriaId: 'c',
    categoria: 'Curso sintético', enunciado: 'Pregunta', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'A' })) };

it('CA-PR10 protege el endpoint, revela solo tras cierre y no almacena respuestas en caché', async () => {
  let cerrado = false;
  const useCase = new ConsultarSolucionarioUseCase(
    async () => ({ sedeId: '1', cerrado, participo: true }), async () => body,
  );
  const autenticar: express.RequestHandler = (req, res, next) => {
    const rol = req.header('x-rol');
    if (!rol) { res.sendStatus(401); return; }
    req.usuario = { id: req.header('x-user') ?? 'u', rol: rol as RolUsuario,
      activo: true, nombre: 'Sintético', correo: 'test@example.invalid', sedeId: req.header('x-sede') ?? null,
      carrera: null, alcanceAdministrador: req.header('x-alcance') as AlcanceAdministrador | null };
    next();
  };
  const app = crearApp({ rutasResultados: express.Router().use(crearRutasSolucionario(useCase, autenticar)),
    rutasOpenApiAdicionales: rutasOpenApiResultados });
  const url = '/api/v1/resultados/simulacros/s/solucionario';
  await request(app).get(url).expect(401);
  await request(app).get(url).set('x-rol', RolUsuario.Postulante).expect(409);
  cerrado = true;
  await request(app).get(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.General)
    .expect(200).expect('Cache-Control', 'no-store, private').expect(body);
  await request(app).get(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.Sede).set('x-sede', '1').expect(200);
  await request(app).get(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.Sede).set('x-sede', '2').expect(403);
  await request(app).get(url).set('x-rol', RolUsuario.Docente).expect(403);
  await request(app).get('/api-docs/swagger-ui-init.js').expect(200).expect(/\/api\/v1\/resultados\/simulacros\/\{id\}\/solucionario/);
});

it('CA-PR11 aplica autorización/cierre del solucionario antes de transmitir el PDF', async () => {
  let cerrado = false;
  const consulta = new ConsultarSolucionarioUseCase(
    async () => ({ sedeId: '1', cerrado, participo: true }), async () => body,
  );
  const pdf = new GenerarSolucionarioPdfUseCase(consulta, new PdfKitSolucionarioAdapter());
  const autenticar: express.RequestHandler = (req, res, next) => {
    const rol = req.header('x-rol');
    if (!rol) { res.sendStatus(401); return; }
    req.usuario = { id: 'u', rol: rol as RolUsuario, activo: true, nombre: 'Sintético', correo: 'test@example.invalid',
      sedeId: req.header('x-sede') ?? null, carrera: null, alcanceAdministrador: req.header('x-alcance') as AlcanceAdministrador | null };
    next();
  };
  const rutas = crearRutasSolucionario(consulta, autenticar, pdf);
  const app = crearApp({ rutasResultados: express.Router().use(rutas), rutasOpenApiAdicionales: rutasOpenApiResultados });
  const url = '/api/v1/resultados/simulacros/s/solucionario/pdf';
  await request(app).get(url).expect(401);
  await request(app).get(url).set('x-rol', RolUsuario.Postulante).expect(409);
  cerrado = true;
  await request(app).get(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.Sede)
    .set('x-sede', '2').expect(403);
  await request(app).get(url).set('x-rol', RolUsuario.Postulante).expect(200).expect('Content-Type', /application\/pdf/);
  await request(app).get(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.Sede)
    .set('x-sede', '1').expect(200).expect('Content-Type', /application\/pdf/);
  const respuesta = await request(app).get(url).set('x-rol', RolUsuario.Administrador)
    .set('x-alcance', AlcanceAdministrador.General).expect(200).expect('Content-Type', /application\/pdf/)
    .expect('Cache-Control', 'no-store, private');
  expect(respuesta.body.subarray(0, 5).toString()).toBe('%PDF-');
  await request(app).get('/api-docs/swagger-ui-init.js').expect(200).expect(/solucionario\/pdf/);
});

import express from 'express';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { PlanificacionAcademicaUseCase, type PlanificacionRepository } from '../aplicacion/planificacion-academica.use-case';
import { crearPlantillaPlanificacion, leerPlanificacionExcel } from '../infraestructura/leer-planificacion-excel';
import { crearRutasPlanificacion } from './planificacion.routes';
import { rutasOpenApiBanco } from './banco-preguntas.openapi';

const ciclo = { id: '11111111-1111-4111-8111-111111111111', nombre: 'Ciclo sintético', iniciaEl: '2026-12-07', terminaEl: '2026-12-12', cerradoEn: null };
function appPara(actor: NonNullable<express.Request['usuario']>) {
  const auth = { autenticar: (req: express.Request, _res: express.Response, next: express.NextFunction) => { req.usuario = actor; next(); } } as unknown as MiddlewareAutenticacion;
  const repo = { listar: jest.fn().mockResolvedValue([]), crearTema: jest.fn().mockResolvedValue({}), editarTema: jest.fn(), cicloTema: jest.fn(), historialTema: jest.fn(), guardarLimite: jest.fn(),
    resolverCurso: jest.fn(), crearPreview: jest.fn(async (id: string, _actor: string, _ciclo: string, filas: unknown[], semanas: number[], errores: unknown[]) => ({ id, expiraEn: '2026-12-07T23:00:00Z', filas, semanas, errores })),
    confirmarPreview: jest.fn(), listarCursosOficiales: jest.fn().mockResolvedValue(['Álgebra','Aritmética','Geometría','Trigonometría','Física','Química','Biología','Anatomía','Lenguaje','Literatura','Historia','Geografía','Economía','Filosofía','Psicología','Educación Cívica','Actualidad'].map((nombre, i) => ({ id: `curso-${i}`, nombre }))) } as unknown as PlanificacionRepository;
  const caso = new PlanificacionAcademicaUseCase(repo, { ciclo: async () => ciclo, curso: async () => true,
    alcanceDocente: async () => ({ activo: true, cursoPrincipalId: 'algebra', sedesActivas: [{ id: '3' }] }) }, () => 'uuid-sintetico');
  const app = express(); app.use(express.json()); app.use('/api/banco-preguntas', crearRutasPlanificacion(auth, caso, async () => [ciclo],
    { leer: leerPlanificacionExcel, crearPlantilla: crearPlantillaPlanificacion }));
  return app;
}
const adminSede = { id: '10', nombre: 'Admin sintético', correo: 'admin@sintetico.invalid', rol: RolUsuario.Administrador,
  activo: true, sedeId: '3', carrera: null, alcanceAdministrador: AlcanceAdministrador.Sede };
const adminGeneral = { ...adminSede, id: '1', sedeId: null, alcanceAdministrador: AlcanceAdministrador.General };

it('protege la escritura por alcance sede y mantiene docente de solo lectura', async () => {
  await request(appPara(adminSede)).post('/api/banco-preguntas/planificacion/temas')
    .send({ sedeId: '4', cicloId: ciclo.id, semana: 1, cursoId: 'algebra', nombre: 'Tema sintético' }).expect(403);
  const docente = { ...adminSede, id: '20', sedeId: '3', rol: RolUsuario.Docente, alcanceAdministrador: null };
  await request(appPara(docente)).post('/api/banco-preguntas/planificacion/temas')
    .send({ sedeId: '3', cicloId: ciclo.id, semana: 1, cursoId: 'algebra', nombre: 'Tema sintético' }).expect(403);
  await request(appPara(docente)).get('/api/banco-preguntas/planificacion/ciclos').expect(200);
});

it('permite al administrador general gestionar el temario común sin filtro de sede', async () => {
  const app = appPara(adminGeneral);
  await request(app).get(`/api/banco-preguntas/planificacion?cicloId=${ciclo.id}`).expect(200);
  await request(app).get(`/api/banco-preguntas/planificacion?cicloId=${ciclo.id}&sedeId=3`).expect(400);
  await request(app).post('/api/banco-preguntas/planificacion/temas')
    .send({ cicloId: ciclo.id, semana: 1, cursoId: 'algebra', nombre: 'Tema sintético' }).expect(201);
  await request(app).put('/api/banco-preguntas/planificacion/limite')
    .send({ sedeId: '3', cicloId: ciclo.id, semana: 1, fechaHora: '2026-12-11T17:00' }).expect(403);
});

it('documenta la API de planificación y Excel en OpenAPI', () => {
  expect(rutasOpenApiBanco['/api/banco-preguntas/planificacion/excel/previsualizar']).toBeDefined();
  expect(rutasOpenApiBanco['/api/banco-preguntas/planificacion/temas/{id}/historial']).toBeDefined();
  const plantilla = rutasOpenApiBanco['/api/banco-preguntas/planificacion/plantilla.xlsx'] as { get?: { parameters?: unknown } };
  expect(plantilla.get?.parameters).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'cicloId', in: 'query', required: true }),
  ]));
  const preview = rutasOpenApiBanco['/api/banco-preguntas/planificacion/excel/previsualizar'] as { post?: { summary?: string; requestBody?: { required?: boolean; content?: Record<string, { schema?: { properties?: Record<string, unknown> } }> } } };
  expect(preview.post?.requestBody?.required).toBe(true);
  expect(preview.post?.summary).toContain('temario común');
  expect(preview.post?.requestBody?.content?.['multipart/form-data']?.schema?.properties).not.toHaveProperty('sedeId');
});

it('recibe XLSX matricial real por multipart aun con MIME genérico asignado por el navegador', async () => {
  const libro = new ExcelJS.Workbook(); const hoja = libro.addWorksheet('Planificación');
  hoja.addRow(['Curso', 'Semana 1']); hoja.addRow(['Álgebra', 'Funciones\nLímites']);
  const archivo = Buffer.from(await libro.xlsx.writeBuffer());
  const respuesta = await request(appPara(adminGeneral)).post('/api/banco-preguntas/planificacion/excel/previsualizar')
    .field('cicloId', ciclo.id).attach('archivo', archivo, { filename: 'plan.xlsx', contentType: 'application/vnd.ms-excel' }).expect(200);
  expect(respuesta.body).toMatchObject({ semanas: [1], filas: [
    expect.objectContaining({ fila: 2, celdaOrigen: 'B2 · línea 1', tema: 'Funciones', estado: 'NUEVO' }),
    expect.objectContaining({ fila: 2, celdaOrigen: 'B2 · línea 2', tema: 'Límites', estado: 'NUEVO' }),
  ] });
});

it('requiere XLSX auténtico y devuelve un error seguro ante un buffer inválido', async () => {
  await request(appPara(adminGeneral)).post('/api/banco-preguntas/planificacion/excel/previsualizar').field('cicloId', ciclo.id)
    .attach('archivo', Buffer.from('contenido ficticio'), { filename: 'plan.xlsx', contentType: 'application/octet-stream' })
    .expect(400).expect(({ body }) => expect(body.error).toContain('.xlsx o .xls válido'));
});

it('rechaza una extensión no admitida y archivos mayores a 5 MB antes de leer el libro', async () => {
  await request(appPara(adminGeneral)).post('/api/banco-preguntas/planificacion/excel/previsualizar').field('cicloId', ciclo.id)
    .attach('archivo', Buffer.from('datos ficticios'), { filename: 'plan.csv', contentType: 'text/csv' })
    .expect(400).expect(({ body }) => expect(body.error).toContain('extensión debe ser .xlsx o .xls'));
  await request(appPara(adminGeneral)).post('/api/banco-preguntas/planificacion/excel/previsualizar').field('cicloId', ciclo.id)
    .attach('archivo', Buffer.alloc(5 * 1024 * 1024 + 1), { filename: 'plan.xlsx', contentType: 'application/octet-stream' })
    .expect(400).expect(({ body }) => expect(body.error).toContain('5 MB'));
});

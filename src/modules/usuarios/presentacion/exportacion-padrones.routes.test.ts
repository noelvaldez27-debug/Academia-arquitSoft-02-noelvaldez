import express from 'express';
import request from 'supertest';
import { AlcanceAdministrador, ErrorNoEncontrado, RolUsuario } from '../dominio';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';
import { crearRutasExportacionPadrones } from './exportacion-padrones.routes';

const actor = (alcanceAdministrador: AlcanceAdministrador, sedeId: string | null) => ({ id: '8', nombre: 'Admin sintético', correo: 'admin@example.test', rol: RolUsuario.Administrador, activo: true, sedeId, carrera: null, alcanceAdministrador });
const crearApp = (authActor: ReturnType<typeof actor>, uc: { ejecutar: jest.Mock }) => {
  const auth = {
    autenticar: (req: express.Request, _res: express.Response, next: express.NextFunction) => { req.usuario = authActor; next(); },
    requerirRol: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  } as unknown as MiddlewareAutenticacion;
  const app = express(); app.use(crearRutasExportacionPadrones(uc as never, auth)); return app;
};

describe('exportación de padrones protegida', () => {
  it('propaga filtros y genera la respuesta XLSX sin parámetros de paginación', async () => {
    const archivo = Buffer.from('libro-xlsx-sintetico', 'ascii');
    const uc = { ejecutar: jest.fn().mockResolvedValue(archivo) };
    const res = await request(crearApp(actor(AlcanceAdministrador.General, null), uc))
      .get('/exportaciones/estudiantes.xlsx?q=Ana&carrera=MEDICINA&cicloId=12345678-1234-1234-1234-123456789012&sedeId=2');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toContain('padron-estudiantes.xlsx');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.from(res.text, 'binary')).toEqual(archivo);
    expect(uc.ejecutar).toHaveBeenCalledWith('ESTUDIANTES', expect.objectContaining({ q: 'Ana', carrera: 'MEDICINA', cicloId: '12345678-1234-1234-1234-123456789012', sedeId: '2' }));
    expect(uc.ejecutar.mock.calls[0][1]).not.toHaveProperty('pagina');
  });

  it('impide que administrador de sede solicite exportar otra sede', async () => {
    const uc = { ejecutar: jest.fn() };
    const res = await request(crearApp(actor(AlcanceAdministrador.Sede, '2'), uc)).get('/exportaciones/docentes.xlsx?sedeId=3');
    expect(res.status).toBe(403);
    expect(uc.ejecutar).not.toHaveBeenCalled();
  });

  it('propaga curso, tipo de vínculo, estado y búsqueda del padrón docente', async () => {
    const uc = { ejecutar: jest.fn().mockResolvedValue(Buffer.from('xlsx')) };
    const res = await request(crearApp(actor(AlcanceAdministrador.General, null), uc))
      .get('/exportaciones/docentes.xlsx?q=Luis&cursoPrincipalId=algebra&tipoAsignacion=TITULAR_TEORIA&estado=ACTIVO');
    expect(res.status).toBe(200);
    expect(uc.ejecutar).toHaveBeenCalledWith('DOCENTES', expect.objectContaining({ q: 'Luis', cursoPrincipalId: 'algebra', tipoAsignacion: 'TITULAR_TEORIA', estado: 'ACTIVO' }));
  });

  it('devuelve mensaje claro cuando no existen registros', async () => {
    const uc = { ejecutar: jest.fn().mockRejectedValue(new ErrorNoEncontrado('No hay estudiantes que coincidan con los filtros seleccionados.')) };
    const res = await request(crearApp(actor(AlcanceAdministrador.General, null), uc)).get('/exportaciones/docentes.xlsx');
    expect(res.status).toBe(404);
    expect(res.body.error).toContain('No hay');
  });
});

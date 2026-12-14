import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { AlcanceAdministrador, RolUsuario } from '../dominio';
import { ConsultarDetalleCicloUseCase, type ConsultarDetalleCicloPort } from '../aplicacion';
import type { EjecutorListado } from '../aplicacion/listar-usuarios.use-case';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';
import { crearRutasCiclos } from './ciclos.routes';

type Actor = NonNullable<Request['usuario']>;
type Handler = (req: Request, res: Response, next: NextFunction) => unknown;
type CapaRuta = { route?: { path: string; methods: Record<string, boolean>; stack: { handle: Handler }[] } };

async function solicitar(router: ReturnType<typeof crearRutasCiclos>, metodo: string, path: string,
  actor: Actor, query: Record<string, unknown> = {}, body: unknown = {}) {
  const capa = (router.stack as unknown as CapaRuta[]).find(item => item.route?.path === path && item.route.methods[metodo]);
  if (!capa?.route) throw new Error('Ruta no encontrada: ' + metodo + ' ' + path);
  const respuesta: { statusCode: number; body?: unknown; status: (n: number) => typeof respuesta; json: (value: unknown) => typeof respuesta; sendStatus: (n: number) => typeof respuesta } = {
    statusCode: 200,
    status(n) { this.statusCode = n; return this; },
    json(value) { this.body = value; return this; },
    sendStatus(n) { this.statusCode = n; return this; },
  };
  const req = { method: metodo.toUpperCase(), params: { id: '11111111-1111-4111-8111-111111111111' }, query, body, usuario: actor } as unknown as Request;
  const ejecutar = async (indice: number): Promise<void> => {
    const handler = capa.route!.stack[indice]?.handle;
    if (!handler) return;
    let siguiente: Promise<void> | undefined;
    const next = (() => { siguiente = ejecutar(indice + 1); }) as NextFunction;
    await handler(req, respuesta as unknown as Response, next);
    await siguiente;
  };
  await ejecutar(0);
  return respuesta;
}

function crearRouter(actorRef: { actual: Actor }, consultarDetalle: (id: string, sedeId: string | undefined, actor: EjecutorListado) => Promise<unknown>) {
  const autenticar: RequestHandler = (req, _res, next) => { req.usuario = actorRef.actual; next(); };
  const requerirRol = (...roles: RolUsuario[]): RequestHandler => (req, res, next) => {
    if (req.usuario && roles.includes(req.usuario.rol)) next();
    else res.sendStatus(403);
  };
  const auth = { autenticar, requerirRol } as unknown as MiddlewareAutenticacion;
  return crearRutasCiclos(auth, async () => [], async datos => datos, async id => ({ id }), consultarDetalle);
}

describe('rutas de ciclos (CA-U22, CA-U23)', () => {
  const cicloId = '11111111-1111-4111-8111-111111111111';
  const detalle = { id: cicloId, nombre: 'Ciclo sintético' };
  let actor: Actor;
  let port: jest.Mocked<ConsultarDetalleCicloPort>;
  let caso: ConsultarDetalleCicloUseCase;
  let router: ReturnType<typeof crearRutasCiclos>;

  beforeEach(() => {
    actor = { id: '1', nombre: 'Admin sintético', correo: 'admin@sofia.edu', rol: RolUsuario.Administrador,
      activo: true, sedeId: null, carrera: null, alcanceAdministrador: AlcanceAdministrador.General };
    port = { consultar: jest.fn().mockResolvedValue(detalle as never) };
    caso = new ConsultarDetalleCicloUseCase(port);
    router = crearRouter({ actual: actor }, (id, sedeId, ejecutor) => caso.ejecutar({ id, sedeId, ejecutor }));
  });

  it('permite detalle global o filtrado al administrador general', async () => {
    const global = await solicitar(router, 'get', '/ciclos/:id/detalle', actor);
    expect(global.statusCode).toBe(200);
    expect(port.consultar).toHaveBeenCalledWith(cicloId, undefined);
    await solicitar(router, 'get', '/ciclos/:id/detalle', actor, { sedeId: '3' });
    expect(port.consultar).toHaveBeenLastCalledWith(cicloId, '3');
  });

  it('fuerza la sede vigente para AS y devuelve 403 ante sede distinta', async () => {
    actor = { ...actor, id: '2', sedeId: '2', alcanceAdministrador: AlcanceAdministrador.Sede };
    router = crearRouter({ actual: actor }, (id, sedeId, ejecutor) => caso.ejecutar({ id, sedeId, ejecutor }));
    const propio = await solicitar(router, 'get', '/ciclos/:id/detalle', actor);
    expect(propio.statusCode).toBe(200);
    expect(port.consultar).toHaveBeenCalledWith(cicloId, '2');
    const ajeno = await solicitar(router, 'get', '/ciclos/:id/detalle', actor, { sedeId: '3' });
    expect(ajeno.statusCode).toBe(403);
    expect(port.consultar).toHaveBeenCalledTimes(1);
  });

  it('mantiene creación y cierre exclusivos del administrador general', async () => {
    actor = { ...actor, id: '2', sedeId: '2', alcanceAdministrador: AlcanceAdministrador.Sede };
    router = crearRouter({ actual: actor }, (id, sedeId, ejecutor) => caso.ejecutar({ id, sedeId, ejecutor }));
    const crear = await solicitar(router, 'post', '/ciclos', actor, {}, {
      nombre: 'Ciclo sintético', iniciaEl: '2026-01-01', terminaEl: '2026-06-30',
    });
    const cerrar = await solicitar(router, 'post', '/ciclos/:id/cierre', actor);
    expect(crear.statusCode).toBe(403);
    expect(cerrar.statusCode).toBe(403);
  });

  it('solo crea ciclos con lunes inicial, sábado final y semanas completas', async () => {
    const fechasValidas = await solicitar(router, 'post', '/ciclos', actor, {}, {
      nombre: 'Ciclo sintético', iniciaEl: '2026-12-07', terminaEl: '2026-12-26',
    });
    expect(fechasValidas.statusCode).toBe(201);
    const inicioIncorrecto = await solicitar(router, 'post', '/ciclos', actor, {}, {
      nombre: 'Ciclo sintético', iniciaEl: '2026-12-08', terminaEl: '2026-12-26',
    });
    expect(inicioIncorrecto.statusCode).toBe(400);
    const parcial = await solicitar(router, 'post', '/ciclos', actor, {}, {
      nombre: 'Ciclo sintético', iniciaEl: '2026-12-07', terminaEl: '2026-12-18',
    });
    expect(parcial.statusCode).toBe(400);
  });
});

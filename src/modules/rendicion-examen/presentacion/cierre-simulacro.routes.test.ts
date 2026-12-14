import express from 'express';
import request from 'supertest';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import { crearRutasCierreSimulacro } from './cierre-simulacro.routes';
import { TransaccionExamen } from '../aplicacion/transaccion-examen.port';

it('CA-RE11 no acepta el cierre antes del fin programado y conserva la autorización AG', async () => {
  let ahora = new Date('2026-12-11T10:00:00Z');
  const solicitarCierre = jest.fn().mockResolvedValue({ administradorId: 'ag', solicitadoEn: ahora, cerradoEn: null });
  const transaccion = jest.fn(async operar => operar({ solicitarCierre } as never)) as unknown as TransaccionExamen;
  const autenticar: express.RequestHandler = (req, res, next) => {
    const rol = req.header('x-rol');
    if (!rol) { res.sendStatus(401); return; }
    req.usuario = { id: 'ag', rol: rol as RolUsuario, activo: true, nombre: 'Admin', correo: 'admin@example.invalid',
      sedeId: null, carrera: null, alcanceAdministrador: req.header('x-alcance') as AlcanceAdministrador | null };
    next();
  };
  const auth = { autenticar } as never;
  const router = crearRutasCierreSimulacro(auth, transaccion, async id => id === 's',
    async () => ({ sedeId: '1', inicioProgramado: new Date(0), finProgramado: new Date('2026-12-11T11:00:00Z') }), () => ahora);
  const app = express().use(router);
  const url = '/simulacros/s/cierre';
  await request(app).post(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.General).expect(409);
  expect(transaccion).not.toHaveBeenCalled();
  ahora = new Date('2026-12-11T11:00:00Z');
  await request(app).post(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.Sede).expect(403);
  await request(app).post(url).set('x-rol', RolUsuario.Administrador).set('x-alcance', AlcanceAdministrador.General).expect(202);
  expect(transaccion).toHaveBeenCalledTimes(1);
  expect(solicitarCierre).toHaveBeenCalledWith('s', 'ag');
});

import { EntregaAdministrativaPdf } from './entrega-administrativa-pdf';

it('valida metadatos e inicia entrega administrativa sin curso ni docente', () => {
  const entrega = new EntregaAdministrativaPdf({ id: 'e1', sedeId: '2', simulacroId: 'sim-sintetico',
    administradorId: '8', archivo: 'entregas-admin/2/e1.pdf', sha256: 'a'.repeat(64), claveIdempotencia: 'clave-sintetica-1' });
  expect(entrega.estado).toBe('RECIBIDA');
  expect(() => new EntregaAdministrativaPdf({ ...entrega.datos, sedeId: '0' })).toThrow('datos de la entrega');
});

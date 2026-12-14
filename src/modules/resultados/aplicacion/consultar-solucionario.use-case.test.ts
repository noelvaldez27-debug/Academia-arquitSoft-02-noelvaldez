import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import { ConsultarSolucionarioUseCase, ErrorSolucionario, SolucionarioCongelado } from './consultar-solucionario.use-case';

const actor = (rol: RolUsuario, sedeId: string | null = null, alcanceAdministrador: AlcanceAdministrador | null = null) =>
  ({ id: 'actor', rol, sedeId, alcanceAdministrador } as const);
const snapshot: SolucionarioCongelado = { simulacroId: 's', nombre: 'Simulacro sintético', sedeId: '1',
  preguntas: Array.from({ length: 100 }, (_, i) => ({ numero: i + 1, preguntaId: `p-${i + 1}`,
    categoriaId: 'c', categoria: 'Curso sintético', enunciado: 'Pregunta sintética',
    alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'C' })) };

function preparar(estado = { cerrado: true, participo: true, sedeId: '1' }) {
  const acceso = jest.fn().mockResolvedValue(estado);
  const congelado = jest.fn().mockResolvedValue(snapshot);
  return { caso: new ConsultarSolucionarioUseCase(acceso, congelado), acceso, congelado };
}

it('CA-PR10 impide exponer claves antes del cierre global y a estudiantes ausentes', async () => {
  const temprano = preparar({ cerrado: false, participo: true, sedeId: '1' });
  await expect(temprano.caso.ejecutar('s', actor(RolUsuario.Postulante))).rejects.toMatchObject<Partial<ErrorSolucionario>>({ codigo: 'no-cerrado' });
  expect(temprano.congelado).not.toHaveBeenCalled();
  const ausente = preparar({ cerrado: true, participo: false, sedeId: '1' });
  await expect(ausente.caso.ejecutar('s', actor(RolUsuario.Postulante))).rejects.toMatchObject({ codigo: 'no-encontrado' });
  expect(ausente.congelado).not.toHaveBeenCalled();
});

it('CA-PR10 autoriza participantes y personal solo dentro de su alcance', async () => {
  await expect(preparar().caso.ejecutar('s', actor(RolUsuario.Postulante))).resolves.toBe(snapshot);
  await expect(preparar().caso.ejecutar('s', actor(RolUsuario.Administrador, null, AlcanceAdministrador.General)))
    .resolves.toBe(snapshot);
  await expect(preparar().caso.ejecutar('s', actor(RolUsuario.Administrador, '1', AlcanceAdministrador.Sede)))
    .resolves.toBe(snapshot);
  await expect(preparar().caso.ejecutar('s', actor(RolUsuario.Administrador, '2', AlcanceAdministrador.Sede)))
    .rejects.toMatchObject({ codigo: 'acceso' });
  await expect(preparar().caso.ejecutar('s', actor(RolUsuario.Docente)))
    .rejects.toMatchObject({ codigo: 'acceso' });
});

it('CA-PR10 rechaza snapshots de tamaño u orden incompleto', async () => {
  const incompleto = preparar();
  incompleto.congelado.mockResolvedValue({ ...snapshot, preguntas: snapshot.preguntas.slice(0, 99) });
  await expect(incompleto.caso.ejecutar('s', actor(RolUsuario.Administrador, null, AlcanceAdministrador.General)))
    .rejects.toMatchObject({ codigo: 'snapshot-invalido' });
  const desordenado = preparar();
  desordenado.congelado.mockResolvedValue({ ...snapshot, preguntas: snapshot.preguntas.map((p, i) => i === 0 ? { ...p, numero: 2 } : p) });
  await expect(desordenado.caso.ejecutar('s', actor(RolUsuario.Administrador, null, AlcanceAdministrador.General)))
    .rejects.toMatchObject({ codigo: 'snapshot-invalido' });
});

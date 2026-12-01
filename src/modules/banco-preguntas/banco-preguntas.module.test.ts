import type { Pool } from 'pg';
import type { AlmacenArchivos } from '../../compartido/aplicacion/almacen-archivos';
import type { MiddlewareAutenticacion } from '../usuarios';
import type { ServicioConsultaUsuarios } from '../usuarios';
import { BancoPreguntasModule } from './banco-preguntas.module';

test('CA-BP08 publica el curso compartido solo a docentes activos con sede vigente', async () => {
  const alcances = new Map([
    ['activo', { docenteId: 'activo', cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['2'] }],
    ['sin-sede', { docenteId: 'sin-sede', cursoPrincipalId: 'fisica', activo: true, sedesActivas: [] }],
    ['inactivo', { docenteId: 'inactivo', cursoPrincipalId: 'quimica', activo: false, sedesActivas: ['2'] }],
  ]);
  const usuarios = {
    consultarPorId: async () => null,
    consultarAlcanceDocente: async (id: string) => alcances.get(id) ?? null,
    listarDocentesPorCurso: async () => [],
    listarSedesActivasDocente: async () => [],
  } as ServicioConsultaUsuarios;
  const pasar = (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next();
  const auth = { autenticar: pasar, requerirRol: () => pasar } as unknown as MiddlewareAutenticacion;
  const modulo = new BancoPreguntasModule({ query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }) } as unknown as Pool,
    auth, {} as AlmacenArchivos, 1024, usuarios);

  await expect(modulo.cursosAsignados('activo')).resolves.toEqual(['algebra']);
  await expect(modulo.cursosAsignados('sin-sede')).resolves.toEqual([]);
  await expect(modulo.cursosAsignados('inactivo')).resolves.toEqual([]);
});

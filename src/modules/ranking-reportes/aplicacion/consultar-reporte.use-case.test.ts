import { ConsultarReporteUseCase } from './consultar-reporte.use-case';
import { proyectarRanking } from '../dominio/proyeccion-ranking';

function preparar() {
  const intentos = ['1', '2', '3'].map((id, index) => ({
    id, simulacroId: 'sintetico', postulanteId: `p${id}`, sedeId: ['hana', 'urin', 'central'][index], carrera: 'MEDICINA',
    condicion: null, inicio: '2026-11-28T12:00:00.000Z', cierre: '2026-11-28T12:10:00.000Z',
  }));
  const proyeccion = proyectarRanking(intentos, intentos.map((intento, index) => ({
    examenId: intento.id, simulacroId: intento.simulacroId, sedeId: intento.sedeId,
    puntajeCentesimos: 50000, correctas: index + 1, incorrectas: 0, omitidas: 0,
    porCurso: [{ cursoId: 'algebra', correctas: index + 1, incorrectas: 0, omitidas: 0 }],
  })), true);
  const consultar = jest.fn().mockResolvedValue(proyeccion);
  const alcance = jest.fn(async (id: string) => id === 'docente'
    ? { docenteId: id, cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['hana', 'urin'] }
    : id === 'docente-inactivo' ? { docenteId: id, cursoPrincipalId: 'algebra', activo: false, sedesActivas: ['hana'] } : null);
  return { caso: new ConsultarReporteUseCase(consultar, alcance), alcance };
}

test('RF34 limita reportes docentes a su curso y sus sedes activas', async () => {
  const { caso } = preparar();
  await expect(caso.docente({ rol: 'docente', id: 'docente' }, 's1', 'algebra')).resolves.toMatchObject({
    resumen: { calificados: 2, correctas: 3, incorrectas: 0, omitidas: 0 },
  });
  await expect(caso.docente({ rol: 'docente', id: 'docente' }, 's1', 'algebra', 'hana')).resolves.toMatchObject({
    resumen: { calificados: 1, correctas: 1 },
  });
  await expect(caso.docente({ rol: 'docente', id: 'docente' }, 's1', 'algebra', 'central'))
    .rejects.toMatchObject({ estado: 403 });
  await expect(caso.docente({ rol: 'docente', id: 'docente' }, 's1', 'fisica'))
    .rejects.toMatchObject({ estado: 403 });
  await expect(caso.docente({ rol: 'docente', id: 'sin-vinculo' }, 's1', 'algebra'))
    .rejects.toMatchObject({ estado: 403 });
  await expect(caso.docente({ rol: 'docente', id: 'docente-inactivo' }, 's1', 'algebra'))
    .rejects.toMatchObject({ estado: 403 });
});

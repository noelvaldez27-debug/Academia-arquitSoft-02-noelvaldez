import { Pool } from 'pg';
import { ocultarTransferenciaDemo, transferirDemo01Aislado } from './transferir-simulacro-demostracion';
import { PostgresResultadoRepository } from '../modules/resultados/infraestructura/postgres-resultado-repository';
import { PostgresPadronSimulacro } from '../modules/rendicion-examen/infraestructura/postgres-padron-simulacro';
import { consultarOpcionesRendicion } from '../modules/rendicion-examen/infraestructura/postgres-opciones-rendicion';
import { PostgresExamenRepository, crearConsultaIntentosCerrados } from '../modules/rendicion-examen/infraestructura/postgres-examen-repository';
import { ConsultarEstadisticasUseCase } from '../modules/analitica/aplicacion/consultar-estadisticas.use-case';
import { crearConsultaPreguntasHistoricas } from '../modules/banco-preguntas/infraestructura/postgres-version-simulacro';
import { ConsultarRankingUseCase } from '../modules/ranking-reportes/aplicacion/consultar-ranking.use-case';
import { ConsultarReporteUseCase } from '../modules/ranking-reportes/aplicacion/consultar-reporte.use-case';
import { proyectarRanking } from '../modules/ranking-reportes/dominio/proyeccion-ranking';
import { exportarReporteExcel } from '../modules/ranking-reportes/infraestructura/exportar-reporte-excel';
import ExcelJS from 'exceljs';

const urlOrigen = process.env.TRANSFERENCIA_DEMO_ORIGEN_DATABASE_URL;
const urlDestino = process.env.TRANSFERENCIA_DEMO_DESTINO_DATABASE_URL;
const suite = urlOrigen && urlDestino ? describe : describe.skip;

suite('transferencia DEMO 01 en restauraciones aisladas', () => {
  let origen: Pool;
  let destino: Pool;
  beforeAll(() => {
    origen = new Pool({ connectionString: urlOrigen });
    destino = new Pool({ connectionString: urlDestino });
  });
  afterAll(async () => {
    await origen?.end();
    await destino?.end();
  });

  it('CA-TD02/03/04/06 conserva snapshot y respuestas, asigna Central sin alterar la cuenta y es idempotente/reversible', async () => {
    const usuarioDestinoId = process.env.TRANSFERENCIA_DEMO_DESTINO_USUARIO_ID;
    if (!usuarioDestinoId) throw new Error('Configure el identificador de cuenta de demostración en el entorno aislado.');
    const { rows: [cuentaAntes] } = await destino.query(
      `SELECT id::text AS id,nombre,correo,password_hash,activo,sede_id,carrera,condicion FROM usuarios WHERE id::text=$1`,
      [usuarioDestinoId],
    );
    expect((await destino.query(`SELECT count(*)::int AS total FROM examenes_rendicion WHERE postulante_id=$1`,
      [cuentaAntes.id])).rows[0].total).toBe(0);
    const { rows: [original] } = await origen.query(
      `SELECT e.respuestas,r.puntaje_centesimos,r.correctas,r.incorrectas,r.omitidas,r.por_curso,r.detalle,v.preguntas
       FROM examenes_rendicion e JOIN resultados_examen r ON r.examen_id=e.id
       JOIN versiones_simulacro v ON v.id=e.simulacro_id
       WHERE e.id='64c6a21a-80ab-4f6f-aec3-c6e5ed9aae8e'`,
    );
    expect(original).toMatchObject({ puntaje_centesimos: 22000, correctas: 22, incorrectas: 78, omitidas: 0 });

    const primera = await transferirDemo01Aislado(origen, destino);
    expect(primera).toMatchObject({ postulanteId: cuentaAntes.id, repetida: false });
    const repetida = await transferirDemo01Aislado(origen, destino);
    expect(repetida).toEqual({ ...primera, repetida: true });

    const { rows: [simulacro] } = await destino.query(
      `SELECT s.es_demostracion AS "simDemo",s.sede_id AS sede,s.ciclo_id AS "cicloId",
              c.es_demostracion AS "cicloDemo",v.preguntas AS snapshot,
              jsonb_array_length(v.preguntas)::int AS total
       FROM configuraciones_simulacro s JOIN ciclos_academicos c ON c.id=s.ciclo_id
       JOIN versiones_simulacro v ON v.id=s.id WHERE s.id=$1`, [primera.simulacroId],
    );
    expect(simulacro).toMatchObject({ simDemo: true, cicloDemo: true, sede: 3, total: 100 });
    expect(simulacro.snapshot).toEqual(original.preguntas);

    const { rows: [intento] } = await destino.query(
      `SELECT e.es_demostracion AS "intentoDemo",e.respuestas,r.es_demostracion AS "resultadoDemo",
              r.puntaje_centesimos AS puntaje,r.correctas,r.incorrectas,r.omitidas,r.sede_id AS sede,
              r.por_curso AS "porCurso",r.detalle,h.postulante_id AS "postulanteId",p.es_demostracion AS "padronDemo"
       FROM examenes_rendicion e JOIN resultados_examen r ON r.examen_id=e.id
       JOIN habilitados_simulacro_rendicion h ON h.simulacro_id=e.simulacro_id AND h.postulante_id=e.postulante_id
       JOIN padrones_simulacro_rendicion p ON p.simulacro_id=e.simulacro_id WHERE e.id=$1`, [primera.examenId],
    );
    expect(intento).toMatchObject({ intentoDemo: true, resultadoDemo: true, padronDemo: true,
      respuestas: original.respuestas, puntaje: 22000, correctas: 22, incorrectas: 78, omitidas: 0,
      sede: '3', postulanteId: cuentaAntes.id });
    expect(intento.porCurso).toEqual(original.por_curso);
    expect(intento.detalle).toEqual(original.detalle);
    const resultados = new PostgresResultadoRepository(destino);
    await expect(resultados.buscar(primera.examenId)).resolves.toMatchObject({
      esDemostracion: true, sedeId: '3', puntajeCentesimos: 22000, correctas: 22, incorrectas: 78, omitidas: 0,
    });
    await expect(new PostgresPadronSimulacro(destino).miembro(primera.simulacroId, cuentaAntes.id))
      .resolves.toMatchObject({ sedeId: '3', esDemostracion: true });
    await expect(consultarOpcionesRendicion(destino)(cuentaAntes.id)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ simulacroId: primera.simulacroId, intentoId: primera.examenId })]),
    );
    await expect(resultados.listarParaAnalitica(primera.simulacroId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ examenId: primera.examenId, esDemostracion: true })]),
    );
    await expect(resultados.listarParaAnalitica(undefined)).resolves.not.toEqual(
      expect.arrayContaining([expect.objectContaining({ examenId: primera.examenId })]),
    );
    const intentos = await new PostgresExamenRepository(destino).listarParaReportes(primera.simulacroId);
    const calificaciones = await resultados.listar('simulacro_id', primera.simulacroId);
    const proyeccion = proyectarRanking(intentos.map(fila => ({ ...fila,
      inicio: fila.inicio.toISOString(), cierre: fila.cierre?.toISOString() ?? null,
    })), calificaciones.map(({ examenId, simulacroId, sedeId, puntajeCentesimos, correctas, incorrectas, omitidas, porCurso, esDemostracion }) =>
      ({ examenId, simulacroId, sedeId, puntajeCentesimos, correctas, incorrectas, omitidas, porCurso, esDemostracion })), false);
    const consultarProyeccion = async (id: string) => id === primera.simulacroId ? proyeccion : null;
    const actorCentral = { rol: 'sede' as const, id: '49', sedeId: '3' };
    const ranking = await new ConsultarRankingUseCase(consultarProyeccion)
      .administrativo(actorCentral, primera.simulacroId, {});
    expect(ranking).toMatchObject({ esDemostracion: true, participantes: 1,
      filas: [expect.objectContaining({ postulanteId: cuentaAntes.id, puesto: 1, puntaje: 220 })] });
    await expect(new ConsultarRankingUseCase(consultarProyeccion)
      .administrativo(actorCentral, primera.simulacroId, { sedeId: '2' })).rejects.toThrow();
    const reportes = new ConsultarReporteUseCase(consultarProyeccion, async () => null,
      simulacroId => new PostgresPadronSimulacro(destino).listar(simulacroId));
    const participacion = await reportes.administrativo(actorCentral, primera.simulacroId, {}, 'participacion');
    expect(participacion).toMatchObject({ esDemostracion: true,
      resumen: { inscritos: 1, participantes: 1, finalizados: 1, calificados: 1 } });
    const meritos = await reportes.administrativo(actorCentral, primera.simulacroId, {}, 'meritos');
    const libro = new ExcelJS.Workbook();
    const bufferExcel = await exportarReporteExcel(meritos);
    await libro.xlsx.load(bufferExcel as unknown as Parameters<typeof libro.xlsx.load>[0]);
    expect(libro.worksheets[0].getRow(2).getCell(2).value).toBe('DEMOSTRACIÓN');
    const analitica = new ConsultarEstadisticasUseCase(
      (simulacroId, cursor, sedeId) => resultados.listarParaAnalitica(simulacroId, cursor, sedeId),
      crearConsultaIntentosCerrados(destino), crearConsultaPreguntasHistoricas(destino), async () => null,
    );
    await expect(analitica.ejecutar(actorCentral, { simulacroId: primera.simulacroId }))
      .resolves.toMatchObject({ esDemostracion: true });
    const { rows: [cuentaDespues] } = await destino.query(
      `SELECT id::text AS id,nombre,correo,password_hash,activo,sede_id,carrera,condicion FROM usuarios WHERE id=$1`, [cuentaAntes.id],
    );
    expect(cuentaDespues).toEqual(cuentaAntes);
    expect((await destino.query(`SELECT count(*)::int AS total FROM examenes_rendicion WHERE simulacro_id=$1`,
      [primera.simulacroId])).rows[0].total).toBe(1);

    expect(await ocultarTransferenciaDemo('c970c3a5-b535-44d0-bf3d-6bcb9be6cdf4',
      '64c6a21a-80ab-4f6f-aec3-c6e5ed9aae8e', destino)).toBe(true);
    expect((await destino.query(
      `SELECT estado FROM transferencias_simulacro_demostracion WHERE destino_simulacro_id=$1`, [primera.simulacroId],
    )).rows[0].estado).toBe('OCULTA');
    expect((await destino.query(`SELECT count(*)::int AS total FROM resultados_examen WHERE examen_id=$1`,
      [primera.examenId])).rows[0].total).toBe(1);
    await expect(resultados.buscar(primera.examenId)).resolves.toBeNull();
    await expect(new PostgresPadronSimulacro(destino).miembro(primera.simulacroId, cuentaAntes.id)).resolves.toBeNull();
    await expect(consultarOpcionesRendicion(destino)(cuentaAntes.id)).resolves.not.toEqual(
      expect.arrayContaining([expect.objectContaining({ simulacroId: primera.simulacroId })]),
    );
    await expect(transferirDemo01Aislado(origen, destino)).rejects.toThrow('Conflicto');
  });
});

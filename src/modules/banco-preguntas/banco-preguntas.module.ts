import { ConsultarCatalogosBanco } from './aplicacion/consultar-catalogos-banco';
import { crearCatalogosBanco } from './infraestructura/postgres-catalogos-banco';
import { crearRutasCatalogos } from './presentacion/catalogos.routes';
import { PostgresVersionSimulacro } from './infraestructura/postgres-version-simulacro';
import { ConsultaClavesSimulacro, ConsultaSimulacros, GestionarSimulacrosUseCase } from './aplicacion/gestionar-simulacros.use-case';
import { VentanaProgramadaSimulacro } from './aplicacion/programar-simulacro.use-case';
import { ProgramarSimulacroUseCase } from './aplicacion/programar-simulacro.use-case';
import { PostgresProgramacionSimulacro, crearConsultaProgramacionSimulacro } from './infraestructura/postgres-programacion-simulacro';
import { crearRutasSimulacros } from './presentacion/simulacro.routes';
import { RevisarSeparataUseCase } from './aplicacion/revisar-separata.use-case';
import { crearRutasRevision } from './presentacion/revision.routes';
import { AlmacenArchivos } from '../../compartido/aplicacion/almacen-archivos';
import { SubirSeparataUseCase } from './aplicacion/subir-separata.use-case';
import { crearRutasSeparata } from './presentacion/separata.routes';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { MiddlewareAutenticacion, ServicioConsultaUsuarios } from '../usuarios';
import { GestionarPreguntasUseCase } from './aplicacion/gestionar-preguntas.use-case';
import { PostgresPreguntaRepository } from './infraestructura/postgres-pregunta-repository';
import { PostgresSeparataRepository } from './infraestructura/postgres-separata-repository';
import { RepositoriosBanco } from './infraestructura/repositorios-banco';
import { crearRutasPreguntas } from './presentacion/pregunta.routes';
import { GestionarTemasUseCase } from './aplicacion/gestionar-temas.use-case';
import { PostgresTemaRepository } from './infraestructura/postgres-tema-repository';
import { crearRutasTemas } from './presentacion/tema.routes';

import type { CacheConsultas } from '../../compartido/aplicacion/cache-consultas.port';
import { consultarVersionVisible } from './infraestructura/cache-version-visible';
import { ConsolidarPadronPublicacion, PostgresEntregaPreguntasRepository } from './infraestructura/postgres-entrega-preguntas-repository';
import { SubirEntregaPreguntasUseCase } from './aplicacion/subir-entrega-preguntas.use-case';
import { Sha256ContenidoAdapter } from './infraestructura/sha256-contenido.adapter';
import { GestionarEntregasPreguntasUseCase } from './aplicacion/gestionar-entregas-preguntas.use-case';
import { crearRutasEntregas } from './presentacion/entregas.routes';
import { GestionarPreguntasActualidadUseCase } from './aplicacion/gestionar-preguntas-actualidad.use-case';
import { crearRutasActualidad } from './presentacion/actualidad.routes';
import { PostgresSeleccionSimulacroRepository } from './infraestructura/postgres-seleccion-simulacro.repository';
import { GestionarSeleccionSimulacroUseCase } from './aplicacion/gestionar-seleccion-simulacro.use-case';
import { crearRutasSeleccionSimulacro } from './presentacion/seleccion-simulacro.routes';
import { PostgresCuadernilloRepository } from './infraestructura/postgres-cuadernillo-repository';
import { PdfKitGeneradorCuadernillo } from './infraestructura/pdfkit-generador-cuadernillo';
import { DescargarCuadernilloUseCase } from './aplicacion/descargar-cuadernillo.use-case';
import { crearRutasCuadernillo } from './presentacion/cuadernillo.routes';
import { PostgresEntregaAdministrativaPdfRepository } from './infraestructura/postgres-entrega-administrativa-pdf.repository';
import { SubirEntregaAdministrativaPdfUseCase } from './aplicacion/subir-entrega-administrativa-pdf.use-case';
import { crearRutasEntregaAdministrativaPdf } from './presentacion/entregas.routes';
import { GestionarEntregaAdministrativaPdfUseCase } from './aplicacion/gestionar-entrega-administrativa-pdf.use-case';
import { PlanificacionAcademicaUseCase } from './aplicacion/planificacion-academica.use-case';
import { PostgresPlanificacionAcademica } from './infraestructura/postgres-planificacion-academica';
import { crearRutasPlanificacion } from './presentacion/planificacion.routes';
import { crearPlantillaPlanificacion, leerPlanificacionExcel } from './infraestructura/leer-planificacion-excel';
import { PostgresMaterialAcademicoRepository } from './infraestructura/postgres-material-academico.repository';
import { MaterialAcademicoUseCase } from './aplicacion/material-academico.use-case';
import { crearRutasMaterialAcademico } from './presentacion/material-academico.routes';
import { ExtractorDocxAdapter } from './infraestructura/extractor-docx.adapter';
import { GestionExtraccionMaterialUseCase } from './aplicacion/gestion-extraccion-material.use-case';
import { PostgresMaterialExtraccionRepository } from './infraestructura/postgres-material-extraccion.repository';
import { PostgresIncorporarCandidataMaterialRepository } from './infraestructura/postgres-incorporar-candidata-material.repository';
import { IncorporarCandidataMaterialUseCase } from './aplicacion/incorporar-candidata-material.use-case';
import { PostgresImportacionExamenRepository } from './infraestructura/postgres-importacion-examen.repository';
import { PostgresGestionBorradoresSimulacro } from './infraestructura/postgres-gestion-borradores-simulacro';
import { ConfirmarImportacionExamenUseCase } from './aplicacion/confirmar-importacion-examen.use-case';
import { crearRutasImportacionExamen } from './presentacion/importacion-examen.routes';
import { CargarPreguntasTextoSimulacroUseCase } from './aplicacion/cargar-preguntas-texto-simulacro.use-case';
import { PostgresCargaTextoSimulacroRepository } from './infraestructura/postgres-carga-texto-simulacro.repository';

export class BancoPreguntasModule {
  readonly rutas;
  readonly simulacros: ConsultaSimulacros;
  readonly clavesSimulacro: ConsultaClavesSimulacro;
  readonly cursosAsignados: (docenteId: string) => Promise<string[]>;
  readonly existeCursoOficial: (cursoId: string) => Promise<boolean>;
  readonly listarCursosOficiales: () => Promise<{ id: string; nombre: string }[]>;
  readonly existeSimulacro: (id: string) => Promise<boolean>;
  readonly nombresSimulacros: (ids: string[]) => Promise<{ id: string; nombre: string }[]>;
  readonly programacionesSimulacro: (ids: string[]) => Promise<VentanaProgramadaSimulacro[]>;
  readonly consultarProgramacionSimulacro: (bd: Pick<Pool, 'query'>) => (id: string) => Promise<{
    sedeId: string; inicioProgramado: Date; finProgramado: Date;
  } | null>;
  readonly consultarSolucionarioCongelado: (id: string) => Promise<{
    simulacroId: string; nombre: string; sedeId: string;
    preguntas: Array<{ numero: number; preguntaId: string; categoriaId: string; categoria: string; enunciado: string;
      alternativas: Record<'A'|'B'|'C'|'D'|'E', string>; correcta: string; sustento?: string; visuales?: unknown }>;
  } | null>;
  private readonly repositorios: RepositoriosBanco;
  private readonly repositorioEntregas: PostgresEntregaPreguntasRepository;

  constructor(pool: Pool, auth: MiddlewareAutenticacion, almacen: AlmacenArchivos, maxBytes: number,
    usuarios?: ServicioConsultaUsuarios, private readonly cacheConsultas?: CacheConsultas) {
    this.repositorios = {
      preguntas: new PostgresPreguntaRepository(pool),
      separatas: new PostgresSeparataRepository(pool),
    };
    const { preguntas, separatas } = this.repositorios;
    this.existeSimulacro = async id => Boolean(await preguntas.buscarSimulacro(id));
    this.rutas = crearRutasPreguntas(new GestionarPreguntasUseCase(preguntas, randomUUID), auth);
    const catalogosBase = crearCatalogosBanco(pool, cacheConsultas);
    this.listarCursosOficiales = async () => catalogosBase.cursos({ pagina: 1, limite: 100, q: '' });
    this.nombresSimulacros = ids => catalogosBase.nombresSimulacros(ids);
    this.programacionesSimulacro = ids => catalogosBase.programacionesSimulacro(ids);
    this.consultarProgramacionSimulacro = bd => crearConsultaProgramacionSimulacro(bd);
    const catalogos = {
      ...catalogosBase,
      docentes: async (curso: string, opciones: { pagina: number; limite: number; q: string }) => {
        const ids = await usuarios?.listarDocentesPorCurso(curso) ?? [];
        const filtrados = opciones.q ? ids.filter(id => id.includes(opciones.q)) : ids;
        const inicio = (opciones.pagina - 1) * opciones.limite;
        return filtrados.slice(inicio, inicio + opciones.limite + 1).map(id => ({ id }));
      },
    };
    const accesoDocente = async (id: string, cursoId?: string) => {
      const alcance = await usuarios?.consultarAlcanceDocente(id);
      return Boolean(alcance?.activo && alcance.cursoPrincipalId && alcance.sedesActivas.length &&
        (cursoId === undefined || alcance.cursoPrincipalId === cursoId));
    };
    this.cursosAsignados = async id => {
      const alcance = await usuarios?.consultarAlcanceDocente(id);
      return alcance?.activo && alcance.cursoPrincipalId && alcance.sedesActivas.length ? [alcance.cursoPrincipalId] : [];
    };
    const consultarCursoDocente = async (id: string) => {
      const [cursoId] = await this.cursosAsignados(id);
      return cursoId ? catalogosBase.cursoOficial(cursoId) : null;
    };
    this.existeCursoOficial = id => catalogos.existeCursoOficial(id);
    this.rutas.use(crearRutasCatalogos(new ConsultarCatalogosBanco(catalogos,
      (id, cursoId) => accesoDocente(id, cursoId), consultarCursoDocente)));
    const planificacion = new PlanificacionAcademicaUseCase(new PostgresPlanificacionAcademica(pool, randomUUID), {
      ciclo: id => usuarios?.consultarCicloAcademico?.(id) ?? Promise.resolve(null),
      curso: id => catalogosBase.existeCursoOficial(id),
      alcanceDocente: async id => {
        const alcance = await usuarios?.consultarAlcanceDocente(id);
        return alcance ? { activo: alcance.activo, cursoPrincipalId: alcance.cursoPrincipalId,
          sedesActivas: alcance.sedesActivas.map(id => ({ id })) } : null;
      },
    }, randomUUID);
    this.rutas.use(crearRutasPlanificacion(auth, planificacion,
      () => usuarios?.listarCiclosAcademicos?.() ?? Promise.resolve([]),
      { leer: leerPlanificacionExcel, crearPlantilla: crearPlantillaPlanificacion }));
    const consultaMateriales = usuarios ?? {
      consultarPorId: async () => null,
      consultarAlcanceDocente: async () => null,
      listarDocentesPorCurso: async () => [],
      listarSedesActivasDocente: async () => [],
      consultarCicloMatricula: async () => null,
    };
    const materialesAcademicos = new MaterialAcademicoUseCase(new PostgresMaterialAcademicoRepository(pool,randomUUID),almacen,
        consultaMateriales,randomUUID,{ calcular: contenido => new Sha256ContenidoAdapter().sha256(contenido) },
        () => catalogosBase.cursos({pagina:1,limite:100,q:''}),undefined,new ExtractorDocxAdapter(),
        process.env.DEMO_ACADEMICO_HABILITADO==='true');
    void materialesAcademicos.procesarLimpiezasPendientes().catch(()=>undefined);
    const timerLimpiezaMateriales=setInterval(()=>void materialesAcademicos.procesarLimpiezasPendientes().catch(()=>undefined),30_000);
    timerLimpiezaMateriales.unref?.();
    this.rutas.use(crearRutasMaterialAcademico(auth,materialesAcademicos,
      new GestionExtraccionMaterialUseCase(new PostgresMaterialExtraccionRepository(pool)),
      new IncorporarCandidataMaterialUseCase(new PostgresIncorporarCandidataMaterialRepository(pool), randomUUID),
      process.env.DEMO_ACADEMICO_HABILITADO==='true'));
    this.rutas.use(crearRutasTemas(new GestionarTemasUseCase(
      new PostgresTemaRepository(pool, this.cacheConsultas), async id => Boolean(await preguntas.curso(id)), this.cursosAsignados, randomUUID,
    )));
    const gestionarSimulacros = new GestionarSimulacrosUseCase(preguntas, randomUUID,
      new PostgresGestionBorradoresSimulacro(pool));
    this.simulacros = { consultar: id => gestionarSimulacros.consultar(id) };
    this.rutas.use(crearRutasSimulacros(gestionarSimulacros,
      new ProgramarSimulacroUseCase(new PostgresProgramacionSimulacro(pool))));
    const versiones = new PostgresVersionSimulacro(pool);
    this.consultarSolucionarioCongelado = id => versiones.solucionarioCongelado(id);
    this.clavesSimulacro = { clave: async id => await versiones.clave(id) ?? gestionarSimulacros.clave(id) };
    this.rutas.use(crearRutasRevision(new RevisarSeparataUseCase(separatas, () => new Date(), almacen),
      id => accesoDocente(id)));
    this.rutas.use(crearRutasSeparata(new SubirSeparataUseCase(preguntas, separatas, almacen, randomUUID, maxBytes,
      accesoDocente), maxBytes, accesoDocente));
    const consultaUsuarios = usuarios ?? {
      consultarAlcanceDocente: async () => null,
      listarSedesActivasDocente: async () => [],
    };
    const entregas = this.repositorioEntregas = new PostgresEntregaPreguntasRepository(pool);
    const titularVigente = async (docenteId: string, sedeId: string, cursoId: string) => {
      const alcance = await consultaUsuarios.consultarAlcanceDocente(docenteId);
      const vinculos = await consultaUsuarios.listarSedesActivasDocente(docenteId);
      return Boolean(alcance?.activo && alcance.cursoPrincipalId === cursoId &&
        vinculos.some(vinculo => vinculo.id === sedeId && vinculo.tipoAsignacion === 'TITULAR_TEORIA'));
    };
    const sedesTitulares = async (docenteId: string) =>
      (await consultaUsuarios.listarSedesActivasDocente(docenteId))
        .filter(vinculo => vinculo.tipoAsignacion === 'TITULAR_TEORIA')
        .map(({ id, nombre }) => ({ id, nombre }));
    const cursoPrincipal = async (docenteId: string) =>
      (await consultaUsuarios.consultarAlcanceDocente(docenteId))?.cursoPrincipalId ?? null;
    this.rutas.use(crearRutasEntregas(
      new SubirEntregaPreguntasUseCase(consultaUsuarios, entregas, almacen, new Sha256ContenidoAdapter(), randomUUID, maxBytes),
      new GestionarEntregasPreguntasUseCase(entregas, randomUUID, titularVigente, sedesTitulares, cursoPrincipal), maxBytes, auth, almacen,
    ));
    const demoAcademicoHabilitado=process.env.DEMO_ACADEMICO_HABILITADO==='true';
    this.rutas.use(crearRutasActualidad(auth, new GestionarPreguntasActualidadUseCase(entregas, randomUUID,undefined,demoAcademicoHabilitado),demoAcademicoHabilitado));
    this.rutas.use(crearRutasSeleccionSimulacro(auth, new GestionarSeleccionSimulacroUseCase(
      new PostgresSeleccionSimulacroRepository(pool, randomUUID),process.env.DEMO_ACADEMICO_HABILITADO==='true'),
      process.env.DEMO_ACADEMICO_HABILITADO==='true',
      new CargarPreguntasTextoSimulacroUseCase(new PostgresCargaTextoSimulacroRepository(pool, randomUUID))));
    const entregasAdmin = new PostgresEntregaAdministrativaPdfRepository(pool);
    this.rutas.use(crearRutasEntregaAdministrativaPdf(
      new SubirEntregaAdministrativaPdfUseCase(entregasAdmin, almacen, maxBytes, new Sha256ContenidoAdapter(), randomUUID), entregasAdmin, maxBytes, auth,
      almacen, new GestionarEntregaAdministrativaPdfUseCase(entregasAdmin, randomUUID),
      process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true',
    ));
    const importacionesExamen = new PostgresImportacionExamenRepository(pool, randomUUID);
    this.rutas.use(crearRutasImportacionExamen(auth,
      new SubirEntregaAdministrativaPdfUseCase(entregasAdmin, almacen, maxBytes, new Sha256ContenidoAdapter(), randomUUID),
      new GestionarEntregaAdministrativaPdfUseCase(entregasAdmin, randomUUID), importacionesExamen,
      new ConfirmarImportacionExamenUseCase(importacionesExamen, new Sha256ContenidoAdapter()), almacen,
      process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true'));
    this.rutas.use(crearRutasCuadernillo(new DescargarCuadernilloUseCase(
      new PostgresCuadernilloRepository(pool), new PdfKitGeneradorCuadernillo(),
    ), auth));
  }

  configurarConsolidacionPadron(callback: ConsolidarPadronPublicacion): void {
    this.repositorioEntregas.configurarConsolidacionPadron(callback);
  }

  consultasVersionadas(transaccion: Pick<Pool, 'query'>,
    despuesDeConfirmar?: (accion: () => Promise<void>) => void): ConsultaSimulacros {
    const versiones = new PostgresVersionSimulacro(transaccion);
    return { consultar: id => consultarVersionVisible(id, () => versiones.congelar(id), this.cacheConsultas, despuesDeConfirmar) };
  }
}

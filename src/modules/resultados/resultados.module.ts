import type { Pool } from 'pg';
import { MiddlewareAutenticacion, RolUsuario } from '../usuarios';
import { ConsultarResultadoUseCase, type NombresCursos } from './aplicacion/consultar-resultado.use-case';
import type { ExamenesFinalizadosPort } from './dominio/fuentes-resultado.port';
import type { Resultado } from './dominio/resultado';
import { PostgresResultadoRepository } from './infraestructura/postgres-resultado-repository';
import { crearRutasResultados } from './presentacion/resultado.routes';
import { crearRutasSolucionario } from './presentacion/solucionario.routes';
import { ConsultarSolucionarioUseCase, ConsultarAccesoSolucionario, ConsultarSnapshotSolucionario } from './aplicacion/consultar-solucionario.use-case';
import { GenerarSolucionarioPdfUseCase } from './aplicacion/generar-solucionario-pdf.use-case';
import { PdfKitSolucionarioAdapter } from './infraestructura/pdfkit-solucionario.adapter';

export interface ConsultaResultadosInterna {
  porSimulacro(id: string, despues?: string, sedeId?: string): Promise<Resultado[]>;
  porPostulante(id: string, despues?: string): Promise<Resultado[]>;
  contarCalificados(ids: string[]): Promise<number>;
  totalesPorSimulacro(sedeId?: string): Promise<{ id: string; total: number }[]>;
}

export interface FuentesSolucionario {
  consultarAcceso: ConsultarAccesoSolucionario;
  consultarSnapshot: ConsultarSnapshotSolucionario;
}

export class ResultadosModule {
  readonly rutas;
  readonly consultas: ConsultaResultadosInterna;
  readonly resultadosParaAnalitica: (simulacroId: string | undefined, despues?: string, sedeId?: string) => Promise<Resultado[]>;

  constructor(pool: Pool, examenes: ExamenesFinalizadosPort, auth: MiddlewareAutenticacion, nombresCursos: NombresCursos,
    solucionario?: FuentesSolucionario) {
    const repo = new PostgresResultadoRepository(pool);
    this.resultadosParaAnalitica = (simulacroId, despues, sedeId) => repo.listarParaAnalitica(simulacroId, despues, sedeId);
    this.rutas = crearRutasResultados(new ConsultarResultadoUseCase(id => repo.buscar(id), examenes, nombresCursos),
      auth.autenticar, auth.requerirRol(RolUsuario.Postulante));
    const fuentes = solucionario ?? { consultarAcceso: async () => null, consultarSnapshot: async () => null };
    const consultarSolucionario = new ConsultarSolucionarioUseCase(
      fuentes.consultarAcceso, fuentes.consultarSnapshot,
    );
    this.rutas.use(crearRutasSolucionario(consultarSolucionario, auth.autenticar,
      new GenerarSolucionarioPdfUseCase(consultarSolucionario, new PdfKitSolucionarioAdapter())));
    this.consultas = {
      porSimulacro: (id, despues, sedeId) => repo.listar('simulacro_id', id, despues, sedeId),
      porPostulante: (id, despues) => repo.listar('postulante_id', id, despues),
      contarCalificados: ids => repo.contarCalificados(ids),
      totalesPorSimulacro: sedeId => repo.totalesPorSimulacro(sedeId),
    };
  }
}

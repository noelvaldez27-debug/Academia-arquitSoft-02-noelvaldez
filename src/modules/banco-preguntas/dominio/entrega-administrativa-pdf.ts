import { ErrorBancoPreguntas } from './errores';

export type EstadoEntregaAdministrativa = 'RECIBIDA' | 'EN_PROCESO' | 'PENDIENTE_EXTRACCION' | 'PENDIENTE_REVISION' | 'ERROR';

export interface DatosEntregaAdministrativaPdf {
  id: string; sedeId: string; simulacroId: string; administradorId: string; archivo: string;
  sha256: string; claveIdempotencia: string; estado?: EstadoEntregaAdministrativa;
}

export class EntregaAdministrativaPdf {
  readonly estado: EstadoEntregaAdministrativa;
  constructor(readonly datos: DatosEntregaAdministrativaPdf) {
    if (!datos.id || !/^[1-9]\d*$/.test(datos.sedeId) || !datos.simulacroId || !datos.administradorId ||
        !datos.archivo || !/^[a-f0-9]{64}$/i.test(datos.sha256) || !/^[A-Za-z0-9._:-]{8,100}$/.test(datos.claveIdempotencia)) {
      throw new ErrorBancoPreguntas('validacion', 'Los datos de la entrega administrativa no son válidos.');
    }
    this.estado = datos.estado ?? 'RECIBIDA';
  }
}

export interface EntregaAdministrativaPdfRepository {
  registrar(entrega: EntregaAdministrativaPdf): Promise<{ entrega: EntregaAdministrativaPdf; duplicada: boolean }>;
  buscar(id: string, sedeIds: string[] | null): Promise<EntregaAdministrativaPdf | null>;
  iniciarProceso(id: string): Promise<{ archivo: string; sha256: string; sedeId: string } | null>;
  marcarPendienteExtraccion(id: string): Promise<void>;
  registrarFalloProcesamiento(id: string): Promise<void>;
  guardarPropuestasExtraccion(id: string, propuestas: { id: string; numero: number; paginaInicio?: number; numeroDocumento?: number;
    claveDetectada?: 'A'|'B'|'C'|'D'|'E'|null; contenido: Record<string, unknown> }[]): Promise<void>;
  consultarPropuestas(id: string, sedeIds: string[] | null): Promise<PropuestaAdministrativaPdf[]>;
  validarPropuesta(id: string, propuestaId: string, sedeIds: string[] | null, administradorId: string,
    cursoId: string, contenido: import('./pregunta').ContenidoPregunta, preguntaId: string): Promise<void>;
}

export interface PropuestaAdministrativaPdf {
  id: string; numero: number; cursoId: string | null; paginaInicio: number | null;
  claveDetectada?: 'A'|'B'|'C'|'D'|'E'|null;
  estado: 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RECHAZADA'; contenido: Record<string, unknown>;
}

import { ErrorBancoPreguntas } from '../dominio/errores';
import { ActorBanco } from './actor-banco';

export interface ProgramacionSimulacro {
  simulacroId: string;
  sedeId: string;
  inicioProgramado: Date;
  finProgramado: Date;
}

export interface VentanaProgramadaSimulacro {
  id: string;
  sedeId: string;
  inicioProgramado: Date;
  finProgramado: Date;
}

export interface ProgramacionSimulacroRepository {
  programar(programacion: ProgramacionSimulacro): Promise<'actualizado' | 'no-encontrado' | 'conflicto'>;
}

export class ProgramarSimulacroUseCase {
  constructor(private readonly repositorio: ProgramacionSimulacroRepository, private readonly reloj = () => new Date()) {}

  async ejecutar(actor: ActorBanco, simulacroId: string, entrada: { sedeId?: unknown; inicio?: unknown; fin?: unknown }) {
    let sedeId: string;
    if (actor.permiso === 'sede' && actor.sedeId && (!entrada.sedeId || entrada.sedeId === actor.sedeId)) {
      sedeId = actor.sedeId;
    } else if (actor.permiso === 'general' && typeof entrada.sedeId === 'string' && /^[1-9]\d*$/.test(entrada.sedeId)) {
      sedeId = entrada.sedeId;
    } else {
      throw new ErrorBancoPreguntas('acceso', 'No tienes permiso para programar simulacros en esa sede.');
    }
    const inicioProgramado = fechaISO(entrada.inicio);
    const finProgramado = fechaISO(entrada.fin);
    if (!inicioProgramado || !finProgramado || inicioProgramado <= this.reloj() || finProgramado <= inicioProgramado) {
      throw new ErrorBancoPreguntas('validacion', 'Indica una ventana futura válida: el inicio debe preceder al fin.');
    }
    const resultado = await this.repositorio.programar({ simulacroId, sedeId, inicioProgramado, finProgramado });
    if (resultado === 'no-encontrado') throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    if (resultado === 'conflicto') throw new ErrorBancoPreguntas('conflicto',
      'El simulacro ya inició su ventana, está congelado o contiene preguntas no validadas para esa sede.');
    return { simulacroId, sedeId, inicioProgramado, finProgramado };
  }
}

function fechaISO(valor: unknown): Date | null {
  if (typeof valor !== 'string') return null;
  const partes = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(valor);
  if (!partes) return null;
  const [, anio, mes, dia, hora, minuto, segundo, , , offsetHora, offsetMinuto] = partes;
  const diasMes = new Date(Date.UTC(Number(anio), Number(mes), 0)).getUTCDate();
  if (Number(mes) < 1 || Number(mes) > 12 || Number(dia) < 1 || Number(dia) > diasMes ||
      Number(hora) > 23 || Number(minuto) > 59 || Number(segundo) > 59 ||
      (offsetHora !== undefined && (Number(offsetHora) > 23 || Number(offsetMinuto) > 59))) return null;
  const fecha = new Date(valor);
  return Number.isFinite(fecha.getTime()) ? fecha : null;
}

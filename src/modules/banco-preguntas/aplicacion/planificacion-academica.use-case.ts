import type { ActorBanco } from './actor-banco';
import { ErrorBancoPreguntas } from '../dominio/errores';

export interface CicloPlan { id: string; nombre: string; iniciaEl: string; terminaEl: string; cerradoEn: string | null }
export interface PlanificacionRepository {
  listar(cicloId: string, sedeId: string | null, semana?: number, cursoId?: string, q?: string): Promise<unknown>;
  crearTema(actorId: string, cicloId: string, semana: number, cursoId: string, nombre: string, inicio: string, fin: string): Promise<unknown>;
  editarTema(actorId: string, id: string, nombre: string): Promise<unknown>;
  cicloTema(id: string): Promise<string | null>;
  historialTema(id: string): Promise<unknown>;
  guardarLimite(actorId: string, sedeId: string, cicloId: string, semana: number, limite: Date, inicio: string, fin: string): Promise<unknown>;
  resolverCurso(nombre: string): Promise<{ id: string; nombre: string } | null>;
  crearPreview(id: string, actorId: string, cicloId: string, filas: FilaPlanExcel[], semanas: number[], errores: ErrorImportacionPlan[]): Promise<unknown>;
  confirmarPreview(id: string, actorId: string, cicloId: string): Promise<unknown>;
  listarCursosOficiales(): Promise<{ id: string; nombre: string }[]>;
}
export interface FilaImportacionPlan { fila: number; celdaOrigen: string; semana: number; curso: string; tema: string; errorCurso?: string }
export interface ErrorImportacionPlan { fila: number; celdaOrigen: string; curso: string; mensaje: string }
export interface FilaPlanExcel { fila: number; celdaOrigen: string; semana: number; curso?: string; tema?: string; cursoId?: string; cursoNombre?: string; estado: 'NUEVO'|'SIN_CAMBIOS'|'INVALIDO'|'DUPLICADO'; error?: string }
export interface DocumentoPlanificacionExcel { semanas: number[]; filas: FilaImportacionPlan[]; errores: ErrorImportacionPlan[] }
export interface ContextoPlanificacion {
  ciclo(id: string): Promise<CicloPlan | null>;
  curso(id: string): Promise<boolean>;
  alcanceDocente(id: string): Promise<{ activo: boolean; cursoPrincipalId: string | null; sedesActivas: { id: string }[] } | null>;
}

export class PlanificacionAcademicaUseCase {
  constructor(private readonly repo: PlanificacionRepository, private readonly contexto: ContextoPlanificacion,
    private readonly generarId: () => string) {}

  async listar(actor: ActorBanco, cicloId: string, sedeSolicitada?: string, semana?: number, cursoId?: string, q = '') {
    const ciclo = await this.cicloValido(cicloId);
    let sede: string | null;
    if (actor.permiso === 'docente') {
      const alcance = await this.contexto.alcanceDocente(actor.id);
      const elegida = sedeSolicitada ?? actor.sedeId ?? undefined;
      if (!alcance?.activo || !alcance.cursoPrincipalId || !elegida || !alcance.sedesActivas.some(s => s.id === elegida)) throw new ErrorBancoPreguntas('acceso', 'No tienes acceso a esta planificación.');
      sede = elegida;
      cursoId = alcance.cursoPrincipalId;
    } else if (actor.permiso === 'sede') {
      if (!actor.sedeId || (sedeSolicitada && sedeSolicitada !== actor.sedeId)) throw new ErrorBancoPreguntas('acceso', 'La sede solicitada está fuera de tu alcance.');
      sede = actor.sedeId;
    } else if (actor.permiso === 'general') {
      if (sedeSolicitada) throw new ErrorBancoPreguntas('validacion', 'El temario es común y no se filtra por sede.');
      sede = null;
    }
    else throw new ErrorBancoPreguntas('acceso', 'Se requiere un perfil autorizado para consultar la planificación.');
    if (semana !== undefined) validarSemana(ciclo, semana);
    const filas = await this.repo.listar(ciclo.id, actor.permiso === 'general' ? (sede || null) : sede, semana, cursoId, q.trim()) as Record<string, unknown>[];
    return filas.map(f => {
      const w = Number(f.semana); const { inicio, fin } = validarSemana(ciclo, w);
      return { ...f, inicioSemana: inicio, finSemana: fin };
    });
  }

  async crearTema(actor: ActorBanco, entrada: { cicloId: string; semana: number; cursoId: string; nombre: unknown }) {
    this.soloGeneral(actor);
    const ciclo = await this.cicloEditable(entrada.cicloId);
    const { inicio, fin } = validarSemana(ciclo, entrada.semana);
    await this.validarCurso(entrada.cursoId);
    return this.repo.crearTema(actor.id, ciclo.id, entrada.semana, entrada.cursoId, nombreTema(entrada.nombre), inicio, fin);
  }

  async editarTema(actor: ActorBanco, id: string, nombre: unknown) {
    this.soloGeneral(actor);
    const cicloId = await this.repo.cicloTema(id);
    if (!cicloId) throw new ErrorBancoPreguntas('no-encontrado', 'El tema no existe.');
    await this.cicloEditable(cicloId);
    return this.repo.editarTema(actor.id, id, nombreTema(nombre));
  }

  async historial(actor: ActorBanco, id: string) {
    if (actor.permiso !== 'general' && actor.permiso !== 'sede') throw new ErrorBancoPreguntas('acceso', 'No tienes acceso al historial administrativo.');
    if (actor.permiso === 'sede' && !actor.sedeId) throw new ErrorBancoPreguntas('acceso', 'La sesión no tiene una sede autorizada.');
    return this.repo.historialTema(id);
  }

  async guardarLimite(actor: ActorBanco, datos: { sedeId?: string; cicloId: string; semana: number; fechaHora: unknown }) {
    if (actor.permiso !== 'sede' || !actor.sedeId) throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede configurar su fecha límite.');
    if (datos.sedeId && datos.sedeId !== actor.sedeId) throw new ErrorBancoPreguntas('acceso', 'La sede solicitada está fuera de tu alcance.');
    const sede = actor.sedeId;
    const ciclo = await this.cicloEditable(datos.cicloId);
    const { inicio, fin } = validarSemana(ciclo, datos.semana);
    if (typeof datos.fechaHora !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(datos.fechaHora)) throw new ErrorBancoPreguntas('validacion', 'Indica fecha y hora local válidas.');
    const fecha = new Date(`${datos.fechaHora}:00-05:00`);
    const dia = datos.fechaHora.slice(0, 10);
    if (!Number.isFinite(fecha.getTime()) || dia < inicio || dia > fin || new Date(`${dia}T00:00:00Z`).getUTCDay() === 0) throw new ErrorBancoPreguntas('validacion', 'La fecha límite debe estar dentro de lunes a sábado de la semana.');
    return this.repo.guardarLimite(actor.id, sede, ciclo.id, datos.semana, fecha, inicio, fin);
  }

  async previsualizarExcel(actor: ActorBanco, cicloId: string, documento: DocumentoPlanificacionExcel) {
    this.soloGeneral(actor); const ciclo = await this.cicloEditable(cicloId);
    const cantidadSemanas = contarSemanas(ciclo);
    if (documento.semanas.length !== cantidadSemanas || documento.semanas.some((semana, i) => semana !== i + 1)) {
      throw new ErrorBancoPreguntas('validacion', `El archivo debe contener las ${cantidadSemanas} semanas del ciclo seleccionado.`);
    }
    const oficiales = await this.repo.listarCursosOficiales();
    const porNombre = new Map(oficiales.map(c => [normalizarClave(c.nombre), c]));
    const normalizadas: FilaPlanExcel[] = [], vistas = new Set<string>();
    for (const fila of documento.filas) {
      let invalid: string | undefined, curso: { id: string; nombre: string } | null = null;
      try { validarSemana(ciclo, fila.semana); } catch { invalid = 'La semana no pertenece al ciclo.'; }
      if (!invalid) curso = porNombre.get(normalizarClave(fila.curso)) ?? null;
      if (!invalid && !curso) invalid = 'El curso no pertenece al catálogo oficial.';
      if (!invalid && fila.errorCurso) invalid = fila.errorCurso;
      if (!fila.tema.trim() || fila.tema.trim().length > 240) invalid = 'El tema es obligatorio y admite hasta 240 caracteres.';
      const tema = normalizarTema(fila.tema);
      const key = `${fila.semana}|${curso?.id ?? fila.curso.toLocaleLowerCase('es')}|${tema.toLocaleLowerCase('es')}`;
      const duplicado = !invalid && vistas.has(key); vistas.add(key);
      normalizadas.push({ fila: fila.fila, celdaOrigen: fila.celdaOrigen, semana: fila.semana, curso: fila.curso, tema, cursoId: curso?.id,
        cursoNombre: curso?.nombre, estado: invalid ? 'INVALIDO' : duplicado ? 'DUPLICADO' : 'NUEVO', error: invalid ?? (duplicado ? 'Fila duplicada en el archivo.' : undefined) });
    }
    return this.repo.crearPreview(this.generarId(), actor.id, ciclo.id, normalizadas, documento.semanas, documento.errores);
  }

  async confirmarExcel(actor: ActorBanco, id: string, cicloId: string) {
    this.soloGeneral(actor);
    await this.cicloEditable(cicloId);
    return this.repo.confirmarPreview(id, actor.id, cicloId);
  }

  listarCursosOficiales() { return this.repo.listarCursosOficiales(); }

  async datosPlantilla(actor: ActorBanco, cicloId: string) {
    this.soloGeneral(actor);
    const ciclo = await this.cicloEditable(cicloId);
    const cursos = await this.repo.listarCursosOficiales();
    if (cursos.length !== 17 || new Set(cursos.map(c => c.id)).size !== 17) {
      throw new ErrorBancoPreguntas('conflicto', 'El catálogo oficial no contiene 17 cursos únicos.');
    }
    return { cursos, cantidadSemanas: contarSemanas(ciclo) };
  }

  private async validarCurso(id: string) { if (!id || !await this.contexto.curso(id)) throw new ErrorBancoPreguntas('validacion', 'Selecciona un curso oficial.'); }
  private soloGeneral(actor: ActorBanco) { if (actor.permiso !== 'general') throw new ErrorBancoPreguntas('acceso', 'Solo el administrador general puede modificar el temario común.'); }
  private async cicloValido(id: string) {
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw new ErrorBancoPreguntas('validacion', 'Ciclo no válido.');
    const ciclo = await this.contexto.ciclo(id);
    if (!ciclo) throw new ErrorBancoPreguntas('no-encontrado', 'Ciclo no encontrado.');
    if (!validarCiclo(ciclo.iniciaEl, ciclo.terminaEl)) throw new ErrorBancoPreguntas('conflicto', 'Este ciclo histórico no contiene semanas académicas completas y se conserva sin cambios.');
    return ciclo;
  }
  private async cicloEditable(id: string) { const ciclo = await this.cicloValido(id); if (ciclo.cerradoEn) throw new ErrorBancoPreguntas('conflicto', 'No se puede modificar un ciclo cerrado.'); return ciclo; }
}

export function validarCiclo(inicio: string, fin: string): boolean {
  const a = Date.parse(`${inicio}T00:00:00Z`), b = Date.parse(`${fin}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const dias = (b - a) / 86_400_000;
  return new Date(a).getUTCDay() === 1 && new Date(b).getUTCDay() === 6 && dias >= 5 && (dias - 5) % 7 === 0;
}
function validarSemana(ciclo: CicloPlan, semana: number) {
  const semanas = contarSemanas(ciclo);
  if (!Number.isSafeInteger(semana) || semana < 1 || semana > semanas) throw new ErrorBancoPreguntas('validacion', 'La semana indicada no pertenece al ciclo.');
  const inicioDate = new Date(Date.parse(`${ciclo.iniciaEl}T00:00:00Z`) + (semana - 1) * 7 * 86_400_000);
  const finDate = new Date(inicioDate.getTime() + 5 * 86_400_000);
  return { inicio: inicioDate.toISOString().slice(0, 10), fin: finDate.toISOString().slice(0, 10) };
}
function contarSemanas(ciclo: CicloPlan) {
  const inicio = Date.parse(`${ciclo.iniciaEl}T00:00:00Z`), fin = Date.parse(`${ciclo.terminaEl}T00:00:00Z`);
  const dias = (fin - inicio) / 86_400_000;
  return (dias + 2) / 7;
}
function normalizarClave(valor: string) {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}
function nombreTema(valor: unknown) { if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > 240) throw new ErrorBancoPreguntas('validacion', 'El tema debe tener entre 1 y 240 caracteres.'); return valor.trim().replace(/\s+/g, ' '); }
function normalizarTema(valor: string) { return valor.trim().replace(/\s+/g, ' '); }

import { AlcanceAdministrador, DocenteRepository, ErrorAccesoDenegado, ErrorConflicto, ErrorNoAutenticado, ErrorNoEncontrado, ErrorValidacion, RolUsuario, SedeRepository, UsuarioRepository } from '../dominio';
import { TipoAsignacionDocente } from '../dominio/docente-repository';
import type { CatalogoCursosPort } from './catalogo-cursos.port';
import type { RegistrarDocenteUseCase } from './registrar-docente.use-case';
import type { CategoriaDocenteExcel, EjecutorCargaDocentes, FilaDocenteExcel, LectorDocentesExcel, PersistenciaCargaDocentesExcel } from './carga-docentes-excel.port';

const normalizar = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('es');
const porFila = (a: FilaDocenteExcel, b: FilaDocenteExcel) => a.numeroFila - b.numeroFila;

export class CargaDocentesExcelUseCase {
  constructor(private readonly persistencia: PersistenciaCargaDocentesExcel, private readonly usuarios: UsuarioRepository,
    private readonly docentes: DocenteRepository, private readonly sedes: SedeRepository, private readonly cursos: CatalogoCursosPort,
    private readonly registrar: RegistrarDocenteUseCase, private readonly leer: LectorDocentesExcel,
    private readonly generarId: () => string, private readonly limites: { maxBytes: number; maxFilas: number }) {}

  async previsualizar(archivo: Buffer, actor?: EjecutorCargaDocentes) {
    const auth = this.administrador(actor);
    const lectura = await this.leer(archivo, { sedeObligatoria: auth.general, maxBytes: this.limites.maxBytes, maxFilas: this.limites.maxFilas });
    const filas: FilaDocenteExcel[] = lectura.errores.map(e => ({ numeroFila: e.numeroFila, categoriaPrevia: 'ERROR', estado: 'PREPARADA', detalle: e.detalle }));
    const catalogo = await this.cursos.listarCursosOficiales?.() ?? [];
    const cursos = new Map(catalogo.map(c => [normalizar(c.nombre), c]));
    const sedes = await this.sedes.listarTodas();
    const mapaSedes = new Map(sedes.map(s => [normalizar(s.nombre), s]));
    for (const fila of lectura.filas) {
      const errores: string[] = [];
      const curso = cursos.get(normalizar(fila.curso));
      if (!/^\d{8}$/.test(fila.dni)) errores.push('El DNI debe representar exactamente ocho dígitos.');
      if (!fila.nombre || fila.nombre.length > 255) errores.push('El nombre es obligatorio y no puede superar 255 caracteres.');
      if (!curso) errores.push('El curso no coincide con un curso oficial.');
      const tipo = fila.tipo === 'TITULAR' ? TipoAsignacionDocente.TitularTeoria : fila.tipo === 'REFUERZO' ? TipoAsignacionDocente.SeminarioRefuerzo : undefined;
      if (!tipo) errores.push('El tipo debe ser TITULAR o REFUERZO.');
      const sede = auth.general ? mapaSedes.get(normalizar(fila.sede ?? '')) : sedes.find(s => String(s.id) === auth.sedeId);
      if (!sede) errores.push(auth.general ? 'La sede no existe en el catálogo.' : 'La sede asignada a la sesión no está disponible.');
      if (!auth.general && fila.sede && normalizar(fila.sede) !== normalizar(sede?.nombre ?? '')) errores.push('El administrador de sede solo puede importar docentes a su sede asignada.');
      filas.push({ numeroFila: fila.numeroFila, dni: fila.dni, nombre: fila.nombre, ...(curso && { cursoPrincipalId: curso.id, cursoNombre: curso.nombre }), ...(tipo && { tipoAsignacion: tipo }), ...(sede && { sedeId: sede.id, sedeNombre: sede.nombre }), categoriaPrevia: errores.length ? 'ERROR' : 'NUEVO', estado: 'PREPARADA', ...(errores.length ? { detalle: errores.join(' ') } : {}) });
    }
    await this.clasificar(filas);
    this.detectarDuplicados(filas);
    await this.detectarConflictosTitular(filas);
    filas.sort(porFila);
    const id = this.generarId(), expira = new Date(Date.now() + 30 * 60_000);
    await this.persistencia.crear(id, auth.actor.id, auth.general ? null : auth.sedeId!, expira, filas);
    return { id, estado: 'PREPARADA', totalFilas: filas.length, expiraEn: expira.toISOString(), resumen: resumirDocentesExcel(filas) };
  }

  async consultar(id: string, actor?: EjecutorCargaDocentes, pagina = 1, limite = 20) {
    const auth = this.administrador(actor), carga = await this.requerirCarga(id);
    this.verificarAlcance(carga, auth);
    const [filas, resumen] = await Promise.all([this.persistencia.filas(id, pagina, limite), this.persistencia.resumen(id, pagina, limite)]);
    return { ...resumen, id, pagina, limite, totalFilas: carga.totalFilas, filas: filas.datos };
  }

  async confirmar(id: string, actor?: EjecutorCargaDocentes) {
    const auth = this.administrador(actor), carga = await this.requerirCarga(id);
    this.verificarAlcance(carga, auth);
    if (carga.estado !== 'PREPARADA') return { id, estado: carga.estado, repetida: true };
    if (new Date(carga.expiraEn).getTime() <= Date.now()) throw new ErrorConflicto('La vista previa venció; importa el archivo nuevamente.');
    const actuales = await this.persistencia.todas(id);
    await this.clasificar(actuales);
    this.detectarDuplicados(actuales);
    await this.detectarConflictosTitular(actuales);
    await this.persistencia.revalidar(id, actuales);
    if (!actuales.some(f => ['NUEVO', 'VINCULACION', 'EXISTENTE_SIN_CAMBIOS'].includes(f.categoriaPrevia))) throw new ErrorValidacion('No hay registros válidos para confirmar. Revisa los conflictos y errores de la vista previa.');
    const confirmada = await this.persistencia.confirmar(id);
    return { id: confirmada.id, estado: confirmada.estado, resumen: resumirDocentesExcel(await this.persistencia.todas(id)) };
  }

  async procesar(id: string): Promise<void> {
    if (!await this.persistencia.reclamar(id)) return;
    const carga = await this.requerirCarga(id), administrador = await this.usuarios.buscarPorId(carga.administradorId);
    if (!administrador?.activo || administrador.rol !== RolUsuario.Administrador || (carga.sedeAlcanceId !== null && String(administrador.sedeId) !== carga.sedeAlcanceId)) { await this.persistencia.completar(id, 'FALLIDA'); return; }
    const filas = await this.persistencia.todas(id);
    for (const fila of filas.filter(f => f.estado === 'PENDIENTE').sort(porFila)) {
      try {
        if (!fila.dni || !fila.nombre || !fila.cursoPrincipalId || !fila.sedeId || !fila.tipoAsignacion) { await this.persistencia.marcarFila(id, fila.numeroFila, 'ERROR', undefined, 'La fila no contiene todos los datos validados.'); continue; }
        const resultado = await this.registrar.ejecutarConResultado({ nombre: fila.nombre, dni: fila.dni, cursoPrincipalId: fila.cursoPrincipalId,
          asignacionesSede: [{ ...(carga.sedeAlcanceId === null ? { sedeId: fila.sedeId } : {}), tipoAsignacion: fila.tipoAsignacion }],
          ejecutor: { id: carga.administradorId, rol: administrador.rol, sedeId: administrador.sedeId, alcanceAdministrador: administrador.alcanceAdministrador } });
        await this.persistencia.marcarFila(id, fila.numeroFila, 'PROCESADA', resultado.resultado);
      } catch (error) {
        if (error instanceof ErrorConflicto || error instanceof ErrorValidacion || error instanceof ErrorAccesoDenegado || error instanceof ErrorNoEncontrado) {
          await this.persistencia.marcarFila(id, fila.numeroFila, error instanceof ErrorConflicto ? 'CONFLICTO' : 'ERROR', undefined, error.message); continue;
        }
        throw error;
      }
    }
    if (!(await this.persistencia.todas(id)).some(f => f.estado === 'PENDIENTE')) await this.persistencia.completar(id);
  }

  private async clasificar(filas: FilaDocenteExcel[]) {
    const grupos = new Map<string, FilaDocenteExcel[]>();
    for (const fila of filas.filter(f => f.dni && f.categoriaPrevia !== 'ERROR')) { const g = grupos.get(fila.dni!) ?? []; g.push(fila); grupos.set(fila.dni!, g); }
    for (const grupo of grupos.values()) {
      if (new Set(grupo.map(f => f.cursoPrincipalId)).size > 1) { grupo.forEach(f => { f.categoriaPrevia = 'CONFLICTO'; f.detalle = 'El mismo DNI aparece con cursos principales distintos.'; }); continue; }
      const existente = await this.usuarios.buscarPorDni(grupo[0].dni!);
      if (!existente) { grupo.sort(porFila).forEach((f, i) => { f.categoriaPrevia = i ? 'VINCULACION' : 'NUEVO'; }); continue; }
      if (existente.rol !== RolUsuario.Docente || !existente.activo || existente.cursoPrincipalId !== grupo[0].cursoPrincipalId) { grupo.forEach(f => { f.categoriaPrevia = 'CONFLICTO'; f.detalle = 'El DNI pertenece a otra cuenta, está inactivo o tiene un curso principal distinto.'; }); continue; }
      const vinculadas = await this.docentes.listarSedesActivas(existente.id!);
      for (const fila of grupo) { const actual = vinculadas.find(v => v.id === fila.sedeId);
        if (actual && actual.tipoAsignacion !== fila.tipoAsignacion) { fila.categoriaPrevia = 'CONFLICTO'; fila.detalle = 'El docente ya tiene otro tipo de asignación en esa sede.'; }
        else fila.categoriaPrevia = actual ? 'EXISTENTE_SIN_CAMBIOS' : 'VINCULACION';
      }
    }
  }

  private detectarDuplicados(filas: FilaDocenteExcel[]) {
    const mapa = new Map<string, FilaDocenteExcel[]>();
    for (const fila of filas.filter(f => f.dni && f.sedeId && f.categoriaPrevia !== 'ERROR')) { const clave = fila.dni + '|' + fila.sedeId; const grupo = mapa.get(clave) ?? []; grupo.push(fila); mapa.set(clave, grupo); }
    for (const grupo of mapa.values()) if (grupo.length > 1) grupo.forEach(f => { f.categoriaPrevia = 'CONFLICTO'; f.detalle = 'El DNI y la sede se repiten en el archivo.'; });
  }

  private async detectarConflictosTitular(filas: FilaDocenteExcel[]) {
    const candidatas=filas.filter(f=>f.tipoAsignacion===TipoAsignacionDocente.TitularTeoria&&f.cursoPrincipalId&&f.sedeId&&['NUEVO','VINCULACION','EXISTENTE_SIN_CAMBIOS'].includes(f.categoriaPrevia));
    const grupos=new Map<string,FilaDocenteExcel[]>();for(const f of candidatas){const key=`${f.cursoPrincipalId}|${f.sedeId}`;const grupo=grupos.get(key)??[];grupo.push(f);grupos.set(key,grupo);}
    for(const grupo of grupos.values()){
      if(grupo.length>1){grupo.forEach(f=>{f.categoriaPrevia='CONFLICTO';f.detalle='El archivo asigna más de un titular al mismo curso y sede.';});continue;}
      const fila=grupo[0], existente= fila.dni ? await this.usuarios.buscarPorDni(fila.dni) : null;
      const ids=await this.docentes.listarIdsPorCurso(fila.cursoPrincipalId!);let titular=false;
      for(const id of ids){if(id===existente?.id)continue;const sedes=await this.docentes.listarSedesActivas(id);if(sedes.some(s=>s.id===fila.sedeId&&s.tipoAsignacion===TipoAsignacionDocente.TitularTeoria)){titular=true;break;}}
      if(titular){fila.categoriaPrevia='CONFLICTO';fila.detalle='Ya existe un titular activo para este curso y sede.';}
    }
  }

  private administrador(actor?: EjecutorCargaDocentes) {
    if (!actor) throw new ErrorNoAutenticado('Acceso no autorizado.');
    if (!actor.activo || actor.rol !== RolUsuario.Administrador || (actor.alcanceAdministrador !== AlcanceAdministrador.General && actor.alcanceAdministrador !== AlcanceAdministrador.Sede)) throw new ErrorAccesoDenegado('Solo un administrador activo puede gestionar cargas de docentes.');
    const general = actor.alcanceAdministrador === AlcanceAdministrador.General;
    if (!general && !actor.sedeId) throw new ErrorAccesoDenegado('El administrador no tiene una sede asignada.');
    return { actor, general, sedeId: general ? null : actor.sedeId };
  }
  private verificarAlcance(carga: { sedeAlcanceId: string | null }, auth: { general: boolean; sedeId: string | null }) {
    if (!auth.general && (carga.sedeAlcanceId === null || carga.sedeAlcanceId !== auth.sedeId)) throw new ErrorAccesoDenegado('La carga no pertenece a la sede autorizada.');
  }
  private async requerirCarga(id: string) { const carga = await this.persistencia.buscar(id); if (!carga) throw new ErrorNoEncontrado('Carga de docentes no encontrada.'); return carga; }
}

export function resumirDocentesExcel(filas: FilaDocenteExcel[]) {
  const resumen: Record<CategoriaDocenteExcel, number> = { NUEVO: 0, VINCULACION: 0, EXISTENTE_SIN_CAMBIOS: 0, CONFLICTO: 0, ERROR: 0 };
  for (const fila of filas) resumen[fila.categoriaPrevia]++;
  return resumen;
}

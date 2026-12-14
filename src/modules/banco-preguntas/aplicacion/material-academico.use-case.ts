import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { ErrorBancoPreguntas } from '../dominio/errores';
import type { MaterialAcademicoRepository, FiltrosMaterial, RegistroMaterial } from './material-academico.port';
import type { ActorBanco } from './actor-banco';
import type { MaterialAcademico } from '../dominio/material-academico';
import type { ServicioUsuariosMaterialPort } from './usuarios-material.port';

const MAX_BYTES = 20 * 1024 * 1024;
const formatos: Record<string, { mime: string; firma: (b: Buffer) => boolean }> = {
  '.pdf': { mime: 'application/pdf', firma: b => b.subarray(0, 5).toString() === '%PDF-' },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', firma: b => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 },
  '.jpg': { mime: 'image/jpeg', firma: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.jpeg': { mime: 'image/jpeg', firma: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  '.png': { mime: 'image/png', firma: b => b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) },
};

export interface ArchivoCargaMaterial { nombre: string; contenido: Buffer }
export interface ArchivoHashMaterial { calcular(contenido: Buffer): string }
export interface ExtractorTextoMaterial { extraer(contenido: Buffer): Promise<string> }

export class MaterialAcademicoUseCase {
  constructor(private readonly repo: MaterialAcademicoRepository, private readonly almacen: AlmacenArchivos,
    private readonly usuarios: ServicioUsuariosMaterialPort,
    private readonly generarId: () => string, private readonly hash: ArchivoHashMaterial,
    private readonly listarCursos: () => Promise<{ id: string; nombre: string }[]> = async () => [],
    private readonly ahora: () => Date = () => new Date(), private readonly extractorDocx?: ExtractorTextoMaterial,
    private readonly demoHabilitado = false) {}

  async registrar(actor: ActorBanco, entrada: { sedeId: string; cicloId: string; semana: number; temaId: string }, archivo: ArchivoCargaMaterial) {
    this.soloDocente(actor);
    this.validarReferencia(entrada.cicloId,entrada.semana);
    const sede = await this.sedeDocente(actor, entrada.sedeId);
    await this.validarCicloAbierto(entrada.cicloId);
    const docente = await this.usuarios.consultarAlcanceDocente(actor.id);
    if (!docente?.activo || !docente.cursoPrincipalId) throw new ErrorBancoPreguntas('acceso','La cuenta docente no tiene una asignación vigente.');
    const tipo = sede.tipoAsignacion;
    if (tipo !== 'TITULAR_TEORIA' && tipo !== 'SEMINARIO_REFUERZO') throw new ErrorBancoPreguntas('acceso','Este vínculo no permite publicar material semanal.');
    const tema = await this.repo.validarTema(entrada.cicloId, entrada.semana, entrada.temaId);
    if (!tema || tema.cursoId !== docente.cursoPrincipalId) throw new ErrorBancoPreguntas('validacion','Selecciona un tema vigente de tu curso, ciclo y semana.');
    const limite = await this.repo.limite(sede.id, entrada.cicloId, entrada.semana);
    const tardio = Boolean(limite && this.ahora().getTime() > new Date(limite).getTime());
    const validado = this.validarArchivo(archivo);
    const id = this.generarId(); const ruta = `materiales-academicos/${sede.id}/${id}`;
    const registro: RegistroMaterial = { actorId: actor.id, docenteId: actor.id, origenCarga: 'DOCENTE', esDemostracion:false,
      sedeId: sede.id, tipoAsignacion: tipo, cursoId: tema.cursoId,
      cicloId: entrada.cicloId, semana: entrada.semana, temaId: entrada.temaId, tardio,
      archivo: { nombre: nombreSeguro(archivo.nombre), mime: validado.mime, bytes: archivo.contenido.length,
        sha256: this.hash.calcular(archivo.contenido), ruta } };
    await this.validarNoDuplicado(registro);
    await this.almacen.guardar(ruta, archivo.contenido);
    let creado:MaterialAcademico;
    try { creado=await this.repo.crear(id,id,registro); }
    catch (error) { await this.eliminarHuérfano(ruta); throw error; }
    return publico((await this.enriquecer([creado]))[0]);
  }

  /** Carga aislada de demostración. No crea ni suplanta un vínculo docente. */
  async registrarDemostracion(actor: ActorBanco, entrada: { cicloId:string; semana:number; temaId:string }, archivo:ArchivoCargaMaterial) {
    if(!this.demoHabilitado) throw new ErrorBancoPreguntas('acceso','La carga de materiales de demostración está deshabilitada.');
    if(actor.permiso!=='sede'||!actor.sedeId) throw new ErrorBancoPreguntas('acceso','Solo un administrador de sede puede registrar material de demostración.');
    this.validarReferencia(entrada.cicloId,entrada.semana);
    await this.validarCicloAbierto(entrada.cicloId);
    const tema=await this.repo.validarTema(entrada.cicloId,entrada.semana,entrada.temaId);
    if(!tema) throw new ErrorBancoPreguntas('validacion','Selecciona un tema vigente del ciclo y semana indicados.');
    const limite=await this.repo.limite(actor.sedeId,entrada.cicloId,entrada.semana);
    const tardio=Boolean(limite&&this.ahora().getTime()>new Date(limite).getTime());
    const validado=this.validarArchivo(archivo);const id=this.generarId();const ruta=`materiales-academicos/${actor.sedeId}/demo/${id}`;
    const registro:RegistroMaterial={actorId:actor.id,docenteId:null,origenCarga:'ADMIN_DEMOSTRACION',esDemostracion:true,
      sedeId:actor.sedeId,tipoAsignacion:'ADMIN_DEMOSTRACION',cursoId:tema.cursoId,cicloId:entrada.cicloId,
      semana:entrada.semana,temaId:entrada.temaId,tardio,archivo:{nombre:nombreSeguro(archivo.nombre),mime:validado.mime,
        bytes:archivo.contenido.length,sha256:this.hash.calcular(archivo.contenido),ruta}};
    await this.validarNoDuplicado(registro);
    await this.almacen.guardar(ruta,archivo.contenido);
    let creado:MaterialAcademico;
    try{creado=await this.repo.crear(id,id,registro);}catch(error){await this.eliminarHuérfano(ruta);throw error;}
    return publico((await this.enriquecer([creado]))[0]);
  }

  async reemplazar(actor: ActorBanco, id: string, archivo: ArchivoCargaMaterial) {
    this.soloDocente(actor);
    const anterior = await this.propietario(actor, id);
    await this.validarCicloAbierto(anterior.cicloId);
    const sede = await this.sedeDocente(actor, anterior.sedeId);
    const validado = this.validarArchivo(archivo);
    const nuevoId = this.generarId(); const ruta = `materiales-academicos/${sede.id}/${nuevoId}`;
    const registro: RegistroMaterial = { actorId: actor.id, sedeId: sede.id, tipoAsignacion: anterior.tipoAsignacion,
      cursoId: anterior.cursoId, cicloId: anterior.cicloId, semana: anterior.semana, temaId: anterior.temaId, tardio: anterior.tardio,
      archivo: { nombre: nombreSeguro(archivo.nombre), mime: validado.mime, bytes: archivo.contenido.length,
        sha256: this.hash.calcular(archivo.contenido), ruta } };
    await this.validarNoDuplicado(registro);
    await this.almacen.guardar(ruta, archivo.contenido);
    let reemplazo:MaterialAcademico;
    try { reemplazo=await this.repo.reemplazar(nuevoId,anterior.id,registro); }
    catch (error) { await this.eliminarHuérfano(ruta); throw error; }
    await this.procesarLimpiezasPendientes();
    return publico((await this.enriquecer([reemplazo]))[0]);
  }

  async listar(actor: ActorBanco, filtros: Omit<FiltrosMaterial,'actorId'|'rol'|'cicloAutorizado'> & { cicloId: string }) {
    if (!filtros.cicloId && actor.permiso !== 'ninguno') throw new ErrorBancoPreguntas('validacion','Selecciona un ciclo académico.');
    if(filtros.cicloId)this.validarReferencia(filtros.cicloId,filtros.semana);
    const f: FiltrosMaterial = { ...filtros, q: undefined, actorId: actor.id, rol: actor.permiso as FiltrosMaterial['rol'] };
    if (actor.permiso === 'docente') {
      if (!f.sedeId) throw new ErrorBancoPreguntas('validacion','Selecciona una sede docente vigente.');
      await this.sedeDocente(actor, f.sedeId); f.docenteId = actor.id;
    } else if (actor.permiso === 'sede') {
      if (!actor.sedeId || (f.sedeId && f.sedeId !== actor.sedeId)) throw new ErrorBancoPreguntas('acceso','La sede solicitada está fuera de tu alcance.');
      f.sedeId = actor.sedeId;
    } else if (actor.permiso === 'general') {
      if (f.sedeId && !/^\d+$/.test(f.sedeId)) throw new ErrorBancoPreguntas('validacion','La sede no es válida.');
    } else if (actor.permiso === 'ninguno') {
      const ciclo = await (this.usuarios.consultarCicloMatricula?.(actor.id) ?? Promise.resolve(null));
      if (!ciclo || (f.cicloId && ciclo !== f.cicloId) || !actor.sedeId) throw new ErrorBancoPreguntas('acceso','No tienes materiales publicados para ese ciclo.');
      f.cicloId = ciclo; f.rol = 'postulante'; f.sedeId = actor.sedeId; f.cicloAutorizado = ciclo; f.estado = 'PUBLICADO';
    } else throw new ErrorBancoPreguntas('acceso','No tienes acceso a materiales académicos.');
    const filas=await this.enriquecer(await this.repo.listar(f));
    const q=filtros.q?.trim().toLocaleLowerCase('es');
    return filas.filter(m=>!q||[m.nombreArchivo,m.docenteNombre,m.cursoNombre,m.sedeNombre,m.tema]
      .some(valor=>String(valor??'').toLocaleLowerCase('es').includes(q))).map(publico);
  }

  async sedeAsignada(actor: ActorBanco): Promise<{ id: string; nombre: string }> {
    if (actor.permiso !== 'sede' || !actor.sedeId) throw new ErrorBancoPreguntas('acceso','La consulta solo está disponible para el administrador de sede.');
    const sede = (await this.usuarios.listarSedesAcademicas?.() ?? []).find(x => String(x.id) === String(actor.sedeId));
    if (!sede) throw new ErrorBancoPreguntas('no-encontrado','La sede asignada no está disponible.');
    return { id: String(sede.id), nombre: sede.nombre };
  }

  async seguimiento(actor: ActorBanco, filtros: { cicloId:string;sedeId?:string;semana?:number;cursoId?:string;docenteId?:string;tipoAsignacion?:'TITULAR_TEORIA'|'SEMINARIO_REFUERZO';estado?:string;desde?:string;hasta?:string;q?:string }) {
    if(actor.permiso!=='general'&&actor.permiso!=='sede') throw new ErrorBancoPreguntas('acceso','Solo administración puede consultar seguimiento semanal.');
    if(!filtros.cicloId) throw new ErrorBancoPreguntas('validacion','Selecciona un ciclo académico.');
    this.validarReferencia(filtros.cicloId,filtros.semana);
    if(filtros.desde&&filtros.hasta&&filtros.desde>filtros.hasta)throw new ErrorBancoPreguntas('validacion','El rango de fechas no es válido.');
    let sedeId=filtros.sedeId;
    if(actor.permiso==='sede') { if(!actor.sedeId||(sedeId&&sedeId!==actor.sedeId)) throw new ErrorBancoPreguntas('acceso','La sede solicitada está fuera de tu alcance.'); sedeId=actor.sedeId; }
    const cursos=await this.listarCursos();
    const cursosFiltrados=cursos.filter(c=>!filtros.cursoId||c.id===filtros.cursoId);
    const candidatos=(await Promise.all(cursosFiltrados.map(async curso=>({curso,ids:await this.usuarios.listarDocentesPorCurso(curso.id)})))).flatMap(x=>x.ids.map(id=>({id,curso:x.curso})));
    const evaluados=await Promise.all(candidatos.map(async ({id,curso})=>{
      if(filtros.docenteId&&filtros.docenteId!==id)return null;
      const [usuario,asignaciones]=await Promise.all([this.usuarios.consultarPorId(id),this.usuarios.listarSedesActivasDocente(id)]);
      if(!usuario?.activo)return null;
      const alcance=await this.usuarios.consultarAlcanceDocente(id);
      if(!alcance?.activo||alcance.cursoPrincipalId!==curso.id)return null;
      return asignaciones.filter(a=>(!sedeId||a.id===sedeId)&&(!filtros.tipoAsignacion||a.tipoAsignacion===filtros.tipoAsignacion)&&
        (a.tipoAsignacion==='TITULAR_TEORIA'||a.tipoAsignacion==='SEMINARIO_REFUERZO')).map(a=>({docenteId:id,docenteNombre:usuario.nombre,cursoId:curso.id,cursoNombre:curso.nombre,sedeId:a.id,sedeNombre:a.nombre,tipoAsignacion:a.tipoAsignacion}));
    }));
    // El texto de seguimiento también busca docente/curso/sede; no delegarlo
    // al filtro de nombre de archivo del repositorio.
    const materiales=await this.repo.listar({actorId:actor.id,rol:actor.permiso,sedeId,cicloId:filtros.cicloId,semana:filtros.semana,
      cursoId:filtros.cursoId,docenteId:filtros.docenteId,tipoAsignacion:filtros.tipoAsignacion,
      estado:filtros.estado==='PUBLICADO'||filtros.estado==='OCULTO'?filtros.estado:undefined,desde:filtros.desde,hasta:filtros.hasta});
    const filas=[] as Record<string,unknown>[];
    for(const asignacion of evaluados.flat().filter((x):x is NonNullable<typeof x>=>Boolean(x))){
      if(filtros.semana){
        const delDocente=materiales.filter(m=>m.docenteId===asignacion.docenteId&&m.sedeId===asignacion.sedeId&&m.cursoId===asignacion.cursoId&&m.semana===filtros.semana);
        if ((filtros.desde || filtros.hasta) && !delDocente.length) continue;
        const ultima=delDocente[0];
        const limite=await this.repo.limite(asignacion.sedeId,filtros.cicloId,filtros.semana);
        const estado=ultima?.estado??(limite?(this.ahora().getTime()>new Date(limite).getTime()?'SIN_MATERIAL_RECIBIDO':'FECHA_LIMITE_PENDIENTE'):'SIN_MATERIAL_REGISTRADO');
        const cumplimiento=ultima?(ultima.tardio?'TARDIA':'A_TIEMPO'):'PENDIENTE';
        if(!filtros.estado||filtros.estado===estado||filtros.estado===cumplimiento) filas.push({...asignacion,semana:filtros.semana,estado,cumplimiento,tardio:ultima?.tardio??false,creadoEn:ultima?.creadoEn??null,cantidadMateriales:delDocente.length});
      } else {
        const delDocente=materiales.filter(m=>m.docenteId===asignacion.docenteId&&m.sedeId===asignacion.sedeId&&m.cursoId===asignacion.cursoId);
        if ((filtros.desde || filtros.hasta) && !delDocente.length) continue;
        for(const material of delDocente) if(!filtros.estado||filtros.estado===material.estado||filtros.estado===(material.tardio?'TARDIA':'A_TIEMPO')) filas.push({...asignacion,semana:material.semana,estado:material.estado,cumplimiento:material.tardio?'TARDIA':'A_TIEMPO',tardio:material.tardio,creadoEn:material.creadoEn,cantidadMateriales:delDocente.length,materialId:material.id});
        if(!delDocente.length&&(!filtros.estado||filtros.estado==='PENDIENTE'||filtros.estado==='SIN_MATERIAL_REGISTRADO')) filas.push({...asignacion,semana:null,estado:'SIN_MATERIAL_REGISTRADO',cumplimiento:'PENDIENTE',tardio:false,creadoEn:null,cantidadMateriales:0});
      }
    }
    const q=filtros.q?.trim().toLocaleLowerCase('es');
    return filas.filter(fila=>!q||[
      fila.docenteNombre,fila.cursoNombre,fila.sedeNombre,fila.tipoAsignacion,
      materiales.find(m=>m.id===fila.materialId)?.nombreArchivo,
    ].some(valor=>String(valor??'').toLocaleLowerCase('es').includes(q)))
      .sort((a,b)=>String(a.cursoNombre).localeCompare(String(b.cursoNombre),'es')||String(a.docenteNombre).localeCompare(String(b.docenteNombre),'es'));
  }

  async obtenerArchivo(actor: ActorBanco, id: string) {
    const material = await this.autorizado(actor,id);
    if(actor.permiso==='docente'&&material.estado!=='PUBLICADO')throw new ErrorBancoPreguntas('no-encontrado','El material no existe.');
    return { nombre: material.nombreArchivo, mime: material.mime, contenido: await this.almacen.obtener(material.archivoRuta) };
  }

  async obtenerTextoDocx(actor:ActorBanco,id:string) {
    const material=await this.autorizado(actor,id);
    if(actor.permiso==='docente'&&material.estado!=='PUBLICADO')throw new ErrorBancoPreguntas('no-encontrado','El material no existe.');
    if(material.mime!=='application/vnd.openxmlformats-officedocument.wordprocessingml.document'||!this.extractorDocx)
      throw new ErrorBancoPreguntas('validacion','La vista textual solo está disponible para archivos DOCX.');
    const texto=await this.extractorDocx.extraer(await this.almacen.obtener(material.archivoRuta));
    return {texto:texto.slice(0,200_000),limitado:texto.length>200_000};
  }

  async cambiarEstado(actor: ActorBanco, id: string, estado: 'PUBLICADO'|'OCULTO'|'RETIRADO') {
    const material = await this.autorizado(actor,id);
    if (estado === 'RETIRADO' && actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso','Solo el docente propietario puede retirar su material.');
    if ((estado === 'OCULTO'||estado==='PUBLICADO') && actor.permiso !== 'sede' && actor.permiso !== 'general') throw new ErrorBancoPreguntas('acceso','Solo administración puede ocultar o volver a publicar material.');
    if (actor.permiso === 'docente' && material.docenteId !== actor.id) throw new ErrorBancoPreguntas('acceso','Solo puedes retirar tu propio material.');
    const ok = await this.repo.cambiarEstado(id,estado,actor.id);
    if (!ok) throw new ErrorBancoPreguntas('conflicto','El material ya no está vigente o no admite ese cambio de estado.');
    if(estado==='RETIRADO')await this.procesarLimpiezasPendientes();
    const preguntasAfectadas=estado==='RETIRADO'?await this.repo.preguntasAfectadasPorRetiro(id):[];
    return { id, estado, preguntasAfectadas };
  }

  async vincularFuentePregunta(actor: ActorBanco, materialId: string, preguntaId: string, numeroVersion: number) {
    if(actor.permiso!=='sede'&&actor.permiso!=='general')throw new ErrorBancoPreguntas('acceso','Solo administración puede vincular una fuente a una pregunta.');
    if(!Number.isSafeInteger(numeroVersion)||numeroVersion<1)throw new ErrorBancoPreguntas('validacion','La versión de pregunta no es válida.');
    const material=await this.autorizado(actor,materialId);
    if(material.estado!=='PUBLICADO')throw new ErrorBancoPreguntas('conflicto','Solo se pueden vincular materiales publicados.');
    await this.repo.vincularFuentePregunta(materialId,preguntaId,numeroVersion,material.sedeId,actor.id);
    return { materialId, preguntaId, numeroVersion, vinculada: true };
  }

  async procesarLimpiezasPendientes() {
    let pendientes;
    try{pendientes=await this.repo.reclamarLimpiezasPendientes(10);}catch{return;}
    for(const pendiente of pendientes){
      try{
        if(await this.repo.archivoCompartido(pendiente.archivoRuta,pendiente.materialId)){
          await this.repo.posponerLimpieza(pendiente.id);
          continue;
        }
        if(!this.almacen.eliminar)throw new Error('El adaptador no permite liberar archivos.');
        await this.almacen.eliminar(pendiente.archivoRuta);
        await this.repo.completarLimpieza(pendiente.id,pendiente.materialId,true);
      }catch{
        await this.repo.reintentarLimpieza(pendiente.id).catch(()=>undefined);
      }
    }
  }

  private async autorizado(actor: ActorBanco,id: string): Promise<MaterialAcademico> {
    const m = await this.repo.buscar(id);
    if (!m || (m.estado!=='PUBLICADO'&&m.estado!=='OCULTO')) throw new ErrorBancoPreguntas('no-encontrado','El material no existe.');
    if (actor.permiso === 'general') return m;
    if (actor.permiso === 'sede' && actor.sedeId === m.sedeId) return m;
    if (actor.permiso === 'docente' && actor.id === m.docenteId && (await this.sedeDocente(actor,m.sedeId))) return m;
    if (actor.permiso === 'ninguno' && actor.sedeId === m.sedeId && m.estado === 'PUBLICADO' &&
      await (this.usuarios.consultarCicloMatricula?.(actor.id) ?? Promise.resolve(null)) === m.cicloId) return m;
    throw new ErrorBancoPreguntas('no-encontrado','El material no existe.');
  }
  private async propietario(actor: ActorBanco,id: string) { const m = await this.autorizado(actor,id); if (m.docenteId !== actor.id || m.estado !== 'PUBLICADO') throw new ErrorBancoPreguntas('acceso','Solo puedes reemplazar tu material publicado.'); return m; }
  private async sedeDocente(actor: ActorBanco,id: string) { const sedes = await this.usuarios.listarSedesActivasDocente(actor.id); const sede = sedes.find(s => s.id === id); if (!sede) throw new ErrorBancoPreguntas('acceso','La sede no pertenece a tus vínculos vigentes.'); return sede; }
  private validarArchivo(archivo: ArchivoCargaMaterial) {
    if (!Buffer.isBuffer(archivo.contenido) || archivo.contenido.length === 0 || archivo.contenido.length > MAX_BYTES) throw new ErrorBancoPreguntas('validacion','El archivo debe pesar entre 1 byte y 20 MB.');
    const extension = archivo.nombre.toLowerCase().match(/\.[^.]+$/)?.[0] ?? ''; const formato = formatos[extension];
    if (!formato || !formato.firma(archivo.contenido)) throw new ErrorBancoPreguntas('validacion','Formato no admitido o contenido que no corresponde a PDF, DOCX, JPG o PNG.');
    return formato;
  }
  private async validarNoDuplicado(registro: RegistroMaterial) {
    if (await this.repo.existeDuplicado(registro.docenteId??registro.actorId,registro.sedeId,registro.archivo.sha256,registro.esDemostracion??false)) throw new ErrorBancoPreguntas('conflicto','Este mismo archivo ya fue recibido en la sede.');
  }
  private async eliminarHuérfano(ruta: string) { try { await this.almacen.eliminar?.(ruta); } catch { /* El fallo no debe ocultar la causa de persistencia. */ } }
  private soloDocente(actor: ActorBanco) { if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso','Solo una cuenta docente puede publicar material semanal.'); }
  private async validarCicloAbierto(cicloId:string) {
    if (!this.usuarios.consultarCicloAcademico) return;
    const ciclo=await this.usuarios.consultarCicloAcademico(cicloId);
    if (!ciclo || ciclo.cerradoEn) throw new ErrorBancoPreguntas('validacion','El ciclo académico no existe o está cerrado.');
  }
  private async enriquecer(materiales:MaterialAcademico[]):Promise<MaterialAcademico[]> {
    const docenteIds=[...new Set(materiales.map(m=>m.docenteId).filter((id):id is string=>id!==null))];
    const cicloIds=[...new Set(materiales.map(m=>m.cicloId))];
    const [usuarios,sedes,ciclos]=await Promise.all([
      Promise.all(docenteIds.map(async id=>[id,await this.usuarios.consultarPorId(id)] as const)),
      this.usuarios.listarSedesAcademicas?.()??Promise.resolve([]),
      Promise.all(cicloIds.map(async id=>[id,await this.usuarios.consultarCicloAcademico?.(id)] as const)),
    ]);
    const nombresDocentes=new Map(usuarios.map(([id,u])=>[id,u?.nombre??'']));
    const nombresSedes=new Map(sedes.map(s=>[s.id,s.nombre]));
    const nombresCiclos=new Map(ciclos.map(([id,c])=>[id,c?.nombre??'']));
    return materiales.map(m=>({...m,docenteNombre:m.docenteId?nombresDocentes.get(m.docenteId)??m.docenteNombre??'':'Carga administrativa de demostración',
      sedeNombre:nombresSedes.get(m.sedeId)??m.sedeNombre??'',cicloNombre:nombresCiclos.get(m.cicloId)??m.cicloNombre??''}));
  }
  private validarReferencia(cicloId:string,semana?:number) {
    if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(cicloId))throw new ErrorBancoPreguntas('validacion','El ciclo académico no es válido.');
    if(semana!==undefined&&(!Number.isInteger(semana)||semana<1||semana>60))throw new ErrorBancoPreguntas('validacion','La semana debe estar entre 1 y 60.');
  }
}

function nombreSeguro(nombre: string) { const limpio = nombre.replace(/[\\/\0-\x1f]/g,'_').trim().slice(-200); return limpio || 'material'; }
function publico(m: MaterialAcademico) {
  const { sha256: _sha, archivoRuta: _ruta, ...datos } = m;
  return datos;
}

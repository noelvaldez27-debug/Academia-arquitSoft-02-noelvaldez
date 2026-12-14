import { useEffect, useRef, useState, type FormEvent } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Campo, CargaArchivo, Estado, EtiquetaEstado, Ventana } from '../../compartido/controles';

import { descargar } from '../../compartido/descargar';

interface Sede { id: string; nombre: string }
interface Ciclo { id: string; nombre: string; iniciaEl: string; terminaEl: string; cerradoEn: string | null }
interface Curso { id: string; nombre: string }
interface PaginaCursos { datos: Curso[]; pagina: number; hayMas: boolean }
interface ConteoCiclo { total: number; activos: number; archivados: number }
interface DetalleCiclo extends Ciclo {
  matricula: ConteoCiclo;
  porSede: (ConteoCiclo & { sedeId: string; sedeNombre: string })[];
  porCarrera: (ConteoCiclo & { carrera: string })[];
}
interface Usuario { id: string; nombre: string; dni: string | null; correo: string; rol: string; activo: boolean; sedeId: string | null; carrera: string | null; cursoPrincipalId?: string | null; sedes?: (Sede & { tipoAsignacion?: string })[]; condicion?: 'MATRICULADO' | 'LIBRE' | null; estado?: 'ACTIVO' | 'ARCHIVADO' | 'INACTIVO'; ciclos?: { id: string; nombre: string; vinculado: boolean }[] }
interface Pagina { usuarios: Usuario[]; total: number; pagina: number; limite: number }
interface OpcionesEstudiantes { carreras: string[]; ciclos: { id: string; nombre: string }[] }
interface HistorialCredenciales {
  estado: { cambioObligatorio: boolean; venceEn: string | null };
  eventos: { id: string; evento: string; creadoEn: string; actor: { id: string; nombre: string } }[];
  paginacion: { pagina: number; limite: number; total: number };
}
interface PasswordTemporal { passwordTemporal: string; venceEn: string; nombre: string }
interface FilaDocenteExcel { numeroFila: number; nombre?: string; dni?: string; cursoNombre?: string; sedeNombre?: string; tipoAsignacion?: string; categoriaPrevia: string; estado: string; resultado?: string; detalle?: string }
interface VistaCargaDocentes { id: string; estado: string; pagina: number; limite: number; totalFilas: number; filas: FilaDocenteExcel[]; resumen?: Record<string, number> }
const api = '/api/usuarios';
const tiposAsignacion = [{ valor: 'TITULAR_TEORIA', texto: 'Titular de teoría' }, { valor: 'SEMINARIO_REFUERZO', texto: 'Reforzamiento' }];
const nombreTipoAsignacion = (tipo?: string) => tipo === 'TITULAR_TEORIA' ? 'Titular de teoría' : tipo === 'SEMINARIO_REFUERZO' ? 'Reforzamiento' : 'Pendiente de clasificación';
const mensaje = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';
const fechaCorta = (fecha: string) => {
  const [anio, mes, dia] = fecha.slice(0, 10).split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : fecha;
};

function StudentRegistrationForm({ ciclos, general, sedes, sedeAsignada, recuperar, ocupado, onSubmit, cancelar }:
  { ciclos: { valor: string; texto: string }[]; general: boolean; sedes: { valor: string; texto: string }[];
    sedeAsignada?: string | null; recuperar?: Usuario; ocupado: boolean;
    onSubmit: (valores: Record<string, FormDataEntryValue>) => Promise<void>; cancelar: () => void }) {
  return <form onSubmit={e => { e.preventDefault(); const data = Object.fromEntries(new FormData(e.currentTarget));
    void onSubmit(Object.fromEntries(Object.entries(data).filter(([, value]) => value !== ''))); }} className="grid gap-4">
    <Campo id="gestion-nombre" name="nombre" etiqueta="Nombre" defaultValue={recuperar?.nombre} maxLength={120} required />
    <Campo id="gestion-dni" name="dni" etiqueta="DNI" defaultValue={recuperar?.dni ?? undefined} readOnly={Boolean(recuperar)} inputMode="numeric" pattern="[0-9]{8}" required />
    {general ? <Selector nombre="sedeId" etiqueta="Sede del usuario" opciones={sedes} vacio="Selecciona una sede" inicial={recuperar?.sedeId ?? undefined} requerido />
      : <input type="hidden" name="sedeId" value={sedeAsignada ?? ''} />}
    <Campo id="gestion-carrera" name="carrera" etiqueta="Carrera" defaultValue={recuperar?.carrera ?? undefined} maxLength={100} required />
    <Selector nombre="cicloId" etiqueta="Ciclo académico" opciones={ciclos} vacio="Selecciona un ciclo" requerido />
    {recuperar && <p>La recuperación conserva la cuenta y requiere el DNI ya registrado.</p>}
    <div className="flex flex-wrap justify-end gap-2"><Boton type="button" icono="cancelar" className="boton-secundario" disabled={ocupado} onClick={cancelar}>Cancelar</Boton>
      <Boton type="submit" icono="guardar" disabled={ocupado || ciclos.length === 0}>{ocupado ? 'Guardando…' : 'Guardar registro'}</Boton></div>
  </form>;
}

export function Selector({ nombre, etiqueta, opciones, vacio, onChange, valor, requerido, inicial }:
  { nombre: string; etiqueta: string; opciones: { valor: string; texto: string }[]; vacio?: string;
    onChange?: (valor: string) => void; valor?: string; requerido?: boolean; inicial?: string }) {
  return <label className="grid gap-2 text-sm font-semibold">{etiqueta}
    <select className="campo" name={nombre} value={valor} defaultValue={inicial} required={requerido} onChange={event => onChange?.(event.currentTarget.value)}>
      {vacio !== undefined && <option value="">{vacio}</option>}
      {opciones.map(o => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
    </select>
  </label>;
}

export function GestionUsuarios({ seccion, navegar }: { seccion: string; navegar?: (ruta: string) => void }) {
  const { sesion, solicitar } = usarSesion();
  const general = sesion?.perfil === 'general';
  const parametrosIniciales = new URLSearchParams(window.location.search);
  const [rol] = useState(seccion === 'docentes' ? 'DOCENTE' : seccion === 'administradores' ? 'ADMINISTRADOR' : 'POSTULANTE');
  const [sede, cambiarSede] = useState(() => general ? parametrosIniciales.get('sedeId') ?? '' : '');
  const [archivados, cambiarArchivados] = useState(false);
  const [busqueda, buscar] = useState('');
  const [termino, aplicarBusqueda] = useState('');
  const [pagina, cambiarPagina] = useState(1);
  const [limite, cambiarLimite] = useState(15);
  const [carreraFiltro, cambiarCarreraFiltro] = useState('');
  const [cursoFiltro, cambiarCursoFiltro] = useState('');
  const [tipoAsignacionFiltro, cambiarTipoAsignacionFiltro] = useState('');
  const [cicloFiltro, cambiarCicloFiltro] = useState(() => parametrosIniciales.get('cicloId') ?? '');
  const [estadoFiltro, cambiarEstadoFiltro] = useState('');
  const [datos, cambiarDatos] = useState<Pagina>();
  const [opcionesListas, cargarOpcionesListas] = useState(false);
  const [sedes, cambiarSedes] = useState<Sede[]>();
  const [ciclos, cambiarCiclos] = useState<Ciclo[]>();
  const [cursos, cambiarCursos] = useState<Curso[]>();
  const [sedeDocenteNueva, cambiarSedeDocenteNueva] = useState('');
  const [opcionesEstudiantes, cambiarOpcionesEstudiantes] = useState<OpcionesEstudiantes>();
  const [verDetalles, abrirDetalles] = useState<Usuario>();
  const [abrirRegistro, establecerAbrirRegistro] = useState(false);
  const [abrirImportacionDocentes, cambiarAbrirImportacionDocentes] = useState(false);
  const [archivoDocentes, cambiarArchivoDocentes] = useState<File>();
  const [cargaDocentes, cambiarCargaDocentes] = useState<VistaCargaDocentes>();
  const [paginaDocentes, cambiarPaginaDocentes] = useState(1);
  const [errorCargaDocentes, cambiarErrorCargaDocentes] = useState('');
  const [errorRegistroDocente, establecerErrorRegistroDocente] = useState('');
  const [confirmarArchivo, establecerConfirmarArchivo] = useState<string[]>();
  const [seleccion, seleccionar] = useState<string[]>([]);
  const [error, cambiarError] = useState('');
  const [errorAdministrador, cambiarErrorAdministrador] = useState('');
  const [exito, cambiarExito] = useState('');
  const [version, refrescar] = useState(0);
  const [ocupado, ocupar] = useState(false);
  const [recuperar, cambiarRecuperacion] = useState<Usuario>();
  const [entrega, cambiarEntrega] = useState<string>();
  const [cargarEntrega, cambiarCargarEntrega] = useState(false);
  const [credencialesDe, seleccionarCredenciales] = useState<Usuario>();
  const [historial, cambiarHistorial] = useState<HistorialCredenciales>();
  const [cargandoHistorial, ocuparHistorial] = useState(false);
  const [paginaHistorial, cambiarPaginaHistorial] = useState(1);
  const [restablecerPara, prepararRestablecimiento] = useState<Usuario>();
  const [identidadVerificada, confirmarIdentidad] = useState(false);
  const [passwordTemporal, mostrarPasswordTemporal] = useState<PasswordTemporal>();
  const [passwordTemporalVisible, cambiarPasswordTemporalVisible] = useState(false);
  const [detalleCicloId, cambiarDetalleCicloId] = useState<string>();
  const [sedeDetalleCiclo, cambiarSedeDetalleCiclo] = useState('');
  const [detalleCiclo, cambiarDetalleCiclo] = useState<DetalleCiclo>();
  const [cargandoDetalleCiclo, ocuparDetalleCiclo] = useState(false);
  const [errorDetalleCiclo, cambiarErrorDetalleCiclo] = useState('');
  const mutacion = useRef(false);
  const controla = seccion === 'usuarios' || seccion === 'estudiantes' || seccion === 'docentes' || seccion === 'administradores';
  const necesitaOpcionesEstudiantes = seccion === 'estudiantes' || (seccion === 'usuarios' && rol === 'POSTULANTE');
  const necesitaCatalogoCursos = controla && rol === 'DOCENTE';
  const estudiantes = seccion === 'estudiantes' || (seccion === 'usuarios' && rol === 'POSTULANTE');
  useEffect(() => { cambiarSedeDocenteNueva(''); }, [verDetalles?.id]);
  useEffect(() => {
    const control = new AbortController();
    const cargar = necesitaOpcionesEstudiantes
      ? Promise.all([
        solicitar<Sede[]>(api + '/sedes', { signal: control.signal }),
        solicitar<Ciclo[]>(api + '/ciclos', { signal: control.signal }),
        solicitar<OpcionesEstudiantes>(api + '/estudiantes/opciones', { signal: control.signal }),
      ]).then(([s, c, oe]) => { cambiarSedes(s); cambiarCiclos(c); cambiarOpcionesEstudiantes(oe); cargarOpcionesListas(true); })
      : necesitaCatalogoCursos
      ? Promise.all([
        solicitar<Sede[]>(api + '/sedes', { signal: control.signal }),
        solicitar<PaginaCursos>('/api/banco-preguntas/cursos?pagina=1&limite=100', { signal: control.signal }),
      ]).then(([s, catalogo]) => {
        cambiarSedes(s); cambiarCursos(catalogo.datos); cargarOpcionesListas(true);
      })
      : Promise.all([
        solicitar<Sede[]>(api + '/sedes', { signal: control.signal }),
        solicitar<Ciclo[]>(api + '/ciclos', { signal: control.signal }),
      ]).then(([s, c]) => { cambiarSedes(s); cambiarCiclos(c); cargarOpcionesListas(true); });
    void cargar
      .catch(e => { if (!control.signal.aborted) cambiarError(mensaje(e)); });
    return () => control.abort();
  }, [solicitar, version, necesitaOpcionesEstudiantes, necesitaCatalogoCursos]);
  useEffect(() => {
    if (!detalleCicloId) return;
    const control = new AbortController();
    const query = new URLSearchParams();
    if (general && sedeDetalleCiclo) query.set('sedeId', sedeDetalleCiclo);
    cambiarErrorDetalleCiclo('');
    ocuparDetalleCiclo(true);
    const cadenaQuery = query.toString();
    void solicitar<DetalleCiclo>(api + '/ciclos/' + detalleCicloId + '/detalle' + (cadenaQuery ? '?' + cadenaQuery : ''), { signal: control.signal })
      .then(resultado => { if (!control.signal.aborted) cambiarDetalleCiclo(resultado); })
      .catch(e => { if (!control.signal.aborted) cambiarErrorDetalleCiclo(mensaje(e)); })
      .finally(() => { if (!control.signal.aborted) ocuparDetalleCiclo(false); });
    return () => control.abort();
  }, [detalleCicloId, sedeDetalleCiclo, general, solicitar]);
  useEffect(() => {
    const normalizada = busqueda.trim();
    if (normalizada === termino) return;
    const reloj = setTimeout(() => { aplicarBusqueda(normalizada); cambiarPagina(1); seleccionar([]); cambiarError(''); }, 300);
    return () => clearTimeout(reloj);
  }, [busqueda, termino]);
  useEffect(() => {
    if (!controla || (estudiantes && !opcionesListas)) return;
    const control = new AbortController();
    cambiarDatos(undefined);
    const query = new URLSearchParams({ rol, pagina: String(pagina), limite: String(limite), ...(sede && { sedeId: sede }),
      ...(archivados && !estudiantes ? { archivados: 'true' } : {}), ...(termino && { q: termino }),
      ...(estudiantes && carreraFiltro && { carrera: carreraFiltro }), ...(estudiantes && cicloFiltro && { cicloId: cicloFiltro }),
      ...(rol === 'DOCENTE' && cursoFiltro && { cursoPrincipalId: cursoFiltro }),
      ...(rol === 'DOCENTE' && tipoAsignacionFiltro && { tipoAsignacion: tipoAsignacionFiltro }),
      ...((estudiantes || rol === 'ADMINISTRADOR' || rol === 'DOCENTE') && estadoFiltro && { estado: estadoFiltro }) });
    const endpoint = api + '?' + query;
    void solicitar<Pagina>(endpoint, { signal: control.signal })
      .then(r => { if (!control.signal.aborted) {
        cambiarDatos(r);
        if (r.pagina !== pagina) cambiarPagina(r.pagina);
      } })
      .catch(e => { if (!control.signal.aborted) cambiarError(mensaje(e)); });
    return () => control.abort();
  }, [controla, opcionesListas, solicitar, rol, sede, pagina, limite, estudiantes, archivados, termino, carreraFiltro, cicloFiltro, cursoFiltro, tipoAsignacionFiltro, estadoFiltro, version]);

  async function operar(accion: () => Promise<void>, texto: string | (() => string), errorLocal?: (mensaje: string) => void) {
    if (mutacion.current) return;
    mutacion.current = true;
    ocupar(true);
    cambiarError('');
    errorLocal?.('');
    cambiarExito('');
    try {
      await accion();
      cambiarExito(typeof texto === 'function' ? texto() : texto);
      seleccionar([]);
      refrescar(n => n + 1);
    } catch (e) { const seguro = mensaje(e); if (errorLocal) errorLocal(seguro); else cambiarError(seguro); }
    finally { mutacion.current = false; ocupar(false); }
  }

  async function consultarCargaDocentes(id: string, pagina = paginaDocentes) {
    const detalle = await solicitar<VistaCargaDocentes>(api + `/docentes/excel/previsualizaciones/${id}?pagina=${pagina}&limite=10`);
    cambiarCargaDocentes(detalle);
  }
  async function descargarPlantillaDocentes() {
    try { const archivo = await solicitar<Blob>(api + '/docentes/excel/plantilla', { formato: 'archivo' }); descargar(archivo, 'plantilla-docentes.xlsx'); }
    catch (e) { cambiarError(mensaje(e)); }
  }
  async function previsualizarDocentes() {
    if (!archivoDocentes) { cambiarErrorCargaDocentes('Selecciona un archivo Excel.'); return; }
    ocupar(true); cambiarErrorCargaDocentes('');
    try { const datos = new FormData(); datos.append('archivo', archivoDocentes);
      const creada = await solicitar<{id:string}>(api + '/docentes/excel/previsualizaciones', {method:'POST',datos,mensajeValidacionSeguro:true});
      cambiarPaginaDocentes(1); await consultarCargaDocentes(creada.id,1);
    } catch(e) { cambiarErrorCargaDocentes(mensaje(e)); } finally { ocupar(false); }
  }
  async function confirmarCargaDocentes() {
    if (!cargaDocentes) return; ocupar(true); cambiarErrorCargaDocentes('');
    try { await solicitar(api + `/docentes/excel/previsualizaciones/${cargaDocentes.id}/confirmar`,{method:'POST',datos:{},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true}); await consultarCargaDocentes(cargaDocentes.id); }
    catch(e) { cambiarErrorCargaDocentes(mensaje(e)); } finally { ocupar(false); }
  }
  useEffect(() => {
    if (!cargaDocentes || !['PENDIENTE','PROCESANDO'].includes(cargaDocentes.estado)) return;
    const id=cargaDocentes.id; const timer=window.setInterval(() => { void consultarCargaDocentes(id).catch(e=>cambiarErrorCargaDocentes(mensaje(e))); },1500);
    return () => window.clearInterval(timer);
  }, [cargaDocentes?.id,cargaDocentes?.estado,paginaDocentes,solicitar]);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datosFormulario = new FormData(formulario);
    const campos = Object.fromEntries([...datosFormulario.entries()].filter(([nombre]) => nombre !== 'sedeIds' && nombre !== 'tipoAsignacion' && !nombre.startsWith('tipoSede-')));
    const valores: Record<string, unknown> = Object.fromEntries(Object.entries(campos).filter(([, valor]) => valor !== ''));
    if (seccion === 'ciclos' && !cicloNuevoValido(String(valores.iniciaEl ?? ''), String(valores.terminaEl ?? ''))) {
      cambiarError('El ciclo debe iniciar lunes, terminar sábado y contener semanas completas.');
      return;
    }
    if (controla && rol === 'DOCENTE') {
      const asignaciones = general
        ? datosFormulario.getAll('sedeIds').map(String).map(sedeId => ({ sedeId, tipoAsignacion: String(datosFormulario.get('tipoSede-' + sedeId) ?? '') }))
        : [{ tipoAsignacion: String(datosFormulario.get('tipoAsignacion') ?? '') }];
      valores.asignacionesSede = asignaciones;
    }
    if (controla && estudiantes && !general) valores.sedeId = sesion?.sedeId ?? '';
    if (controla && rol === 'DOCENTE' && general && !(valores.asignacionesSede as {sedeId:string}[]).length) {
      establecerErrorRegistroDocente('Selecciona al menos una sede para el docente.');
      return;
    }
    const recurso = controla ? estudiantes ? 'estudiantes' : rol === 'DOCENTE' ? 'docentes' : 'administradores-sede' : seccion;
    let textoResultado = 'Registro guardado.';
    const altaDocente = controla && rol === 'DOCENTE';
    void operar(async () => {
      cambiarEntrega(undefined);
      const creado = await solicitar<{ id: string; credencialesDisponibles?: boolean; cicloResultado?: string }>(api + '/' + recurso, {
        method: 'POST', datos: valores, ...(recurso === 'docentes' ? { mensajeValidacionSeguro: true, mensajeConflictoSeguro: true } : {}),
      });
      if (recurso === 'estudiantes' && creado.credencialesDisponibles) { cambiarEntrega(creado.id); cambiarCargarEntrega(false); }
      if (recurso === 'estudiantes') textoResultado = ({
        creada: 'Estudiante registrado en el ciclo.',
        recuperada: 'Cuenta archivada recuperada para el ciclo.',
        vinculada: 'Cuenta activa vinculada al ciclo sin cambiar sus credenciales.',
        existente: 'La cuenta ya estaba vinculada a este ciclo.',
      } as Record<string, string>)[creado.cicloResultado ?? ''] ?? textoResultado;
      cambiarRecuperacion(undefined);
      if (controla && (rol === 'ADMINISTRADOR' || rol === 'DOCENTE')) { establecerAbrirRegistro(false); establecerErrorRegistroDocente(''); }
      if (seccion === 'sedes' || seccion === 'ciclos') establecerAbrirRegistro(false);
      formulario.reset();
    }, () => textoResultado, altaDocente ? establecerErrorRegistroDocente : undefined);
  }

  const sedesVisibles = (sedes ?? []).filter(s => general || String(s.id) === String(sesion?.sedeId));
  const sedesOpciones = sedesVisibles.map(s => ({ valor: s.id, texto: s.nombre }));
  const ciclosOpciones = (ciclos ?? []).filter(c => !c.cerradoEn).map(c => ({ valor: c.id, texto: c.nombre }));
  const actualizarFiltro = (accion: () => void) => { accion(); cambiarPagina(1); seleccionar([]); cambiarDatos(undefined); cambiarError(''); };
  function limpiarFiltros() {
    actualizarFiltro(() => {
      cambiarSede(''); cambiarCarreraFiltro(''); cambiarCursoFiltro(''); cambiarTipoAsignacionFiltro('');
      cambiarCicloFiltro(''); cambiarEstadoFiltro(''); cambiarArchivados(false); buscar(''); aplicarBusqueda('');
    });
  }
  async function exportarPadron() {
    const filtros = new URLSearchParams();
    if (general && sede) filtros.set('sedeId', sede);
    if (termino) filtros.set('q', termino);
    if (estudiantes) {
      if (carreraFiltro) filtros.set('carrera', carreraFiltro);
      if (cicloFiltro) filtros.set('cicloId', cicloFiltro);
    } else if (rol === 'DOCENTE') {
      if (cursoFiltro) filtros.set('cursoPrincipalId', cursoFiltro);
      if (tipoAsignacionFiltro) filtros.set('tipoAsignacion', tipoAsignacionFiltro);
    }
    if (estadoFiltro) filtros.set('estado', estadoFiltro);
    const consulta = filtros.toString();
    const recurso = estudiantes ? 'estudiantes' : 'docentes';
    const archivo = await solicitar<Blob>(`${api}/exportaciones/${recurso}.xlsx${consulta ? `?${consulta}` : ''}`, { formato: 'archivo', mensajeNoEncontradoSeguro: true });
    descargar(archivo, `padron-${recurso}.xlsx`);
  }
  const tituloSeccion = seccion === 'estudiantes' ? 'Estudiantes' : seccion === 'docentes' ? 'Docentes'
    : seccion === 'administradores' ? 'Administradores' : seccion === 'sedes' ? 'Sedes'
      : seccion === 'ciclos' ? 'Ciclos académicos' : 'Usuarios';
  const hayFiltros = Boolean(busqueda || termino || sede || carreraFiltro || cursoFiltro || tipoAsignacionFiltro || cicloFiltro || estadoFiltro || archivados);
  function seleccionarPagina(ids: string[]) {
    seleccionar(actuales => [...new Set([...actuales.filter(id => !datos?.usuarios.some(u => u.id === id)), ...ids])]);
  }
  function cambiarPaginaLista(nueva: number) { seleccionar([]); cambiarPagina(nueva); }
  const archivar = (ids: string[]) => establecerConfirmarArchivo(ids);

  function abrirDetalleCiclo(id: string) {
    cambiarSedeDetalleCiclo('');
    cambiarDetalleCiclo(undefined);
    cambiarErrorDetalleCiclo('');
    cambiarDetalleCicloId(id);
  }

  function cerrarDetalleCiclo() {
    cambiarDetalleCicloId(undefined);
    cambiarDetalleCiclo(undefined);
    cambiarSedeDetalleCiclo('');
    cambiarErrorDetalleCiclo('');
  }

  function irAlPadronDelCiclo() {
    if (!detalleCiclo) return;
    const query = new URLSearchParams({ cicloId: detalleCiclo.id });
    if (general && sedeDetalleCiclo) query.set('sedeId', sedeDetalleCiclo);
    if (general) query.set('rol', 'POSTULANTE');
    navegar?.(`/panel/${general ? 'general' : 'sede'}/usuarios/estudiantes?${query}`);
    cerrarDetalleCiclo();
  }

  async function consultarHistorial(usuario: Usuario, paginaSolicitada = 1) {
    seleccionarCredenciales(usuario);
    cambiarPaginaHistorial(paginaSolicitada);
    cambiarHistorial(undefined);
    cambiarError('');
    ocuparHistorial(true);
    try {
      const query = new URLSearchParams({ pagina: String(paginaSolicitada), limite: '20' });
      cambiarHistorial(await solicitar<HistorialCredenciales>(api + '/estudiantes/' + usuario.id + '/credenciales/historial?' + query));
    } catch (e) { cambiarError(mensaje(e)); }
    finally { ocuparHistorial(false); }
  }

  async function restablecerPassword() {
    if (!restablecerPara || !identidadVerificada || ocupado) return;
    ocupar(true);
    cambiarError('');
    cambiarExito('');
    mostrarPasswordTemporal(undefined);
      cambiarPasswordTemporalVisible(false);
    try {
      const temporal = await solicitar<{ passwordTemporal: string; venceEn: string }>(
        api + '/estudiantes/' + restablecerPara.id + '/password/restablecer',
        { method: 'POST', datos: { identidadVerificada: true } },
      );
      mostrarPasswordTemporal({ ...temporal, nombre: restablecerPara.nombre });
      cambiarPasswordTemporalVisible(false);
      cambiarExito('Contraseña temporal generada. Entrégala al estudiante en privado.');
      prepararRestablecimiento(undefined);
      confirmarIdentidad(false);
      refrescar(n => n + 1);
    } catch (e) { cambiarError(mensaje(e)); }
    finally { ocupar(false); }
  }


  return <div className="mt-4 grid gap-4">
    <div className="barra-acciones">
      <div><h2 className="titulo-seccion">{tituloSeccion}</h2>
        {seccion === 'estudiantes' && <p className="subtitulo-seccion">Padrón, matrícula y estado de cuentas de tu alcance.</p>}
        {seccion === 'docentes' && <p className="subtitulo-seccion">Curso principal, tipo de vínculo y sedes autorizadas.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {estudiantes && <><Boton icono="registrar" className="w-fit" onClick={() => { cambiarError(''); cambiarRecuperacion(undefined); establecerAbrirRegistro(true); }}>Registrar estudiante</Boton>
          <Boton icono="importar" className="boton-secundario w-fit" onClick={() => navegar?.(`/panel/${sesion?.perfil ?? 'sede'}/usuarios/estudiantes/cargas`)}>Importar Excel</Boton>
          <Boton icono="descargar" className="boton-secundario w-fit" onClick={() => void operar(exportarPadron, 'Padrón de estudiantes exportado.')}>Exportar Excel</Boton></>}
        {rol === 'DOCENTE' && <><Boton icono="registrar" className="w-fit" onClick={() => { cambiarError(''); establecerErrorRegistroDocente(''); establecerAbrirRegistro(true); }}>Registrar docente</Boton>
          <Boton icono="importar" className="boton-secundario w-fit" onClick={() => { cambiarErrorCargaDocentes(''); cambiarCargaDocentes(undefined); cambiarAbrirImportacionDocentes(true); }}>Importar Excel</Boton>
          <Boton icono="descargar" className="boton-secundario w-fit" onClick={() => void operar(exportarPadron, 'Padrón de docentes exportado.')}>Exportar Excel</Boton></>}
        {general && rol === 'ADMINISTRADOR' && <Boton icono="registrar" className="w-fit" onClick={() => { cambiarError(''); establecerAbrirRegistro(true); }}>Registrar administrador de sede</Boton>}
        {seccion === 'sedes' && general && <Boton icono="registrar" className="w-fit" onClick={() => { cambiarError(''); establecerAbrirRegistro(true); }}>Nueva sede</Boton>}
        {seccion === 'ciclos' && general && <Boton icono="registrar" className="w-fit" onClick={() => { cambiarError(''); establecerAbrirRegistro(true); }}>Nuevo ciclo</Boton>}
      </div>
    </div>
    {error && !abrirRegistro && <div><Estado tipo="error">{error}</Estado><Boton className="boton-secundario mt-2" onClick={() => { cambiarError(''); refrescar(n => n + 1); }}>Actualizar datos</Boton></div>}
    {exito && <Estado>{exito}</Estado>}
    {!sedes && !error && <Estado tipo="carga">Cargando catálogos…</Estado>}
    {controla && <>
      <div className="filtros-admin" aria-label="Buscar y filtrar usuarios">
        <label className="grid gap-1.5 text-sm font-semibold">Buscar por nombre, DNI o correo
          <span className="relative block"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
            <input id="filtrar-pagina" aria-label="Buscar por nombre, DNI o correo" type="search" className="campo pl-9" maxLength={160} value={busqueda} onChange={e => buscar(e.currentTarget.value)} />
          </span>
        </label>
        {general && <Selector nombre="filtroSede" etiqueta="Sede" opciones={sedesOpciones} vacio="Todas las sedes" valor={sede} onChange={v => actualizarFiltro(() => cambiarSede(v))} />}
        {estudiantes && <>
          <Selector nombre="filtroCarrera" etiqueta="Carrera" opciones={(opcionesEstudiantes?.carreras ?? []).map(v => ({ valor: v, texto: v }))} vacio="Todas las carreras" valor={carreraFiltro} onChange={v => actualizarFiltro(() => cambiarCarreraFiltro(v))} />
          <Selector nombre="filtroCiclo" etiqueta="Ciclo académico" opciones={(opcionesEstudiantes?.ciclos ?? []).map(v => ({ valor: v.id, texto: v.nombre }))} vacio="Todos los ciclos" valor={cicloFiltro} onChange={v => actualizarFiltro(() => cambiarCicloFiltro(v))} />
          <Selector nombre="filtroEstado" etiqueta="Estado" opciones={[{ valor: 'ACTIVO', texto: 'Activo' }, { valor: 'ARCHIVADO', texto: 'Archivado' }, { valor: 'INACTIVO', texto: 'Inactivo' }]} vacio="Todos los estados" valor={estadoFiltro} onChange={v => actualizarFiltro(() => { cambiarEstadoFiltro(v); cambiarArchivados(v === 'ARCHIVADO'); })} />
          <label className="flex items-center gap-2"><input type="checkbox" checked={archivados} onChange={e => actualizarFiltro(() => { cambiarArchivados(e.currentTarget.checked); cambiarEstadoFiltro(e.currentTarget.checked ? 'ARCHIVADO' : ''); })} /> Solo archivados</label>
          {!general && <p className="self-center text-sm text-slate-600">Sede asignada: {sedesVisibles[0]?.nombre ?? '—'}</p>}
        </>}
        {rol === 'ADMINISTRADOR' && <Selector nombre="filtroEstado" etiqueta="Estado" opciones={[{ valor: 'ACTIVO', texto: 'Activo' }, { valor: 'INACTIVO', texto: 'Inactivo' }]} vacio="Todos los estados" valor={estadoFiltro} onChange={v => actualizarFiltro(() => cambiarEstadoFiltro(v))} />}
        {rol === 'DOCENTE' && <>
          <Selector nombre="filtroCursoDocente" etiqueta="Curso" opciones={(cursos ?? []).map(c => ({ valor: c.id, texto: c.nombre }))} vacio="Todos los cursos" valor={cursoFiltro} onChange={v => actualizarFiltro(() => cambiarCursoFiltro(v))} />
          <Selector nombre="filtroTipoAsignacion" etiqueta="Tipo de asignación" opciones={[...tiposAsignacion, { valor: 'PENDIENTE_CLASIFICACION', texto: 'Pendiente de clasificación' }]} vacio="Todos los tipos" valor={tipoAsignacionFiltro} onChange={v => actualizarFiltro(() => cambiarTipoAsignacionFiltro(v))} />
          <Selector nombre="filtroEstadoDocente" etiqueta="Estado de cuenta" opciones={[{ valor: 'ACTIVO', texto: 'Activo' }, { valor: 'INACTIVO', texto: 'Inactivo' }]} vacio="Todos los estados" valor={estadoFiltro} onChange={v => actualizarFiltro(() => cambiarEstadoFiltro(v))} />
        </>}
        <Selector nombre="limite" etiqueta="Registros por página" opciones={[10, 15, 25, 50, 100].map(n => ({ valor: String(n), texto: String(n) }))} valor={String(limite)} onChange={v => actualizarFiltro(() => cambiarLimite(Number(v)))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {hayFiltros ? <Boton type="button" className="boton-secundario" onClick={limpiarFiltros}>Limpiar filtros</Boton> : <span />}
        {estudiantes && datos && datos.usuarios.some(u => seleccion.includes(u.id)) && <Boton icono="archivar" className="boton-peligro" disabled={ocupado} onClick={() => archivar(datos.usuarios.filter(u => seleccion.includes(u.id)).map(u => u.id))}>Archivar seleccionados ({datos.usuarios.filter(u => seleccion.includes(u.id)).length})</Boton>}
      </div>
      {!datos && !error && <Estado tipo="carga">Cargando usuarios…</Estado>}
      {datos && datos.usuarios.length === 0 && <Estado>No hay usuarios para estos filtros.</Estado>}
      {datos && datos.usuarios.length > 0 && <>
        <div className="max-h-[min(65vh,42rem)] overflow-auto rounded-xl border border-slate-200 bg-white" tabIndex={0} role="region" aria-label="Listado de usuarios">
          <table className="tabla-admin">
            <thead className="sticky top-0 z-10 bg-slate-100"><tr>{estudiantes && <th scope="col"><input type="checkbox" aria-label="Seleccionar estudiantes activos de esta página" checked={datos.usuarios.filter(u => u.activo).length > 0 && datos.usuarios.filter(u => u.activo).every(u => seleccion.includes(u.id))} onChange={e => seleccionarPagina(e.currentTarget.checked ? [...seleccion, ...datos.usuarios.filter(u => u.activo).map(u => u.id)] : seleccion.filter(id => !datos.usuarios.some(u => u.id === id)))} /></th>}<th scope="col">N.º</th><th scope="col">Nombre</th>{rol === 'DOCENTE' && <th scope="col">Curso</th>}{rol === 'DOCENTE' && <th scope="col">Tipo de asignación por sede</th>}{rol === 'ADMINISTRADOR' && <th scope="col">Sede</th>}<th scope="col">Estado</th><th scope="col">Detalles</th></tr></thead>
            <tbody>{datos.usuarios.map((u, indice) => <tr key={u.id}>
              {estudiantes && <td className="p-3"><input type="checkbox" aria-label={'Seleccionar a ' + u.nombre} disabled={!u.activo} checked={seleccion.includes(u.id)} onChange={e => seleccionar(e.currentTarget.checked ? [...seleccion, u.id] : seleccion.filter(id => id !== u.id))} /></td>}
              <td>{(datos.pagina - 1) * datos.limite + indice + 1}</td>
              <td className="p-3"><strong>{u.nombre}</strong>{!estudiantes && rol !== 'DOCENTE' && <><div>{u.correo}</div>{u.dni && <div>DNI {u.dni}</div>}</>}</td>
              {rol === 'DOCENTE' && <td className="p-3">{(cursos ?? []).find(c => c.id === u.cursoPrincipalId)?.nombre ?? '—'}</td>}
              {rol === 'DOCENTE' && <td className="p-3">{u.sedes?.map(s => `${s.nombre}: ${nombreTipoAsignacion(s.tipoAsignacion)}`).join('; ') || '—'}</td>}
              {rol === 'ADMINISTRADOR' && <td className="p-3">{(sedes ?? []).find(s => String(s.id) === String(u.sedeId))?.nombre ?? '—'}</td>}
              <td><EtiquetaEstado estado={u.estado === 'ARCHIVADO' || (archivados && estudiantes) ? 'Archivado' : u.estado === 'INACTIVO' ? 'Inactivo' : u.activo ? 'Activo' : 'Inactivo'} /></td>
              <td className="p-3"><div className="flex flex-wrap gap-2">
                {estudiantes && <Boton icono="detalle" className="boton-secundario" onClick={() => abrirDetalles(u)}>Detalles</Boton>}
                {rol === 'ADMINISTRADOR' && <Boton icono="detalle" className="boton-secundario" onClick={() => { cambiarErrorAdministrador(''); abrirDetalles(u); }}>Detalles</Boton>}
                {rol === 'DOCENTE' && !estudiantes && <Boton icono="detalle" className="boton-secundario" onClick={() => abrirDetalles(u)}>Detalles</Boton>}
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span role="status">Mostrando {datos.total ? (datos.pagina - 1) * datos.limite + 1 : 0}–{Math.min(datos.pagina * datos.limite, datos.total)} de {datos.total} registros</span>
          <Boton className="boton-secundario" disabled={datos.pagina <= 1} onClick={() => cambiarPaginaLista(1)}>Primera</Boton>
          <Boton className="boton-secundario" disabled={datos.pagina <= 1} onClick={() => cambiarPaginaLista(datos.pagina - 1)}>Anterior</Boton>
          {Array.from({ length: Math.min(5, Math.ceil(datos.total / datos.limite)) }, (_, i) => Math.max(1, Math.min(datos.pagina - 2, Math.ceil(datos.total / datos.limite) - 4)) + i).map(n => <Boton key={n} className={n === datos.pagina ? '' : 'boton-secundario'} aria-current={n === datos.pagina ? 'page' : undefined} onClick={() => cambiarPaginaLista(n)}>{n}</Boton>)}
          <Boton className="boton-secundario" disabled={datos.pagina * datos.limite >= datos.total} onClick={() => cambiarPaginaLista(datos.pagina + 1)}>Siguiente</Boton>
          <Boton className="boton-secundario" disabled={datos.pagina * datos.limite >= datos.total} onClick={() => cambiarPaginaLista(Math.max(1, Math.ceil(datos.total / datos.limite)))}>Última</Boton>
          <label className="flex items-center gap-2">Ir a página <input aria-label="Ir a página" type="number" min={1} max={Math.max(1, Math.ceil(datos.total / datos.limite))} className="campo w-20" onKeyDown={e => { if (e.key === 'Enter') { const n = Number(e.currentTarget.value); if (n > 0) cambiarPaginaLista(Math.min(n, Math.ceil(datos.total / datos.limite))); } }} /></label>
        </div>
      </>}
    </>}
    <Ventana abierta={Boolean(verDetalles)} titulo={verDetalles?.rol === 'ADMINISTRADOR' ? 'Detalles del administrador de sede' : verDetalles?.rol === 'DOCENTE' ? 'Detalles del docente' : 'Detalles del estudiante'} cerrar={() => { cambiarErrorAdministrador(''); abrirDetalles(undefined); }}>
      {verDetalles?.rol === 'ADMINISTRADOR' ? <div className="grid gap-3">
        {errorAdministrador && <Estado tipo="error">{errorAdministrador}</Estado>}
        <dl className="grid gap-2 sm:grid-cols-2"><div><dt className="font-semibold">Nombre</dt><dd>{verDetalles.nombre}</dd></div><div><dt className="font-semibold">Correo</dt><dd>{verDetalles.correo}</dd></div><div><dt className="font-semibold">Sede</dt><dd>{(sedes ?? []).find(s => String(s.id) === String(verDetalles.sedeId))?.nombre ?? '—'}</dd></div><div><dt className="font-semibold">Estado</dt><dd>{verDetalles.activo ? 'Activo' : 'Inactivo'}</dd></div></dl>
        {general && verDetalles.id !== sesion?.id && verDetalles.sedeId != null && <Boton className="boton-secundario" disabled={ocupado} onClick={() => {
          const administrador = verDetalles;
          void operar(async () => {
            await solicitar(api + '/' + administrador.id + '/' + (administrador.activo ? 'desactivar' : 'reactivar'), { method: 'PATCH' });
            abrirDetalles({ ...administrador, activo: !administrador.activo, estado: administrador.activo ? 'INACTIVO' : 'ACTIVO' });
          }, 'Estado actualizado.', cambiarErrorAdministrador);
        }}>{verDetalles.activo ? 'Desactivar administrador' : 'Reactivar administrador'}</Boton>}
        <p>El administrador gestiona su propia contraseña desde Mi cuenta.</p>
      </div> : verDetalles?.rol === 'DOCENTE' ? <div className="grid gap-3">
        <dl className="grid gap-2 sm:grid-cols-2"><div><dt className="font-semibold">Nombre</dt><dd>{verDetalles.nombre}</dd></div><div><dt className="font-semibold">DNI</dt><dd>{verDetalles.dni ?? '—'}</dd></div><div><dt className="font-semibold">Correo</dt><dd>{verDetalles.correo}</dd></div><div><dt className="font-semibold">Estado de cuenta</dt><dd>{verDetalles.activo ? 'Activo' : 'Inactivo'}</dd></div><div><dt className="font-semibold">Curso principal</dt><dd>{(cursos ?? []).find(c => c.id === verDetalles.cursoPrincipalId)?.nombre ?? '—'}</dd></div></dl>
        <section aria-label="Sedes del docente"><h3 className="font-semibold">Sedes vinculadas</h3>{verDetalles.sedes?.length ? <ul className="grid gap-3">{verDetalles.sedes.map(s => <li key={s.id} className="rounded-lg border border-slate-200 p-3"><strong>{s.nombre}</strong><span className="ml-2 text-sm">{nombreTipoAsignacion(s.tipoAsignacion)}</span>{(general || String(s.id) === String(sesion?.sedeId)) && <form onSubmit={e => { e.preventDefault(); const tipoAsignacion = String(new FormData(e.currentTarget).get('tipoAsignacion') ?? ''); const pendiente = s.tipoAsignacion === 'PENDIENTE_CLASIFICACION';
          void operar(async () => { await solicitar(api + '/docentes/' + verDetalles.id + '/sedes/' + s.id + (pendiente ? '/clasificar' : '/tipo'), { method: 'PATCH', datos: { tipoAsignacion } }); abrirDetalles({ ...verDetalles, sedes: verDetalles.sedes?.map(v => v.id === s.id ? { ...v, tipoAsignacion } : v) }); }, pendiente ? 'Asignación clasificada.' : 'Tipo de asignación actualizado.');
        }} className="mt-2 flex flex-wrap items-end gap-2"><Selector nombre="tipoAsignacion" etiqueta={s.tipoAsignacion === 'PENDIENTE_CLASIFICACION' ? 'Clasificar asignación' : 'Tipo de asignación'} opciones={tiposAsignacion} vacio="Selecciona un tipo" inicial={s.tipoAsignacion === 'PENDIENTE_CLASIFICACION' ? undefined : s.tipoAsignacion} requerido /><Boton className="boton-secundario" disabled={ocupado}>{s.tipoAsignacion === 'PENDIENTE_CLASIFICACION' ? 'Clasificar' : 'Guardar tipo'}</Boton></form>}{(general || String(s.id) === String(sesion?.sedeId)) && <Boton className="boton-secundario mt-2" disabled={ocupado} onClick={() => {
          if (!window.confirm(`Retirar vínculo de ${s.nombre}? El docente conservará su cuenta e historial.`)) return;
          void operar(async () => { await solicitar(api + '/docentes/' + verDetalles.id + '/sedes/' + s.id, { method: 'DELETE' }); abrirDetalles({ ...verDetalles, sedes: verDetalles.sedes?.filter(v => v.id !== s.id) }); }, 'Vínculo de sede retirado.');
        }}>{general ? 'Retirar vínculo' : 'Retirar vínculo de mi sede'}</Boton>}</li>)}</ul> : <p>Sin sedes vinculadas.</p>}</section>
        {!verDetalles.sedes?.some(s => String(s.id) === String(sesion?.sedeId)) && !general && sesion?.sedeId && <form onSubmit={e => { e.preventDefault(); const tipoAsignacion = String(new FormData(e.currentTarget).get('tipoAsignacion') ?? '');
          if (!window.confirm('Vincular este docente a tu sede? Tendrá acceso académico en ella.')) return;
          void operar(async () => { await solicitar(api + '/docentes/' + verDetalles.id + '/sedes', { method: 'PUT', datos: { tipoAsignacion } }); const propia = sedesVisibles.find(s => String(s.id) === String(sesion?.sedeId)); if (propia) abrirDetalles({ ...verDetalles, sedes: [...(verDetalles.sedes ?? []), { ...propia, tipoAsignacion }] }); }, 'Docente vinculado a mi sede.');
        }} className="flex flex-wrap items-end gap-2"><Selector nombre="tipoAsignacion" etiqueta="Tipo en mi sede" opciones={tiposAsignacion} vacio="Selecciona un tipo" requerido /><Boton disabled={ocupado}>Vincular a mi sede</Boton></form>}
        {general && <form onSubmit={e => { e.preventDefault(); if (!sedeDocenteNueva) return; const sedeVinculada = sedes?.find(s => String(s.id) === sedeDocenteNueva);
          if (!window.confirm(`Vincular el docente a ${sedeVinculada?.nombre ?? 'la sede seleccionada'}? Tendrá acceso académico allí.`)) return;
          const tipoAsignacion = String(new FormData(e.currentTarget).get('tipoAsignacion') ?? '');
          void operar(async () => { await solicitar(api + '/docentes/' + verDetalles.id + '/sedes', { method: 'PUT', datos: { sedeId: sedeDocenteNueva, tipoAsignacion } }); if (sedeVinculada) abrirDetalles({ ...verDetalles, sedes: [...(verDetalles.sedes ?? []).filter(s => s.id !== sedeVinculada.id), { ...sedeVinculada, tipoAsignacion }] }); cambiarSedeDocenteNueva(''); }, 'Docente vinculado a la sede.');
        }} className="flex flex-wrap items-end gap-2"><Selector nombre="sedeVinculoDocente" etiqueta="Vincular a otra sede" opciones={(sedes ?? []).filter(s => !verDetalles.sedes?.some(v => String(v.id) === String(s.id))).map(s => ({ valor: s.id, texto: s.nombre }))} valor={sedeDocenteNueva} onChange={cambiarSedeDocenteNueva} vacio="Selecciona una sede" requerido /><Selector nombre="tipoAsignacion" etiqueta="Tipo en sede seleccionada" opciones={tiposAsignacion} vacio="Selecciona un tipo" requerido /><Boton disabled={ocupado || !sedeDocenteNueva}>Vincular sede</Boton></form>}
        {general && <form onSubmit={e => { e.preventDefault(); const cursoPrincipalId = String(new FormData(e.currentTarget).get('cursoPrincipalId') ?? '');
          if (!window.confirm('Cambiar el curso principal afectará las operaciones académicas de este docente en todas sus sedes. ¿Continuar?')) return;
          void operar(async () => { await solicitar(api + '/docentes/' + verDetalles.id + '/curso-principal', { method: 'PATCH', datos: { cursoPrincipalId } }); abrirDetalles({ ...verDetalles, cursoPrincipalId }); }, 'Curso principal actualizado.');
        }} className="flex flex-wrap items-end gap-2"><Selector nombre="cursoPrincipalId" etiqueta="Cambiar curso principal" opciones={(cursos ?? []).map(c => ({ valor: c.id, texto: c.nombre }))} inicial={verDetalles.cursoPrincipalId ?? undefined} requerido /><Boton disabled={ocupado || !cursos?.length}>Guardar curso</Boton></form>}
        {general && verDetalles.id !== sesion?.id && <Boton className="boton-secundario" disabled={ocupado} onClick={() => {
          const activo = verDetalles.activo;
          if (!window.confirm(`${activo ? 'Desactivar' : 'Reactivar'} globalmente la cuenta de ${verDetalles.nombre}?`)) return;
          void operar(async () => {
            await solicitar(api + '/' + verDetalles.id + '/' + (activo ? 'desactivar' : 'reactivar'), { method: 'PATCH' });
            abrirDetalles({ ...verDetalles, activo: !activo, estado: activo ? 'INACTIVO' : 'ACTIVO' });
          }, 'Estado actualizado.');
        }}>{verDetalles.activo ? 'Desactivar docente' : 'Reactivar docente'}</Boton>}
      </div> : verDetalles && <div className="grid gap-3">
        <dl className="grid gap-2 sm:grid-cols-2"><div><dt className="font-semibold">Nombre</dt><dd>{verDetalles.nombre}</dd></div><div><dt className="font-semibold">DNI</dt><dd>{verDetalles.dni ?? '—'}</dd></div><div><dt className="font-semibold">Correo</dt><dd>{verDetalles.correo}</dd></div><div><dt className="font-semibold">Sede</dt><dd>{(sedes ?? []).find(s => String(s.id) === String(verDetalles.sedeId))?.nombre ?? '—'}</dd></div><div><dt className="font-semibold">Carrera</dt><dd>{verDetalles.carrera ?? '—'}</dd></div><div><dt className="font-semibold">Estado</dt><dd>{verDetalles.estado ?? (verDetalles.activo ? 'ACTIVO' : 'INACTIVO')}</dd></div></dl>
        <p>Condición académica: {verDetalles.condicion ?? (verDetalles.ciclos?.some(c => c.vinculado) ? 'MATRICULADO' : 'Sin indicar')}</p><div><h3 className="font-semibold">Ciclos</h3>{verDetalles.ciclos?.length ? <ul className="list-disc pl-5">{verDetalles.ciclos.map(c => <li key={c.id}>{c.nombre} · {c.vinculado ? 'Vinculado' : 'Desvinculado'}</li>)}</ul> : <p>Sin ciclos registrados.</p>}</div>
        {verDetalles.activo && <Boton className="boton-secundario" disabled={ocupado} onClick={() => archivar([verDetalles.id])}>Archivar estudiante</Boton>}
        {verDetalles.activo && <>
          <Boton className="boton-secundario" disabled={ocupado} onClick={() => {
            mostrarPasswordTemporal(undefined);
            confirmarIdentidad(false);
            prepararRestablecimiento(verDetalles);
          }}>Restablecer contraseña</Boton>
          <Boton className="boton-secundario" disabled={ocupado} onClick={() => {
            mostrarPasswordTemporal(undefined); cambiarPasswordTemporalVisible(false);
            void consultarHistorial(verDetalles);
          }}>Historial de credenciales</Boton>
        </>}
        {!verDetalles.activo && verDetalles.estado === 'ARCHIVADO' && <Boton className="boton-secundario" onClick={() => {
          cambiarRecuperacion(verDetalles); establecerAbrirRegistro(true); abrirDetalles(undefined);
        }}>Recuperar por DNI</Boton>}
      </div>}
    </Ventana>
    <Ventana abierta={abrirRegistro && estudiantes} titulo="Registrar o recuperar estudiante" cerrar={() => establecerAbrirRegistro(false)}>
      {abrirRegistro && estudiantes && <>
      <p>El alta requiere un ciclo académico abierto. Se mantienen las reglas de DNI, recuperación y sede.</p>
      {error && <Estado tipo="error">{error}</Estado>}
      <StudentRegistrationForm ciclos={ciclosOpciones} general={general} sedes={sedesOpciones} sedeAsignada={sesion?.sedeId}
        recuperar={recuperar} ocupado={ocupado} cancelar={() => { establecerAbrirRegistro(false); cambiarRecuperacion(undefined); }} onSubmit={async valores => {
          let textoResultado = 'Estudiante registrado.';
          await operar(async () => {
            const creado = await solicitar<{ id: string; credencialesDisponibles?: boolean; cicloResultado?: string }>(api + '/estudiantes', { method: 'POST', datos: { ...valores, ...(!general ? { sedeId: sesion?.sedeId ?? '' } : {}) } });
            if (creado.credencialesDisponibles) { cambiarEntrega(creado.id); cambiarCargarEntrega(false); }
            textoResultado = ({ creada: 'Estudiante registrado en el ciclo.', recuperada: 'Cuenta archivada recuperada para el ciclo.', vinculada: 'Cuenta activa vinculada al ciclo sin cambiar sus credenciales.', existente: 'La cuenta ya estaba vinculada a este ciclo.' } as Record<string, string>)[creado.cicloResultado ?? ''] ?? textoResultado;
            cambiarRecuperacion(undefined); establecerAbrirRegistro(false);
          }, () => textoResultado);
        }} />
      </>}
    </Ventana>
    <Ventana abierta={abrirRegistro && general && rol === 'ADMINISTRADOR'} titulo="Registrar administrador de sede" cerrar={() => establecerAbrirRegistro(false)}>
      <form onSubmit={enviar} className="grid gap-4">
        {error && <Estado tipo="error">{error}</Estado>}
        <Campo id="admin-nombre" name="nombre" etiqueta="Nombre" maxLength={120} required />
        <Campo id="admin-correo" name="correo" etiqueta="Correo" type="email" required />
        <Campo id="admin-clave" name="passwordInicial" etiqueta="Contraseña inicial" type="password" minLength={8} autoComplete="new-password" required />
        <Selector nombre="sedeId" etiqueta="Sede del usuario" opciones={sedesOpciones} vacio="Selecciona una sede" requerido />
        <div className="flex flex-wrap justify-end gap-2"><Boton type="button" icono="cancelar" className="boton-secundario" disabled={ocupado} onClick={() => establecerAbrirRegistro(false)}>Cancelar</Boton>
          <Boton type="submit" icono="guardar" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar administrador'}</Boton></div>
      </form>
    </Ventana>
    <Ventana abierta={Boolean(confirmarArchivo)} titulo="Confirmar archivado" cerrar={() => establecerConfirmarArchivo(undefined)}>
      <p>Se archivarán {confirmarArchivo?.length ?? 0} cuenta(s), se invalidarán sus sesiones y se conservará el historial académico. No se borrarán registros.</p>
      <div className="flex flex-wrap gap-2"><Boton icono="archivar" className="boton-peligro" disabled={ocupado} onClick={() => { const ids = confirmarArchivo ?? []; void operar(async () => { await solicitar(api + '/estudiantes/archivar', { method: 'POST', datos: { ids } }); establecerConfirmarArchivo(undefined); abrirDetalles(undefined); }, 'Archivo completado.'); }}>Confirmar archivado</Boton><Boton icono="cancelar" className="boton-secundario" disabled={ocupado} onClick={() => establecerConfirmarArchivo(undefined)}>Cancelar</Boton></div>
    </Ventana>
    <Ventana abierta={Boolean(restablecerPara)} titulo={`Restablecer contraseña${restablecerPara ? ' de ' + restablecerPara.nombre : ''}`} cerrar={() => { prepararRestablecimiento(undefined); confirmarIdentidad(false); }}>
      <p>El estudiante deberá cambiar esta contraseña temporal al iniciar sesión. Se mostrará una sola vez.</p>
      <label className="flex items-start gap-2"><input type="checkbox" checked={identidadVerificada}
        onChange={e => confirmarIdentidad(e.currentTarget.checked)} /> Confirmo que verifiqué la identidad del estudiante y le entregaré la clave en privado.</label>
      <div className="flex gap-2">
        <Boton disabled={!identidadVerificada || ocupado} onClick={() => void restablecerPassword()}>
          {ocupado ? 'Restableciendo…' : 'Restablecer y mostrar clave temporal'}
        </Boton>
        <Boton className="boton-secundario" disabled={ocupado} onClick={() => prepararRestablecimiento(undefined)}>Cancelar</Boton>
      </div>
    </Ventana>
    <Ventana abierta={cargandoHistorial || Boolean(credencialesDe && historial)}
      titulo={cargandoHistorial ? 'Historial de credenciales' : `Historial de credenciales${credencialesDe ? ' de ' + credencialesDe.nombre : ''}`}
      cerrar={() => { seleccionarCredenciales(undefined); cambiarHistorial(undefined); ocuparHistorial(false); }}>
      {cargandoHistorial ? <Estado tipo="carga">Consultando credenciales…</Estado> : credencialesDe && historial && <>
        <p>Estado: {historial.estado.cambioObligatorio ? 'Cambio obligatorio pendiente' : 'Sin cambio obligatorio'}{historial.estado.venceEn && <> · Vence {new Date(historial.estado.venceEn).toLocaleString()}</>}</p>
        {historial.eventos.length === 0 ? <Estado>Sin registro disponible.</Estado> : <ul className="grid gap-2">{historial.eventos.map(evento => <li key={evento.id} className="border-t border-slate-200 pt-2"><strong>{evento.evento.replaceAll('_', ' ')}</strong> · {new Date(evento.creadoEn).toLocaleString()} · Responsable: {evento.actor.nombre}</li>)}</ul>}
        <div className="flex flex-wrap items-center gap-3"><Boton className="boton-secundario" disabled={paginaHistorial <= 1 || cargandoHistorial} onClick={() => void consultarHistorial(credencialesDe, paginaHistorial - 1)}>Eventos más recientes</Boton><span>Página {historial.paginacion.pagina} · {historial.paginacion.total} eventos</span><Boton className="boton-secundario" disabled={paginaHistorial * historial.paginacion.limite >= historial.paginacion.total || cargandoHistorial} onClick={() => void consultarHistorial(credencialesDe, paginaHistorial + 1)}>Eventos anteriores</Boton></div>
      </>}
    </Ventana>
    <Ventana abierta={Boolean(passwordTemporal)} titulo={`Contraseña temporal${passwordTemporal ? ' de ' + passwordTemporal.nombre : ''}`} cerrar={() => { mostrarPasswordTemporal(undefined); cambiarPasswordTemporalVisible(false); }}>
      {passwordTemporal && <>
      <p>Vence {new Date(passwordTemporal.venceEn).toLocaleString()}. Entrégala al estudiante en privado. No volverá a mostrarse.</p>
      <output className="select-all break-all rounded bg-white p-3 font-mono" aria-label="Contraseña temporal">{passwordTemporalVisible ? passwordTemporal.passwordTemporal : '••••••••'}</output>
      <div className="flex flex-wrap gap-2"><Boton className="boton-secundario" aria-pressed={passwordTemporalVisible} onClick={() => cambiarPasswordTemporalVisible(v => !v)}>{passwordTemporalVisible ? 'Ocultar contraseña temporal' : 'Mostrar contraseña temporal'}</Boton>
        <Boton className="boton-secundario" onClick={() => void navigator.clipboard?.writeText(passwordTemporal.passwordTemporal)}>Copiar</Boton>
        <Boton className="boton-secundario" onClick={() => { mostrarPasswordTemporal(undefined); cambiarPasswordTemporalVisible(false); }}>Cerrar y borrar</Boton></div>
      </>}
    </Ventana>
    {seccion === 'sedes' && sedes && (sedesVisibles.length ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Sedes">
      {sedesVisibles.map(s => <li className="tarjeta-sede" key={s.id}><span className="icono-sede"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 9h.01M15 9h.01M9 12h.01M15 12h.01" /></svg></span><h3 className="font-semibold text-marino">{s.nombre}</h3></li>)}
    </ul> : <Estado>No hay sedes disponibles para tu alcance.</Estado>)}
    {seccion === 'ciclos' && ciclos && (ciclos.length ? <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white" role="region" aria-label="Tabla de ciclos académicos" tabIndex={0}>
      <table className="tabla-admin min-w-[44rem]"><caption className="sr-only">Ciclos académicos</caption>
        <thead><tr><th scope="col">N.º</th><th scope="col">Nombre del ciclo</th><th scope="col">Fecha de inicio</th><th scope="col">Fecha de fin</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
        <tbody>{ciclos.map((c, indice) => <tr key={c.id}>
          <td>{indice + 1}</td><th scope="row" className="font-medium">{c.nombre}</th>
          <td><time dateTime={c.iniciaEl}>{fechaCorta(c.iniciaEl)}</time></td><td><time dateTime={c.terminaEl}>{fechaCorta(c.terminaEl)}</time></td>
          <td><EtiquetaEstado estado={c.cerradoEn ? 'Cerrado' : 'Abierto'} /></td>
          <td><div className="flex flex-wrap gap-2"><Boton icono="detalle" className="boton-secundario" aria-label="Ver detalle del ciclo" onClick={() => abrirDetalleCiclo(c.id)}>Ver detalle</Boton>
            {general && !c.cerradoEn && <Boton className="boton-peligro" disabled={ocupado} onClick={() => {
              if (window.confirm('Cerrar el ciclo archivará a los estudiantes vinculados, revocará sus sesiones y conservará su historial. Esta acción no borra registros. ¿Deseas continuar?')) {
                void operar(async () => { await solicitar(api + '/ciclos/' + c.id + '/cierre', { method: 'POST' }); }, 'Ciclo cerrado.');
              }
            }}>Cerrar ciclo</Boton>}</div></td>
        </tr>)}</tbody>
      </table>
    </div> : <Estado>No hay ciclos registrados.</Estado>)}
    <Ventana abierta={Boolean(detalleCicloId)} titulo="Detalle del ciclo académico" cerrar={cerrarDetalleCiclo} cuerpoDesplazable
      pie={navegar && detalleCiclo ? <Boton onClick={irAlPadronDelCiclo}>Abrir padrón de estudiantes</Boton> : undefined}>
      {detalleCicloId && <div className="grid gap-4">
        {cargandoDetalleCiclo && <Estado tipo="carga">Consultando métricas del ciclo…</Estado>}
        {errorDetalleCiclo && <Estado tipo="error">{errorDetalleCiclo}</Estado>}
        {general && <Selector nombre="sedeDetalleCiclo" etiqueta="Sede para consultar" opciones={sedesOpciones} vacio="Consolidado de todas las sedes" valor={sedeDetalleCiclo} onChange={cambiarSedeDetalleCiclo} />}
        {detalleCiclo && <>
          <section aria-label="Resumen del ciclo" className="grid gap-2">
            <h2 className="text-lg font-semibold">{detalleCiclo.nombre}</h2>
            <p>{detalleCiclo.iniciaEl} a {detalleCiclo.terminaEl} · {detalleCiclo.cerradoEn ? 'Cerrado' : 'Abierto'}</p>
            <dl className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-100 p-3"><dt className="font-semibold">Matrículas históricas</dt><dd>{detalleCiclo.matricula.total}</dd></div>
              <div className="rounded-lg bg-slate-100 p-3"><dt className="font-semibold">Cuentas activas ahora</dt><dd>{detalleCiclo.matricula.activos}</dd></div>
              <div className="rounded-lg bg-slate-100 p-3"><dt className="font-semibold">Archivados en este ciclo</dt><dd>{detalleCiclo.matricula.archivados}</dd></div>
            </dl>
          </section>
          {(general && !sedeDetalleCiclo && detalleCiclo.porSede.length > 1) && <section aria-labelledby="distribucion-sede-titulo" className="grid gap-2">
            <h3 id="distribucion-sede-titulo" className="font-semibold">Distribución por sede</h3>
            {detalleCiclo.porSede.length ? <div className="overflow-x-auto"><table className="tabla-admin min-w-[32rem]"><thead><tr><th scope="col">Sede</th><th scope="col">Matrículas</th><th scope="col">Activas</th><th scope="col">Archivadas</th></tr></thead><tbody>{detalleCiclo.porSede.map(item => <tr key={item.sedeId}><th scope="row" className="font-medium">{item.sedeNombre}</th><td>{item.total}</td><td>{item.activos}</td><td>{item.archivados}</td></tr>)}</tbody></table></div> : <p>Sin matrículas en este alcance.</p>}
          </section>}
          <section aria-labelledby="distribucion-carrera-titulo" className="grid gap-2">
            <h3 id="distribucion-carrera-titulo" className="font-semibold">Distribución por carrera</h3>
            {detalleCiclo.porCarrera.length ? <div className="overflow-x-auto"><table className="tabla-admin min-w-[32rem]"><thead><tr><th scope="col">Carrera</th><th scope="col">Matrículas</th><th scope="col">Activas</th><th scope="col">Archivadas</th></tr></thead><tbody>{detalleCiclo.porCarrera.map(item => <tr key={item.carrera}><th scope="row" className="font-medium">{item.carrera}</th><td>{item.total}</td><td>{item.activos}</td><td>{item.archivados}</td></tr>)}</tbody></table></div> : <p>Sin matrículas en este alcance.</p>}
          </section>
          <details className="rounded border border-slate-200 p-3">
            <summary className="cursor-pointer font-semibold">Cómo se calculan las métricas</summary>
            <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">
              <li>Matrículas históricas cuenta una vez cada estudiante vinculado al ciclo, aunque ya se haya desvinculado.</li>
              <li>Cuentas activas ahora refleja el estado actual de esas cuentas.</li>
              <li>Archivados en este ciclo cuenta eventos de archivo dentro del intervalo de la membresía, no el estado actual del estudiante.</li>
              <li>La distribución por carrera y sede cuenta las membresías del ciclo sin duplicarlas por eventos de auditoría.</li>
            </ul>
          </details>
        </>}
      </div>}
    </Ventana>
    {(seccion === 'sedes' || (seccion === 'ciclos' && general)) && sedes && ciclos && <Ventana abierta={abrirRegistro} titulo={seccion === 'ciclos' ? 'Nuevo ciclo académico' : 'Registrar sede'} cerrar={() => { establecerAbrirRegistro(false); cambiarError(''); }}>
      {abrirRegistro && <>
      {error && <Estado tipo="error">{error}</Estado>}
      <form key={seccion + rol + (recuperar?.id ?? '')} onSubmit={enviar} className="grid gap-4">
      <Campo id={seccion === 'ciclos' ? 'ciclo-nombre' : 'sede-nombre'} name="nombre" etiqueta="Nombre" maxLength={120} required />
      {controla && rol !== 'ADMINISTRADOR' && <Campo id="gestion-dni" name="dni" etiqueta="DNI" defaultValue={recuperar?.dni ?? undefined} readOnly={Boolean(recuperar)} inputMode="numeric" pattern="[0-9]{8}" required />}
      {controla && rol === 'ADMINISTRADOR' && <>
        <Campo id="gestion-correo" name="correo" etiqueta="Correo" type="email" required />
        <Campo id="gestion-clave" name="passwordInicial" etiqueta="Contraseña inicial" type="password" minLength={8} autoComplete="new-password" required />
      </>}
      {controla && general && rol !== 'DOCENTE' && <Selector nombre="sedeId" etiqueta="Sede del usuario" opciones={sedesOpciones} vacio="Selecciona una sede" inicial={recuperar?.sedeId ?? undefined} requerido />}
      {controla && estudiantes && <>
        <Campo id="gestion-carrera" name="carrera" etiqueta="Carrera" defaultValue={recuperar?.carrera ?? undefined} maxLength={100} required />
        <Selector nombre="cicloId" etiqueta="Ciclo académico" opciones={ciclosOpciones}
          vacio={ciclosOpciones.length === 1 ? undefined : 'Selecciona un ciclo'}
          inicial={ciclosOpciones.length === 1 ? ciclosOpciones[0].valor : undefined} requerido />
      </>}
      {seccion === 'ciclos' && <>
        <Campo id="gestion-inicio" name="iniciaEl" etiqueta="Fecha de inicio" type="date" required />
        <Campo id="gestion-fin" name="terminaEl" etiqueta="Fecha de fin" type="date" required />
        <p className="text-sm text-slate-600">El ciclo inicia lunes y termina sábado, en semanas completas. Los domingos no forman parte del calendario académico.</p>
      </>}
      <div className="flex flex-wrap justify-end gap-2">
        <Boton type="button" icono="cancelar" className="boton-secundario" disabled={ocupado} onClick={() => { establecerAbrirRegistro(false); cambiarError(''); }}>Cancelar</Boton>
        <Boton type="submit" icono="guardar" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar registro'}</Boton>
      </div>
      </form>
      </>}
    </Ventana>}
    <Ventana abierta={abrirRegistro && rol === 'DOCENTE'} titulo="Registrar docente" cerrar={() => { establecerAbrirRegistro(false); establecerErrorRegistroDocente(''); }}>
      {abrirRegistro && rol === 'DOCENTE' && <>
      <p>Selecciona un curso oficial inicial. Al reutilizar un DNI, el curso debe coincidir y no se cambiarán las credenciales existentes.</p>
      <form aria-label="Registrar docente" onSubmit={enviar} className="grid gap-4">
        <Campo id="docente-nombre" name="nombre" etiqueta="Nombre" maxLength={120} required />
        <Campo id="docente-dni" name="dni" etiqueta="DNI" inputMode="numeric" pattern="[0-9]{8}" required />
        <Selector nombre="cursoPrincipalId" etiqueta="Curso principal" opciones={(cursos ?? []).map(c => ({ valor: c.id, texto: c.nombre }))} vacio="Selecciona un curso" requerido />
        {general ? <fieldset className="grid gap-2" aria-required="true"><legend className="text-sm font-semibold">Sedes del docente</legend>
          {(sedes ?? []).map(s => <div key={s.id} className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2"><input type="checkbox" name="sedeIds" value={s.id} />{s.nombre}</label><Selector nombre={'tipoSede-' + s.id} etiqueta={'Tipo en ' + s.nombre} opciones={tiposAsignacion} vacio="Selecciona un tipo" /></div>)}
        </fieldset> : <><p className="text-sm text-slate-600">Se asignará exclusivamente a tu sede: {sedesVisibles[0]?.nombre ?? 'sede autenticada'}.</p><Selector nombre="tipoAsignacion" etiqueta="Tipo de asignación" opciones={tiposAsignacion} vacio="Selecciona un tipo" requerido /></>}
        {errorRegistroDocente && <p role="alert" className="text-sm text-red-700">{errorRegistroDocente}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Boton type="button" icono="cancelar" className="boton-secundario" disabled={ocupado} onClick={() => { establecerAbrirRegistro(false); establecerErrorRegistroDocente(''); }}>Cancelar</Boton>
          <Boton type="submit" disabled={ocupado || !cursos?.length}>{ocupado ? 'Guardando…' : 'Guardar docente'}</Boton></div>
      </form>
      </>}
    </Ventana>
    <Ventana abierta={abrirImportacionDocentes && rol === 'DOCENTE'} titulo="Importar docentes desde Excel" cerrar={() => { cambiarAbrirImportacionDocentes(false); cambiarArchivoDocentes(undefined); cambiarCargaDocentes(undefined); cambiarErrorCargaDocentes(''); }}>
      <div className="grid gap-4">
        <p className="text-sm text-slate-700">La plantilla contiene una sola hoja. Usa DNI, NOMBRE, CURSO y TIPO (TITULAR o REFUERZO); el administrador general también indica SEDE. La vista previa no crea ni modifica cuentas.</p>
        {!cargaDocentes && <><CargaArchivo archivo={archivoDocentes} onChange={cambiarArchivoDocentes} etiqueta="Archivo Excel de docentes (.xlsx o .xls)" aceptar={['.xlsx', '.xls']} maxBytes={10 * 1024 * 1024} />
          {errorCargaDocentes && <Estado tipo="error">{errorCargaDocentes}</Estado>}
          <div className="flex flex-wrap justify-end gap-2"><Boton type="button" className="boton-secundario" onClick={() => void descargarPlantillaDocentes()}>Descargar plantilla Excel</Boton><Boton type="button" disabled={ocupado || !archivoDocentes} onClick={() => void previsualizarDocentes()}>{ocupado ? 'Validando…' : 'Validar y previsualizar'}</Boton></div></>}
        {cargaDocentes && <>
          <Estado>Estado: {cargaDocentes.estado}. Filas: {cargaDocentes.totalFilas}. Resumen: {Object.entries(cargaDocentes.resumen ?? {}).map(([k,v]) => `${k.replaceAll('_',' ')} ${v}`).join(' · ')}</Estado>
          {errorCargaDocentes && <Estado tipo="error">{errorCargaDocentes}</Estado>}
          <div className="max-h-80 overflow-auto rounded-lg border border-slate-200"><table className="tabla-admin"><thead className="sticky top-0 bg-slate-100"><tr><th>Fila</th><th>Docente / DNI</th><th>Curso y asignación</th><th>Resultado</th></tr></thead><tbody>{cargaDocentes.filas.map(f=><tr key={f.numeroFila}><td>{f.numeroFila}</td><td>{f.nombre ?? '—'}<div className="text-xs">{f.dni ?? ''}</div></td><td>{f.cursoNombre ?? '—'}<div className="text-xs">{f.sedeNombre ? `${f.sedeNombre}: ` : ''}{f.tipoAsignacion ? nombreTipoAsignacion(f.tipoAsignacion) : ''}</div></td><td><strong>{f.estado === 'PREPARADA' ? f.categoriaPrevia : f.estado}</strong>{f.resultado && <div className="text-xs">{f.resultado.replaceAll('_',' ')}</div>}{f.detalle && <div className="max-w-64 text-xs text-red-700">{f.detalle}</div>}</td></tr>)}</tbody></table></div>
          <div className="flex flex-wrap items-center gap-2"><span role="status">Página {cargaDocentes.pagina} · {cargaDocentes.totalFilas} registros</span><Boton className="boton-secundario" disabled={paginaDocentes<=1} onClick={()=>{const p=paginaDocentes-1;cambiarPaginaDocentes(p);void consultarCargaDocentes(cargaDocentes.id,p);}}>Anterior</Boton><Boton className="boton-secundario" disabled={paginaDocentes*10>=cargaDocentes.totalFilas} onClick={()=>{const p=paginaDocentes+1;cambiarPaginaDocentes(p);void consultarCargaDocentes(cargaDocentes.id,p);}}>Siguiente</Boton></div>
          {cargaDocentes.estado === 'PREPARADA' && <div className="flex justify-end gap-2"><Boton type="button" className="boton-secundario" onClick={()=>{cambiarCargaDocentes(undefined);cambiarArchivoDocentes(undefined);}}>Elegir otro archivo</Boton><Boton type="button" disabled={ocupado || !Object.entries(cargaDocentes.resumen??{}).some(([k,v])=>['NUEVO','VINCULACION','EXISTENTE_SIN_CAMBIOS'].includes(k)&&v>0)} onClick={()=>void confirmarCargaDocentes()}>Confirmar importación</Boton></div>}
        </>}
      </div>
    </Ventana>
    <Ventana abierta={Boolean(entrega && cargarEntrega)} titulo="Entrega temporal de credenciales" cerrar={() => { cambiarEntrega(undefined); cambiarCargarEntrega(false); }}>
      <p>La descarga de credenciales está limitada al administrador responsable y a un solo uso.</p>
      <p>El registro se completó. Esta descarga aparece una sola vez.</p>
      <Boton disabled={ocupado} onClick={() => void operar(async () => {
        const archivo = await solicitar<Blob>(api + '/estudiantes/' + entrega + '/credenciales', { method: 'POST', formato: 'archivo' });
        descargar(archivo, 'credenciales-provisionales.xlsx');
        cambiarEntrega(undefined); cambiarCargarEntrega(false);
      }, 'Archivo de credenciales descargado.')}>Descargar credenciales de un solo uso</Boton>
      <Boton className="boton-secundario" onClick={() => { cambiarEntrega(undefined); cambiarCargarEntrega(false); }}>Cerrar</Boton>
    </Ventana>
  </div>;
}

function cicloNuevoValido(inicio: string, fin: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fin)) return false;
  const a = Date.parse(`${inicio}T00:00:00Z`), b = Date.parse(`${fin}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || new Date(a).getUTCDay() !== 1 || new Date(b).getUTCDay() !== 6) return false;
  const dias = (b - a) / 86_400_000;
  return dias >= 5 && (dias - 5) % 7 === 0;
}

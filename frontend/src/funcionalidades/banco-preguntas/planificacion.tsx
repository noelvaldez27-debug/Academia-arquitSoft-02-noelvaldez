import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Campo, CargaArchivo, Estado, Ventana } from '../../compartido/controles';
import { Selector } from '../usuarios/gestion';
import { banco } from './lecturas';
import { descargar } from '../../compartido/descargar';

type Ciclo = { id: string; nombre: string; iniciaEl: string; terminaEl: string; cerradoEn: string | null };
type Opcion = { id: string; nombre: string };
type SedeDocente = Opcion & { tipoAsignacion?: string };
type FilaPlan = {
  id: string | null; planificacionId: string | null; sedeId: string | null; semana: number;
  cursoId: string | null; cursoNombre: string | null; tema: string | null;
  versionTema: number | null; fechaLimite: string | null; actualizadoEn: string | null;
  inicioSemana: string; finSemana: string;
};
type FilaVista = {
  clave: string; cursoId: string; cursoNombre: string;
  temas: { id: string; nombre: string; version: number | null; actualizadoEn: string | null }[];
};
type FilaPreview = { fila: number; celdaOrigen: string; semana: number; cursoNombre?: string; curso?: string; tema?: string; estado: string; error?: string };
type Preview = { id: string; expiraEn: string; semanas?: number[]; errores?: { fila: number; celdaOrigen: string; curso: string; mensaje: string }[]; filas: FilaPreview[] };
type Dialogo = { tipo: 'tema'; cursoId?: string; cursoNombre?: string; temaId?: string } | { tipo: 'limite' } | { tipo: 'importar' } | { tipo: 'historial'; cursoId: string; cursoNombre: string; temaId: string };
const base = banco + '/planificacion';

export function PlanificacionSemanal() {
  const { sesion, solicitar } = usarSesion();
  const general = sesion?.perfil === 'general';
  const sede = sesion?.perfil === 'sede';
  const docente = sesion?.perfil === 'docente';
  const puedeEditar = general;
  const puedeConfigurarLimite = sede;
  const [ciclos, setCiclos] = useState<Ciclo[]>([]);
  const [sedes, setSedes] = useState<Opcion[]>([]);
  const [cursos, setCursos] = useState<Opcion[]>([]);
  const [cicloId, setCiclo] = useState('');
  const [sedeId, setSede] = useState(sesion?.sedeId ?? '');
  const [semana, setSemana] = useState('1');
  const [cursoFiltro, setCursoFiltro] = useState('');
  const [filas, setFilas] = useState<FilaPlan[]>([]);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [revision, refrescar] = useState(0);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [historial, setHistorial] = useState<{ version: number; nombre: string; vigente: boolean; creadoEn?: string; responsable?: string }[]>([]);
  const [historialCargando, setHistorialCargando] = useState(false);
  const [archivo, setArchivo] = useState<File>();
  const [preview, setPreview] = useState<Preview>();
  const [procesandoExcel, setProcesandoExcel] = useState(false);
  const [confirmandoExcel, setConfirmandoExcel] = useState(false);
  const [filtroPreview, setFiltroPreview] = useState('');
  const [paginaPreview, setPaginaPreview] = useState(1);
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limitePagina, setLimitePagina] = useState(10);
  const [limiteInput, setLimiteInput] = useState('');
  const [tipoAsignacion, setTipoAsignacion] = useState('');
  const ciclo = ciclos.find(c => c.id === cicloId);
  const semanas = useMemo(() => ciclo ? contarSemanas(ciclo) : [], [ciclo]);
  const nombreSede = general ? 'Temario común' : sedes.find(s => s.id === sedeId)?.nombre ?? 'Cargando sede…';
  const cursoDocenteId = docente ? cursos[0]?.id ?? '' : '';

  useEffect(() => { setPagina(1); }, [cicloId, semana, cursoFiltro, busqueda]);

  useEffect(() => {
    const solicitudSedes = general
      ? Promise.resolve({ datos: [] as Opcion[] })
      : docente
      ? solicitar<SedeDocente[]>('/api/usuarios/docentes/mis-sedes').then(datos => ({ datos }))
      : solicitar<Opcion[]>('/api/usuarios/sedes').then(datos => ({ datos }));
    const solicitudCursos = docente
      ? solicitar<Opcion>('/api/banco-preguntas/mi-curso').then(curso => ({ datos: [curso] }))
      : solicitar<{ datos: Opcion[] }>('/api/banco-preguntas/cursos?pagina=1&limite=100');
    void Promise.all([
      solicitar<Ciclo[]>(base + '/ciclos'),
      solicitudCursos,
      solicitudSedes,
    ]).then(([ciclosRespuesta, cursosRespuesta, sedesRespuesta]) => {
      const ciclosLista = Array.isArray(ciclosRespuesta) ? ciclosRespuesta : [];
      const cursosLista = Array.isArray(cursosRespuesta?.datos) ? cursosRespuesta.datos : [];
      const sedesLista = Array.isArray(sedesRespuesta?.datos) ? sedesRespuesta.datos : [];
      setCiclos(ciclosLista);
      setCursos(cursosLista);
      setSedes(sedesLista);
      if (!cicloId && ciclosLista[0]) setCiclo(ciclosLista[0].id);
      if (docente) {
        const asignacion = (sedesLista as SedeDocente[]).find(s => s.id === sedeId) ?? sedesLista[0] as SedeDocente | undefined;
        if (asignacion) { setSede(asignacion.id); setTipoAsignacion(asignacion.tipoAsignacion ?? ''); }
      } else if (sede) setSede(sesion?.sedeId ?? '');
    }).catch(e => setError(mensajeError(e)));
  }, [solicitar, docente, sede, sesion?.sedeId]);

  useEffect(() => {
    if (!cicloId || (!general && !sedeId) || (docente && !cursoDocenteId)) { setFilas([]); return; }
    const params = new URLSearchParams({ cicloId, semana });
    if (!general && sedeId) params.set('sedeId', sedeId);
    if (cursoFiltro) params.set('cursoId', cursoFiltro);
    if (docente) params.set('cursoId', cursoDocenteId);
    if (busqueda.trim()) params.set('q', busqueda.trim());
    setLimiteInput('');
    void solicitar<FilaPlan[]>(base + '?' + params).then(respuesta => {
      const rows = Array.isArray(respuesta) ? respuesta : [];
      setFilas(rows);
      const limite = rows.find(row => row.fechaLimite)?.fechaLimite;
      setLimiteInput(limite ? fechaLimaLocal(limite) : '');
    }).catch(e => setError(mensajeError(e)));
  }, [solicitar, cicloId, sedeId, semana, cursoFiltro, busqueda, revision, docente, general, cursoDocenteId]);

  const filasVisibles = useMemo(() => {
    const agrupadas = new Map<string, FilaVista>();
    for (const f of filas.filter(f => f.cursoId && f.cursoNombre)) {
      const cursoId = f.cursoId!;
      if (cursoFiltro && cursoId !== cursoFiltro) continue;
      if (!agrupadas.has(cursoId)) agrupadas.set(cursoId, { clave: cursoId, cursoId, cursoNombre: f.cursoNombre!, temas: [] });
      if (f.id && f.tema && (!busqueda.trim() || f.tema.toLocaleLowerCase('es').includes(busqueda.trim().toLocaleLowerCase('es')))) {
        agrupadas.get(cursoId)!.temas.push({ id: f.id, nombre: f.tema, version: f.versionTema, actualizadoEn: f.actualizadoEn });
      }
    }
    const candidatos = cursos.filter(c => !cursoFiltro || c.id === cursoFiltro);
    if (!busqueda.trim()) for (const c of candidatos) if (!agrupadas.has(c.id)) agrupadas.set(c.id, { clave: c.id, cursoId: c.id, cursoNombre: c.nombre, temas: [] });
    return [...agrupadas.values()].filter(f => !busqueda.trim() || f.temas.length > 0)
      .sort((a,b) => a.cursoNombre.localeCompare(b.cursoNombre,'es') || a.cursoId.localeCompare(b.cursoId));
  }, [filas, cursos, cursoFiltro, busqueda]);

  const totalPaginas = Math.max(1, Math.ceil(filasVisibles.length / limitePagina));
  const paginaActual = Math.min(pagina, totalPaginas);
  const filasPagina = filasVisibles.slice((paginaActual - 1) * limitePagina, paginaActual * limitePagina);

  const fechaSemana = semanas.find(s => String(s.numero) === semana);
  const fechaLimite = filas.find(f => f.fechaLimite)?.fechaLimite;
  const filasPreview: FilaPreview[] = preview ? [...preview.filas, ...(preview.errores ?? []).map(e => ({
    fila: e.fila, celdaOrigen: e.celdaOrigen, semana: 0, curso: e.curso, tema: '', estado: 'INVALIDO', error: e.mensaje,
  }))] : [];
  const previewFiltrado = filasPreview.filter(f => !filtroPreview || f.estado === filtroPreview);
  const paginasPreview = Math.max(1, Math.ceil(previewFiltrado.length / 10));
  const filasPaginaPreview = previewFiltrado.slice((paginaPreview - 1) * 10, paginaPreview * 10);
  const conteoPreview = (estado: string) => filasPreview.filter(f => f.estado === estado).length;
  const puedeConfirmar = Boolean(preview) && conteoPreview('INVALIDO') === 0;

  async function guardarTema(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = new FormData(evento.currentTarget);
    const nombre = String(form.get('tema') ?? '');
    const cursoId = String(form.get('cursoId') ?? '');
    setError(''); setMensaje('');
    try {
      const tema = dialogo?.tipo === 'tema' && dialogo.cursoId
        ? filasVisibles.flatMap(f => f.temas).find(t => t.id === dialogo.temaId)
        : undefined;
      if (tema?.id) await solicitar(base + '/temas/' + tema.id, { method: 'PUT', datos: { nombre } });
      else await solicitar(base + '/temas', { method: 'POST', datos: { cicloId, semana: Number(semana), cursoId, nombre } });
      cerrarDialogo(); refrescar(n => n + 1); setMensaje(tema ? 'Se guardó una nueva versión del tema.' : 'Tema agregado a la planificación común.');
    } catch (e) { setError(mensajeError(e)); }
  }

  async function guardarLimite(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault(); setError(''); setMensaje('');
    try {
      await solicitar(base + '/limite', { method: 'PUT', datos: { cicloId, semana: Number(semana), fechaHora: limiteInput } });
      cerrarDialogo(); refrescar(n => n + 1); setMensaje('Fecha límite guardada.');
    } catch (e) { setError(mensajeError(e)); }
  }

  async function previsualizar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!archivo || !cicloId) { setError('Selecciona un archivo Excel y un ciclo.'); return; }
    const datos = new FormData(); datos.append('archivo', archivo); datos.append('cicloId', cicloId);
    try { setError(''); setProcesandoExcel(true); setPreview(await solicitar<Preview>(base + '/excel/previsualizar', { method: 'POST', datos, mensajeValidacionSeguro: true })); setPaginaPreview(1); }
    catch (e) { setError(mensajeError(e)); }
    finally { setProcesandoExcel(false); }
  }

  async function confirmarExcel() {
    if (!preview) return;
    try {
      setConfirmandoExcel(true); setError('');
      const resultado = await solicitar<{ creadas: number; sinCambios: number }>(base + '/excel/' + preview.id + '/confirmar',
        { method: 'POST', datos: { cicloId }, mensajeValidacionSeguro: true, mensajeConflictoSeguro: true });
      cerrarDialogo(); refrescar(n => n + 1);
      setMensaje(`Importación aplicada: ${resultado.creadas} temas nuevos, ${resultado.sinCambios} sin cambios.`);
    } catch (e) { setError(mensajeError(e)); }
    finally { setConfirmandoExcel(false); }
  }

  async function abrirHistorial(id: string, cursoId: string, cursoNombre: string) {
    setDialogo({ tipo: 'historial', temaId: id, cursoId, cursoNombre }); setHistorial([]); setHistorialCargando(true);
    try { setHistorial(await solicitar(base + '/temas/' + id + '/historial')); }
    catch (e) { setError(mensajeError(e)); }
    finally { setHistorialCargando(false); }
  }

  async function descargarPlantilla() {
    if (!cicloId) { setError('Selecciona un ciclo para descargar su plantilla.'); return; }
    try { const blob = await solicitar<Blob>(base + '/plantilla.xlsx?cicloId=' + encodeURIComponent(cicloId), { formato: 'archivo' }); descargar(blob, 'plantilla-planificacion.xlsx'); }
    catch (e) { setError(mensajeError(e)); }
  }

  function cerrarDialogo() {
    setDialogo(null); setPreview(undefined); setArchivo(undefined); setHistorial([]); setError('');
  }

  const cicloCerrado = Boolean(ciclo?.cerradoEn);
  const tituloDialogo = dialogo?.tipo === 'tema' ? (dialogo.cursoId ? 'Editar tema planificado' : 'Agregar tema')
    : dialogo?.tipo === 'limite' ? 'Configurar límite de entrega'
      : dialogo?.tipo === 'importar' ? 'Importar planificación Excel'
        : 'Historial de versiones del tema';

  return <section className="grid gap-5" aria-label="Planificación académica semanal">
    <header className="grid gap-1">
      <h2 className="text-xl font-bold text-marino">Planificación académica semanal</h2>
      <p className="font-semibold text-slate-700">{nombreSede}</p>
      <p className="text-sm text-slate-600">Temario común por ciclo, semana y curso · fechas límite independientes por sede · zona horaria America/Lima.</p>
    </header>
    {error && !dialogo && <Estado tipo="error">{error}</Estado>}{mensaje && <Estado>{mensaje}</Estado>}
    <section className="panel-acceso grid gap-3" aria-label="Contexto académico">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Selector nombre="cicloId" etiqueta="Ciclo académico" valor={cicloId} opciones={ciclos.map(c => ({ valor: c.id, texto: c.nombre }))} vacio="Selecciona un ciclo" onChange={setCiclo} />
        <Selector nombre="semana" etiqueta="Semana académica" valor={semana} opciones={semanas.map(s => ({ valor: String(s.numero), texto: `Semana ${s.numero}` }))} vacio="Selecciona una semana" onChange={setSemana} />
      </div>
      {ciclo && fechaSemana && <p className="text-sm text-slate-700">{ciclo.nombre} · Semana {semana}: {fechaCorta(fechaSemana.inicio)}–{fechaCorta(fechaSemana.fin)}{fechaLimite ? ` · Límite: ${fechaHoraLima(fechaLimite)}` : ''}</p>}
      {docente && tipoAsignacion && <p className="text-sm text-slate-600">Tipo de asignación: {tipoAsignacion === 'TITULAR_TEORIA' ? 'Titular de teoría' : 'Docente de reforzamiento'}.</p>}
    </section>
    {ciclo && !semanas.length && <Estado tipo="error">Este ciclo histórico contiene un calendario parcial. Se conserva sin cambios y no admite planificación automática.</Estado>}
    {cicloCerrado && <Estado>El ciclo está cerrado; la planificación se muestra en modo de consulta.</Estado>}
    {puedeEditar && ciclo && !cicloCerrado && semanas.length > 0 && <section className="flex flex-wrap gap-2" aria-label="Acciones de planificación">
      <Boton type="button" className="boton-secundario" onClick={() => void descargarPlantilla()}>Descargar plantilla Excel</Boton>
      <Boton type="button" className="boton-secundario" onClick={() => setDialogo({ tipo: 'importar' })}>Importar planificación Excel</Boton>
      <Boton type="button" onClick={() => setDialogo({ tipo: 'tema' })}>Agregar tema</Boton>
    </section>}
    {puedeConfigurarLimite && ciclo && !cicloCerrado && semanas.length > 0 && <section className="flex flex-wrap items-center gap-3" aria-label="Límite de entrega de la sede">
      <span className="text-sm text-slate-700">{nombreSede}{fechaLimite ? ` · Límite: ${fechaHoraLima(fechaLimite)}` : ' · Sin límite configurado'}</span>
      <Boton type="button" className="boton-secundario" onClick={() => setDialogo({ tipo: 'limite' })}>Configurar límite de entrega</Boton>
    </section>}
    <section className="grid gap-3" aria-label="Filtros de planificación">
      <div className="grid gap-3 sm:grid-cols-2">
        {!docente && <Selector nombre="cursoFiltro" etiqueta="Filtrar por curso" valor={cursoFiltro} opciones={cursos.map(c => ({ valor: c.id, texto: c.nombre }))} vacio="Todos los cursos" onChange={setCursoFiltro} />}
        <Campo id="buscar-plan" etiqueta="Buscar tema" type="search" value={busqueda} onChange={e => setBusqueda(e.currentTarget.value)} />
      </div>
    </section>
    <section className="grid gap-3" aria-label="Tabla de planificación">
    <div className="overflow-auto rounded-xl border border-slate-200 bg-white" tabIndex={0} role="region" aria-label="Cursos y temas de la semana">
      <table className="tabla-admin min-w-full"><thead className="sticky top-0 z-10 bg-slate-100"><tr><th scope="col">Curso</th><th scope="col">Temas asignados</th><th scope="col">Estado</th><th scope="col">Última modificación</th>{puedeEditar && <th scope="col">Acciones</th>}</tr></thead>
        <tbody>{filasPagina.map(f => <tr key={f.clave}><th scope="row" className="font-medium">{f.cursoNombre}</th>
          <td>{f.temas.length ? <ul className="grid gap-2">{f.temas.map(t => <li key={t.id}><span>{t.nombre}</span><span className="ml-2 text-xs text-slate-500">v{t.version}</span></li>)}</ul> : <span className="text-slate-500">Sin temas asignados</span>}</td>
          <td><span className={`etiqueta-estado ${f.temas.length ? 'etiqueta-estado-positivo' : 'etiqueta-estado-aviso'}`}>{f.temas.length ? 'Planificado' : 'Pendiente'}</span></td>
          <td>{f.temas.map(t => t.actualizadoEn).filter((v): v is string => Boolean(v)).sort().at(-1) ? fechaHoraLima(f.temas.map(t => t.actualizadoEn).filter((v): v is string => Boolean(v)).sort().at(-1)!) : '—'}</td>
          {puedeEditar && <td><div className="flex flex-wrap gap-2">{f.temas.length > 0 && <><Boton className="boton-secundario" onClick={() => setDialogo({ tipo: 'tema', cursoId: f.cursoId, cursoNombre: f.cursoNombre, temaId: f.temas[0].id })}>Editar</Boton><Boton className="boton-secundario" onClick={() => void abrirHistorial(f.temas[0].id, f.cursoId, f.cursoNombre)}>Historial</Boton></>}</div></td>}
        </tr>)}</tbody>
      </table>
      {!filasVisibles.length && <p className="p-4 text-sm text-slate-600">No hay temas que coincidan con la búsqueda.</p>}
    </div>
    <div className="flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between" aria-label="Paginación de cursos">
      <p className="text-slate-600">{filasVisibles.length ? `Mostrando ${(paginaActual - 1) * limitePagina + 1}–${Math.min(paginaActual * limitePagina, filasVisibles.length)} de ${filasVisibles.length} cursos` : '0 cursos'}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Selector nombre="limite-cursos" etiqueta="Cursos por página" valor={String(limitePagina)} opciones={[10, 15, 25].map(n => ({ valor: String(n), texto: String(n) }))} onChange={v => { setLimitePagina(Number(v)); setPagina(1); }} />
        <span className="text-slate-600" aria-live="polite">Página {paginaActual} de {totalPaginas}</span>
        <Boton type="button" className="boton-secundario" disabled={paginaActual <= 1} onClick={() => setPagina(p => Math.max(1, p - 1))}>Anterior</Boton>
        <Boton type="button" className="boton-secundario" disabled={paginaActual >= totalPaginas} onClick={() => setPagina(p => Math.min(totalPaginas, p + 1))}>Siguiente</Boton>
      </div>
    </div>
    </section>
    <Ventana abierta={Boolean(dialogo)} titulo={tituloDialogo} cerrar={cerrarDialogo}>
      {dialogo && <div className="grid gap-4">
        {error && <Estado tipo="error">{error}</Estado>}
        {dialogo.tipo === 'tema' && <form className="grid gap-4" onSubmit={guardarTema}>
          {dialogo.cursoId
            ? <><p className="text-sm text-slate-700"><strong>Curso:</strong> {dialogo.cursoNombre}</p>
              {filasVisibles.find(f => f.cursoId === dialogo.cursoId)?.temas.length! > 1 && <Selector nombre="temaId-editar" etiqueta="Tema que deseas editar" valor={dialogo.temaId ?? ''} opciones={(filasVisibles.find(f => f.cursoId === dialogo.cursoId)?.temas ?? []).map(t => ({ valor: t.id, texto: t.nombre }))} onChange={id => setDialogo({ ...dialogo, temaId: id })} />}</>
            : <Selector nombre="cursoId" etiqueta="Curso para el tema" requerido opciones={cursos.map(c => ({ valor: c.id, texto: c.nombre }))} vacio="Selecciona un curso" />}
          <Campo key={dialogo.temaId ?? 'nuevo'} id="tema-planificado" name="tema" etiqueta="Tema" defaultValue={dialogo.cursoId ? filasVisibles.flatMap(f => f.temas).find(t => t.id === dialogo.temaId)?.nombre ?? '' : ''} maxLength={240} required />
          <div className="flex justify-end gap-2"><Boton type="button" className="boton-secundario" onClick={cerrarDialogo}>Cancelar</Boton><Boton type="submit">{dialogo.cursoId ? 'Guardar versión nueva' : 'Agregar tema'}</Boton></div>
        </form>}
        {dialogo.tipo === 'limite' && <form className="grid gap-4" onSubmit={guardarLimite}>
          <p className="text-sm text-slate-600">El límite debe quedar entre lunes y sábado de la semana y antes del inicio del simulacro programado, si existe.</p>
          <Campo id="fecha-limite" name="fechaHora" etiqueta="Fecha y hora límite (America/Lima)" type="datetime-local" value={limiteInput} onChange={e => setLimiteInput(e.currentTarget.value)} required />
          <div className="flex justify-end gap-2"><Boton type="button" className="boton-secundario" onClick={cerrarDialogo}>Cancelar</Boton><Boton type="submit">Guardar límite</Boton></div>
        </form>}
        {dialogo.tipo === 'importar' && <>
          {!preview && <form onSubmit={previsualizar} className="grid gap-4">
            <div className="grid gap-1 text-sm text-slate-700"><p>La hoja debe llamarse <strong>Planificación</strong> y tener las columnas Curso y Semana 1…N.</p><p>Incluye los 17 cursos del catálogo; escribe cada tema en una línea nueva dentro de su semana. No uses comas ni punto y coma como separadores. Las celdas vacías no eliminan temas existentes.</p><p>La planificación se registra una sola vez para el ciclo seleccionado: <strong>{ciclo?.nombre ?? '—'}</strong>.</p></div>
            <CargaArchivo etiqueta="Archivo Excel (.xlsx o .xls)" archivo={archivo} onChange={setArchivo} aceptar={['.xlsx', '.xls']} maxBytes={5 * 1024 * 1024} />
            {procesandoExcel && <Estado tipo="carga">Validando el libro y preparando la vista previa…</Estado>}
            <div className="flex flex-wrap justify-end gap-2"><Boton type="button" className="boton-secundario" onClick={cerrarDialogo}>Cancelar</Boton><Boton type="submit" className="boton-secundario" disabled={!archivo || procesandoExcel}>Validar y previsualizar</Boton></div>
          </form>}
          {preview && <div className="grid gap-3" aria-label="Vista previa de importación">
            <h3 className="font-semibold">Vista previa · vence {fechaHoraLima(preview.expiraEn)}</h3>
            <p className="text-sm">{ciclo?.nombre ?? '—'} · Semanas: {(preview.semanas ?? []).join(', ') || '—'}. Los temas nuevos se agregan; no se reemplazan versiones existentes.</p>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Resumen de validación">
              <li>Nuevos: {conteoPreview('NUEVO')}</li><li>Existentes sin cambios: {conteoPreview('SIN_CAMBIOS')}</li><li>Duplicados: {conteoPreview('DUPLICADO')}</li><li>Errores: {conteoPreview('INVALIDO')}</li>
            </ul>
            {confirmandoExcel && <Estado tipo="carga">Confirmando la importación de forma segura…</Estado>}
            <Selector nombre="estado-preview" etiqueta="Filtrar resultado" valor={filtroPreview} opciones={['NUEVO','SIN_CAMBIOS','DUPLICADO','INVALIDO'].map(v => ({ valor: v, texto: v }))} vacio="Todos los resultados" onChange={v => { setFiltroPreview(v); setPaginaPreview(1); }} />
            <div className="overflow-auto rounded border border-slate-200" role="region" aria-label="Filas de la vista previa" tabIndex={0}>
              <table className="tabla-admin min-w-full"><thead><tr><th>Fila</th><th>Celda</th><th>Semana</th><th>Curso</th><th>Tema</th><th>Resultado</th></tr></thead><tbody>
                {filasPaginaPreview.map((f, i) => <tr key={`${f.celdaOrigen}-${i}`}><td>{f.fila}</td><td>{f.celdaOrigen}</td><td>{f.semana || '—'}</td><td>{f.cursoNombre ?? f.curso ?? '—'}</td><td>{f.tema || '—'}</td><td>{f.estado}{f.error ? `: ${f.error}` : ''}</td></tr>)}
              </tbody></table>
              {!filasPaginaPreview.length && <p className="p-3 text-sm">No hay resultados para este filtro.</p>}
            </div>
            <div className="flex items-center justify-between gap-2 text-sm"><span>{previewFiltrado.length} filas · página {paginaPreview} de {paginasPreview}</span><div className="flex gap-2"><Boton type="button" className="boton-secundario" disabled={paginaPreview <= 1} onClick={() => setPaginaPreview(p => p - 1)}>Anterior</Boton><Boton type="button" className="boton-secundario" disabled={paginaPreview >= paginasPreview} onClick={() => setPaginaPreview(p => p + 1)}>Siguiente</Boton></div></div>
            <div className="flex flex-wrap justify-end gap-2"><Boton type="button" className="boton-secundario" onClick={cerrarDialogo}>Cancelar</Boton><Boton type="button" disabled={!puedeConfirmar || confirmandoExcel} onClick={() => void confirmarExcel()}>{confirmandoExcel ? 'Confirmando…' : 'Confirmar importación'}</Boton></div>
          </div>}
        </>}
        {dialogo.tipo === 'historial' && <>
          <Selector nombre="tema-historial" etiqueta={`Historial de temas de ${dialogo.cursoNombre}`} valor={dialogo.temaId} opciones={(filasVisibles.find(f => f.cursoId === dialogo.cursoId)?.temas ?? []).map(t => ({ valor: t.id, texto: t.nombre }))} onChange={id => void abrirHistorial(id, dialogo.cursoId, dialogo.cursoNombre)} />
          {historialCargando ? <Estado tipo="carga">Consultando versiones…</Estado>
            : <ol aria-label="Historial de versiones del tema" className="grid gap-2">{historial.map(h => <li key={h.version} className="rounded border border-slate-200 p-3">v{h.version}: {h.nombre} · {h.vigente ? 'actual' : 'anterior'}{h.creadoEn ? ` · ${fechaHoraLima(h.creadoEn)}` : ''}{h.responsable ? ` · Responsable: ${h.responsable}` : ''}</li>)}</ol>}
        </>}
      </div>}
    </Ventana>
  </section>;
}

function contarSemanas(c: Ciclo): { numero: number; inicio: string; fin: string }[] {
  const inicio = Date.parse(`${c.iniciaEl}T00:00:00Z`), fin = Date.parse(`${c.terminaEl}T00:00:00Z`);
  const dias = (fin - inicio) / 86_400_000;
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || new Date(inicio).getUTCDay() !== 1 || new Date(fin).getUTCDay() !== 6 || dias < 5 || (dias - 5) % 7 !== 0) return [];
  return Array.from({ length: Math.floor((dias + 2) / 7) }, (_, i) => {
    const a = new Date(inicio + i * 7 * 86_400_000), b = new Date(a.getTime() + 5 * 86_400_000);
    return { numero: i + 1, inicio: a.toISOString().slice(0, 10), fin: b.toISOString().slice(0, 10) };
  });
}
function fechaCorta(fecha: string) { const [anio, mes, dia] = fecha.slice(0, 10).split('-'); return `${dia}/${mes}/${anio}`; }
function fechaHoraLima(valor: string) { return new Date(valor).toLocaleString('es-PE', { timeZone: 'America/Lima' }); }
function mensajeError(e: unknown) { return e instanceof Error ? e.message : 'No se pudo completar la operación.'; }
function fechaLimaLocal(valor: string) {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(valor));
  const obtener = (nombre: string) => partes.find(p => p.type === nombre)?.value ?? '';
  return `${obtener('year')}-${obtener('month')}-${obtener('day')}T${obtener('hour')}:${obtener('minute')}`;
}

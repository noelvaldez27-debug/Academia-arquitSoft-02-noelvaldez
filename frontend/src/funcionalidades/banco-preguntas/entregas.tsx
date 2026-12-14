import { useEffect, useState, type FormEvent } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Campo, Estado } from '../../compartido/controles';
import { descargar } from '../../compartido/descargar';
import { Selector } from '../usuarios/gestion';
import { banco, textoFallo, usarLectura, type Curso, type Pagina } from './lecturas';
import { ElementosVisuales, type ElementoVisualPregunta, type VisualesPregunta } from './elementos-visuales';

interface Simulacro { id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number; sedeId?: string }
interface Sede { id: string; nombre: string }
interface Propuesta { id: string; estado: 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RECHAZADA'; contenido: {
  enunciado?: string; alternativas?: Record<string, string>; temaId?: string | null; visuales?: VisualesPregunta;
  avisosExtraccion?: string[];
} }
interface PropuestaAdministrativa extends Propuesta { numero: number; cursoId: string | null; paginaInicio: number | null }
interface DetalleAdministrativo { id: string; sedeId: string; simulacroId: string; estado: string; propuestas?: PropuestaAdministrativa[] }
interface Entrega {
  id: string; sedeId: string; cursoId: string; simulacroId: string; docenteId: string; mime: string;
  estado: 'RECIBIDA' | 'EN_PROCESO' | 'PENDIENTE_REVISION' | 'VALIDADA' | 'ERROR'; motivoError: string | null;
  propuestas?: Propuesta[];
}
interface Candidata { preguntaId: string; enunciado: string; alternativas?: Record<string, string>; visuales?: VisualesPregunta; estado: string; habilitada: boolean }
interface SeleccionOpciones { cantidad: number; seleccion: { preguntaId: string }[]; preguntas: Candidata[] }

const estados: Record<Entrega['estado'], string> = {
  RECIBIDA: 'Recibida; esperando procesamiento', EN_PROCESO: 'Procesando documento',
  PENDIENTE_REVISION: 'Pendiente de revisión docente', VALIDADA: 'Revisada', ERROR: 'No se pudo procesar',
};
const estadosAdmin: Record<string, string> = { RECIBIDA: 'Recibido', EN_PROCESO: 'Procesando', PENDIENTE_EXTRACCION: 'Extrayendo preguntas',
  PENDIENTE_REVISION: 'Revisión administrativa pendiente', ERROR: 'No se pudo extraer; conserva el original para revisión' };

function nuevaClaveIdempotencia() {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function GestionEntregas({ cargaPdfAdministrativaHabilitada = false }: { cargaPdfAdministrativaHabilitada?: boolean }) {
  const { sesion, solicitar } = usarSesion();
  const perfil = sesion?.perfil;
  const docente = perfil === 'docente';
  const administrador = perfil === 'general' || perfil === 'sede';
  const [sedeId, elegirSede] = useState('');
  const [simulacroId, elegirSimulacro] = useState('');
  const [cursoId, elegirCurso] = useState('');
  const [revision, refrescar] = useState(0);
  const [entregaActiva, abrirEntrega] = useState('');
  const [error, fallar] = useState('');
  const [exito, avisar] = useState('');
  const [ocupado, ocupar] = useState(false);
  const [cantidad, cambiarCantidad] = useState('');
  const [idsSeleccionados, seleccionarIds] = useState<string[]>([]);
  const [archivoSeleccionado, seleccionarArchivo] = useState<File | null>(null);
  const [modoAdmin, cambiarModoAdmin] = useState<'banco' | 'pdf'>(cargaPdfAdministrativaHabilitada ? 'pdf' : 'banco');
  const [idEntregaAdmin, abrirEntregaAdmin] = useState('');
  const [cursoPropuesta, cambiarCursoPropuesta] = useState<Record<string, string>>({});

  const cursoDocente = usarLectura<Curso>(docente ? banco + '/mi-curso' : undefined);
  const sedesDocente = usarLectura<Sede[]>(docente ? banco + '/mi-curso/sedes' : undefined);
  const cursosAdmin = usarLectura<Pagina<Curso>>(administrador ? banco + '/cursos?pagina=1&limite=100' : undefined);
  const opcionesAdmin = usarLectura<Pagina<Simulacro>>(administrador
    ? banco + '/simulacros/opciones?pagina=1&limite=100' : undefined, revision);
  const opcionesDocente = usarLectura<Simulacro[]>(docente && sedeId
    ? banco + '/mi-curso/simulacros?' + new URLSearchParams({ sedeId }) : undefined, revision);
  const simulacros = docente ? (opcionesDocente?.datos ?? []) : (opcionesAdmin?.datos?.datos ?? []);
  const elegido = simulacros.find(simulacro => simulacro.id === simulacroId);
  const candidatas = usarLectura<SeleccionOpciones>(administrador && modoAdmin === 'banco' && simulacroId && cursoId
    ? banco + `/simulacros/${encodeURIComponent(simulacroId)}/cursos/${encodeURIComponent(cursoId)}/candidatas` : undefined, revision);
  const rutaEntregas = simulacroId && (docente || (administrador && modoAdmin === 'banco'))
    ? banco + `/simulacros/${encodeURIComponent(simulacroId)}/entregas` + (perfil === 'general' && elegido?.sedeId ? `?sedeId=${encodeURIComponent(elegido.sedeId)}` : '')
    : undefined;
  const listaEntregas = usarLectura<Pagina<Entrega>>((administrador || docente) ? rutaEntregas : undefined, revision);
  const detalle = usarLectura<Entrega>(entregaActiva ? banco + '/entregas/' + encodeURIComponent(entregaActiva) : undefined, revision);
  const detalleAdmin = usarLectura<DetalleAdministrativo>(cargaPdfAdministrativaHabilitada && idEntregaAdmin
    ? banco + '/entregas-administrativas-pdf/' + encodeURIComponent(idEntregaAdmin) : undefined, revision);

  useEffect(() => {
    if (docente && sedesDocente?.datos?.length && !sedeId) elegirSede(sedesDocente.datos[0].id);
  }, [docente, sedesDocente?.datos, sedeId]);
  useEffect(() => {
    if (candidatas?.datos) {
      cambiarCantidad(String(candidatas.datos.cantidad));
      seleccionarIds(candidatas.datos.seleccion.map(pregunta => pregunta.preguntaId));
    }
  }, [candidatas?.datos]);
  useEffect(() => {
    if (!detalle?.datos || !['RECIBIDA', 'EN_PROCESO'].includes(detalle.datos.estado)) return;
    const temporizador = setTimeout(() => refrescar(n => n + 1), 2500);
    return () => clearTimeout(temporizador);
  }, [detalle?.datos?.estado, revision]);
  useEffect(() => {
    if (!cargaPdfAdministrativaHabilitada || !detalleAdmin?.datos || !['RECIBIDA', 'EN_PROCESO', 'PENDIENTE_EXTRACCION'].includes(detalleAdmin.datos.estado)) return;
    const temporizador = setTimeout(() => refrescar(n => n + 1), 2500);
    return () => clearTimeout(temporizador);
  }, [cargaPdfAdministrativaHabilitada, detalleAdmin?.datos?.estado, revision]);

  async function operar(accion: () => Promise<void>, mensaje: string) {
    if (ocupado) return;
    ocupar(true); fallar(''); avisar('');
    try { await accion(); avisar(mensaje); refrescar(n => n + 1); }
    catch (e) { fallar(textoFallo(e)); }
    finally { ocupar(false); }
  }

  async function subir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const entrada = formulario.elements.namedItem('archivo');
    const archivo = (entrada as HTMLInputElement | null)?.files?.[0];
    if (!archivo || archivo.size === 0) { fallar('Selecciona un documento DOCX o PDF.'); return; }
    if (!sedeId || !cursoDocente?.datos?.id || !simulacroId) { fallar('Selecciona sede y simulacro disponibles.'); return; }
    const datos = new FormData();
    datos.append('archivo', archivo);
    datos.set('sedeId', sedeId); datos.set('cursoId', cursoDocente.datos.id); datos.set('simulacroId', simulacroId);
    await operar(async () => {
      const respuesta = await solicitar<{ id: string }>(banco + '/entregas', {
        method: 'POST', headers: { 'Idempotency-Key': nuevaClaveIdempotencia() }, datos,
      });
      abrirEntrega(respuesta.id);
      formulario.reset();
      seleccionarArchivo(null);
    }, 'Documento recibido para procesamiento.');
  }

  async function subirPdfAdministrativo(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const entradaArchivo = formulario.elements.namedItem('archivoPdf') as HTMLInputElement | null;
    const archivo = entradaArchivo?.files?.[0];
    if (!archivo?.size || !/\.pdf$/i.test(archivo.name) || !simulacroId) { fallar('Selecciona el simulacro y un PDF válido.'); return; }
    if (perfil === 'general' && !elegido?.sedeId) { fallar('El simulacro no indica una sede autorizada para cargar.'); return; }
    const datos = new FormData(); datos.set('archivo', archivo);
    if (perfil === 'general') datos.set('sedeId', elegido?.sedeId ?? '');
    await operar(async () => {
      const respuesta = await solicitar<{ id: string }>(banco + `/simulacros/${encodeURIComponent(simulacroId)}/entregas-administrativas-pdf`, {
        method: 'POST', headers: { 'Idempotency-Key': nuevaClaveIdempotencia() }, datos,
      });
      abrirEntregaAdmin(respuesta.id);
      formulario.reset();
    }, 'PDF recibido para procesamiento en segundo plano.');
  }

  async function descargarOriginalAdmin() {
    if (!idEntregaAdmin) return;
    await operar(async () => {
      const original = await solicitar<Blob>(banco + `/entregas-administrativas-pdf/${encodeURIComponent(idEntregaAdmin)}/archivo`, { formato: 'archivo' });
      descargar(original, 'simulacro-original.pdf');
    }, 'Documento original descargado.');
  }

  async function validarPropuestaAdmin(propuesta: PropuestaAdministrativa, evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    let visuales: VisualesPregunta | undefined;
    try { visuales = JSON.parse(String(datos.get('visuales') ?? '{}')) as VisualesPregunta; }
    catch { fallar('Corrige el JSON de elementos visuales antes de validar.'); return; }
    await operar(async () => {
      await solicitar(banco + `/entregas-administrativas-pdf/${encodeURIComponent(idEntregaAdmin)}/propuestas/${encodeURIComponent(propuesta.id)}`, {
        method: 'PUT', datos: { cursoId: datos.get('cursoId'), enunciado: datos.get('enunciado'),
          alternativas: Object.fromEntries(['A','B','C','D','E'].map(letra => [letra, datos.get(`alternativa-${letra}`)])),
          correcta: datos.get('correcta'), visuales },
      });
    }, 'Pregunta validada y añadida al banco de la sede.');
  }

  async function cargarOriginal(id: string) {
    await operar(async () => {
      const blob = await solicitar<Blob>(banco + '/entregas/' + encodeURIComponent(id) + '/archivo', { formato: 'archivo' });
      const extension = detalle?.datos?.mime === 'application/pdf' ? 'pdf' : 'docx';
      descargar(blob, `entrega-docente.${extension}`);
    }, 'Documento original descargado.');
  }

  async function descargarCuadernillo() {
    await operar(async () => {
      const blob = await solicitar<Blob>(banco + `/simulacros/${encodeURIComponent(simulacroId)}/cuadernillo.pdf`, { formato: 'archivo' });
      descargar(blob, 'cuadernillo.pdf');
    }, 'Cuadernillo descargado.');
  }

  async function validar(propuesta: Propuesta, evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datosFormulario = new FormData(formulario);
    const clave = String(datosFormulario.get('correcta') ?? '');
    const enunciado = String(datosFormulario.get('enunciado') ?? '').trim();
    const alternativas = Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map(letra =>
      [letra, String(datosFormulario.get(`alternativa-${letra}`) ?? '').trim()]));
    let visuales: VisualesPregunta;
    try { visuales = JSON.parse(String(datosFormulario.get('visuales') ?? '{}')) as VisualesPregunta; }
    catch { fallar('Corrige la estructura JSON de fórmulas, tablas o descripciones visuales.'); return; }
    const entradaImagenes = formulario.elements.namedItem('imagenes') as HTMLInputElement | null;
    const archivos = Array.from(entradaImagenes?.files ?? []).filter(archivo => archivo.size > 0);
    const textoAlternativo = String(datosFormulario.get('textoAlternativo') ?? '').trim();
    if (archivos.some(archivo => !['image/png', 'image/jpeg'].includes(archivo.type) || archivo.size > 512_000)) {
      fallar('Las imágenes deben ser PNG o JPEG y no superar 512 KB cada una.'); return;
    }
    if (archivos.length && (!textoAlternativo || textoAlternativo.length > 240)) {
      fallar('Describe brevemente las imágenes para que sean comprensibles y accesibles.'); return;
    }
    if (!/^[A-E]$/.test(clave) || !enunciado || !['A', 'B', 'C', 'D', 'E'].every(letra => alternativas[letra])) {
      fallar('Completa o corrige el enunciado, las cinco alternativas y la clave correcta antes de validar.');
      return;
    }
    const imagenes: ElementoVisualPregunta[] = await Promise.all(archivos.map(async archivo => ({
      tipo: 'imagen' as const, mime: archivo.type as 'image/png' | 'image/jpeg',
      datos: bytesBase64(await leerArchivo(archivo)), textoAlternativo,
    })));
    visuales = { ...visuales, ...(imagenes.length && { enunciado: [...(visuales.enunciado ?? []), ...imagenes] }) };
    if (JSON.stringify(visuales).length > 1_400_000) { fallar('El contenido visual supera el tamaño máximo permitido.'); return; }
    await operar(async () => {
      await solicitar(banco + `/entregas/${encodeURIComponent(entregaActiva)}/propuestas/${encodeURIComponent(propuesta.id)}/validar`, {
        method: 'POST', datos: { enunciado, alternativas, temaId: propuesta.contenido.temaId, correcta: clave, visuales },
      });
    }, 'Pregunta validada y agregada al banco de esta sede.');
  }

  const opcionesSimulacro = simulacros.map(s => ({ valor: s.id, texto: `${s.nombre} · ${s.cantidadPreguntas} preguntas` }));
  const opcionesSede = (sedesDocente?.datos ?? []).map(s => ({ valor: s.id, texto: s.nombre }));
  const opcionesCurso = (cursosAdmin?.datos?.datos ?? []).map(c => ({ valor: c.id, texto: c.nombre }));

  return <section className="mt-6 grid gap-6" aria-label="Entregas de preguntas por sede">
    <div className="grid gap-2">
      <h2 className="text-xl font-bold">Entregas y selección de preguntas</h2>
      <p className="max-w-3xl text-sm text-slate-700">Los documentos se procesan en segundo plano. El docente revisa cada pregunta y proporciona su clave; el administrador selecciona exactamente el cupo del curso. Las preguntas válidas sobrantes permanecen en su sede.</p>
    </div>
    {error && <Estado tipo="error">{error}</Estado>}
    {exito && <Estado>{exito}</Estado>}

    {docente && <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4" aria-label="Enviar preguntas del docente">
      <h3 className="font-semibold">Enviar preguntas para un simulacro</h3>
      {cursoDocente?.error && <Estado tipo="error">No se pudo consultar tu curso titular.</Estado>}
      {cursoDocente?.datos && <p>Curso principal: <strong>{cursoDocente.datos.nombre}</strong></p>}
      <Selector nombre="sedeDocente" etiqueta="Sede titular" vacio="Selecciona una sede" valor={sedeId}
        opciones={opcionesSede} onChange={valor => { elegirSede(valor); elegirSimulacro(''); }} />
      {sedesDocente?.error && <Estado tipo="error">No se pudieron consultar las sedes titulares.</Estado>}
      {sedeId && <Selector nombre="simulacroDocente" etiqueta="Simulacro" vacio="Selecciona un simulacro no publicado"
        valor={simulacroId} opciones={opcionesSimulacro} onChange={elegirSimulacro} />}
        {opcionesDocente?.error && <div className="grid justify-items-start gap-2"><Estado tipo="error">No se pudo consultar la lista de simulacros para tu sede titular. Reintenta la consulta.</Estado><Boton type="button" className="boton-secundario" onClick={() => refrescar(n => n + 1)}>Reintentar simulacros</Boton></div>}
        {sedeId && cursoDocente?.datos && opcionesDocente?.datos?.length === 0 && <Estado>No hay simulacros disponibles para tu curso y sede titular. Solicita al administrador que confirme el alcance del simulacro y configure una cantidad requerida para tu curso antes de enviar preguntas.</Estado>}
      <form className="grid max-w-2xl gap-4" onSubmit={subir}>
          <Campo id="entrega-preguntas-archivo" etiqueta="Documento DOCX o PDF" name="archivo" type="file"
            accept=".docx,.pdf" required onChange={e => seleccionarArchivo(e.currentTarget.files?.[0] ?? null)} />
          <Boton type="submit" disabled={ocupado || !cursoDocente?.datos || !sedeId || !simulacroId
            || !archivoSeleccionado?.size || !/\.(docx|pdf)$/i.test(archivoSeleccionado.name)}>{ocupado ? 'Enviando…' : 'Enviar documento'}</Boton>
      </form>
      {entregaActiva && <Boton type="button" className="boton-secundario w-fit" onClick={() => abrirEntrega('')}>Cerrar revisión</Boton>}
    </section>}

    {administrador && cargaPdfAdministrativaHabilitada && <fieldset className="grid gap-2" aria-label="Modalidad de creación del simulacro">
      <legend className="font-semibold">Modalidad de creación</legend>
      <label className="flex min-h-11 items-center gap-3"><input type="radio" name="modalidadSimulacro" value="banco" checked={modoAdmin === 'banco'}
        onChange={() => cambiarModoAdmin('banco')} />Seleccionar preguntas del banco</label>
      <label className="flex min-h-11 items-center gap-3"><input type="radio" name="modalidadSimulacro" value="pdf" checked={modoAdmin === 'pdf'}
        onChange={() => cambiarModoAdmin('pdf')} />Cargar PDF administrativo</label>
    </fieldset>}

    {administrador && cargaPdfAdministrativaHabilitada && modoAdmin === 'pdf' && <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4" aria-label="Carga administrativa de PDF">
      <h3 className="font-semibold">Crear preguntas desde PDF</h3>
      <p className="max-w-3xl text-sm text-slate-700">El worker extrae propuestas en segundo plano. Revisa cada alternativa, asigna curso y proporciona la clave. La extracción no determina respuestas correctas; el PDF original se conserva para contraste.</p>
      <Selector nombre="simulacroPdfAdmin" etiqueta="Simulacro no publicado" vacio="Selecciona un simulacro de tu alcance"
        valor={simulacroId} opciones={opcionesSimulacro} onChange={valor => { elegirSimulacro(valor); abrirEntregaAdmin(''); }} />
      <form className="grid max-w-2xl gap-3" onSubmit={evento => void subirPdfAdministrativo(evento)}>
        <Campo id="pdf-administrativo" etiqueta="PDF del examen" name="archivoPdf" type="file" accept="application/pdf,.pdf" required />
        <Boton type="submit" disabled={ocupado || !simulacroId || (perfil === 'general' && !elegido?.sedeId)}>
          {ocupado ? 'Enviando…' : 'Cargar y procesar PDF'}
        </Boton>
      </form>
      {idEntregaAdmin && <div className="grid gap-3 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status">Estado: <strong>{estadosAdmin[detalleAdmin?.datos?.estado ?? ''] ?? 'Consultando estado de la entrega…'}</strong></p>
          <Boton type="button" className="boton-secundario" onClick={() => refrescar(n => n + 1)}>Actualizar estado</Boton>
        </div>
        {detalleAdmin?.error && <Estado tipo="error">No se pudo consultar la entrega administrativa.</Estado>}
        {detalleAdmin?.datos && <Boton type="button" className="boton-secundario w-fit" disabled={ocupado} onClick={() => void descargarOriginalAdmin()}>
          Abrir PDF original para revisión
        </Boton>}
        {detalleAdmin?.datos?.estado === 'ERROR' && <Estado tipo="error">No se encontraron propuestas utilizables o el procesamiento falló. El original permanece disponible para revisar y reenviar.</Estado>}
        {detalleAdmin?.datos?.propuestas?.map(propuesta => <article key={propuesta.id} className="grid gap-3 border-t border-slate-200 py-4">
          <h4 className="font-semibold">Propuesta {propuesta.numero}{propuesta.paginaInicio ? ` · página ${propuesta.paginaInicio}` : ''}</h4>
          {!!propuesta.contenido.avisosExtraccion?.length && <div role="note" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <strong>Contrasta con el documento original</strong><ul className="list-disc pl-5">{propuesta.contenido.avisosExtraccion.map((aviso, i) => <li key={i}>{aviso}</li>)}</ul>
          </div>}
          <ElementosVisuales elementos={propuesta.contenido.visuales?.enunciado} />
          {propuesta.estado === 'PENDIENTE_VALIDACION' ? <form className="grid max-w-3xl gap-3" onSubmit={evento => void validarPropuestaAdmin(propuesta, evento)}>
            <Selector nombre="cursoId" etiqueta="Curso asignado" requerido vacio="Selecciona curso oficial" valor={cursoPropuesta[propuesta.id] ?? propuesta.cursoId ?? ''}
              opciones={opcionesCurso} onChange={valor => cambiarCursoPropuesta(actual => ({ ...actual, [propuesta.id]: valor }))} />
            <label className="grid gap-1 text-sm font-medium">Enunciado
              <textarea name="enunciado" defaultValue={propuesta.contenido.enunciado ?? ''} required rows={3} className="min-h-24 rounded-md border border-slate-300 p-3" />
            </label>
            {(['A','B','C','D','E'] as const).map(letra => <label key={letra} className="grid gap-1 text-sm font-medium">
              Alternativa {letra}<textarea name={`alternativa-${letra}`} defaultValue={propuesta.contenido.alternativas?.[letra] ?? ''} required rows={2}
                className="min-h-16 rounded-md border border-slate-300 p-3" />
              <ElementosVisuales elementos={propuesta.contenido.visuales?.alternativas?.[letra]} />
            </label>)}
            <label className="grid gap-1 text-sm font-medium">Elementos visuales editables (JSON)
              <textarea name="visuales" defaultValue={JSON.stringify(propuesta.contenido.visuales ?? { enunciado: [] }, null, 2)} rows={5}
                className="min-h-32 rounded-md border border-slate-300 p-3 font-mono text-sm" />
            </label>
            <Selector nombre="correcta" etiqueta="Clave correcta proporcionada por el administrador" requerido vacio="Selecciona A–E"
              opciones={['A','B','C','D','E'].map(letra => ({ valor: letra, texto: letra }))} />
            <Boton type="submit" className="w-fit" disabled={ocupado}>{ocupado ? 'Validando…' : 'Validar y agregar al banco'}</Boton>
          </form> : <p role="status">{propuesta.estado === 'VALIDADA' ? 'Validada y disponible para selección por curso.' : 'Propuesta rechazada.'}</p>}
        </article>)}
        {(detalleAdmin?.datos?.propuestas?.length ?? 0) > 0 && <details className="rounded-md border border-slate-200 p-3">
          <summary className="cursor-pointer font-medium">Previsualizar propuestas extraídas</summary>
          <ol className="grid list-decimal gap-3 pl-6 pt-3">{(detalleAdmin?.datos?.propuestas ?? []).map(p => <li key={p.id}>
            <p>{p.contenido.enunciado}</p><ol className="list-[upper-alpha] pl-5">{(['A','B','C','D','E'] as const).map(l => <li key={l}>{p.contenido.alternativas?.[l] ?? 'Pendiente de completar'}</li>)}</ol>
          </li>)}</ol>
        </details>}
      </div>}
    </section>}

    {administrador && modoAdmin === 'banco' && <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4" aria-label="Administrar selección de preguntas">
      <h3 className="font-semibold">Configurar y seleccionar preguntas</h3>
      {opcionesAdmin?.error && <Estado tipo="error">No se pudieron consultar los simulacros disponibles.</Estado>}
      <Selector nombre="simulacroAdministrador" etiqueta="Simulacro" vacio="Selecciona un simulacro de tu alcance"
        valor={simulacroId} opciones={opcionesSimulacro} onChange={valor => { elegirSimulacro(valor); elegirCurso(''); }} />
      {simulacroId && <Boton type="button" className="boton-secundario w-fit" disabled={ocupado}
        onClick={() => void descargarCuadernillo()}>Descargar cuadernillo PDF</Boton>}
      {simulacroId && <Selector nombre="cursoBanco" etiqueta="Curso" vacio="Selecciona un curso"
        valor={cursoId} opciones={opcionesCurso} onChange={elegirCurso} />}
      {cursosAdmin?.error && <Estado tipo="error">No se pudo cargar el catálogo de cursos.</Estado>}
      {simulacroId && cursoId && <>
        <form className="flex flex-wrap items-end gap-3" onSubmit={evento => {
          evento.preventDefault();
          const valor = Number(new FormData(evento.currentTarget).get('cantidad'));
          void operar(async () => {
            await solicitar(banco + `/simulacros/${encodeURIComponent(simulacroId)}/cursos/${encodeURIComponent(cursoId)}/cantidad`, {
              method: 'PUT', datos: { sedeId: perfil === 'general' ? elegido?.sedeId ?? '' : sesion?.sedeId ?? '', cantidad: valor },
            });
          }, 'Cantidad configurada para el curso.');
        }}>
          <Campo id="cantidad-preguntas-curso" etiqueta="Cantidad requerida" name="cantidad" type="number"
            min={1} max={500} value={cantidad} onChange={e => cambiarCantidad(e.currentTarget.value)} required />
          <Boton type="submit" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar cantidad'}</Boton>
        </form>
        {candidatas?.error && <><Estado tipo="error">{candidatas.error}</Estado>
          <p className="text-sm">Si este curso aún no tiene cantidad configurada, guárdala y vuelve a consultar.</p></>}
        {candidatas?.datos && <>
          <p>Seleccionadas: <strong>{idsSeleccionados.length} de {candidatas.datos.cantidad}</strong></p>
          <fieldset className="grid gap-2">
            <legend className="font-semibold">Preguntas validadas de esta sede y curso</legend>
            {candidatas.datos.preguntas.length === 0 && <Estado>No hay preguntas validadas disponibles todavía.</Estado>}
            {candidatas.datos.preguntas.map(pregunta => <label key={pregunta.preguntaId}
              className="flex min-h-12 items-start gap-3 border-b border-slate-200 py-3">
              <input type="checkbox" className="mt-1 size-5 accent-blue-700" checked={idsSeleccionados.includes(pregunta.preguntaId)}
                onChange={evento => {
                  const marcado = evento.currentTarget.checked;
                  seleccionarIds(ids => marcado ? [...ids, pregunta.preguntaId] : ids.filter(id => id !== pregunta.preguntaId));
                }} />
              <span>{pregunta.enunciado}</span>
            </label>)}
          </fieldset>
          <details className="rounded-md border border-slate-200 p-3">
            <summary className="cursor-pointer font-medium">Previsualizar selección actual ({idsSeleccionados.length})</summary>
            <ol className="grid list-decimal gap-4 pl-6 pt-3">{candidatas.datos.preguntas.filter(p => idsSeleccionados.includes(p.preguntaId)).map(p =>
              <li key={p.preguntaId}><p>{p.enunciado}</p><ol className="list-[upper-alpha] pl-5">{(['A','B','C','D','E'] as const).map(letra =>
                <li key={letra}>{p.alternativas?.[letra] ?? 'Alternativa no disponible'}<ElementosVisuales elementos={p.visuales?.alternativas?.[letra]} /></li>)}</ol>
                <ElementosVisuales elementos={p.visuales?.enunciado} /></li>)}</ol>
          </details>
          <div className="flex flex-wrap gap-3">
            <Boton disabled={ocupado || idsSeleccionados.length !== candidatas.datos.cantidad} onClick={() => void operar(async () => {
              await solicitar(banco + `/simulacros/${encodeURIComponent(simulacroId)}/cursos/${encodeURIComponent(cursoId)}/seleccion`, {
                method: 'PUT', datos: { preguntaIds: idsSeleccionados },
              });
            }, 'Selección guardada.')}>Guardar selección exacta</Boton>
            <Boton className="boton-secundario" disabled={ocupado || idsSeleccionados.length !== candidatas.datos.cantidad} onClick={() => {
              if (!window.confirm('¿Publicar y congelar la versión actual del simulacro?')) return;
              void operar(async () => { await solicitar(banco + `/simulacros/${encodeURIComponent(simulacroId)}/publicar`, { method: 'POST' }); },
                'Simulacro publicado y selección congelada.');
            }}>Publicar simulacro</Boton>
          </div>
        </>}
      </>}
    </section>}

    {administrador && modoAdmin === 'banco' && simulacroId && <section className="grid gap-3" aria-label="Seguimiento de entregas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">Entregas del simulacro</h3>
        <Boton type="button" className="boton-secundario" onClick={() => refrescar(n => n + 1)}>Actualizar</Boton>
      </div>
      {listaEntregas?.error && <Estado tipo="error">No se pudieron consultar las entregas.</Estado>}
      {listaEntregas?.datos && listaEntregas.datos.datos.length === 0 && <Estado>No hay entregas para este simulacro.</Estado>}
      <ul className="grid gap-2">{(listaEntregas?.datos?.datos ?? []).map(entrega => <li key={entrega.id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div><strong>{estados[entrega.estado]}</strong><p className="text-sm">Curso {entrega.cursoId} · Docente {entrega.docenteId}</p>
          {entrega.motivoError && <p className="text-sm text-error">{entrega.motivoError}</p>}</div>
        <Boton className="boton-secundario" onClick={() => abrirEntrega(entrega.id)}>Ver seguimiento</Boton>
      </li>)}</ul>
    </section>}

    {docente && simulacroId && <section className="grid gap-3" aria-label="Mis entregas de preguntas">
      <h3 className="font-semibold">Mis entregas para este simulacro</h3>
      {listaEntregas?.error && <Estado tipo="error">No se pudieron consultar tus entregas.</Estado>}
      {(listaEntregas?.datos?.datos ?? []).map(entrega => <article key={entrega.id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div><strong>{estados[entrega.estado]}</strong><p className="text-sm">{entrega.mime}</p></div>
        <Boton className="boton-secundario" onClick={() => abrirEntrega(entrega.id)}>Revisar preguntas</Boton>
      </article>)}
      {listaEntregas?.datos && !listaEntregas.datos.datos.length && <Estado>Aún no tienes entregas para este simulacro.</Estado>}
    </section>}

    {entregaActiva && <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4" aria-label="Revisión de entrega de preguntas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">Revisión de entrega</h3>
        <Boton type="button" className="boton-secundario" onClick={() => refrescar(n => n + 1)}>Actualizar estado</Boton>
      </div>
      {!detalle && <Estado tipo="carga">Consultando entrega…</Estado>}
      {detalle?.error && <Estado tipo="error">No se pudo consultar esta entrega.</Estado>}
      {detalle?.datos && <>
        <p role="status">Estado: <strong>{estados[detalle.datos.estado]}</strong></p>
        {detalle.datos.motivoError && <Estado tipo="error">{detalle.datos.motivoError}</Estado>}
        <Boton type="button" className="boton-secundario w-fit" disabled={ocupado}
          onClick={() => void cargarOriginal(entregaActiva)}>Descargar documento original</Boton>
        {docente && detalle.datos.propuestas?.map(propuesta => <article key={propuesta.id}
          className="grid gap-3 border-t border-slate-200 pt-4">
          <div><h4 className="font-semibold">Pregunta propuesta</h4><p>{propuesta.contenido.enunciado ?? 'Enunciado pendiente de completar'}</p>
            <ElementosVisuales elementos={propuesta.contenido.visuales?.enunciado} /></div>
          {!!propuesta.contenido.avisosExtraccion?.length && <div role="note" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <strong>Revisión del documento original requerida</strong>
            <ul className="mt-1 list-disc pl-5">{propuesta.contenido.avisosExtraccion.map((aviso, indice) => <li key={indice}>{aviso}</li>)}</ul>
          </div>}
          <ol className="grid list-[upper-alpha] gap-1 pl-6">{['A', 'B', 'C', 'D', 'E'].map(letra => <li key={letra}>
            {propuesta.contenido.alternativas?.[letra] ?? 'Alternativa pendiente de completar'}
            <ElementosVisuales elementos={propuesta.contenido.visuales?.alternativas?.[letra as 'A' | 'B' | 'C' | 'D' | 'E']} />
          </li>)}</ol>
          {propuesta.estado === 'PENDIENTE_VALIDACION' && <div className="flex flex-wrap gap-3">
            <form className="grid w-full max-w-3xl gap-3" onSubmit={evento => void validar(propuesta, evento)}>
              <label className="grid gap-1 text-sm font-medium">Enunciado corregido
                <textarea name="enunciado" defaultValue={propuesta.contenido.enunciado ?? ''} required rows={3}
                  className="min-h-24 rounded-md border border-slate-300 p-3 text-base" />
              </label>
              {(['A', 'B', 'C', 'D', 'E'] as const).map(letra => <label key={letra} className="grid gap-1 text-sm font-medium">
                Alternativa {letra}
                <textarea name={`alternativa-${letra}`} defaultValue={propuesta.contenido.alternativas?.[letra] ?? ''} required rows={2}
                  className="min-h-16 rounded-md border border-slate-300 p-3 text-base" />
              </label>)}
              <label className="grid gap-1 text-sm font-medium">Fórmulas, tablas o descripciones de diagramas (JSON)
                <textarea name="visuales" defaultValue={JSON.stringify(propuesta.contenido.visuales ?? { enunciado: [] }, null, 2)} rows={5}
                  aria-describedby={`ayuda-visuales-${propuesta.id}`} className="min-h-32 rounded-md border border-slate-300 p-3 font-mono text-sm" />
              </label>
              <p id={`ayuda-visuales-${propuesta.id}`} className="text-sm text-slate-600">
                Tipos: formula y diagrama-textual con texto; tabla con filas de celdas. Adjunta imágenes/diagramas PNG o JPEG abajo.
              </p>
              <label className="grid gap-1 text-sm font-medium">Adjuntar imágenes o diagramas de esta pregunta
                <input type="file" name="imagenes" accept="image/png,image/jpeg" multiple className="min-h-11 rounded-md border border-slate-300 p-2" />
              </label>
              <label className="grid gap-1 text-sm font-medium">Descripción accesible de las imágenes
                <input name="textoAlternativo" maxLength={240} className="min-h-11 rounded-md border border-slate-300 px-3" />
              </label>
              <Selector nombre="correcta" etiqueta="Clave correcta (la proporciona el docente)" requerido
                vacio="Selecciona A–E" opciones={['A', 'B', 'C', 'D', 'E'].map(letra => ({ valor: letra, texto: letra }))} />
              <Boton className="w-fit" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Validar pregunta'}</Boton>
            </form>
            <Boton type="button" className="boton-secundario" disabled={ocupado} onClick={() => {
              if (!window.confirm('¿Rechazar esta propuesta? Se conservará su registro de revisión.')) return;
              void operar(async () => { await solicitar(banco + `/entregas/${encodeURIComponent(entregaActiva)}/propuestas/${encodeURIComponent(propuesta.id)}/rechazar`, { method: 'POST' }); },
                'Propuesta rechazada.');
            }}>Rechazar propuesta</Boton>
          </div>}
          {propuesta.estado !== 'PENDIENTE_VALIDACION' && <p className="text-sm">Revisión: {propuesta.estado === 'VALIDADA' ? 'Validada por el docente' : 'Rechazada'}</p>}
        </article>)}
      </>}
      <Boton type="button" className="boton-secundario w-fit" onClick={() => abrirEntrega('')}>Cerrar revisión</Boton>
    </section>}
  </section>;
}

function bytesBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binario = '';
  for (let indice = 0; indice < bytes.length; indice += 0x8000) {
    binario += String.fromCharCode(...bytes.subarray(indice, indice + 0x8000));
  }
  return btoa(binario);
}

function leerArchivo(archivo: File): Promise<ArrayBuffer> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => lector.result instanceof ArrayBuffer
      ? resolver(lector.result) : rechazar(new Error('No se pudo leer la imagen.'));
    lector.onerror = () => rechazar(new Error('No se pudo leer la imagen.'));
    lector.readAsArrayBuffer(archivo);
  });
}

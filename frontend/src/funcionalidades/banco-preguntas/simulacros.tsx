import { useEffect, useRef, useState, type FormEvent } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Campo, Estado, Ventana } from '../../compartido/controles';
import { Selector } from '../usuarios/gestion';
import { Paginador, Resultado } from './banco';
import { ElementosVisuales, VisualesAlternativas, type VisualesPregunta } from './elementos-visuales';
import { EditorPregunta } from './editor';
import { ImportacionExamen, importacionExamenHabilitada } from './importacion-examen';
import { banco, textoFallo, usarLectura, type Contenido, type Pagina, type Tema } from './lecturas';

declare const __DEMO_ACADEMICO_HABILITADO__: string;
const demoAcademicoHabilitado = () => typeof __DEMO_ACADEMICO_HABILITADO__ !== 'undefined'
  && __DEMO_ACADEMICO_HABILITADO__ === 'true';
const normalizarTexto=(valor:string)=>valor.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('es');

interface Simulacro {
  id: string;
  nombre: string;
  duracionMinutos: number;
  preguntas?: string[];
  cantidadPreguntas?: number;
  sedeId: string | null;
  inicioProgramado: string | null;
  finProgramado: string | null;
  cicloId?: string | null;
  semana?: number | null;
  puedeEditar?: boolean;
  puedeEliminar?: boolean;
}
interface Ciclo { id: string; nombre: string; cerradoEn: string | null }
interface Sede { id: string; nombre: string }

const CATEGORIAS_RF50 = [
  { id: 'razonamiento-verbal', nombre: 'Razonamiento Verbal', desde: 1, hasta: 6 },
  { id: 'lenguaje', nombre: 'Lenguaje', desde: 7, hasta: 12 },
  { id: 'literatura', nombre: 'Literatura', desde: 13, hasta: 18 },
  { id: 'razonamiento-matematico', nombre: 'Razonamiento Matemático', desde: 19, hasta: 24 },
  { id: 'aritmetica', nombre: 'Aritmética', desde: 25, hasta: 30 },
  { id: 'algebra', nombre: 'Álgebra', desde: 31, hasta: 34 },
  { id: 'geometria', nombre: 'Geometría', desde: 35, hasta: 38 },
  { id: 'trigonometria', nombre: 'Trigonometría', desde: 39, hasta: 42 },
  { id: 'fisica', nombre: 'Física', desde: 43, hasta: 48 },
  { id: 'quimica', nombre: 'Química', desde: 49, hasta: 54 },
  { id: 'biologia', nombre: 'Biología', desde: 55, hasta: 60 },
  { id: 'anatomia', nombre: 'Anatomía', desde: 61, hasta: 66 },
  { id: 'historia-universal', nombre: 'Historia Universal', desde: 67, hasta: 72 },
  { id: 'historia-del-peru', nombre: 'Historia del Perú', desde: 73, hasta: 78 },
  { id: 'geografia', nombre: 'Geografía', desde: 79, hasta: 84 },
  { id: 'economia', nombre: 'Economía', desde: 85, hasta: 90 },
  { id: 'civica', nombre: 'Cívica', desde: 91, hasta: 95 },
  { id: 'actualidad', nombre: 'Actualidad', desde: 96, hasta: 100 },
] as const;
interface CategoriaDiagnostico { categoriaId: string; nombre: string; requerida: number; seleccionada: number; faltante: number; excedente: number }
interface DiagnosticoRF50 {
  categorias: CategoriaDiagnostico[]; seleccionadas: number; requeridas: number; faltantes: number; excedentes: number;
  duplicadas: string[]; ordenValido: boolean; publicable: boolean; avancePorcentaje: number;
  ambitoConfigurado: boolean; cuotasConfiguradas: boolean; seleccionesFueraDeSemana: number;
}
interface CandidataRF50 {
  preguntaId: string; numeroVersion: number; sedeId: string; cursoId: string; habilitada: boolean;
  estado: string; enunciado: string; alternativas: Partial<Record<'A'|'B'|'C'|'D'|'E', string>>; visuales?: VisualesPregunta;
}
interface RespuestaCandidatasRF50 {
  cantidad: number; seleccion: Array<{ preguntaId: string; numeroVersion: number; orden: number }>;
  preguntas: CandidataRF50[];
}
type EstadoSeleccionAuto = 'PENDIENTE' | 'PROCESANDO' | 'COMPLETADA' | 'ERROR';
interface CursoSeleccionAuto { cursoId: string; estado: 'PENDIENTE'|'PROCESANDO'|'COMPLETADA'|'SIN_CANDIDATAS'|'ERROR'; intentos: number; cantidadCandidatas: number; cantidadSeleccionada: number; codigoError?: string|null }
interface SolicitudSeleccionAuto { solicitudId: string; estado: EstadoSeleccionAuto; modo?: 'IA'|'DETERMINISTA'; proveedor?: 'SIMULADO'|'REGLAS'; cursos?: CursoSeleccionAuto[]; actualidad?: Omit<CursoSeleccionAuto,'cursoId'>; duplicada?: boolean; motivoError?: string | null }
interface PreguntaRevisionUI {
  categoriaId: string; preguntaId: string; numeroVersion: number; orden: number;
  estado: 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RECHAZADA' | 'LEGADO_NO_CLASIFICADO';
  requiereRevisionFuente?: boolean;
  contenido: Contenido & { visuales?: VisualesPregunta };
  fuenteUrl?: string; publicadaEn?: string; consultadaEn?: string; sustento?: string;
}
interface RevisionBorradorUI { simulacroId: string; sedeId: string; publicado: boolean; preguntas: PreguntaRevisionUI[] }
interface TemaPlanificadoUI { id: string | null; cursoId: string | null; cursoNombre?: string | null; tema: string | null; vigente?: boolean }
interface PreguntaActualidadUI {
  id: string; sedeId: string; enunciado: string; alternativas: Record<'A'|'B'|'C'|'D'|'E', string>;
  correcta: 'A'|'B'|'C'|'D'|'E'; fuenteUrl: string; publicadaEn: string; consultadaEn: string; sustento: string;
  ambito?: 'REGIONAL'|'NACIONAL'|'INTERNACIONAL'|null;
  visuales?: VisualesPregunta;
}
type PreguntaTextoImportada = {
  orden: number; categoriaId: string; revisionExplicita: true;
  contenido: Contenido & { visuales?: VisualesPregunta };
  actualidad?: { fuenteUrl: string; publicadaEn: string; sustento: string };
};

function validarArchivoPreguntasTexto(valor: unknown): PreguntaTextoImportada[] {
  const preguntas = Array.isArray(valor) ? valor
    : valor && typeof valor === 'object' && Array.isArray((valor as { preguntas?: unknown }).preguntas)
      ? (valor as { preguntas: unknown[] }).preguntas : undefined;
  if (!preguntas || preguntas.length !== 100) throw new Error('El archivo debe incluir exactamente las 100 preguntas RF50.');
  const firmas = new Set<string>();
  for (let indice = 0; indice < preguntas.length; indice += 1) {
    const pregunta = preguntas[indice] as PreguntaTextoImportada | undefined;
    const categoria = CATEGORIAS_RF50.find(item => indice + 1 >= item.desde && indice + 1 <= item.hasta);
    if (!pregunta || !categoria || pregunta.orden !== indice + 1 || pregunta.categoriaId !== categoria.id ||
        pregunta.revisionExplicita !== true || !pregunta.contenido || typeof pregunta.contenido.enunciado !== 'string' ||
        !pregunta.contenido.enunciado.trim() || !['A', 'B', 'C', 'D', 'E'].includes(pregunta.contenido.correcta)) {
      throw new Error(`Revisa la pregunta ${indice + 1}: categoría, posición, enunciado o clave no válidos.`);
    }
    if (pregunta.contenido.visuales !== undefined) throw new Error('Este lote solo admite preguntas de texto, sin recursos visuales.');
    const alternativas = pregunta.contenido.alternativas;
    const opciones = ['A', 'B', 'C', 'D', 'E'].map(letra => alternativas?.[letra as keyof typeof alternativas]);
    if (opciones.some(opcion => typeof opcion !== 'string' || !opcion.trim()) ||
        new Set(opciones.map(opcion => normalizarTexto(opcion as string))).size !== 5) {
      throw new Error(`La pregunta ${indice + 1} debe tener cinco alternativas distintas y completas.`);
    }
    const firma = normalizarTexto(pregunta.contenido.enunciado);
    if (firmas.has(firma)) throw new Error(`La pregunta ${indice + 1} repite un enunciado del archivo.`);
    firmas.add(firma);
    if (categoria.id === 'actualidad') {
      const fuente = pregunta.actualidad;
      const fecha = fuente?.publicadaEn ? new Date(fuente.publicadaEn) : undefined;
      if (!fuente || !/^https:\/\//i.test(fuente.fuenteUrl) || !fecha || Number.isNaN(fecha.getTime()) ||
          fecha.getTime() > Date.now() || !fuente.sustento?.trim()) {
        throw new Error(`Actualidad ${indice + 1} necesita fuente HTTPS, fecha válida y sustento.`);
      }
    } else if (pregunta.actualidad !== undefined) {
      throw new Error(`La pregunta ${indice + 1} contiene metadatos de Actualidad en una categoría académica.`);
    }
  }
  return preguntas as PreguntaTextoImportada[];
}

export function GestionSimulacros() {
  const { sesion, solicitar } = usarSesion();
  const general = sesion?.perfil === 'general';
  const sede = sesion?.perfil === 'sede';
  const [pagina, cambiarPagina] = useState(1);
  const [revision, refrescar] = useState(0);
  const [configurando, configurar] = useState(false);
  const [versionEditor, reiniciar] = useState(0);
  const [simulacroActivo, seleccionarSimulacro] = useState<Simulacro>();
  const [simulacroEditando, elegirEdicion] = useState<Simulacro>();
  const [simulacroEliminar, elegirEliminacion] = useState<Simulacro>();
  const [cargandoEdicion, ocuparEdicion] = useState(false);
  const [eliminando, ocuparEliminacion] = useState(false);
  const [errorGestion, cambiarErrorGestion] = useState('');
  const [avisoGestion, cambiarAvisoGestion] = useState('');
  const [marcandoDemo,setMarcandoDemo]=useState<string>(),[errorDemo,setErrorDemo]=useState(''),[avisoDemo,setAvisoDemo]=useState('');
  const rutaLista = general ? banco + '/simulacros?pagina=' + pagina : banco + '/simulacros/opciones?pagina=' + pagina;
  const lista = usarLectura<Pagina<Simulacro>>(rutaLista, revision);
  const sedeAsignada = usarLectura<Sede>(sede ? banco + '/materiales/sede-asignada' : undefined);

  async function cargarEdicion(simulacro: Simulacro) {
    ocuparEdicion(true); cambiarErrorGestion(''); cambiarAvisoGestion('');
    try {
      const configuracion = await solicitar<Simulacro>(banco + '/simulacros/' + encodeURIComponent(simulacro.id));
      elegirEdicion({ ...simulacro, ...configuracion }); configurar(true); reiniciar(n => n + 1);
    } catch (error) { cambiarErrorGestion(textoFallo(error)); }
    finally { ocuparEdicion(false); }
  }

  async function retirarSimulacro() {
    if (!simulacroEliminar || eliminando) return;
    ocuparEliminacion(true); cambiarErrorGestion(''); cambiarAvisoGestion('');
    try {
      await solicitar(banco + '/simulacros/' + encodeURIComponent(simulacroEliminar.id), { method: 'DELETE', mensajeConflictoSeguro: true });
      if (simulacroActivo?.id === simulacroEliminar.id) seleccionarSimulacro(undefined);
      elegirEliminacion(undefined); cambiarAvisoGestion('El borrador se retiró de la lista. Sus relaciones e historial se conservaron.');
      refrescar(n => n + 1);
    } catch (error) { cambiarErrorGestion(textoFallo(error)); }
    finally { ocuparEliminacion(false); }
  }

  async function habilitarPadron(simulacro: Simulacro) {
    if (!general || !simulacro.sedeId || !simulacro.inicioProgramado || !simulacro.finProgramado) return;
    ocuparEdicion(true); cambiarErrorGestion(''); cambiarAvisoGestion('');
    try {
      const configuracion = await solicitar<Simulacro>(banco + '/simulacros/' + encodeURIComponent(simulacro.id));
      if (!configuracion.cicloId) throw new Error('El simulacro no tiene un ciclo académico verificable.');
      await solicitar('/api/v1/examenes/simulacros/' + encodeURIComponent(simulacro.id) + '/habilitar', {
        method: 'POST', datos: { cicloId: configuracion.cicloId }, mensajeValidacionSeguro: true, mensajeConflictoSeguro: true,
      });
      cambiarAvisoGestion('Padrón de rendición consolidado para la sede y el ciclo del simulacro.');
    } catch (error) { cambiarErrorGestion(textoFallo(error)); }
    finally { ocuparEdicion(false); }
  }

  const ahora = Date.now();

  return <div className="mt-6 grid gap-6">
    {general && <Estado>Consulta global de simulacros. La administración de borradores corresponde a cada sede.</Estado>}
    {sede && <p className="text-sm font-semibold text-slate-700">Sede asignada: {sedeAsignada?.datos?.nombre ?? 'Consultando sede…'}</p>}
    {errorDemo&&<Estado tipo="error">{errorDemo}</Estado>}{avisoDemo&&<Estado>{avisoDemo}</Estado>}
    {errorGestion&&<Estado tipo="error">{errorGestion}</Estado>}{avisoGestion&&<Estado>{avisoGestion}</Estado>}
    {cargandoEdicion&&<Estado tipo="carga">Consultando la configuración autorizada del borrador…</Estado>}
    {sedeAsignada?.error && <Estado tipo="error">No se pudo consultar la sede asignada: {sedeAsignada.error}</Estado>}
    <Resultado lectura={lista} vacio={lista?.datos?.datos.length === 0} nombre="simulacros">
      <ul className="grid gap-2">{lista?.datos?.datos.map(simulacro =>
        <li key={simulacro.id} className="panel-acceso flex-wrap">
          <div>
            <strong>{simulacro.nombre}</strong>
            <p>{simulacro.duracionMinutos} min · {simulacro.preguntas?.length ?? simulacro.cantidadPreguntas ?? 0} preguntas</p>
            <p>{simulacro.inicioProgramado && simulacro.finProgramado
              ? `Ventana: ${new Date(simulacro.inicioProgramado).toLocaleString()} – ${new Date(simulacro.finProgramado).toLocaleString()}`
              : 'Sin programación'}</p>
            {general && <p className="break-all text-xs">Sede ID: {simulacro.sedeId ?? 'Sin asignar'}</p>}
            {general && <p className="break-all text-xs">ID interno: {simulacro.id}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {general && simulacro.sedeId && simulacro.inicioProgramado && simulacro.finProgramado &&
              ahora >= Date.parse(simulacro.inicioProgramado) && ahora < Date.parse(simulacro.finProgramado) &&
              <Boton type="button" className="boton-secundario" disabled={cargandoEdicion}
                onClick={() => void habilitarPadron(simulacro)}>
                {cargandoEdicion ? 'Habilitando padrón…' : 'Habilitar estudiantes para rendir'}
              </Boton>}
            {demoAcademicoHabilitado()&&sede&&simulacro.nombre.toLocaleUpperCase('es').includes('DEMO 02')&&<Boton type="button" className="boton-secundario" disabled={marcandoDemo===simulacro.id} onClick={()=>{
              setMarcandoDemo(simulacro.id);setErrorDemo('');setAvisoDemo('');
              void solicitar(banco+'/simulacros/'+encodeURIComponent(simulacro.id)+'/demostracion',{method:'POST',datos:{motivo:'Simulacro integral de demostración DEMO 02 autorizado por el usuario.'},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true})
                .then(()=>setAvisoDemo('DEMO 02 quedó identificado como demostración. El ciclo académico permanece sin cambios.'))
                .catch(e=>setErrorDemo(textoFallo(e))).finally(()=>setMarcandoDemo(undefined));
            }}>{marcandoDemo===simulacro.id?'Marcando…':'Marcar DEMO 02 como demostración'}</Boton>}
            <Boton type="button" className="boton-secundario" onClick={() => seleccionarSimulacro(simulacro)}>
              {general ? 'Consultar selección' : 'Seleccionar preguntas'}
            </Boton>
            {sede && simulacro.puedeEditar && <Boton type="button" className="boton-secundario"
              disabled={cargandoEdicion || eliminando} onClick={() => void cargarEdicion(simulacro)}>Editar</Boton>}
            {sede && simulacro.puedeEliminar && <Boton type="button" className="boton-secundario"
              disabled={cargandoEdicion || eliminando} onClick={() => { cambiarErrorGestion(''); elegirEliminacion(simulacro); }}>Eliminar</Boton>}
          </div>
        </li>)}</ul>
    </Resultado>
    <Paginador pagina={pagina} hayMas={Boolean(lista?.datos?.hayMas)} seleccionar={cambiarPagina} />
    {simulacroActivo && <SeleccionRF50 simulacro={simulacroActivo} soloLectura={general} habilitarDemo={demoAcademicoHabilitado()&&sede}
      sedeSesion={sede ? sesion?.sedeId ?? null : null} cerrar={() => seleccionarSimulacro(undefined)}
      alActualizar={() => refrescar(n => n + 1)} />}
    {sede && <>
      {!configurando && <Boton className="w-fit" onClick={() => { configurar(true); reiniciar(n => n + 1); }}>
        Crear simulacro integral
      </Boton>}
      {configurando && <EditorBorradorIntegral
        key={versionEditor}
        sede={sedeAsignada?.datos}
        sedeError={sedeAsignada?.error}
        simulacroInicial={simulacroEditando}
        cancelar={() => configurar(false)}
        guardado={() => { configurar(false); elegirEdicion(undefined); refrescar(n => n + 1); }}
      />}
    </>}
    <Ventana abierta={Boolean(simulacroEliminar)} titulo="Confirmar eliminación del borrador"
      cerrar={() => { if (!eliminando) elegirEliminacion(undefined); }}>
      <div className="grid gap-4">
        <p>¿Retirar el borrador «{simulacroEliminar?.nombre}» de la lista? Se conservarán sus selecciones, relaciones e historial. Los simulacros publicados o con intentos no se pueden retirar.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Boton type="button" className="boton-secundario" disabled={eliminando} onClick={() => elegirEliminacion(undefined)}>Cancelar</Boton>
          <Boton type="button" disabled={eliminando} onClick={() => void retirarSimulacro()}>{eliminando ? 'Retirando…' : 'Confirmar eliminación'}</Boton>
        </div>
      </div>
    </Ventana>
  </div>;
}

function SeleccionRF50({ simulacro, soloLectura, sedeSesion, habilitarDemo, cerrar, alActualizar }: {
  simulacro: Simulacro; soloLectura: boolean; sedeSesion: string | null; habilitarDemo:boolean; cerrar: () => void; alActualizar: () => void;
}) {
  const { solicitar } = usarSesion();
  const [pagina, cambiarPagina] = useState(1);
  const [revision, refrescarDiagnostico] = useState(0);
  const [revisionAdministrativa, refrescarRevision] = useState(0);
  const [respuestas, guardarRespuestas] = useState<Record<string, RespuestaCandidatasRF50>>({});
  const [selecciones, guardarSelecciones] = useState<Record<string, string[]>>({});
  const [cargando, ocupar] = useState(false);
  const [errores, guardarErrores] = useState<Record<string, string>>({});
  const [guardando, marcarGuardando] = useState<string>();
  const [mensaje, avisar] = useState('');
  const [falloOperacion, marcarFalloOperacion] = useState(false);
  const claveEstadoAuto = `evalua-net:seleccion-auto:${simulacro.id}:${simulacro.sedeId ?? 'sin-sede'}`;
  const [solicitudAuto, guardarSolicitudAuto] = useState<SolicitudSeleccionAuto|undefined>(() => leerEstadoSeleccionAuto(claveEstadoAuto));
  const [modoAuto, cambiarModoAuto] = useState<'IA'|'DETERMINISTA'|''>(() => leerEstadoSeleccionAuto(claveEstadoAuto)?.modo ?? '');
  const [errorAuto, guardarErrorAuto] = useState('');
  const [actualizarEstadoAuto, cambiarActualizacionAuto] = useState(0);
  const [solicitandoAuto, marcarSolicitandoAuto] = useState(false);
  const [modalidadPreguntas,cambiarModalidadPreguntas]=useState<'banco'|'pdf'>('banco');
  const [mostrarCargaJson, cambiarMostrarCargaJson] = useState(false);
  const [archivoJson, cambiarArchivoJson] = useState('');
  const [preguntasJson, cambiarPreguntasJson] = useState<PreguntaTextoImportada[]>([]);
  const [errorJson, cambiarErrorJson] = useState('');
  const [confirmoRevisionJson, cambiarConfirmoRevisionJson] = useState(false);
  const [importandoJson, marcarImportandoJson] = useState(false);
  const [resultadoJson, cambiarResultadoJson] = useState('');
  const entradaJson = useRef<HTMLInputElement>(null);
  const [revisionCandidatas, refrescarCandidatas] = useState(0);
  const [preguntaEditando, editarPregunta] = useState<PreguntaRevisionUI>();
  const [reemplazos, seleccionarReemplazo] = useState<Record<string, string>>({});
  const [operacionRevision, ocuparRevision] = useState(false);
  const [errorRevision, guardarErrorRevision] = useState('');
  const [mensajeRevision, guardarMensajeRevision] = useState('');
  const [confirmarPublicacion, solicitarConfirmacionPublicacion] = useState(false);
  const [publicadaLocalmente, marcarPublicadaLocalmente] = useState(false);
  const [inicioLocal, cambiarInicioLocal] = useState(fechaHoraLocal(simulacro.inicioProgramado));
  const [finLocal, cambiarFinLocal] = useState(fechaHoraLocal(simulacro.finProgramado));
  const [ventanaProgramada, guardarVentanaProgramada] = useState<{ inicio: string; fin: string } | undefined>(
    simulacro.inicioProgramado && simulacro.finProgramado
      ? { inicio: simulacro.inicioProgramado, fin: simulacro.finProgramado } : undefined);
  const solicitudEnviandose = useRef(false);
  const claveIdempotencia = useRef('');
  const sedeId = soloLectura ? simulacro.sedeId : sedeSesion;
  const errorAmbito = !sedeId ? 'No se pudo determinar la sede del simulacro.'
    : !soloLectura && simulacro.sedeId && simulacro.sedeId !== sedeSesion
      ? 'El simulacro no pertenece a la sede de tu sesión.' : '';
  const consulta = usarLectura<DiagnosticoRF50>(errorAmbito ? undefined
    : banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/borrador?' + new URLSearchParams({ sedeId: sedeId! }), revision);
  const revisionLectura = usarLectura<RevisionBorradorUI>(errorAmbito ? undefined
    : banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/borrador/revision?' + new URLSearchParams({ sedeId: sedeId! }), revisionAdministrativa);
  const ambitoPlanificacion = simulacro.cicloId && simulacro.semana
    ? new URLSearchParams({ cicloId: simulacro.cicloId, semana: String(simulacro.semana) }).toString() : '';
  const planificacionLectura = usarLectura<TemaPlanificadoUI[]>(!soloLectura && ambitoPlanificacion
    ? banco + '/planificacion?' + ambitoPlanificacion : undefined);
  const categorias = CATEGORIAS_RF50.slice((pagina - 1) * 6, pagina * 6);
  const academicas = categorias.filter(categoria => categoria.id !== 'actualidad');
  const actualidadVisible = categorias.some(categoria => categoria.id === 'actualidad');
  const candidatasActualidad = usarLectura<{ categoriaId: string; preguntas: PreguntaActualidadUI[] }>(
    actualidadVisible && !errorAmbito ? banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/actualidad/preguntas' : undefined,
    revisionCandidatas);

  useEffect(() => {
    if (!sedeId || errorAmbito) return;
    let activa = true;
    ocupar(true);
    void Promise.all(academicas.map(async categoria => {
      const ruta = banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/cursos/' +
        encodeURIComponent(categoria.id) + '/candidatas';
      try {
        const datos = await solicitar<RespuestaCandidatasRF50>(ruta);
        if (!activa) return;
        guardarRespuestas(actual => ({ ...actual, [categoria.id]: datos }));
        guardarSelecciones(actual => actual[categoria.id] !== undefined ? actual : ({
          ...actual, [categoria.id]: datos.seleccion.map(pregunta => pregunta.preguntaId),
        }));
        guardarErrores(actual => { const siguiente = { ...actual }; delete siguiente[categoria.id]; return siguiente; });
      } catch (error) {
        if (activa) guardarErrores(actual => ({ ...actual, [categoria.id]: textoFallo(error) }));
      }
    })).finally(() => { if (activa) ocupar(false); });
    return () => { activa = false; };
  }, [solicitar, simulacro.id, sedeId, errorAmbito, pagina, revisionCandidatas]);

  const procesoActivo = solicitudAuto?.estado === 'PENDIENTE' || solicitudAuto?.estado === 'PROCESANDO';
  function guardarSolicitudAutoPersistida(estado: SolicitudSeleccionAuto) {
    guardarSolicitudAuto(estado);
    try { localStorage.setItem(claveEstadoAuto, JSON.stringify(estado)); } catch { /* El estado del servidor sigue siendo la fuente de verdad. */ }
  }
  useEffect(() => {
    if (!sedeId || errorAmbito || !solicitudAuto?.solicitudId || !procesoActivo) return;
    let activo = true;
    let temporizador: number | undefined;
    const ruta = banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/seleccion-automatica/' +
      encodeURIComponent(solicitudAuto.solicitudId) + '?' + new URLSearchParams({ sedeId });
    const consultar = async () => {
      try {
        const estado = await solicitar<SolicitudSeleccionAuto>(ruta);
        if (!activo) return;
        guardarSolicitudAutoPersistida(estado);
        guardarErrorAuto('');
        if (estado.estado === 'COMPLETADA') {
          claveIdempotencia.current = '';
          guardarRespuestas({});
          guardarSelecciones({});
          refrescarCandidatas(n => n + 1);
          refrescarDiagnostico(n => n + 1);
          refrescarRevision(n => n + 1);
        } else if (estado.estado === 'ERROR') {
          claveIdempotencia.current = '';
        } else {
          temporizador = window.setTimeout(() => void consultar(), 1500);
        }
      } catch (error) {
        if (!activo) return;
        guardarErrorAuto(textoFallo(error));
        temporizador = window.setTimeout(() => void consultar(), 3000);
      }
    };
    temporizador = window.setTimeout(() => void consultar(), actualizarEstadoAuto ? 0 : 900);
    return () => { activo = false; if (temporizador !== undefined) window.clearTimeout(temporizador); };
  }, [solicitar, simulacro.id, sedeId, errorAmbito, solicitudAuto?.solicitudId, procesoActivo, actualizarEstadoAuto]);

  async function solicitarSeleccionAutomatica() {
    if (!sedeId || soloLectura || procesoActivo || solicitudEnviandose.current || hayCambiosSinGuardar) return;
    solicitudEnviandose.current = true;
    marcarSolicitandoAuto(true);
    guardarErrorAuto('');
    if (!claveIdempotencia.current) claveIdempotencia.current = nuevaClaveIdempotencia();
    try {
      if (!modoAuto) return;
      const respuesta = await solicitar<SolicitudSeleccionAuto>(banco + '/simulacros/' +
        encodeURIComponent(simulacro.id) + '/seleccion-automatica', {
        method: 'POST', headers: { 'Idempotency-Key': claveIdempotencia.current }, datos: { sedeId, modo: modoAuto },
      });
      guardarSolicitudAutoPersistida(respuesta);
      if (respuesta.estado === 'COMPLETADA') {
        claveIdempotencia.current = '';
        guardarRespuestas({}); guardarSelecciones({});
        refrescarCandidatas(n => n + 1); refrescarDiagnostico(n => n + 1); refrescarRevision(n => n + 1);
      } else if (respuesta.estado === 'ERROR') claveIdempotencia.current = '';
    } catch (error) {
      // Al no conocer si el servidor recibió la solicitud, el siguiente intento reutiliza la misma clave.
      guardarErrorAuto(textoFallo(error));
    } finally { solicitudEnviandose.current = false; marcarSolicitandoAuto(false); }
  }

  async function guardar(categoriaId: string) {
    if (!sedeId || soloLectura || guardando) return;
    marcarGuardando(categoriaId); avisar(''); marcarFalloOperacion(false);
    try {
      await solicitar(banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/cursos/' +
        encodeURIComponent(categoriaId) + '/seleccion', {
        method: 'PUT', datos: { preguntaIds: selecciones[categoriaId] ?? [] },
      });
      const ruta = banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/cursos/' +
        encodeURIComponent(categoriaId) + '/candidatas';
      const actualizada = await solicitar<RespuestaCandidatasRF50>(ruta);
      guardarRespuestas(actual => ({ ...actual, [categoriaId]: actualizada }));
      guardarSelecciones(actual => ({ ...actual, [categoriaId]: actualizada.seleccion.map(item => item.preguntaId) }));
      refrescarDiagnostico(n => n + 1);
      avisar(`Selección de ${CATEGORIAS_RF50.find(item => item.id === categoriaId)?.nombre} guardada y validada por el servidor.`);
    } catch (error) {
      avisar(textoFallo(error)); marcarFalloOperacion(true);
    } finally { marcarGuardando(undefined); }
  }

  async function leerArchivoJson(evento: React.ChangeEvent<HTMLInputElement>) {
    const archivo = evento.currentTarget.files?.[0];
    cambiarErrorJson(''); cambiarResultadoJson(''); cambiarConfirmoRevisionJson(false);
    cambiarArchivoJson(''); cambiarPreguntasJson([]);
    if (!archivo) return;
    if (!archivo.name.toLocaleLowerCase('es').endsWith('.json') || archivo.size <= 0 || archivo.size > 2 * 1024 * 1024) {
      cambiarErrorJson('Selecciona un archivo .json de hasta 2 MiB.');
      evento.currentTarget.value = '';
      return;
    }
    try {
      const lote = validarArchivoPreguntasTexto(JSON.parse(await archivo.text()));
      cambiarArchivoJson(archivo.name); cambiarPreguntasJson(lote);
    } catch (error) {
      cambiarErrorJson(error instanceof Error ? error.message : 'No se pudo leer el archivo JSON.');
      evento.currentTarget.value = '';
    }
  }

  async function importarPreguntasJson() {
    if (soloLectura || publicado || procesoActivo || !diagnostico || diagnostico.seleccionadas !== 0 ||
        preguntasJson.length !== 100 || !confirmoRevisionJson || importandoJson || !sedeId) return;
    marcarImportandoJson(true); cambiarErrorJson(''); cambiarResultadoJson('');
    try {
      const resultado = await solicitar<{ total: number; duracionMinutos: number; duplicada: boolean }>(
        banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/preguntas-texto', {
          method: 'POST', datos: { preguntas: preguntasJson }, mensajeValidacionSeguro: true, mensajeConflictoSeguro: true,
        });
      cambiarResultadoJson(`${resultado.total} preguntas importadas. Duración configurada: ${resultado.duracionMinutos} minutos. El simulacro continúa en BORRADOR y sin publicar.`);
      refrescarDiagnostico(n => n + 1); refrescarRevision(n => n + 1); alActualizar();
    } catch (error) { cambiarErrorJson(textoFallo(error)); }
    finally { marcarImportandoJson(false); }
  }

  function cambiarSeleccion(categoriaId: string, preguntaId: string, marcada: boolean) {
    guardarSelecciones(actual => {
      const ids = actual[categoriaId] ?? [];
      return { ...actual, [categoriaId]: marcada ? [...ids, preguntaId] : ids.filter(id => id !== preguntaId) };
    });
  }

  const diagnostico = consulta?.datos;
  const errorEnCheckpoint = Boolean(solicitudAuto?.cursos?.some(curso => curso.estado === 'ERROR') ||
    solicitudAuto?.actualidad?.estado === 'ERROR');
  const errorSolicitud = solicitudAuto?.estado === 'ERROR';
  const procesamientoIncompleto = solicitudAuto?.estado === 'COMPLETADA' && Boolean(
    diagnostico && (diagnostico.faltantes > 0 || diagnostico.excedentes > 0 || diagnostico.duplicadas.length > 0));
  const categoriasDiagnostico = new Map((diagnostico?.categorias ?? []).map(item => [item.categoriaId, item]));
  const preguntasRevision = revisionLectura?.datos?.preguntas ?? [];
  const publicado = publicadaLocalmente || Boolean(revisionLectura?.datos?.publicado);
  const ventanaVigente = ventanaProgramada ?? (simulacro.inicioProgramado && simulacro.finProgramado
    ? { inicio: simulacro.inicioProgramado, fin: simulacro.finProgramado } : undefined);
  const hayCambiosSinGuardar = CATEGORIAS_RF50.filter(item => item.id !== 'actualidad').some(item => {
    const persistida = respuestas[item.id]?.seleccion.map(p => p.preguntaId) ?? [];
    const local = selecciones[item.id] ?? [];
    return persistida.length !== local.length || persistida.some((id, indice) => id !== local[indice]);
  });

  function actualizarLecturas() {
    refrescarDiagnostico(n => n + 1);
    refrescarCandidatas(n => n + 1);
    refrescarRevision(n => n + 1);
  }

  async function corregirVersion(datos: Contenido) {
    if (!preguntaEditando || soloLectura || publicado || !sedeId) return;
    const esActualidad = preguntaEditando.categoriaId === 'actualidad';
    const ruta = banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/borrador/' +
      (esActualidad ? 'actualidad/' : 'preguntas/') + encodeURIComponent(preguntaEditando.preguntaId);
    const contenidoConVisuales = { ...datos, visuales: preguntaEditando.contenido.visuales };
    const cuerpo = esActualidad
      ? { ...contenidoConVisuales, fuenteUrl: preguntaEditando.fuenteUrl, publicadaEn: preguntaEditando.publicadaEn,
        sustento: preguntaEditando.sustento }
      : { contenido: contenidoConVisuales };
    await solicitar(ruta, { method: 'PUT', datos: cuerpo });
    editarPregunta(undefined);
    guardarErrorRevision('');
    guardarMensajeRevision('Se creó una nueva versión pendiente de aprobación; la versión anterior y su historial se conservan.');
    actualizarLecturas();
  }

  async function aprobar(item: PreguntaRevisionUI) {
    if (soloLectura || publicado || operacionRevision || item.estado !== 'PENDIENTE_VALIDACION') return;
    ocuparRevision(true); guardarErrorRevision(''); guardarMensajeRevision('');
    try {
      const base = banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/borrador/';
      const ruta = item.categoriaId === 'actualidad'
        ? base + 'actualidad/' + encodeURIComponent(item.preguntaId) + '/aprobar'
        : base + 'preguntas/' + encodeURIComponent(item.preguntaId) + '/versiones/' + item.numeroVersion + '/aprobar';
      await solicitar(ruta, { method: 'POST' });
      guardarMensajeRevision(`La versión ${item.numeroVersion} de la posición ${posicionRF50(item)} fue aprobada.`);
      actualizarLecturas();
    } catch (error) { guardarErrorRevision(textoFallo(error)); }
    finally { ocuparRevision(false); }
  }

  async function reemplazar(item: PreguntaRevisionUI) {
    const reemplazoId = reemplazos[item.preguntaId];
    if (soloLectura || publicado || operacionRevision || !reemplazoId) return;
    ocuparRevision(true); guardarErrorRevision(''); guardarMensajeRevision('');
    try {
      const base = banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/borrador/';
      const ruta = item.categoriaId === 'actualidad'
        ? base + 'actualidad/' + encodeURIComponent(item.preguntaId) + '/reemplazo'
        : base + 'preguntas/' + encodeURIComponent(item.preguntaId) + '/reemplazo';
      await solicitar(ruta, { method: 'PUT', datos: { reemplazoId } });
      seleccionarReemplazo(actual => ({ ...actual, [item.preguntaId]: '' }));
      guardarMensajeRevision(`La pregunta de la posición ${posicionRF50(item)} fue reemplazada en el servidor; se conserva el puesto y el historial.`);
      actualizarLecturas();
    } catch (error) { guardarErrorRevision(textoFallo(error)); }
    finally { ocuparRevision(false); }
  }

  async function programarVentana(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (soloLectura || publicado || !sedeId || !diagnostico?.publicable || operacionRevision) return;
    const inicio = new Date(inicioLocal);
    const fin = new Date(finLocal);
    if (!Number.isFinite(inicio.getTime()) || !Number.isFinite(fin.getTime()) || inicio <= new Date() || fin <= inicio) {
      guardarErrorRevision('Indica una ventana futura válida: el inicio debe preceder al fin.');
      return;
    }
    ocuparRevision(true); guardarErrorRevision(''); guardarMensajeRevision('');
    try {
      const programacion = { inicio: inicio.toISOString(), fin: fin.toISOString(), sedeId };
      await solicitar(banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/programacion', {
        method: 'PUT', datos: programacion,
      });
      guardarVentanaProgramada({ inicio: programacion.inicio, fin: programacion.fin });
      guardarMensajeRevision('Ventana de rendición programada por el servidor.');
      alActualizar();
    } catch (error) { guardarErrorRevision(textoFallo(error)); }
    finally { ocuparRevision(false); }
  }

  async function publicar() {
    if (soloLectura || publicado || !diagnostico?.publicable || !ventanaVigente || operacionRevision) return;
    ocuparRevision(true); guardarErrorRevision(''); guardarMensajeRevision('');
    try {
      await solicitar(banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/publicar', { method: 'POST' });
      marcarPublicadaLocalmente(true);
      solicitarConfirmacionPublicacion(false);
      guardarMensajeRevision('Simulacro publicado. Las preguntas y su orden quedan congelados.');
      actualizarLecturas();
      alActualizar();
    } catch (error) { guardarErrorRevision(textoFallo(error)); }
    finally { ocuparRevision(false); }
  }

  return <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-label="Selección manual de preguntas RF50">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-xl font-bold">{soloLectura || publicado ? 'Consulta del simulacro' : 'Seleccionar preguntas RF50'}</h2>
        <p className="text-sm text-slate-700">{simulacro.nombre} · Sede {sedeId ?? 'no disponible'}</p></div>
      <Boton type="button" className="boton-secundario" onClick={cerrar}>Cerrar</Boton>
    </div>
    {errorAmbito && <Estado tipo="error">{errorAmbito}</Estado>}
    {!errorAmbito && <>
      {publicado && <Estado>Publicado y congelado: las preguntas, claves y su orden permanecen en consulta.</Estado>}
      <Resultado lectura={consulta} nombre="diagnóstico del borrador" vacio={false}>
        {diagnostico && <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4" aria-live="polite">
          <p className="font-semibold">Preguntas seleccionadas: {diagnostico.seleccionadas} / {diagnostico.requeridas}</p>
          <p>Faltantes: {diagnostico.faltantes}</p><p>Excedentes: {diagnostico.excedentes}</p>
          <p>Avance: {diagnostico.avancePorcentaje}%</p>
          <p className="sm:col-span-2 lg:col-span-4">Estado: {publicado ? 'Publicado y congelado' : diagnostico.publicable ? 'Diagnóstico completo' : 'Borrador incompleto o con observaciones; la publicación sigue bloqueada.'}</p>
        </div>}
      </Resultado>
      {mensaje && <Estado tipo={falloOperacion ? 'error' : 'info'}>{mensaje}</Estado>}
      {importacionExamenHabilitada()&&<div role="group" aria-label="Modalidad de preguntas" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <Boton type="button" className={modalidadPreguntas==='banco'?'':'boton-secundario'} aria-pressed={modalidadPreguntas==='banco'} onClick={()=>cambiarModalidadPreguntas('banco')}>Seleccionar desde el banco de preguntas</Boton>
        <Boton type="button" className={modalidadPreguntas==='pdf'?'':'boton-secundario'} aria-pressed={modalidadPreguntas==='pdf'} onClick={()=>cambiarModalidadPreguntas('pdf')}>Importar examen PDF</Boton>
      </div>}
      {modalidadPreguntas==='pdf'&&importacionExamenHabilitada()&&<ImportacionExamen simulacroId={simulacro.id} soloLectura={soloLectura}
        publicado={publicado} borradorVacio={Boolean(diagnostico && diagnostico.seleccionadas===0)} />}
      {modalidadPreguntas==='banco'&&<>
      {cargando && <Estado tipo="carga">Consultando las preguntas de esta página…</Estado>}
      {hayCambiosSinGuardar && !soloLectura && <Estado>Hay cambios locales sin guardar. El diagnóstico muestra la última selección persistida.</Estado>}
      {!soloLectura && <div className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:flex sm:flex-wrap sm:items-end">
        <label className="grid gap-1 text-sm font-semibold">Modo de selección automática
          <select className="campo min-w-64" value={modoAuto} onChange={evento=>cambiarModoAuto(evento.currentTarget.value as typeof modoAuto)} disabled={procesoActivo||publicado}>
            <option value="">Selecciona un modo</option>
            <option value="IA">IA simulada (sin Gemini ni envío externo)</option>
            <option value="DETERMINISTA">Determinista (reglas del servidor)</option>
          </select>
        </label>
        <Boton type="button" disabled={!diagnostico || !modoAuto || publicado || procesoActivo || solicitandoAuto || hayCambiosSinGuardar ||
          !diagnostico.categorias.some(item => item.faltante > 0)}
          onClick={() => void solicitarSeleccionAutomatica()}>
          {solicitandoAuto ? 'Solicitando…' : solicitudAuto?.estado === 'ERROR' || errorAuto ? 'Reintentar selección automática' : 'Completar déficits'}
        </Boton>
        {modoAuto==='IA'&&<p className="text-sm text-slate-600 sm:basis-full">IA simulada: utiliza el proveedor de pruebas configurado; Gemini real permanece deshabilitado y no se transmite contenido.</p>}
        {modoAuto==='DETERMINISTA'&&<p className="text-sm text-slate-600 sm:basis-full">Selección determinista mediante reglas del servidor; no se presenta como IA.</p>}
        {hayCambiosSinGuardar && <p className="text-sm text-slate-600">Guarda primero tus cambios manuales para evitar conflictos con el procesamiento automático.</p>}
      </div>}
      {!soloLectura && !publicado && <section className="grid gap-3 rounded-lg border border-slate-200 p-3" aria-label="Importación agrupada de preguntas JSON">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="font-semibold">Carga agrupada de preguntas</h3>
            <p className="text-sm text-slate-600">Importa un archivo revisable de 100 preguntas de texto conforme a RF50. No usa IA.</p></div>
          <Boton type="button" className="boton-secundario" aria-expanded={mostrarCargaJson}
            onClick={() => { cambiarMostrarCargaJson(value => !value); cambiarErrorJson(''); }}>
            {mostrarCargaJson ? 'Cerrar importación JSON' : 'Importar preguntas JSON'}
          </Boton>
        </div>
        {mostrarCargaJson && <div className="grid gap-3 border-t border-slate-200 pt-3">
          <input ref={entradaJson} id="archivo-preguntas-json" type="file" accept=".json,application/json" className="sr-only"
            aria-label="Archivo JSON de preguntas" onChange={evento => void leerArchivoJson(evento)} />
          <div className="flex flex-wrap items-center gap-2">
            <Boton type="button" className="boton-secundario" disabled={importandoJson || publicado}
              onClick={() => entradaJson.current?.click()} icono="importar">Seleccionar archivo JSON</Boton>
            {archivoJson && <span className="break-all text-sm text-slate-700">{archivoJson} · {preguntasJson.length} preguntas</span>}
          </div>
          {diagnostico && diagnostico.seleccionadas !== 0 && <Estado tipo="info">La carga agrupada requiere un borrador vacío; este simulacro ya tiene {diagnostico.seleccionadas} preguntas seleccionadas.</Estado>}
          {errorJson && <Estado tipo="error">{errorJson}</Estado>}
          {resultadoJson && <Estado>{resultadoJson}</Estado>}
          {preguntasJson.length === 100 && <>
            <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2" aria-label="Resumen para revisar">
              <p>Preguntas detectadas: 100</p><p>Distribución RF50: 95 académicas + 5 de Actualidad</p>
              <p>Claves: {(['A', 'B', 'C', 'D', 'E'] as const).map(letra => `${letra} ${preguntasJson.filter(item => item.contenido.correcta === letra).length}`).join(' · ')}</p>
              <p>Duración de carga: 1440 minutos · estado: BORRADOR</p>
            </div>
            <div className="grid gap-2" aria-label="Preguntas del archivo para revisar">
              {CATEGORIAS_RF50.map(categoria => <details key={categoria.id} className="rounded-lg border border-slate-200 bg-white p-3">
                <summary className="min-h-11 cursor-pointer rounded-md bg-slate-50 px-3 py-2 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 focus-visible:outline-offset-2">
                  {categoria.nombre} · {categoria.hasta - categoria.desde + 1} preguntas · posiciones {categoria.desde}–{categoria.hasta}
                </summary>
                <ol className="mt-3 grid gap-3 border-t border-slate-200 pt-3">
                  {preguntasJson.slice(categoria.desde - 1, categoria.hasta).map(pregunta => <li key={pregunta.orden} className="grid gap-2 rounded-md border border-slate-100 p-3">
                    <p className="font-medium">{pregunta.orden}. {pregunta.contenido.enunciado}</p>
                    <ul className="grid gap-1 pl-2 text-sm sm:grid-cols-2">{(['A', 'B', 'C', 'D', 'E'] as const).map(letra =>
                      <li key={letra} className={pregunta.contenido.correcta === letra ? 'font-semibold text-emerald-800' : 'text-slate-700'}>
                        {letra}. {pregunta.contenido.alternativas[letra]}{pregunta.contenido.correcta === letra ? ' · clave' : ''}
                      </li>)}</ul>
                    {pregunta.actualidad && <p className="break-all text-xs text-slate-600">Fuente: {pregunta.actualidad.fuenteUrl} · publicada {pregunta.actualidad.publicadaEn.slice(0, 10)}</p>}
                  </li>)}
                </ol>
              </details>)}
            </div>
            <label className="flex items-start gap-2 text-sm font-medium">
              <input type="checkbox" checked={confirmoRevisionJson} disabled={importandoJson} onChange={evento => cambiarConfirmoRevisionJson(evento.currentTarget.checked)} />
              Revisé las 100 preguntas, sus cinco alternativas, las claves y la distribución RF50.
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Boton type="button" disabled={!confirmoRevisionJson || importandoJson || procesoActivo || !diagnostico || diagnostico.seleccionadas !== 0}
                onClick={() => void importarPreguntasJson()}>
                {importandoJson ? 'Importando 100 preguntas…' : 'Importar 100 preguntas al borrador'}
              </Boton>
              <Boton type="button" className="boton-secundario" disabled={importandoJson} onClick={() => {
                cambiarArchivoJson(''); cambiarPreguntasJson([]); cambiarErrorJson(''); cambiarResultadoJson(''); cambiarConfirmoRevisionJson(false);
                if (entradaJson.current) entradaJson.current.value = '';
              }}>Quitar archivo</Boton>
            </div>
          </>}
        </div>}
      </section>}
      {solicitudAuto && <div className="grid gap-2">
        <Estado tipo={errorEnCheckpoint || errorSolicitud ? 'error' : procesoActivo ? 'carga' : 'info'}>
          {solicitudAuto.estado === 'PENDIENTE' ? 'Selección automática pendiente.'
            : solicitudAuto.estado === 'PROCESANDO' ? 'Selección automática en curso.'
              : solicitudAuto.estado === 'COMPLETADA' ? diagnostico
                ? `Selección automática finalizada${errorEnCheckpoint ? ' con errores' : ''}: ${diagnostico.seleccionadas} / ${diagnostico.requeridas} preguntas seleccionadas.`
                : `Selección automática finalizada${errorEnCheckpoint ? ' con errores' : ''}; esperando el diagnóstico actualizado del servidor.`
                : 'La selección automática reportó un error.'}
        </Estado>
        {(procesamientoIncompleto || (errorEnCheckpoint && !errorSolicitud)) && <Estado tipo="error">
          {errorEnCheckpoint && procesamientoIncompleto
            ? `Hay errores de procesamiento y ${diagnostico?.faltantes ?? 0} preguntas faltantes; revisa los detalles antes de continuar.`
            : errorEnCheckpoint ? 'Una o más categorías reportaron errores; revisa los detalles antes de continuar.'
              : `El procesamiento terminó con ${diagnostico?.faltantes ?? 0} preguntas faltantes o una distribución inválida.`}
        </Estado>}
        <details aria-label="Detalles del procesamiento" className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <summary className="min-h-11 cursor-pointer rounded-md px-2 py-2 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 focus-visible:outline-offset-2">
            Detalles del procesamiento
          </summary>
          <div className="mt-2 grid gap-2 border-t border-slate-200 pt-3">
            {solicitudAuto.modo && <p className="text-sm">Modo: {solicitudAuto.modo === 'IA' ? 'IA simulada' : 'Determinista'} · Proveedor: {solicitudAuto.proveedor === 'SIMULADO' ? 'simulado; Gemini real no invocado' : solicitudAuto.proveedor === 'REGLAS' ? 'reglas del servidor' : 'pendiente de respuesta del servidor'}</p>}
            {solicitudAuto.duplicada && <p className="text-sm">Se recuperó la solicitud existente mediante la clave de idempotencia.</p>}
            {solicitudAuto.motivoError && <Estado tipo="error">{solicitudAuto.motivoError}</Estado>}
            {(solicitudAuto.cursos?.length || solicitudAuto.actualidad) ? <div className="grid gap-1 rounded bg-white p-3" aria-label="Estado por categoría">
              {solicitudAuto.cursos?.map(curso => <p key={curso.cursoId} className="text-sm">{CATEGORIAS_RF50.find(item => item.id === curso.cursoId)?.nombre ?? curso.cursoId}: {curso.estado.replaceAll('_',' ')} · {curso.cantidadSeleccionada} seleccionadas · {curso.cantidadCandidatas} candidatas · {curso.intentos} intentos{curso.codigoError ? ` · ${curso.codigoError}` : ''}</p>)}
              {solicitudAuto.actualidad && <p className="text-sm">Actualidad (96–100): {solicitudAuto.actualidad.estado.replaceAll('_',' ')} · {solicitudAuto.actualidad.cantidadSeleccionada}/5 · {solicitudAuto.actualidad.cantidadCandidatas} candidatas · {solicitudAuto.actualidad.intentos} intentos{solicitudAuto.actualidad.codigoError ? ` · ${solicitudAuto.actualidad.codigoError}` : ''}</p>}
            </div> : null}
            {errorAuto && <Estado tipo="error">No se pudo consultar el estado; se volverá a intentar: {errorAuto}</Estado>}
          </div>
        </details>
        {procesoActivo && <Boton type="button" className="boton-secundario w-fit" onClick={() => cambiarActualizacionAuto(n => n + 1)}>
          Consultar estado ahora
        </Boton>}
      </div>}
      {errorAuto && !solicitudAuto && <Estado tipo="error">No se pudo confirmar la solicitud. Puedes reintentar con la misma clave de idempotencia: {errorAuto}</Estado>}
      {categorias.some(item => !categoriasDiagnostico.has(item.id)) && diagnostico &&
        <Estado tipo="error">El servidor no devolvió el diagnóstico de todas las categorías de esta página. No se estiman cuotas en el cliente.</Estado>}
      <div className="grid gap-3">
        {categorias.map(categoria => {
          const conteo = categoriasDiagnostico.get(categoria.id);
          const respuesta = respuestas[categoria.id];
          const ids = selecciones[categoria.id] ?? [];
          const persistidos = new Set(respuesta?.seleccion.map(item => item.preguntaId) ?? []);
          const invalidos = ids.filter(id => !respuesta?.preguntas.some(p => p.preguntaId === id && p.habilitada && p.estado === 'VALIDADA' && p.sedeId === sedeId && p.cursoId === categoria.id));
          return <details key={categoria.id} aria-label={`Selección de ${categoria.nombre}`} className="rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
            <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 focus-visible:outline-offset-2">
              <span className="min-w-0"><span className="font-bold">{categoria.nombre}</span><span className="ml-2 text-xs text-slate-600">Posiciones {categoria.desde}–{categoria.hasta}</span></span>
              {conteo ? <span className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-700 sm:flex sm:flex-wrap sm:gap-3 sm:text-sm">
                <span>Requeridas: {conteo.requerida}</span><span>Seleccionadas: {conteo.seleccionada}</span>
                <span>Faltantes: {conteo.faltante}</span><span>Excedentes: {conteo.excedente}</span>
              </span> : <span className="text-xs text-slate-600">Consultando diagnóstico…</span>}
            </summary>
            <div className="mt-3 grid gap-3 border-t border-slate-200 pt-3">
            {!conteo && diagnostico && <Estado tipo="error">El diagnóstico del servidor no incluye esta categoría.</Estado>}
            {categoria.id === 'actualidad' ? <ActualidadRF50 simulacroId={simulacro.id} sedeId={sedeId!} soloLectura={soloLectura || publicado} importarDemo={habilitarDemo&&!publicado}
              conteo={conteo} bloquearEdicion={procesoActivo || publicado} alGuardar={() => refrescarDiagnostico(n => n + 1)} /> : <>
              {errores[categoria.id] && <Estado tipo="error">No se pudieron cargar las preguntas de {categoria.nombre}: {errores[categoria.id]}</Estado>}
              {!respuesta && !errores[categoria.id] && <Estado tipo="carga">Consultando preguntas candidatas…</Estado>}
              {respuesta && <>
                {respuesta.preguntas.length === 0 && <Estado>No hay preguntas candidatas para esta categoría.</Estado>}
                {invalidos.length > 0 && <Estado tipo="error">Hay preguntas seleccionadas que ya no son válidas o no pertenecen a esta sede/categoría. Desmárcalas y guarda para corregir la selección.</Estado>}
                <ul className="mt-3 grid max-h-[32rem] gap-3 overflow-y-auto">
                  {respuesta.preguntas.map((pregunta, indice) => {
                    const elegible = pregunta.habilitada && pregunta.estado === 'VALIDADA' && pregunta.sedeId === sedeId && pregunta.cursoId === categoria.id;
                    const marcada = ids.includes(pregunta.preguntaId);
                    return <li key={`${pregunta.preguntaId}-${pregunta.numeroVersion}`} className="rounded-md bg-slate-50 p-3">
                      <label className="flex items-start gap-2">
                        <input type="checkbox" className="mt-1" checked={marcada} disabled={soloLectura || publicado || procesoActivo || (!elegible && !(marcada && persistidos.has(pregunta.preguntaId)))}
                          onChange={evento => cambiarSeleccion(categoria.id, pregunta.preguntaId, evento.currentTarget.checked)}
                          aria-label={`Seleccionar candidata ${indice + 1} de ${categoria.nombre}`} />
                        <span className="min-w-0 flex-1"><strong>Candidata {indice + 1}</strong>{' '}{pregunta.enunciado}</span>
                      </label>
                      {pregunta.visuales?.enunciado && <ElementosVisuales elementos={pregunta.visuales.enunciado} />}
                      <ol className="ml-8 mt-2 grid gap-1 text-sm">{(['A','B','C','D','E'] as const).map(letra => <li key={letra}><strong>{letra}.</strong> {pregunta.alternativas[letra] ?? 'Alternativa no disponible'}
                        <VisualesAlternativas visuales={pregunta.visuales} letra={letra} /></li>)}</ol>
                      {!elegible && <p className="ml-8 mt-2 text-xs text-amber-800">No elegible: requiere estado VALIDADA, habilitación y coincidencia de sede y categoría.</p>}
                    </li>;
                  })}
                  {ids.filter(id => !respuesta.preguntas.some(p => p.preguntaId === id)).map(id => <li key={id} className="rounded bg-amber-50 p-3 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" checked onChange={() => cambiarSeleccion(categoria.id, id, false)}
                      disabled={soloLectura || publicado || procesoActivo} aria-label={`Retirar pregunta no disponible ${id}`} />
                      Pregunta seleccionada no disponible en la lista vigente (<span className="break-all">{id}</span>). Desmárcala para retirarla.
                    </label>
                  </li>)}
                </ul>
                {!soloLectura && !publicado && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">Cambios locales: {ids.filter(id => !persistidos.has(id)).length + [...persistidos].filter(id => !ids.includes(id)).length}</p>
                  <Boton type="button" disabled={Boolean(guardando) || procesoActivo || ids.some(id => !respuesta.preguntas.some(p => p.preguntaId === id) && !persistidos.has(id))}
                    onClick={() => void guardar(categoria.id)}>
                    {guardando === categoria.id ? 'Guardando…' : `Guardar selección de ${categoria.nombre}`}
                  </Boton>
                </div>}
              </>}
            </>}
            </div>
          </details>;
        })}
      </div>
      </>}
      <section className="grid gap-3 border-t border-slate-200 pt-4" aria-label="Revisión administrativa de preguntas">
        <div><h3 className="text-lg font-bold">Revisión administrativa</h3>
          <p className="text-sm text-slate-600">Preguntas seleccionadas en las seis categorías de esta página. El servidor valida cada corrección, aprobación y reemplazo.</p></div>
        {revisionLectura?.error && <Estado tipo="error">No se pudo consultar la revisión del borrador: {revisionLectura.error}</Estado>}
        {!revisionLectura && !errorAmbito && <Estado tipo="carga">Consultando preguntas seleccionadas y su estado de revisión…</Estado>}
        {errorRevision && <Estado tipo="error">{errorRevision}</Estado>}
        {mensajeRevision && <Estado>{mensajeRevision}</Estado>}
        {revisionLectura?.datos && <div className="grid gap-2">{categorias.map(categoria => {
          const preguntasCategoria = preguntasRevision.filter(item => item.categoriaId === categoria.id);
          const conteo = categoriasDiagnostico.get(categoria.id);
          return <details key={categoria.id} aria-label={`Revisión de ${categoria.nombre}`} className="rounded-lg border border-slate-200 bg-white p-3">
            <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 focus-visible:outline-offset-2">
              <span className="font-semibold">{categoria.nombre}</span>
              <span className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-700 sm:flex sm:flex-wrap sm:gap-3 sm:text-sm">
                <span>Requeridas: {conteo?.requerida ?? categoria.hasta - categoria.desde + 1}</span>
                <span>Seleccionadas: {conteo?.seleccionada ?? preguntasCategoria.length}</span>
                <span>Faltantes: {conteo?.faltante ?? '—'}</span><span>Excedentes: {conteo?.excedente ?? '—'}</span>
              </span>
            </summary>
            <div className="mt-3 grid gap-3 border-t border-slate-200 pt-3">
              {preguntasCategoria.length === 0 ? <Estado>No hay preguntas seleccionadas para revisar en {categoria.nombre}.</Estado>
                : <ul className="grid gap-3">{preguntasCategoria.map(item => {
                const candidatas = item.categoriaId === 'actualidad'
                  ? candidatasActualidad?.datos?.preguntas.filter(p => p.id !== item.preguntaId && p.sedeId === sedeId) ?? []
                  : respuestas[item.categoriaId]?.preguntas.filter(p => p.preguntaId !== item.preguntaId && p.sedeId === sedeId &&
                    p.cursoId === item.categoriaId && p.habilitada && p.estado === 'VALIDADA') ?? [];
                return <li key={`${item.categoriaId}-${item.preguntaId}`}>
                  <article aria-label={`Posición ${posicionRF50(item)} · ${categoria.nombre}`} className="grid gap-3 rounded-lg border border-slate-200 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="min-w-0 flex-1 font-semibold">Posición {posicionRF50(item)} · {categoria.nombre} · {item.contenido.enunciado}</h4>
                        <span className="text-sm">V{item.numeroVersion} · <EtiquetaEstadoRevision estado={item.estado} /></span>
                      </div>
                      <p className="whitespace-pre-wrap">{item.contenido.enunciado}</p>
                      {item.contenido.visuales?.enunciado && <ElementosVisuales elementos={item.contenido.visuales.enunciado} />}
                      <ol className="grid gap-1 text-sm">{(['A','B','C','D','E'] as const).map(letra => <li key={letra}>
                        <strong>{letra}.</strong> {item.contenido.alternativas[letra] ?? 'Alternativa no disponible'}
                        <VisualesAlternativas visuales={item.contenido.visuales} letra={letra} />
                      </li>)}</ol>
                      <p className="text-sm font-semibold">Clave correcta: {item.contenido.correcta}</p>
                      {item.categoriaId === 'actualidad' && <div className="grid gap-1 text-sm">
                        {item.fuenteUrl && <p className="break-all">Fuente: <a className="text-blue-800 underline" href={item.fuenteUrl} target="_blank" rel="noreferrer">{item.fuenteUrl}</a></p>}
                        {item.publicadaEn && <p>Publicada: {formatearFecha(item.publicadaEn)}</p>}
                        {item.consultadaEn && <p>Consultada: {formatearFecha(item.consultadaEn)}</p>}
                        {item.sustento && <p className="whitespace-pre-wrap">Sustento: {item.sustento}</p>}
                      </div>}
                      {item.requiereRevisionFuente && <Estado tipo="info">La fuente requiere revisión antes de que la pregunta pueda publicarse.</Estado>}
                      {!soloLectura && !publicado && <div className="flex flex-wrap gap-2">
                        <Boton type="button" className="boton-secundario" disabled={operacionRevision}
                          onClick={() => editarPregunta(item)}>Corregir pregunta</Boton>
                        {item.estado === 'PENDIENTE_VALIDACION' && <Boton type="button" disabled={operacionRevision}
                          onClick={() => void aprobar(item)}>Aprobar versión V{item.numeroVersion}</Boton>}
                      </div>}
                      {!soloLectura && !publicado && <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                        <label className="grid gap-1 text-sm font-semibold">Reemplazar en esta posición
                          <select className="campo" value={reemplazos[item.preguntaId] ?? ''} disabled={operacionRevision || candidatas.length === 0}
                            onChange={evento => {
                              const reemplazoId = evento.currentTarget.value;
                              seleccionarReemplazo(actual => ({ ...actual, [item.preguntaId]: reemplazoId }));
                            }}>
                            <option value="">{candidatas.length ? 'Selecciona una pregunta validada de la misma categoría y sede' : 'No hay reemplazos disponibles en la lista vigente'}</option>
                            {candidatas.map(candidata => <option key={'id' in candidata ? candidata.id : candidata.preguntaId}
                              value={'id' in candidata ? candidata.id : candidata.preguntaId}>{candidata.enunciado.slice(0, 180)}</option>)}
                          </select>
                        </label>
                        <Boton type="button" className="boton-secundario self-end" disabled={operacionRevision || !reemplazos[item.preguntaId]}
                          onClick={() => void reemplazar(item)}>Reemplazar pregunta</Boton>
                      </div>}
                  </article>
                </li>;
              })}</ul>}
            </div>
          </details>;
        })}</div>}
      </section>
      <section className="grid gap-3 border-t border-slate-200 pt-4" aria-label="Programación y publicación">
        <div><h3 className="text-lg font-bold">Programación y publicación</h3>
          <p className="text-sm text-slate-600">La duración configurada se conserva ({simulacro.duracionMinutos} minutos). El servidor valida la ventana y la publicación.</p></div>
        {ventanaVigente && <Estado>Ventana: {formatearFecha(ventanaVigente.inicio)} – {formatearFecha(ventanaVigente.fin)}</Estado>}
        {!soloLectura && !publicado && <>
          {!diagnostico?.publicable && <Estado tipo="info">La programación se habilitará cuando el servidor confirme las 100 preguntas válidas, sus cuotas y el orden RF50.</Estado>}
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={evento => void programarVentana(evento)}>
            <Campo id="ventana-inicio-simulacro" etiqueta="Inicio de rendición" type="datetime-local" required value={inicioLocal}
              disabled={!diagnostico?.publicable || operacionRevision} onChange={evento => cambiarInicioLocal(evento.currentTarget.value)} />
            <Campo id="ventana-fin-simulacro" etiqueta="Fin de rendición" type="datetime-local" required value={finLocal}
              disabled={!diagnostico?.publicable || operacionRevision} onChange={evento => cambiarFinLocal(evento.currentTarget.value)} />
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Boton type="submit" disabled={!diagnostico?.publicable || operacionRevision}>
                {operacionRevision ? 'Guardando…' : ventanaVigente ? 'Actualizar ventana' : 'Programar ventana'}
              </Boton>
              <Boton type="button" className="boton-secundario" disabled={!diagnostico?.publicable || !ventanaVigente || operacionRevision}
                onClick={() => solicitarConfirmacionPublicacion(true)}>Publicar simulacro integral</Boton>
            </div>
          </form>
        </>}
        {soloLectura && <Estado>Administrador general: revisión, programación y publicación en modo de solo lectura.</Estado>}
      </section>
      <Paginador pagina={pagina} hayMas={pagina < 3} seleccionar={n => cambiarPagina(Math.min(3, Math.max(1, n)))} />
    </>}
    {preguntaEditando && <Ventana abierta titulo={`Corregir pregunta de la posición ${posicionRF50(preguntaEditando)}`} cerrar={() => editarPregunta(undefined)}>
      <div className="grid gap-3">
        <p className="text-sm text-slate-600">Al guardar se crea una nueva versión pendiente. Los elementos visuales y la procedencia se conservan; la aprobación es una acción separada.</p>
        {preguntaEditando.contenido.visuales?.enunciado && <ElementosVisuales elementos={preguntaEditando.contenido.visuales.enunciado} />}
        {preguntaEditando.categoriaId !== 'actualidad' && !planificacionLectura && <Estado tipo="carga">Consultando los temas del ciclo y semana del simulacro…</Estado>}
        {preguntaEditando.categoriaId !== 'actualidad' && planificacionLectura?.error && <Estado tipo="error">No se pudieron consultar los temas planificados: {planificacionLectura.error}</Estado>}
        {(preguntaEditando.categoriaId === 'actualidad' || Boolean(planificacionLectura?.datos)) && <EditorPregunta
          inicial={preguntaEditando.contenido}
          temas={(planificacionLectura?.datos ?? []).filter((tema): tema is TemaPlanificadoUI & { id: string; cursoId: string; tema: string } =>
            Boolean(tema.id && tema.cursoNombre && normalizarTexto(tema.cursoNombre) === normalizarTexto(
              CATEGORIAS_RF50.find(categoria => categoria.id === preguntaEditando.categoriaId)?.nombre ?? '') &&
              tema.tema && tema.vigente !== false))
            .map(tema => ({ id: tema.id, cursoId: tema.cursoId, nombre: tema.tema } satisfies Tema))}
          guardar={corregirVersion} cancelar={() => editarPregunta(undefined)} />}
      </div>
    </Ventana>}
    <Ventana abierta={confirmarPublicacion} titulo="Confirmar publicación del simulacro" cerrar={() => solicitarConfirmacionPublicacion(false)}>
      <div className="grid gap-4">
        <p>Se publicarán las 100 preguntas en el orden RF50. La versión, claves y posiciones quedarán congeladas después de confirmar.</p>
        {errorRevision && <Estado tipo="error">{errorRevision}</Estado>}
        <div className="flex flex-wrap justify-end gap-2">
          <Boton type="button" className="boton-secundario" disabled={operacionRevision} onClick={() => solicitarConfirmacionPublicacion(false)}>Cancelar</Boton>
          <Boton type="button" disabled={operacionRevision || !diagnostico?.publicable || !ventanaVigente}
            onClick={() => void publicar()}>{operacionRevision ? 'Publicando…' : 'Confirmar publicación'}</Boton>
        </div>
      </div>
    </Ventana>
  </section>;
}

function EtiquetaEstadoRevision({ estado }: { estado: string }) {
  return <span className="rounded bg-slate-100 px-2 py-1 text-xs">{estado.replaceAll('_', ' ')}</span>;
}

function fechaHoraLocal(valor: string | null) {
  if (!valor) return '';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return '';
  const local = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function posicionRF50(item: Pick<PreguntaRevisionUI, 'categoriaId' | 'orden'>) {
  const categoria = CATEGORIAS_RF50.find(valor => valor.id === item.categoriaId);
  return categoria ? categoria.desde + item.orden - 1 : item.orden;
}

function ActualidadRF50({ simulacroId, sedeId, soloLectura, importarDemo, conteo, bloquearEdicion, alGuardar }: {
  simulacroId: string; sedeId: string; soloLectura: boolean; importarDemo:boolean; conteo?: CategoriaDiagnostico;
  bloquearEdicion: boolean; alGuardar: () => void;
}) {
  const { solicitar } = usarSesion();
  const [revision, refrescar] = useState(0);
  const [seleccion, guardarSeleccion] = useState<string[]>([]);
  const [enunciado, cambiarEnunciado] = useState('');
  const [alternativas, cambiarAlternativas] = useState<Record<'A'|'B'|'C'|'D'|'E', string>>({ A: '', B: '', C: '', D: '', E: '' });
  const [correcta, cambiarCorrecta] = useState<'A'|'B'|'C'|'D'|'E'>('A');
  const [fuenteUrl, cambiarFuente] = useState('');
  const [publicadaEn, cambiarPublicada] = useState('');
  const [sustento, cambiarSustento] = useState('');
  const [manifiestoDemo,setManifiestoDemo]=useState<File>(),[importandoDemo,setImportandoDemo]=useState(false),[resultadoImportacionDemo,setResultadoImportacionDemo]=useState('');
  const [ambitoNuevo, cambiarAmbitoNuevo] = useState<'REGIONAL'|'NACIONAL'|'INTERNACIONAL'|''>('');
  const [guardando, ocupar] = useState(false);
  const [error, fallar] = useState('');
  const [mensaje, avisar] = useState('');
  const bloqueo = useRef(false);
  const ruta = banco + '/simulacros/' + encodeURIComponent(simulacroId) + '/actualidad/preguntas';
  const preguntas = usarLectura<{ categoriaId: string; preguntas: PreguntaActualidadUI[] }>(ruta, revision);
  const lecturaBorrador = usarLectura<{ preguntas: Array<{ categoriaId: string; preguntaId: string }> }>(
    banco + '/simulacros/' + encodeURIComponent(simulacroId) + '/borrador/revision?' + new URLSearchParams({ sedeId }), revision);
  const seleccionPersistida = (lecturaBorrador?.datos?.preguntas ?? [])
    .filter(pregunta => pregunta.categoriaId === 'actualidad').map(pregunta => pregunta.preguntaId);

  useEffect(() => { if (lecturaBorrador?.datos) guardarSeleccion(seleccionPersistida); }, [lecturaBorrador?.datos]);

  async function registrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (soloLectura || bloquearEdicion || bloqueo.current) return;
    bloqueo.current = true; ocupar(true); fallar(''); avisar('');
    try {
      await solicitar(importarDemo ? ruta+'/demostracion' : ruta, { method: 'POST', datos: {
        enunciado, alternativas, correcta, fuenteUrl,
        publicadaEn: new Date(`${publicadaEn}T00:00:00.000Z`).toISOString(), sustento, ambito: ambitoNuevo || null,
      } });
      cambiarEnunciado(''); cambiarAlternativas({ A: '', B: '', C: '', D: '', E: '' });
      cambiarCorrecta('A'); cambiarFuente(''); cambiarPublicada(''); cambiarSustento(''); cambiarAmbitoNuevo('');
      refrescar(n => n + 1);
      avisar('Pregunta de Actualidad registrada. La fecha de consulta fue asignada por el servidor.');
    } catch (fallo) { fallar(textoFallo(fallo)); }
    finally { bloqueo.current = false; ocupar(false); }
  }

  async function importarActualidadDemo(evento:FormEvent<HTMLFormElement>){
    evento.preventDefault();if(!importarDemo||soloLectura||bloquearEdicion||guardando||importandoDemo||!manifiestoDemo)return;
    fallar('');avisar('');setResultadoImportacionDemo('');
    try{
      const raiz=JSON.parse(await manifiestoDemo.text()) as {preguntas?:unknown};
      if(!Array.isArray(raiz.preguntas)||raiz.preguntas.length===0)throw new Error('El manifiesto no contiene preguntas.');
      const items=raiz.preguntas as Array<Record<string,unknown>>;
      const yaRegistradas=new Set(listaDisponible.map(p=>`${p.fuenteUrl}|${p.publicadaEn.slice(0,10)}|${normalizarTexto(p.enunciado)}`));
      const pendientes=items.filter(item=>!yaRegistradas.has(`${item.fuenteUrl}|${String(item.publicadaEn).slice(0,10)}|${normalizarTexto(String(item.enunciado??''))}`));
      for(const item of pendientes){
        const alternativas=item.alternativas as Record<string,unknown>|undefined;
        if(!String(item.enunciado??'').trim()||!['A','B','C','D','E'].every(letra=>typeof alternativas?.[letra]==='string'&&String(alternativas[letra]).trim())||!['A','B','C','D','E'].includes(String(item.correcta))||typeof item.fuenteUrl!=='string'||typeof item.sustento!=='string'||typeof item.publicadaEn!=='string')throw new Error(`La pregunta ${String(item.numero??'?')} no cumple el formato para revisión.`);
      }
      setImportandoDemo(true);let procesadas=0;
      for(const item of pendientes){
        await solicitar(ruta+'/demostracion',{method:'POST',datos:{enunciado:item.enunciado,alternativas:item.alternativas,correcta:item.correcta,fuenteUrl:item.fuenteUrl,publicadaEn:new Date(`${item.publicadaEn}T00:00:00.000Z`).toISOString(),sustento:item.sustento,ambito:item.ambito??null},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});
        procesadas++;setResultadoImportacionDemo(`Registradas ${procesadas} de ${pendientes.length} preguntas nuevas; actualiza la lista para verificar las fuentes y revisar las claves.`);
      }
      refrescar(n=>n+1);alGuardar();avisar(pendientes.length?`Manifiesto procesado: ${procesadas} preguntas registradas con procedencia DEMO.`:'El manifiesto ya estaba registrado; no se crearon duplicados.');
    }catch(fallo){fallar(textoFallo(fallo));}
    finally{setImportandoDemo(false);}
  }

  async function guardarActualidad() {
    if (soloLectura || bloquearEdicion || guardando) return;
    ocupar(true); fallar(''); avisar('');
    try {
      await solicitar(banco + '/simulacros/' + encodeURIComponent(simulacroId) + '/actualidad/seleccion', {
        method: 'PUT', datos: { preguntaIds: seleccion },
      });
      refrescar(n => n + 1); alGuardar();
      avisar('Selección de Actualidad guardada y validada por el servidor.');
    } catch (fallo) { fallar(textoFallo(fallo)); }
    finally { ocupar(false); }
  }

  async function clasificarActualidad(preguntaId: string, ambito: 'REGIONAL'|'NACIONAL'|'INTERNACIONAL'|null) {
    if(soloLectura||bloquearEdicion||guardando)return;
    ocupar(true);fallar('');avisar('');
    try{
      await solicitar(banco+'/actualidad/preguntas/'+encodeURIComponent(preguntaId)+'/ambito',{method:'PUT',datos:{ambito}});
      refrescar(n=>n+1);alGuardar();avisar(ambito?`Ámbito ${ambito.toLocaleLowerCase('es')} guardado.`:'Clasificación geográfica retirada. La pregunta continúa disponible según las reglas vigentes.');
    }catch(fallo){fallar(textoFallo(fallo));}
    finally{ocupar(false);}
  }

  const listaDisponible = preguntas?.datos?.preguntas ?? [];
  const idsDisponibles = new Set(listaDisponible.map(pregunta => pregunta.id));
  const desactualizadas = seleccion.filter(id => !idsDisponibles.has(id));
  const lecturaError = preguntas?.error || lecturaBorrador?.error;

  return <div className="mt-3 grid gap-4" aria-label="Preguntas de Actualidad">
    <p className="text-sm">Actualidad · posiciones 96–100{conteo && <> · Requeridas: {conteo.requerida} · Seleccionadas: {conteo.seleccionada} · Faltantes: {conteo.faltante} · Excedentes: {conteo.excedente}</>}</p>
    {lecturaError && <Estado tipo="error">No se pudo consultar Actualidad o la selección vigente: {lecturaError}</Estado>}
    {(!preguntas || !lecturaBorrador) && !lecturaError && <Estado tipo="carga">Consultando preguntas de Actualidad y selección persistida…</Estado>}
    {error && <Estado tipo="error">{error}</Estado>}
    {mensaje && <Estado>{mensaje}</Estado>}
    {preguntas?.datos && <>
      {listaDisponible.length === 0 && <Estado>No hay preguntas validadas de Actualidad disponibles para este borrador.</Estado>}
      <ul className="grid max-h-[28rem] gap-3 overflow-y-auto">
        {listaDisponible.map(pregunta => {
          const marcada = seleccion.includes(pregunta.id);
          return <li key={pregunta.id} className="rounded-md bg-slate-50 p-3">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={marcada}
                disabled={soloLectura || bloquearEdicion || guardando || !lecturaBorrador?.datos}
                onChange={evento => {
                  const marcada = evento.currentTarget.checked;
                  guardarSeleccion(actual => marcada ? [...actual, pregunta.id] : actual.filter(id => id !== pregunta.id));
                }}
                aria-label={`Seleccionar pregunta de Actualidad ${pregunta.id}`} />
              <span className="min-w-0 flex-1">{pregunta.enunciado}</span>
            </label>
            {pregunta.visuales?.enunciado && <ElementosVisuales elementos={pregunta.visuales.enunciado} />}
            <ol className="ml-8 mt-2 grid gap-1 text-sm">{(['A','B','C','D','E'] as const).map(letra => <li key={letra}><strong>{letra}.</strong> {pregunta.alternativas[letra]}
              <VisualesAlternativas visuales={pregunta.visuales} letra={letra} /></li>)}</ol>
            <p className="ml-8 mt-2 break-all text-xs">Fuente: <a className="text-blue-800 underline" href={pregunta.fuenteUrl} target="_blank" rel="noreferrer">{pregunta.fuenteUrl}</a></p>
            <p className="ml-8 text-xs">Publicada: {formatearFecha(pregunta.publicadaEn)} · Consultada por el servidor: {formatearFecha(pregunta.consultadaEn)}</p>
            <p className="ml-8 text-xs">Ámbito: {pregunta.ambito??'Sin clasificar'}</p>
            {!soloLectura&&<label className="ml-8 mt-2 grid max-w-sm gap-1 text-sm font-medium">Ámbito geográfico opcional
              <select className="campo" value={pregunta.ambito??''} disabled={guardando||bloquearEdicion} onChange={evento=>void clasificarActualidad(pregunta.id,(evento.currentTarget.value||null) as 'REGIONAL'|'NACIONAL'|'INTERNACIONAL'|null)}>
                <option value="">Sin clasificar</option><option value="REGIONAL">Regional</option><option value="NACIONAL">Nacional</option><option value="INTERNACIONAL">Internacional</option>
              </select>
            </label>}
            <p className="ml-8 mt-1 whitespace-pre-wrap text-sm">Sustento: {pregunta.sustento}</p>
          </li>;
        })}
        {desactualizadas.map(id => <li key={id} className="rounded bg-amber-50 p-3">
          <label className="flex items-center gap-2"><input type="checkbox" checked
            disabled={soloLectura || bloquearEdicion || guardando}
            onChange={() => guardarSeleccion(actual => actual.filter(item => item !== id))}
            aria-label={`Retirar selección de Actualidad no disponible ${id}`} />
            Pregunta seleccionada no disponible en el listado vigente ({id}); desmárcala para retirarla.
          </label>
        </li>)}
      </ul>
      {!soloLectura && <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">Selección local de Actualidad: {seleccion.length} / 5</p>
        <Boton type="button" disabled={guardando || bloquearEdicion || !lecturaBorrador?.datos || Boolean(lecturaError)} onClick={() => void guardarActualidad()}>
          {guardando ? 'Guardando…' : 'Guardar selección de Actualidad'}
        </Boton>
      </div>}
    </>}
    {!soloLectura && <form className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2" onSubmit={registrar}>
      <h4 className="font-semibold sm:col-span-2">Registrar pregunta de Actualidad</h4>
      <label className="grid gap-2 text-sm font-semibold sm:col-span-2" htmlFor="actualidad-enunciado">Enunciado
        <textarea id="actualidad-enunciado" className="campo min-h-24" required maxLength={4000} value={enunciado}
          onChange={evento => cambiarEnunciado(evento.currentTarget.value)} />
      </label>
      {(['A','B','C','D','E'] as const).map(letra => <Campo key={letra} id={`actualidad-alternativa-${letra}`} etiqueta={`Alternativa ${letra}`}
        required maxLength={2000} value={alternativas[letra]} onChange={evento => {
          const valor = evento.currentTarget.value;
          cambiarAlternativas(actual => ({ ...actual, [letra]: valor }));
        }} />)}
      <label className="grid gap-2 text-sm font-semibold" htmlFor="actualidad-correcta">Clave correcta
        <select id="actualidad-correcta" className="campo" required value={correcta} onChange={evento => cambiarCorrecta(evento.currentTarget.value as typeof correcta)}>
          {(['A','B','C','D','E'] as const).map(letra => <option key={letra} value={letra}>{letra}</option>)}
        </select>
      </label>
      <Campo id="actualidad-fuente" etiqueta="URL de la fuente" type="url" required maxLength={2048} value={fuenteUrl}
        onChange={evento => cambiarFuente(evento.currentTarget.value)} />
      <Campo id="actualidad-publicada" etiqueta="Fecha de publicación" type="date" required value={publicadaEn}
        onChange={evento => cambiarPublicada(evento.currentTarget.value)} />
      <label className="grid gap-2 text-sm font-semibold">Ámbito geográfico (opcional)
        <select className="campo" value={ambitoNuevo} onChange={evento=>cambiarAmbitoNuevo(evento.currentTarget.value as typeof ambitoNuevo)}>
          <option value="">Sin clasificar</option><option value="REGIONAL">Regional</option><option value="NACIONAL">Nacional</option><option value="INTERNACIONAL">Internacional</option>
        </select>
      </label>
      <label className="grid gap-2 text-sm font-semibold sm:col-span-2" htmlFor="actualidad-sustento">Sustento
        <textarea id="actualidad-sustento" className="campo min-h-24" required maxLength={4000} value={sustento}
          onChange={evento => cambiarSustento(evento.currentTarget.value)} />
      </label>
      <p className="text-sm text-slate-600 sm:col-span-2">La fecha de consulta se registra automáticamente en el servidor. No se consultan servicios externos.</p>
      <div className="flex justify-end sm:col-span-2"><Boton disabled={guardando || bloquearEdicion}>{guardando ? 'Guardando…' : 'Registrar pregunta'}</Boton></div>
    </form>}
    {importarDemo&&!soloLectura&&<form className="grid gap-3 rounded-lg border border-violet-200 bg-violet-50 p-3 sm:grid-cols-2" onSubmit={importarActualidadDemo}>
      <h4 className="font-semibold text-violet-950 sm:col-span-2">Importar manifiesto de Actualidad DEMO</h4>
      <p className="text-sm text-violet-900 sm:col-span-2">Registra las preguntas como demostración, sin llamadas externas. El sistema asigna la fecha de consulta; verifica fuentes y claves antes de usarlas.</p>
      <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Manifiesto JSON<input className="campo" type="file" accept="application/json,.json" onChange={e=>setManifiestoDemo(e.currentTarget.files?.[0])}/></label>
      {manifiestoDemo&&<p className="text-sm sm:col-span-2">Seleccionado: {manifiestoDemo.name}</p>}
      {resultadoImportacionDemo&&<p role="status" className="text-sm sm:col-span-2">{resultadoImportacionDemo}</p>}
      <div className="sm:col-span-2"><Boton type="submit" disabled={!manifiestoDemo||importandoDemo||guardando||bloquearEdicion}>{importandoDemo?'Registrando Actualidad…':'Registrar preguntas DEMO del manifiesto'}</Boton></div>
    </form>}
    {soloLectura && <Estado>Administrador general: consulta global de Actualidad en modo de solo lectura.</Estado>}
  </div>;
}

function formatearFecha(fecha: string) {
  const valor = new Date(fecha);
  return Number.isNaN(valor.getTime()) ? 'Fecha no disponible' : valor.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

function nuevaClaveIdempotencia() {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function leerEstadoSeleccionAuto(clave: string): SolicitudSeleccionAuto | undefined {
  try {
    const guardado = localStorage.getItem(clave);
    if (!guardado) return undefined;
    const estado = JSON.parse(guardado) as SolicitudSeleccionAuto;
    return typeof estado.solicitudId === 'string' && ['PENDIENTE','PROCESANDO','COMPLETADA','ERROR'].includes(estado.estado)
      ? estado : undefined;
  } catch { return undefined; }
}


function EditorBorradorIntegral({ sede, sedeError, simulacroInicial, cancelar, guardado }: {
  sede?: Sede; sedeError?: string; simulacroInicial?: Simulacro; cancelar: () => void; guardado: () => void;
}) {
  const { solicitar, sesion } = usarSesion();
  const ciclos = usarLectura<Ciclo[]>('/api/usuarios/ciclos');
  const [nombre, cambiarNombre] = useState(simulacroInicial?.nombre ?? '');
  const [duracion, cambiarDuracion] = useState(simulacroInicial ? String(simulacroInicial.duracionMinutos) : '');
  const [cicloId, cambiarCiclo] = useState(simulacroInicial?.cicloId ?? '');
  const [semana, cambiarSemana] = useState(simulacroInicial?.semana ? String(simulacroInicial.semana) : '');
  const [error, fallar] = useState('');
  const [exito, avisar] = useState('');
  const [ocupado, ocupar] = useState(false);
  const [borrador, guardarBorrador] = useState<Simulacro | undefined>(simulacroInicial);
  const enviando = useRef(false);
  const ciclosAbiertos = (ciclos?.datos ?? []).filter(ciclo => !ciclo.cerradoEn);

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;
    const duracionMinutos = Number(duracion);
    const numeroSemana = Number(semana);
    const sedeId = sesion?.perfil === 'sede' ? sesion.sedeId : null;
    if (!sedeId || !sede) { fallar('No se pudo verificar la sede asignada a esta sesión.'); return; }
    if (!cicloId || !ciclosAbiertos.some(ciclo => ciclo.id === cicloId)) {
      fallar('Selecciona un ciclo académico abierto.'); return;
    }
    if (!Number.isSafeInteger(numeroSemana) || numeroSemana < 1 || numeroSemana > 60) {
      fallar('La semana académica debe estar entre 1 y 60.'); return;
    }
    if (!Number.isSafeInteger(duracionMinutos) || duracionMinutos < 1 || duracionMinutos > 2147483647) {
      fallar('La duración debe ser un número entero positivo.'); return;
    }
    if (simulacroInicial?.preguntas?.length &&
        (simulacroInicial.cicloId !== cicloId || Number(simulacroInicial.semana ?? 0) !== numeroSemana)) {
      fallar('No se puede cambiar el ciclo o la semana mientras el borrador conserva preguntas seleccionadas.'); return;
    }

    enviando.current = true;
    ocupar(true); fallar(''); avisar('');
    let actual = borrador;
    try {
      if (actual) {
        actual = await solicitar<Simulacro>(banco + '/simulacros/' + encodeURIComponent(actual.id), {
          method: 'PUT', datos: { nombre, duracionMinutos, sedeId, preguntas: actual.preguntas ?? [] },
        });
      } else {
        actual = await solicitar<Simulacro>(banco + '/simulacros', {
          method: 'POST', datos: { nombre, duracionMinutos, preguntas: [] },
        });
        guardarBorrador(actual);
      }
      const ambitoCambio = actual.cicloId !== cicloId || Number(actual.semana ?? 0) !== numeroSemana;
      if (ambitoCambio || !actual.cicloId) {
        await solicitar(banco + '/simulacros/' + encodeURIComponent(actual.id) + '/ambito-academico', {
          method: 'PUT', datos: { sedeId, cicloId, semana: numeroSemana },
        });
      }
      avisar(simulacroInicial ? 'Configuración del borrador actualizada.' : 'Borrador integral y ámbito académico guardados.');
      guardado();
    } catch (fallo) {
      const detalle = textoFallo(fallo);
      fallar(actual
        ? `El borrador ${actual.id} ya existe, pero no se completó su configuración. Puedes reintentar sin crear otro. ${detalle}`
        : detalle);
    } finally {
      enviando.current = false; ocupar(false);
    }
  }

  return <section className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5" aria-label="Crear borrador integral">
    <div>
    <h2 className="text-xl font-bold">{simulacroInicial ? 'Editar borrador integral' : 'Configurar simulacro integral'}</h2>
      <p className="mt-1 text-sm text-slate-700">El borrador incluirá todas las categorías del examen; la selección de preguntas se realiza después.</p>
    </div>
    {error && <Estado tipo="error">{error}</Estado>}
    {exito && <Estado>{exito}</Estado>}
    {sedeError && <Estado tipo="error">{sedeError}</Estado>}
    {ciclos?.error && <Estado tipo="error">No se pudieron consultar los ciclos: {ciclos.error}</Estado>}
    {!sede && <Estado tipo="error">Esta operación solo está disponible para administradores de sede.</Estado>}
    {!sede && <Boton type="button" className="boton-secundario w-fit" onClick={cancelar}>Cerrar</Boton>}
    {sede && <>
      <p className="text-sm font-semibold text-slate-700">Sede asignada: {sede.nombre}</p>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={guardar}>
        <Campo id="nombre-simulacro-integral" etiqueta="Nombre del simulacro" name="nombre" required
          maxLength={160} value={nombre} onChange={e => cambiarNombre(e.currentTarget.value)} />
        <Campo id="duracion-simulacro-integral" etiqueta="Duración en minutos" name="duracion" type="number"
          min={1} max={2147483647} required value={duracion} onChange={e => cambiarDuracion(e.currentTarget.value)} />
        <Selector nombre="ciclo" etiqueta="Ciclo académico" requerido valor={cicloId} vacio="Selecciona un ciclo abierto"
          opciones={ciclosAbiertos.map(ciclo => ({ valor: ciclo.id, texto: ciclo.nombre }))} onChange={cambiarCiclo} />
        <Campo id="semana-simulacro-integral" etiqueta="Semana académica" name="semana" type="number"
          min={1} max={60} required value={semana} disabled={Boolean(simulacroInicial?.preguntas?.length)}
          onChange={e => cambiarSemana(e.currentTarget.value)} />
        {!ciclos && <Estado tipo="carga">Consultando ciclos académicos…</Estado>}
        {ciclos?.datos && ciclosAbiertos.length === 0 && <Estado>No hay ciclos académicos abiertos disponibles.</Estado>}
        <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
          <Boton type="button" className="boton-secundario" disabled={ocupado} onClick={cancelar}>Cancelar</Boton>
          <Boton disabled={ocupado || !sede || !ciclosAbiertos.length}>
            {ocupado ? 'Guardando…' : simulacroInicial ? 'Guardar cambios' : borrador ? 'Reintentar configuración' : 'Crear borrador integral'}
          </Boton>
        </div>
      </form>
    </>}
  </section>;
}

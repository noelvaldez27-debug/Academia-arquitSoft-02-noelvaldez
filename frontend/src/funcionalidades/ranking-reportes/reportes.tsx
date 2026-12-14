import { useEffect, useRef, useState } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Estado } from '../../compartido/controles';
import { Selector } from '../usuarios/gestion';
import { descargar } from '../../compartido/descargar';
import { Solucionario } from '../resultados/solucionario';
import { textoFallo, usarLectura, type Curso } from '../banco-preguntas/lecturas';
import { Consulta, ElegirSimulacro, FiltrosRanking, Publicacion, RankingAdministrativo, TablaPuestos, rutaRanking,
  type FilaRanking } from './ranking';

type TipoReporte = 'participacion' | 'resultados' | 'meritos';
const indicadores = [
  ['inscritos', 'Inscritos en el padrón'], ['participantes', 'Participantes'], ['noParticipantes', 'No participantes'],
  ['enCurso', 'Intentos activos'], ['finalizados', 'Intentos finalizados'], ['calificados', 'Intentos calificados'],
  ['porcentajeParticipacion', 'Porcentaje de participación'],
] as const;
type Participacion = Record<typeof indicadores[number][0], number | null>;
interface Reporte {
  estado: 'PROVISIONAL' | 'DEFINITIVO';
  esDemostracion?: boolean;
  resumen?: Participacion;
  filas?: (FilaRanking & { correctas: number; incorrectas: number; omitidas: number })[];
}

function ReporteAdministrador({ ruta, tipo }: { ruta: string; tipo: TipoReporte }) {
  const { solicitar } = usarSesion();
  const consulta = usarLectura<Reporte>(ruta);
  const [descargando, cambiarDescarga] = useState(false);
  const [error, fallar] = useState('');
  const descarga = useRef<AbortController | null>(null);
  useEffect(() => () => descarga.current?.abort(), []);

  async function exportar() {
    if (descarga.current) return;
    const control = new AbortController();
    descarga.current = control;
    cambiarDescarga(true);
    fallar('');
    try {
      const archivo = await solicitar<Blob>(ruta + (ruta.includes('?') ? '&' : '?') + 'formato=xlsx', {
        formato: 'archivo', signal: control.signal,
      });
      if (!control.signal.aborted) descargar(archivo, tipo + '.xlsx');
    } catch (causa) {
      if (!control.signal.aborted) fallar(textoFallo(causa));
    } finally {
      if (!control.signal.aborted) cambiarDescarga(false);
      descarga.current = null;
    }
  }
  const datos = consulta?.datos;
  return <Consulta carga={consulta}>{datos && <section className="panel-acceso grid gap-4" aria-label="Informe del simulacro">
    <Publicacion definitiva={datos.estado === 'DEFINITIVO'} />
    {datos.esDemostracion && <p role="status" className="text-sm font-semibold text-amber-900">REPORTE DE DEMOSTRACIÓN · No corresponde a una evaluación real</p>}
    {datos.resumen && <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {indicadores.map(([clave, titulo]) => {
        const valor = datos.resumen?.[clave];
        return <div key={clave} className="rounded-lg bg-slate-50 p-3">
          <dt className="text-sm font-semibold">{titulo}</dt>
          <dd>{valor == null ? 'No disponible' : clave === 'porcentajeParticipacion' ? valor + ' %' : valor}</dd>
        </div>;
      })}
    </dl>}
    {datos.filas && <TablaPuestos filas={datos.filas} titulo={tipo === 'meritos' ? 'Cuadro de mérito' : 'Resultados'} detalle />}
    {error && <Estado tipo="error">{error}</Estado>}
    <Boton icono="descargar" className="w-fit boton-secundario" disabled={descargando} onClick={() => void exportar()}>
      {descargando ? 'Descargando…' : 'Exportar Excel'}
    </Boton>
  </section>}</Consulta>;
}

interface ReporteDocente {
  definitiva: boolean;
  resumen: { calificados: number; correctas: number; incorrectas: number; omitidas: number };
}

export function DesempenoDocente() {
  const [id, elegir] = useState('');
  const [nombreSimulacro, elegirNombre] = useState('');
  const [sedeId, elegirSede] = useState('');
  const curso = usarLectura<Curso>('/api/banco-preguntas/mi-curso');
  const sedes = usarLectura<{ id: string; nombre: string }[]>('/api/usuarios/docentes/mis-sedes');
  const ruta = id && curso?.datos ? rutaRanking(id) + '/reportes/cursos/' + encodeURIComponent(curso.datos.id) +
    (sedeId ? '?sedeId=' + encodeURIComponent(sedeId) : '') : undefined;
  const informe = usarLectura<ReporteDocente>(ruta);
  const resumen = informe?.datos?.resumen;
  return <div className="mt-6 grid gap-5">
    <ElegirSimulacro catalogo="docente" id={id} elegir={(seleccion, titulo) => { elegir(seleccion); elegirNombre(titulo ?? ''); }} />
    {curso?.datos && <p className="text-sm">Curso principal: <strong>{curso.datos.nombre}</strong></p>}
    {sedes?.datos && <Selector nombre="sedeDocente" etiqueta="Sede" valor={sedeId} vacio="Todas tus sedes"
      opciones={sedes.datos.map(s => ({ valor: s.id, texto: s.nombre }))} onChange={elegirSede} />}
    {curso?.error && <Estado tipo="error">{curso.error}</Estado>}
    {sedes?.error && <Estado tipo="error">{sedes.error}</Estado>}
    {id && nombreSimulacro && <p className="text-sm">Simulacro: <strong>{nombreSimulacro}</strong></p>}
    {id && curso?.datos && <Consulta carga={informe}>{resumen && informe.datos && <section className="panel-acceso grid gap-3"
      aria-label="Agregados del curso">
      <Publicacion definitiva={informe.datos.definitiva} />
      <dl className="grid gap-3 sm:grid-cols-2">
        <div><dt>Calificados</dt><dd>{resumen.calificados}</dd></div>
        <div><dt>Correctas</dt><dd>{resumen.correctas}</dd></div>
        <div><dt>Incorrectas</dt><dd>{resumen.incorrectas}</dd></div>
        <div><dt>Omitidas</dt><dd>{resumen.omitidas}</dd></div>
      </dl>
    </section>}</Consulta>}
  </div>;
}

export function PanelRanking({ general, vistaInicial = 'ranking' }: { general: boolean; vistaInicial?: 'ranking' | TipoReporte }) {
  const [id, elegir] = useState('');
  const [nombreSimulacro, elegirNombre] = useState('');
  const [query, filtrar] = useState('');
  const [vista, abrir] = useState<'ranking' | TipoReporte>(vistaInicial);
  const base = rutaRanking(id) + (vista === 'ranking' ? '' : '/reportes/' + vista) + (query ? '?' + query : '');
  const vistas = [['ranking', 'Ranking'], ['participacion', 'Participación'], ['resultados', 'Resultados'], ['meritos', 'Cuadro de mérito']] as const;
  return <div className="mt-6 grid gap-5">
    <ElegirSimulacro catalogo="administrador" id={id} elegir={(seleccion, titulo) => { elegir(seleccion); elegirNombre(titulo ?? ''); }} />
    {id && <>
      <p className="text-sm">Simulacro: <strong>{nombreSimulacro}</strong></p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Vista de reportes">
        {vistas.map(([clave, titulo]) => <Boton key={clave} aria-pressed={vista === clave}
          className={vista === clave ? '' : 'boton-secundario'} onClick={() => { abrir(clave); filtrar(''); }}>{titulo}</Boton>)}
      </div>
      <FiltrosRanking key={vista} general={general} reporte={vista !== 'ranking'} aplicar={filtrar} />
      {vista === 'ranking' ? <RankingAdministrativo ruta={base} /> : <>
        <ReporteAdministrador key={base} ruta={base} tipo={vista} />
        {vista === 'resultados' && <Solucionario simulacroId={id} nombreSimulacro={nombreSimulacro || id} />}
      </>}
    </>}
  </div>;
}

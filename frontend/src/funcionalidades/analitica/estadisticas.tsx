import { useState, type FormEvent } from 'react';
import type { Perfil } from '../../app/navegacion';
import { Boton, Campo, Estado } from '../../compartido/controles';
import { Paginador } from '../banco-preguntas/banco';
import { usarLectura } from '../banco-preguntas/lecturas';
import { Consulta, formatoNota } from '../ranking-reportes/ranking';
import { Selector } from '../usuarios/gestion';
import { Distribucion, rutaAnalitica, type Conteos } from './historial';
import { banco, type Curso, type Pagina } from '../banco-preguntas/lecturas';

type Indicadores = Conteos & {
  cursoId: string; total: number; tasaAciertos: number; tasaErrores: number; tasaOmisiones: number;
};
interface Estadisticas {
  esDemostracion?: boolean;
  intentosSinSedeHistorica: number;
  porCurso: Indicadores[];
  porTema: (Indicadores & { temaId: string | null; nombresHistoricos: string[] })[];
  porPregunta: (Indicadores & { preguntaId: string; enunciado: string | null; versionesSimulacro: string[] })[];
}
const columnas = [['correctas', 'tasaAciertos', 'Correctas'], ['incorrectas', 'tasaErrores', 'Incorrectas'],
  ['omitidas', 'tasaOmisiones', 'Omitidas']] as const;
const grupos = [['porCurso', 'Por curso'], ['porTema', 'Por tema'], ['porPregunta', 'Por pregunta']] as const;
type Grupo = typeof grupos[number][0];
type Fila = Indicadores & { clave: string; nombre: string; detalle?: string };

function filasDe(datos: Estadisticas, grupo: Grupo, nombresCursos: ReadonlyMap<string, string>): Fila[] {
  if (grupo === 'porTema') return datos.porTema.map(fila => ({
    ...fila, clave: JSON.stringify([fila.cursoId, fila.temaId]),
    nombre: fila.temaId === null ? 'Sin clasificar' : fila.nombresHistoricos.join(' / ') || fila.temaId,
    detalle: 'Curso ' + (nombresCursos.get(fila.cursoId) ?? fila.cursoId),
  }));
  if (grupo === 'porPregunta') return datos.porPregunta.map(fila => ({
    ...fila, clave: JSON.stringify([fila.cursoId, fila.preguntaId, fila.versionesSimulacro]),
    nombre: fila.enunciado ?? 'Pregunta ' + fila.preguntaId,
    detalle: [nombresCursos.get(fila.cursoId) ?? fila.cursoId, fila.preguntaId, ...fila.versionesSimulacro].join(' · '),
  }));
  return datos.porCurso.map(fila => ({ ...fila, clave: fila.cursoId, nombre: nombresCursos.get(fila.cursoId) ?? fila.cursoId }));
}

function TablaEstadisticas({ filas, titulo }: { filas: Fila[]; titulo: string }) {
  const [pagina, cambiarPagina] = useState(1);
  if (!filas.length) return <Estado>No hay preguntas evaluadas para estos filtros.</Estado>;
  const limite = 20;
  return <div className="grid gap-3">
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={'Tabla desplazable ' + titulo.toLowerCase()}>
      <table className="tabla-admin">
        <caption className="mb-2 text-left font-semibold">{titulo}</caption>
        <thead><tr>
          <th scope="col" className="p-2">Elemento evaluado</th>
          {columnas.map(([, , nombre]) => <th key={nombre} scope="col" className="p-2">{nombre}</th>)}
          <th scope="col" className="p-2">Total</th><th scope="col" className="p-2">Distribución</th>
        </tr></thead>
        <tbody>{filas.slice((pagina - 1) * limite, pagina * limite).map(fila => <tr key={fila.clave} className="border-t">
          <th scope="row" className="min-w-40 break-words p-2 font-medium">{fila.nombre}
            {fila.detalle && <span className="block text-xs text-slate-600">{fila.detalle}</span>}</th>
          {columnas.map(([conteo, tasa]) => <td key={conteo} className="whitespace-nowrap p-2">
            {fila[conteo]} <span className="block text-xs text-slate-600">{formatoNota.format(fila[tasa])} %</span>
          </td>)}
          <td className="p-2">{fila.total}</td>
          <td className="p-2"><Distribucion valores={columnas.map(([, tasa]) => fila[tasa])} maximo={100} /></td>
        </tr>)}</tbody>
      </table>
    </div>
    {filas.length > limite && <Paginador pagina={pagina} hayMas={pagina * limite < filas.length} seleccionar={cambiarPagina} />}
  </div>;
}

export function EstadisticasAcademicas({ perfil }: { perfil: Exclude<Perfil, 'postulante'> }) {
  const [filtros, filtrar] = useState('');
  const [revision, recargar] = useState(0);
  const [grupo, seleccionar] = useState<Grupo>('porCurso');
  const [cursoElegido, seleccionarCurso] = useState('');
  const general = perfil === 'general';
  const docente = perfil === 'docente';
  const sedes = usarLectura<{ id: string; nombre: string }[]>(general ? '/api/usuarios/sedes'
    : docente ? '/api/usuarios/docentes/mis-sedes' : undefined);
  const cursoPropio = usarLectura<Curso>(docente ? banco + '/mi-curso' : undefined);
  const cursos = usarLectura<Pagina<Curso>>(!docente ? banco + '/cursos?pagina=1' : undefined);
  const cursosDisponibles = docente ? (cursoPropio?.datos ? [cursoPropio.datos] : []) : cursos?.datos?.datos ?? [];
  const nombresCursos = new Map(cursosDisponibles.map(curso => [curso.id, curso.nombre] as const));
  const cursoId = docente ? cursoPropio?.datos?.id ?? '' : cursoElegido;
  const simulacros = usarLectura<Pagina<{ id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number }>>(
    docente ? banco + '/simulacros/mi-curso?pagina=1' : banco + '/simulacros/opciones?pagina=1');
  const temas = usarLectura<{ id: string; nombre: string }[]>(docente ? banco + '/mi-curso/temas'
    : general && cursoId ? banco + '/cursos/' + encodeURIComponent(cursoId) + '/temas' : undefined);
  const preguntas = usarLectura<{ id: string; enunciado: string; temaId: string | null }[]>(docente ? banco + '/mi-curso/preguntas'
    : general && cursoId ? banco + '/cursos/' + encodeURIComponent(cursoId) + '/preguntas' : undefined);
  const datos = usarLectura<Estadisticas>(rutaAnalitica + '/estadisticas' + (filtros ? '?' + filtros : ''), revision);
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const consulta = new URLSearchParams();
    for (const [nombre, valor] of new FormData(evento.currentTarget)) {
      if (typeof valor === 'string' && valor.trim()) consulta.set(nombre, valor.trim());
    }
    filtrar(consulta.toString());
    recargar(n => n + 1);
  }
  return <section className="mt-6 grid gap-5" aria-label="Estadísticas académicas">
    <form className="flex flex-wrap items-end gap-3" onSubmit={enviar}>
      {simulacros?.datos && <Selector nombre="simulacroId" etiqueta="Simulacro" vacio="Todos los simulacros"
        opciones={simulacros.datos.datos.map(s => ({ valor: s.id, texto: `${s.nombre} · ${s.cantidadPreguntas} preguntas · ${s.duracionMinutos} min` }))} />}
      {docente ? <>
        {cursoPropio?.datos && <><p className="text-sm">Curso principal: <strong>{cursoPropio.datos.nombre}</strong></p>
          <input type="hidden" name="cursoId" value={cursoPropio.datos.id} /></>}
        {temas?.datos && <Selector nombre="temaId" etiqueta="Tema" vacio="Todos los temas"
          opciones={[{ valor: 'sin-clasificar', texto: 'Sin clasificar' }, ...temas.datos.map(t => ({ valor: t.id, texto: t.nombre }))]} />}
        {preguntas?.datos && <Selector nombre="preguntaId" etiqueta="Pregunta" vacio="Todas las preguntas"
          opciones={preguntas.datos.map(p => ({ valor: p.id, texto: p.enunciado }))} />}
      </> : <>
        {cursos?.datos && <Selector nombre="cursoId" etiqueta="Curso" valor={cursoElegido} vacio="Todos los cursos"
          opciones={cursos.datos.datos.map(c => ({ valor: c.id, texto: c.nombre }))} onChange={seleccionarCurso} />}
        {general && temas?.datos && <Selector nombre="temaId" etiqueta="Tema" vacio="Todos los temas"
          opciones={[{ valor: 'sin-clasificar', texto: 'Sin clasificar' }, ...temas.datos.map(t => ({ valor: t.id, texto: t.nombre }))]} />}
        {general && preguntas?.datos && <Selector nombre="preguntaId" etiqueta="Pregunta" vacio="Todas las preguntas"
          opciones={preguntas.datos.map(p => ({ valor: p.id, texto: p.enunciado }))} />}
        {!general && <Campo id="estadistica-tema" etiqueta="Referencia del tema" name="temaId" maxLength={255}
          aria-describedby="tema-sin-clasificar" />}
      </>}
      {general && <Selector nombre="sedeId" etiqueta="Sede histórica" vacio="Todas las sedes"
        opciones={(sedes?.datos ?? []).map(s => ({ valor: String(s.id), texto: s.nombre }))} />}
      <Boton className="boton-secundario">Aplicar filtros</Boton>
      <p id="tema-sin-clasificar" className="w-full text-sm">Usa «sin-clasificar» para temas sin registro histórico.</p>
      {perfil === 'sede' && <p className="text-sm">Ámbito de tu sede</p>}
      {docente && <>
        {sedes?.datos && <Selector nombre="sedeId" etiqueta="Sede" vacio="Todas tus sedes"
          opciones={sedes.datos.map(s => ({ valor: s.id, texto: s.nombre }))} />}
        <p className="text-sm">Ámbito de tu curso principal</p>
      </>}
      {sedes?.error && <Estado tipo="error">{sedes.error}</Estado>}
    </form>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Agrupación de estadísticas">
      {grupos.map(([id, nombre]) => <Boton key={id} className={id === grupo ? '' : 'boton-secundario'}
        aria-pressed={id === grupo} onClick={() => seleccionar(id)}>{nombre}</Boton>)}
    </div>
    <Consulta carga={datos}>{datos?.datos && <div className="panel-acceso grid gap-3">
      {datos.datos.esDemostracion && <p role="status" className="text-sm font-semibold text-amber-900">ANALÍTICA DE DEMOSTRACIÓN · No corresponde a una evaluación real</p>}
      {datos.datos.intentosSinSedeHistorica > 0 &&
        <p className="text-sm">Intentos incluidos sin sede histórica: {datos.datos.intentosSinSedeHistorica}</p>}
      <TablaEstadisticas key={JSON.stringify([grupo, filtros, revision])} filas={filasDe(datos.datos, grupo, nombresCursos)}
        titulo={grupos.find(([id]) => id === grupo)?.[1] ?? 'Estadísticas'} />
    </div>}</Consulta>
  </section>;
}

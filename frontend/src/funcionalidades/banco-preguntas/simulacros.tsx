import { useRef, useState, type FormEvent } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Campo, Estado } from '../../compartido/controles';
import { Selector } from '../usuarios/gestion';
import { ElegirCurso, Paginador, Resultado } from './banco';
import { banco, textoFallo, usarLectura, type Curso, type Pagina, type Pregunta } from './lecturas';

interface Simulacro { id: string; nombre: string; duracionMinutos: number; preguntas?: string[]; cantidadPreguntas?: number;
  sedeId: string | null; inicioProgramado: string | null; finProgramado: string | null }
interface Ciclo { id: string; nombre: string; cerradoEn: string | null }

export function GestionSimulacros() {
  const { sesion } = usarSesion();
  const general = sesion?.perfil === 'general';
  const [pagina, cambiarPagina] = useState(1);
  const [revision, refrescar] = useState(0);
  const [actual, editar] = useState<Simulacro>();
  const [programacion, elegirProgramacion] = useState<Simulacro>();
  const [versionEditor, reiniciar] = useState(0);
  const rutaLista = general ? banco + '/simulacros?pagina=' + pagina : banco + '/simulacros/opciones?pagina=' + pagina;
  const lista = usarLectura<Pagina<Simulacro>>(rutaLista, revision);
  return <div className="mt-6 grid gap-6">
    <Resultado lectura={lista} vacio={lista?.datos?.datos.length === 0} nombre="simulacros">
      <ul className="grid gap-2">{lista?.datos?.datos.map(s =>
        <li key={s.id} className="panel-acceso flex-wrap">
          <div><strong>{s.nombre}</strong><p>{s.duracionMinutos} min · {s.preguntas?.length ?? s.cantidadPreguntas ?? 0} preguntas</p>
            <p>{s.inicioProgramado && s.finProgramado ? `Ventana: ${new Date(s.inicioProgramado).toLocaleString()} – ${new Date(s.finProgramado).toLocaleString()}` : 'Sin programación'}</p>
            {general && <p className="break-all text-xs">ID interno: {s.id}</p>}</div>
          <div className="flex flex-wrap gap-2">
            {general && <Boton className="boton-secundario" onClick={() => { editar(s); elegirProgramacion(undefined); reiniciar(n => n + 1); }}>Editar configuración</Boton>}
            <Boton className="boton-secundario" onClick={() => { elegirProgramacion(s); editar(undefined); }}>Programar ventana</Boton>
          </div>
        </li>)}</ul>
    </Resultado>
    <Paginador pagina={pagina} hayMas={Boolean(lista?.datos?.hayMas)} seleccionar={cambiarPagina} />
    {general && <Boton className="w-fit" onClick={() => { editar(undefined); elegirProgramacion(undefined); reiniciar(n => n + 1); }}>Nuevo simulacro</Boton>}
    {(general || (!actual && !programacion)) && <EditorSimulacro key={versionEditor} actual={actual} guardado={s => { editar(s); refrescar(n => n + 1); }} />}
    {programacion && <ProgramadorVentana simulacro={programacion} cerrar={() => elegirProgramacion(undefined)} guardado={() => {
      elegirProgramacion(undefined); refrescar(n => n + 1);
    }} />}
  </div>;
}

function EditorSimulacro({ actual, guardado }: { actual?: Simulacro; guardado: (s: Simulacro) => void }) {
  const { solicitar, sesion } = usarSesion();
  const general = sesion?.perfil === 'general';
  const [curso, elegir] = useState<Curso>();
  const [preguntas, ordenar] = useState<string[]>(actual?.preguntas ?? []);
  const [nombres, recordar] = useState<Record<string, string>>({});
  const [error, fallar] = useState('');
  const [exito, avisar] = useState('');
  const [ocupado, ocupar] = useState(false);
  const enviando = useRef(false);
  const seleccion = usarLectura<Pregunta[]>(curso && banco + '/cursos/' + curso.id + '/preguntas');
  const ciclos = usarLectura<Ciclo[]>(actual && '/api/usuarios/ciclos');
  const sedes = usarLectura<{ id: string; nombre: string }[]>(general ? '/api/usuarios/sedes' : undefined);

  async function operar(accion: () => Promise<void>, confirmacion: string) {
    if (enviando.current) return;
    enviando.current = true;
    ocupar(true); fallar(''); avisar('');
    try { await accion(); avisar(confirmacion); }
    catch (e) { fallar(textoFallo(e)); }
    finally { enviando.current = false; ocupar(false); }
  }

  function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulario = new FormData(e.currentTarget);
    const nombre = String(formulario.get('nombre') ?? '');
    const duracionMinutos = Number(formulario.get('duracion'));
    const sedeId = general ? String(formulario.get('sedeId') ?? '') : sesion?.sedeId ?? '';
    if (!sedeId) { fallar('Selecciona la sede del simulacro.'); return; }
    void operar(async () => {
      const s = await solicitar<Simulacro>(banco + '/simulacros' + (actual ? '/' + actual.id : ''),
        { method: actual ? 'PUT' : 'POST', datos: {
          nombre, duracionMinutos, sedeId, preguntas,
        } });
      guardado(s);
    }, 'Configuración guardada.');
  }

  function mover(indice: number, destino: number) {
    const copia = [...preguntas];
    [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
    ordenar(copia);
  }

  const disponibles = (seleccion?.datos ?? []).filter(p => p.habilitada);
  return <section className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5" aria-label="Editor de simulacro">
    <h2 className="text-xl font-bold">{actual ? 'Editar simulacro' : 'Configurar simulacro'}</h2>
    {error && <Estado tipo="error">{error}</Estado>}
    {exito && <Estado>{exito}</Estado>}
    {general && <ElegirCurso elegido={curso} seleccionar={elegir} />}
    {general && curso && <Resultado lectura={seleccion} vacio={disponibles.length === 0} nombre="preguntas habilitadas">
      <ul className="grid gap-2">{disponibles.map(p => <li className="panel-acceso flex-wrap" key={p.id}>{p.enunciado}
        <Boton disabled={ocupado || preguntas.includes(p.id)} onClick={() => {
          recordar(anterior => ({ ...anterior, [p.id]: p.enunciado }));
          ordenar(ids => ids.includes(p.id) ? ids : [...ids, p.id]);
        }}>Agregar</Boton>
      </li>)}</ul>
    </Resultado>}
    <form onSubmit={guardar} className="grid gap-4">
      <Campo id="nombre-simulacro" etiqueta="Nombre del simulacro" name="nombre"
        defaultValue={actual?.nombre} required />
      <Campo id="duracion-simulacro" etiqueta="Duración en minutos" name="duracion" type="number" min={1} max={2147483647}
        defaultValue={actual?.duracionMinutos} required />
      {general
        ? <Selector nombre="sedeId" etiqueta="Sede del simulacro" requerido vacio="Selecciona una sede"
          {...(actual?.sedeId ? { valor: actual.sedeId } : {})}
          opciones={(sedes?.datos ?? []).map(sede => ({ valor: sede.id, texto: sede.nombre }))} />
        : <p className="text-sm text-slate-700">Sede asignada: {sesion?.sedeId ?? 'No disponible'}. La selección y cantidad de preguntas se administra en Entregas.</p>}
      <h3 className="font-semibold">Orden de preguntas</h3>
      {general && preguntas.length === 0 && <Estado>La selección validada y la cantidad por curso se administran en Entregas.</Estado>}
      {general && <ol className="grid list-decimal gap-3 pl-5">{preguntas.map((id, indice) => <li key={id}>
        <div className="grid gap-2"><span className="break-all">{nombres[id] ?? seleccion?.datos?.find(p => p.id === id)?.enunciado ?? id}</span>
          <div className="flex flex-wrap gap-2">
            <Boton type="button" className="boton-secundario" aria-label={'Subir pregunta ' + (indice + 1)} disabled={indice === 0}
              onClick={() => mover(indice, indice - 1)}>Subir</Boton>
            <Boton type="button" className="boton-secundario" aria-label={'Bajar pregunta ' + (indice + 1)} disabled={indice === preguntas.length - 1}
              onClick={() => mover(indice, indice + 1)}>Bajar</Boton>
            <Boton type="button" className="boton-secundario" aria-label={'Quitar pregunta ' + (indice + 1)}
              onClick={() => ordenar(ids => ids.filter(visible => visible !== id))}>Quitar</Boton>
          </div></div>
      </li>)}</ol>}
      <Boton disabled={ocupado}>{ocupado ? 'Procesando…' : 'Guardar configuración'}</Boton>
    </form>
    {actual && <div className="grid gap-3 border-t border-slate-200 pt-4">
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => {
        e.preventDefault();
        const cicloId = new FormData(e.currentTarget).get('ciclo');
        if (!window.confirm('¿Habilitar el simulacro y congelar el padrón del ciclo seleccionado?')) return;
        void operar(async () => { await solicitar('/api/v1/examenes/simulacros/' + actual.id + '/habilitar',
          { method: 'POST', datos: { cicloId } }); }, 'Padrón confirmado y simulacro habilitado.');
      }}>
        <Selector nombre="ciclo" etiqueta="Ciclo del padrón" requerido vacio="Selecciona un ciclo"
          opciones={(ciclos?.datos ?? []).filter(c => !c.cerradoEn).map(c => ({ valor: c.id, texto: c.nombre }))} />
        <Boton disabled={ocupado || !ciclos?.datos}>Habilitar simulacro</Boton>
      </form>
      {ciclos?.error && <Estado tipo="error">{ciclos.error}</Estado>}
      <Boton className="boton-secundario w-fit" disabled={ocupado} onClick={() => {
        if (!window.confirm('¿Solicitar el cierre general? Se impedirá iniciar intentos nuevos.')) return;
        void operar(async () => { await solicitar('/api/v1/examenes/simulacros/' + actual.id + '/cierre', { method: 'POST' }); },
          'Solicitud de cierre registrada.');
      }}>Solicitar cierre general</Boton>
    </div>}
  </section>;
}

function ProgramadorVentana({ simulacro, cerrar, guardado }: {
  simulacro: Simulacro; cerrar: () => void; guardado: () => void;
}) {
  const { solicitar, sesion } = usarSesion();
  const [error, fallar] = useState('');
  const [exito, avisar] = useState('');
  const [ocupado, ocupar] = useState(false);
  const sedes = usarLectura<{ id: string; nombre: string }[]>(sesion?.perfil === 'general' ? '/api/usuarios/sedes' : undefined);
  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulario = new FormData(e.currentTarget);
    const sedeId = sesion?.perfil === 'general' ? String(formulario.get('sedeId') ?? '') : sesion?.sedeId ?? '';
    const inicio = String(formulario.get('inicio') ?? '');
    const fin = String(formulario.get('fin') ?? '');
    if (!sedeId || !inicio || !fin) { fallar('Completa sede, inicio y fin de la ventana.'); return; }
    if (!Number.isFinite(new Date(inicio).getTime()) || !Number.isFinite(new Date(fin).getTime())) {
      fallar('Indica fechas y horas válidas.'); return;
    }
    ocupar(true); fallar(''); avisar('');
    try {
      await solicitar(banco + '/simulacros/' + encodeURIComponent(simulacro.id) + '/programacion', {
        method: 'PUT', datos: { sedeId, inicio: new Date(inicio).toISOString(), fin: new Date(fin).toISOString() },
      });
      avisar('Programación guardada.'); guardado();
    } catch (e) { fallar(e instanceof Error ? e.message : 'No se pudo guardar la programación.'); }
    finally { ocupar(false); }
  }
  return <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5" aria-label="Programación del simulacro">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold">Programar simulacro</h2>
      <p>{simulacro.nombre} · {simulacro.duracionMinutos} min</p></div>
      <Boton type="button" className="boton-secundario" onClick={cerrar}>Cerrar</Boton></div>
    {error && <Estado tipo="error">{error}</Estado>}{exito && <Estado>{exito}</Estado>}
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={guardar}>
      {sesion?.perfil === 'general' && <Selector nombre="sedeId" etiqueta="Sede" requerido
        {...(simulacro.sedeId ? { valor: simulacro.sedeId } : {})} vacio="Selecciona una sede"
        opciones={(sedes?.datos ?? []).map(sede => ({ valor: sede.id, texto: sede.nombre }))} />}
      {sesion?.perfil === 'sede' && <p className="text-sm">Sede asignada: {sesion.sedeId}</p>}
      <Campo id="inicio-simulacro" etiqueta="Inicio" name="inicio" type="datetime-local" required
        defaultValue={fechaLocal(simulacro.inicioProgramado)} />
      <Campo id="fin-simulacro" etiqueta="Fin" name="fin" type="datetime-local" required
        defaultValue={fechaLocal(simulacro.finProgramado)} />
      <Boton disabled={ocupado || (sesion?.perfil === 'general' && !sedes?.datos)}>{ocupado ? 'Guardando…' : 'Guardar programación'}</Boton>
    </form>
    <p className="text-sm text-slate-700">La sede debe tener cantidades configuradas y una selección completa de preguntas validadas. La ventana no se puede cambiar después de iniciar ni congelar el simulacro.</p>
  </section>;
}

function fechaLocal(valor: string | null) {
  if (!valor) return '';
  const fecha = new Date(valor);
  fecha.setMinutes(fecha.getMinutes() - fecha.getTimezoneOffset());
  return fecha.toISOString().slice(0, 16);
}

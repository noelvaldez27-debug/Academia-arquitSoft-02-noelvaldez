import { Rendicion } from '../funcionalidades/rendicion/rendicion';
import { MiHistorial } from '../funcionalidades/analitica/historial';
import { MiRecomendacion } from '../funcionalidades/analitica/recomendacion';
import { EstadisticasAcademicas } from '../funcionalidades/analitica/estadisticas';
import { MiNota } from '../funcionalidades/resultados/mi-nota';
import { MiPosicion } from '../funcionalidades/ranking-reportes/ranking';
import { DesempenoDocente, PanelRanking } from '../funcionalidades/ranking-reportes/reportes';
import { GestionSeparatas } from '../funcionalidades/banco-preguntas/separatas';
import { GestionBanco } from '../funcionalidades/banco-preguntas/banco';
import { GestionSimulacros } from '../funcionalidades/banco-preguntas/simulacros';
import { GestionEntregas } from '../funcionalidades/banco-preguntas/entregas';
import { PlanificacionSemanal } from '../funcionalidades/banco-preguntas/planificacion';
import { MaterialesAcademicos } from '../funcionalidades/banco-preguntas/materiales';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { FormularioCuenta } from './cuenta';
import { CargasExcel } from '../funcionalidades/usuarios/cargas';
import { GestionUsuarios } from '../funcionalidades/usuarios/gestion';
import { Acceso } from './acceso';
import { navegacion, pestañas, primeraRuta, rutaLegada, type Modulo, type Perfil } from './navegacion';
import { EncabezadoModulo, IconoModulo } from './icono-modulo';
import { ProveedorSesion, usarSesion } from './sesion';
import { Marca } from '../compartido/marca';
import { Boton, Estado, IconoAccion } from '../compartido/controles';

declare const __ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__: string;
const cargaPdfAdministrativaHabilitada = typeof __ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__ !== 'undefined'
  && __ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__ === 'true';

function VistaMensaje({ titulo, detalle, salir }: { titulo: string; detalle: string; salir?: () => void }) {
  return (
    <main className="mx-auto grid min-h-svh max-w-xl content-center gap-5 px-6 py-12">
      <Marca />
      <h1 className="text-3xl font-bold tracking-tight">{titulo}</h1>
      <Estado>{detalle}</Estado>
      {salir ? <Boton onClick={salir}>Cerrar sesión</Boton> : <NavLink className="enlace" to="/">Volver al acceso</NavLink>}
    </main>
  );
}

function ClaveInicial() {
  const { sesion, salir } = usarSesion();
  if (!sesion) return <Navigate to="/acceso" replace />;
  if (!sesion.cambioInicial) return <Navigate to={`/panel/${sesion.perfil}`} replace />;
  return (
    <main className="mx-auto grid max-w-xl gap-6 px-6 py-12">
      <Marca />
      <h1 className="text-3xl font-bold">Cambia tu contraseña provisional</h1>
      <Estado>El cambio es obligatorio para acceder al panel.</Estado>
      <FormularioCuenta inicial />
      <Boton className="boton-secundario" onClick={salir}>Cerrar sesión</Boton>
    </main>
  );
}

function Panel() {
  const { sesion, salir } = usarSesion();
  const { perfil, modulo, seccion, detalle } = useParams();
  const { search, hash } = useLocation();
  const navegar = useNavigate();
  if (!sesion) return <Navigate to="/acceso" replace />;
  if (sesion.cambioInicial) return <Navigate to="/cuenta/clave-inicial" replace />;
  if (perfil !== sesion.perfil) return <VistaMensaje titulo="Acceso restringido" detalle="Tu perfil no tiene acceso a esta área." />;

  const base = `/panel/${sesion.perfil}`;
  const modulosRol = navegacion[sesion.perfil];
  const moduloValido = modulosRol.find(item => item.ruta === modulo);
  const cuenta = modulo === 'cuenta';
  const aliasAnterior = modulo && !moduloValido && !cuenta ? rutaLegada(sesion.perfil, modulo) : undefined;
  if (aliasAnterior) return <Navigate to={`${base}/${aliasAnterior}${search}${hash}`} replace />;
  if (!modulo) return <Navigate to={`${base}/${primeraRuta(sesion.perfil)}`} replace />;
  if (cuenta) {
    return <PanelMarco perfil={sesion.perfil} nombre={sesion.nombre} salir={salir} base={base} titulo="Mi cuenta">
      <div className="mt-6 grid gap-8">
        <section className="grid gap-4"><h2 className="text-lg font-semibold">Contraseña</h2><FormularioCuenta /></section>
        {(sesion.perfil === 'general' || sesion.perfil === 'sede') &&
          <section className="grid gap-4"><h2 className="text-lg font-semibold">Correo</h2><FormularioCuenta correo /></section>}
      </div>
    </PanelMarco>;
  }
  if (!moduloValido?.modulo) return <VistaMensaje titulo="Sección no disponible" detalle="Esta opción no está disponible para tu perfil." />;

  const claveModulo = moduloValido.modulo;
  const opciones = pestañas(sesion.perfil, claveModulo, cargaPdfAdministrativaHabilitada);
  const pestañaValida = opciones.find(tab => tab.ruta === seccion);
  if (!seccion) return <Navigate to={`${base}/${moduloValido.ruta}/${opciones[0]?.ruta ?? ''}${search}${hash}`} replace />;
  if (!pestañaValida) return <VistaMensaje titulo="Sección no disponible" detalle="Esta opción no está disponible para tu perfil." />;
  if (detalle && !(claveModulo === 'usuarios' && seccion === 'estudiantes' && detalle === 'cargas')) {
    return <VistaMensaje titulo="Página no disponible" detalle="Revisa la dirección e inténtalo nuevamente." />;
  }

  let contenido: React.ReactNode;
  if (claveModulo === 'usuarios') {
    contenido = detalle === 'cargas' ? <CargasExcel />
      : <GestionUsuarios key={seccion} seccion={seccion} navegar={navegar} />;
  } else if (claveModulo === 'banco') {
    contenido = seccion === 'preguntas' ? <GestionBanco />
      : seccion === 'entregas' && (sesion.perfil === 'general' || sesion.perfil === 'sede') && cargaPdfAdministrativaHabilitada
        ? <GestionEntregas cargaPdfAdministrativaHabilitada />
      : seccion === 'planificacion' ? <PlanificacionSemanal />
        : seccion === 'materiales' ? <MaterialesAcademicos vista="principal" />
          : seccion === 'seguimiento' ? <MaterialesAcademicos vista="seguimiento" />
            : seccion === 'historial' ? <MaterialesAcademicos vista="principal" />
              : <GestionSeparatas />;
  } else if (claveModulo === 'rendicion') {
    contenido = sesion.perfil === 'postulante' ? <Rendicion /> : <GestionSimulacros />;
  } else if (claveModulo === 'resultados') {
    contenido = sesion.perfil === 'postulante' ? <MiNota /> : <PanelRanking key="resultados" general={sesion.perfil === 'general'} vistaInicial="resultados" />;
  } else if (claveModulo === 'ranking-reportes') {
    contenido = sesion.perfil === 'postulante' ? <MiPosicion /> : <PanelRanking key="ranking" general={sesion.perfil === 'general'} />;
  } else if (sesion.perfil === 'postulante') {
    contenido = seccion === 'historial' ? <MiHistorial /> : <MiRecomendacion />;
  } else if (sesion.perfil === 'docente') {
    contenido = <><DesempenoDocente /><EstadisticasAcademicas perfil="docente" /></>;
  } else {
    contenido = <EstadisticasAcademicas perfil={sesion.perfil} />;
  }

  return <PanelMarco perfil={sesion.perfil} nombre={sesion.nombre} salir={salir} base={base} titulo={moduloValido.titulo} modulo={claveModulo}>
    <nav className="panel-submenu" aria-label={`Secciones de ${moduloValido.titulo}`}>
      {opciones.map(tab => <NavLink key={tab.ruta} to={`${base}/${moduloValido.ruta}/${tab.ruta}`}>{tab.titulo}</NavLink>)}
    </nav>
    {claveModulo === 'usuarios' && seccion === 'estudiantes' && (
      <nav className="panel-submenu panel-submenu-anidado" aria-label="Acciones de estudiantes">
        <NavLink end to={`${base}/usuarios/estudiantes`}>Padrón</NavLink>
        <NavLink to={`${base}/usuarios/estudiantes/cargas`}><IconoAccion nombre="importar" />Importar Excel e historial</NavLink>
      </nav>
    )}
    <div className="mt-6">{contenido}</div>
  </PanelMarco>;
}

function PanelMarco({ perfil, nombre, salir, base, titulo, modulo, children }:
  { perfil: Perfil; nombre: string; salir: () => void; base: string; titulo: string; modulo?: Modulo; children: React.ReactNode }) {
  const items = navegacion[perfil];
  return (
    <div className="panel">
      <a className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3" href="#contenido">Saltar al contenido</a>
      <aside className="panel-lateral">
        <Marca />
        <nav aria-label="Navegación principal" className="panel-menu">
          {items.map(item => <NavLink key={item.ruta} to={`${base}/${item.ruta}`}>
            <span className="icono-nav" data-modulo={item.modulo}><IconoModulo nombre={item.modulo!} /></span>{item.titulo}
          </NavLink>)}
          <NavLink className="panel-cuenta" to={`${base}/cuenta`}>
            <span className="icono-nav icono-nav-cuenta"><IconoModulo nombre="cuenta" /></span>Mi cuenta
          </NavLink>
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="panel-encabezado">
          <p className="text-sm font-semibold text-slate-700">{nombre}</p>
          <Boton className="boton-secundario" onClick={salir}>Cerrar sesión</Boton>
        </header>
        <main className="panel-contenido" id="contenido">
          {modulo ? <EncabezadoModulo modulo={modulo} titulo={titulo} perfil={perfil} /> : <h1 className="text-2xl font-bold tracking-tight text-marino">{titulo}</h1>}
          {children}
        </main>
      </div>
    </div>
  );
}

export function Aplicacion() {
  return (
    <ProveedorSesion>
      <Routes>
        <Route path="/" element={<Navigate to="/acceso" replace />} />
        <Route path="/acceso" element={<Acceso />} />
        <Route path="/cuenta/clave-inicial" element={<ClaveInicial />} />
        <Route path="/panel/:perfil/:modulo?/:seccion?/:detalle?" element={<Panel />} />
        <Route path="*" element={<VistaMensaje titulo="Página no disponible" detalle="Revisa la dirección e inténtalo nuevamente." />} />
      </Routes>
    </ProveedorSesion>
  );
}

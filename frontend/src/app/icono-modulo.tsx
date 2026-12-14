import type { Modulo, Perfil } from './navegacion';

const trazos: Record<Modulo | 'cuenta', string> = {
  usuarios: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M23 11h-6',
  banco: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z',
  rendicion: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  resultados: 'M3 3v18h18 M18 17V9 M13 17V5 M8 17v-3',
  'ranking-reportes': 'm12 3 2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6L7.1 18.2 8 12.7 4 8.8 9.5 8 12 3Z M5 21h14',
  analitica: 'M3 3v18h18 M7 14l4-4 4 3 6-7',
  cuenta: 'M20 21a8 8 0 0 0-16 0 M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
};

export function IconoModulo({ nombre, className = '' }: { nombre: Modulo | 'cuenta'; className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" className={`size-5 shrink-0 ${className}`}>
    {trazos[nombre].split(' M').map((d, i) => <path key={i} d={(i ? 'M' : '') + d} />)}
  </svg>;
}

const descripciones: Record<Modulo, Record<Perfil, string>> = {
  usuarios: { general: 'Gestiona cuentas, sedes y ciclos académicos.', sede: 'Gestiona estudiantes y docentes de tu sede.', docente: 'Consulta la información de tu cuenta.', postulante: 'Consulta la información de tu cuenta.' },
  banco: { general: 'Organiza preguntas, entregas y materiales de estudio.', sede: 'Gestiona preguntas y entregas de tu sede.', docente: 'Gestiona separatas y entregas de preguntas.', postulante: 'Consulta contenidos asociados a tus simulacros.' },
  rendicion: { general: 'Configura y programa simulacros en tu alcance.', sede: 'Administra la programación de simulacros de tu sede.', docente: 'Consulta la programación de simulacros.', postulante: 'Rinde simulacros asignados y consulta tus intentos.' },
  resultados: { general: 'Consulta resultados de simulacros de tu alcance.', sede: 'Consulta resultados de simulacros de tu sede.', docente: 'Consulta resultados disponibles de tus cursos.', postulante: 'Consulta tus calificaciones y resultados por curso.' },
  'ranking-reportes': { general: 'Revisa posiciones e informes académicos de tu alcance.', sede: 'Revisa posiciones e informes de tu sede.', docente: 'Consulta reportes académicos de tu alcance.', postulante: 'Consulta tu posición y participación.' },
  analitica: { general: 'Consulta indicadores del alcance autorizado.', sede: 'Consulta indicadores académicos de tu sede.', docente: 'Consulta el desempeño de tus grupos.', postulante: 'Revisa tu historial y recomendaciones.' },
};

export function EncabezadoModulo({ modulo, titulo, perfil }: { modulo: Modulo; titulo: string; perfil: Perfil }) {
  return <section className="encabezado-modulo" data-modulo={modulo} aria-label={titulo}>
    <span className="encabezado-modulo-icono"><IconoModulo nombre={modulo} /></span>
    <div className="min-w-0"><h1 className="text-xl font-bold tracking-tight text-marino">{titulo}</h1>
      <p className="mt-0.5 text-sm text-secundario">{descripciones[modulo][perfil]}</p></div>
  </section>;
}

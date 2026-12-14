export type Perfil = 'general' | 'sede' | 'docente' | 'postulante';
export type Modulo = 'usuarios' | 'banco' | 'rendicion' | 'resultados' | 'ranking-reportes' | 'analitica';

export const nombresPerfil: Record<Perfil, string> = {
  general: 'Administrador general',
  sede: 'Administrador de sede',
  docente: 'Docente',
  postulante: 'Postulante',
};

export interface Destino { ruta: string; titulo: string; modulo?: Modulo }

const modulos: Record<Modulo, Destino> = {
  usuarios: { ruta: 'usuarios', titulo: 'Gestión de usuarios', modulo: 'usuarios' },
  banco: { ruta: 'banco', titulo: 'Banco de preguntas', modulo: 'banco' },
  rendicion: { ruta: 'rendicion', titulo: 'Rendición de examen', modulo: 'rendicion' },
  resultados: { ruta: 'resultados', titulo: 'Resultados', modulo: 'resultados' },
  'ranking-reportes': { ruta: 'ranking-reportes', titulo: 'Ranking y reportes', modulo: 'ranking-reportes' },
  analitica: { ruta: 'analitica', titulo: 'Analítica', modulo: 'analitica' },
};

const destinos = {
  estudiantes: { ruta: 'estudiantes', titulo: 'Estudiantes' },
  docentes: { ruta: 'docentes', titulo: 'Docentes' },
  administradores: { ruta: 'administradores', titulo: 'Administradores' },
  sedes: { ruta: 'sedes', titulo: 'Sedes' },
  ciclos: { ruta: 'ciclos', titulo: 'Ciclos académicos' },
  preguntas: { ruta: 'preguntas', titulo: 'Preguntas' },
  planificacion: { ruta: 'planificacion', titulo: 'Planificación académica' },
  materiales: { ruta: 'materiales', titulo: 'Material académico' },
  seguimientoSemanal: { ruta: 'seguimiento', titulo: 'Seguimiento semanal' },
  separatas: { ruta: 'separatas', titulo: 'Separatas' },
  entregas: { ruta: 'entregas', titulo: 'Entregas de docentes' },
  simulacros: { ruta: 'simulacros', titulo: 'Simulacros' },
  rendir: { ruta: 'rendir', titulo: 'Rendir examen' },
  miNota: { ruta: 'mi-nota', titulo: 'Mi nota' },
  resultados: { ruta: 'resultados', titulo: 'Resultados' },
  ranking: { ruta: 'ranking', titulo: 'Ranking' },
  posicion: { ruta: 'posicion', titulo: 'Mi posición' },
  estadisticas: { ruta: 'estadisticas', titulo: 'Estadísticas' },
  desempeno: { ruta: 'desempeno', titulo: 'Desempeño del grupo' },
  historial: { ruta: 'historial', titulo: 'Historial académico' },
  recomendacion: { ruta: 'recomendacion', titulo: 'Recomendación' },
} satisfies Record<string, Destino>;

export const navegacion: Record<Perfil, readonly Destino[]> = {
  general: [modulos.usuarios, modulos.banco, modulos.rendicion, modulos.resultados, modulos['ranking-reportes'], modulos.analitica],
  sede: [modulos.usuarios, modulos.banco, modulos.rendicion, modulos.resultados, modulos['ranking-reportes'], modulos.analitica],
  docente: [modulos.banco, modulos.analitica],
  postulante: [modulos.banco, modulos.rendicion, modulos.resultados, modulos['ranking-reportes'], modulos.analitica],
};

export function pestañas(perfil: Perfil, modulo: Modulo, cargaPdfAdministrativaHabilitada = false): readonly Destino[] {
  if (modulo === 'usuarios') {
    return perfil === 'general'
      ? [destinos.estudiantes, destinos.docentes, destinos.administradores, destinos.sedes, destinos.ciclos]
      : perfil === 'sede' ? [destinos.estudiantes, destinos.docentes, destinos.ciclos] : [];
  }
  if (modulo === 'banco') {
    return perfil === 'general'
      ? [destinos.preguntas, destinos.planificacion, { ...destinos.materiales, titulo: 'Material académico' }, destinos.seguimientoSemanal,
        ...(cargaPdfAdministrativaHabilitada ? [destinos.entregas] : [])]
      : perfil === 'docente' ? [destinos.planificacion, { ...destinos.materiales, titulo: 'Material semanal' }]
        : perfil === 'sede' ? [destinos.preguntas, destinos.planificacion, { ...destinos.materiales, titulo: 'Material académico' }, destinos.seguimientoSemanal,
          ...(cargaPdfAdministrativaHabilitada ? [destinos.entregas] : [])]
          : perfil === 'postulante' ? [{ ...destinos.materiales, titulo: 'Materiales de estudio' }] : [];
  }
  if (modulo === 'rendicion') return perfil === 'postulante' ? [destinos.rendir] : [destinos.simulacros];
  if (modulo === 'resultados') return perfil === 'postulante' ? [destinos.miNota] : [destinos.resultados];
  if (modulo === 'ranking-reportes') return perfil === 'postulante' ? [destinos.posicion] : [destinos.ranking];
  if (modulo === 'analitica') {
    return perfil === 'postulante' ? [destinos.historial, destinos.recomendacion]
      : perfil === 'docente' ? [destinos.desempeno] : [destinos.estadisticas];
  }
  return [];
}

export function primeraRuta(perfil: Perfil): string {
  const primero = navegacion[perfil][0];
  const tab = primero?.modulo ? pestañas(perfil, primero.modulo)[0] : undefined;
  return primero && tab ? `${primero.ruta}/${tab.ruta}` : '';
}

export function rutaLegada(perfil: Perfil, anterior: string): string | undefined {
  const usuario = (tab: string, detalle = '') => `usuarios/${tab}${detalle ? `/${detalle}` : ''}`;
  const alias: Record<string, string> = {
    usuarios: usuario('estudiantes'), estudiantes: usuario('estudiantes'), docentes: usuario('docentes'),
    administradores: usuario('administradores'), sedes: usuario('sedes'), ciclos: usuario('ciclos'),
    cargas: usuario('estudiantes', 'cargas'), separatas: 'banco/materiales', entregas: 'banco/materiales', simulacros: 'rendicion/simulacros',
    rendicion: `rendicion/${perfil === 'postulante' ? 'rendir' : 'simulacros'}`,
    nota: 'resultados/mi-nota', reportes: 'ranking-reportes/ranking',
    desempeno: 'analitica/desempeno', analitica: `analitica/${perfil === 'postulante' ? 'historial' : perfil === 'docente' ? 'desempeno' : 'estadisticas'}`,
    ranking: `ranking-reportes/${perfil === 'postulante' ? 'posicion' : 'ranking'}`,
    historial: 'analitica/historial', recomendacion: 'analitica/recomendacion',
  };
  const destino = alias[anterior];
  if (!destino) return undefined;
  if (anterior === 'sedes' && perfil !== 'general') return undefined;
  if (anterior === 'administradores' && perfil !== 'general') return undefined;
  return destino;
}

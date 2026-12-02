export type Perfil = 'general' | 'sede' | 'docente' | 'postulante';

export const nombresPerfil: Record<Perfil, string> = {
  general: 'Administrador general',
  sede: 'Administrador de sede',
  docente: 'Docente',
  postulante: 'Postulante',
};

interface Destino { ruta: string; titulo: string }

const destinos = {
  cargas: { ruta: 'cargas', titulo: 'Cargas Excel' },
  sedes: { ruta: 'sedes', titulo: 'Sedes' },
  ciclos: { ruta: 'ciclos', titulo: 'Ciclos académicos' },
  usuarios: { ruta: 'usuarios', titulo: 'Usuarios' },
  docentes: { ruta: 'docentes', titulo: 'Docentes' },
  estudiantes: { ruta: 'estudiantes', titulo: 'Estudiantes' },
  banco: { ruta: 'banco', titulo: 'Banco de preguntas' },
  simulacros: { ruta: 'simulacros', titulo: 'Simulacros' },
  reportes: { ruta: 'reportes', titulo: 'Reportes' },
  analitica: { ruta: 'analitica', titulo: 'Analítica' },
  separatas: { ruta: 'separatas', titulo: 'Separatas' },
  desempeno: { ruta: 'desempeno', titulo: 'Desempeño del grupo' },
  nota: { ruta: 'nota', titulo: 'Mi nota' },
  ranking: { ruta: 'ranking', titulo: 'Mi posición' },
  historial: { ruta: 'historial', titulo: 'Mi historial' },
  recomendacion: { ruta: 'recomendacion', titulo: 'Recomendación' },
} satisfies Record<string, Destino>;

const { cargas, sedes, ciclos, usuarios, docentes, estudiantes, banco, separatas, simulacros, reportes, analitica, desempeno,
  nota, ranking, historial, recomendacion } = destinos;

export const navegacion: Record<Perfil, readonly Destino[]> = {
  general: [usuarios, docentes, cargas, sedes, ciclos, banco, separatas, simulacros, reportes, analitica],
  sede: [estudiantes, docentes, cargas, sedes, ciclos, banco, simulacros, reportes, analitica],
  docente: [banco, separatas, desempeno],
  postulante: [simulacros, nota, ranking, historial, recomendacion],
};

import { pestañas, rutaLegada } from './navegacion';

it('CA-U14 limita las pestañas de usuarios por perfil y conserva Sedes para administrador general', () => {
  expect(pestañas('sede', 'usuarios').map(t => t.ruta)).toEqual(['estudiantes', 'docentes', 'ciclos']);
  expect(pestañas('general', 'usuarios').map(t => t.ruta)).toContain('sedes');
  expect(rutaLegada('sede', 'sedes')).toBeUndefined();
  expect(rutaLegada('general', 'sedes')).toBe('usuarios/sedes');
});

it('CA-BP16–17 presenta las secciones académicas por perfil y retira los flujos confidenciales del menú',()=>{
  expect(pestañas('docente','banco').map(x=>x.titulo)).toEqual(['Planificación académica','Material semanal']);
  expect(pestañas('general','banco').map(x=>x.titulo)).toEqual(['Preguntas','Planificación académica','Material académico','Seguimiento semanal']);
  expect(pestañas('sede','banco').map(x=>x.ruta)).toContain('seguimiento');
  expect(pestañas('postulante','banco').map(x=>x.titulo)).toEqual(['Materiales de estudio']);
  expect(pestañas('docente','banco').map(x=>x.ruta)).not.toContain('entregas');
  expect(rutaLegada('docente','separatas')).toBe('banco/materiales');
  expect(rutaLegada('docente','entregas')).toBe('banco/materiales');
});

it('mantiene oculta por defecto la carga administrativa PDF y la expone solo a AG/AS con opt-in local', () => {
  for (const perfil of ['general', 'sede'] as const) {
    expect(pestañas(perfil, 'banco').map(tab => tab.ruta)).not.toContain('entregas');
    expect(pestañas(perfil, 'banco', true).map(tab => tab.ruta)).toContain('entregas');
  }
  for (const perfil of ['docente', 'postulante'] as const) {
    expect(pestañas(perfil, 'banco', true).map(tab => tab.ruta)).not.toContain('entregas');
  }
});

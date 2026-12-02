import type { CacheConsultas } from '../../../compartido/aplicacion/cache-consultas.port';
import type { SimulacroParaRendicion } from '../aplicacion/gestionar-simulacros.use-case';

export async function consultarVersionVisible(
  id: string,
  consultar: () => Promise<SimulacroParaRendicion>,
  cache?: CacheConsultas,
  despuesDeConfirmar?: (accion: () => Promise<void>) => void,
): Promise<SimulacroParaRendicion> {
  if (!cache || !despuesDeConfirmar) return consultar();
  const clave = 'banco:version-visible:v2:' + id;
  const vigente = await cache.leer(clave, (valor): valor is SimulacroParaRendicion => {
    if (!valor || typeof valor !== 'object') return false;
    const dto = valor as SimulacroParaRendicion;
    return dto.id === id && typeof dto.nombre === 'string' && Number.isFinite(dto.duracionMinutos)
      && (dto.sedeId === null || typeof dto.sedeId === 'string')
      && fechaValida(dto.inicioProgramado) && fechaValida(dto.finProgramado)
      && Array.isArray(dto.preguntas)
      && dto.preguntas.length > 0 && dto.preguntas.every(p => p && typeof p.id === 'string'
        && typeof p.cursoId === 'string' && typeof p.enunciado === 'string' && p.alternativas
        && ['A', 'B', 'C', 'D', 'E'].every(k => typeof p.alternativas[k as keyof typeof p.alternativas] === 'string'));
  });
  if (!vigente) {
    const version = await consultar();
    despuesDeConfirmar(() => cache.guardar(clave, version, 3600));
    return version;
  }
  return {
    id: vigente.id, nombre: vigente.nombre, duracionMinutos: vigente.duracionMinutos,
    sedeId: vigente.sedeId, inicioProgramado: convertirFecha(vigente.inicioProgramado),
    finProgramado: convertirFecha(vigente.finProgramado),
    preguntas: vigente.preguntas.map(({ id, cursoId, enunciado, alternativas: { A, B, C, D, E } }) =>
      ({ id, cursoId, enunciado, alternativas: { A, B, C, D, E } })),
  };
}

function fechaValida(valor: unknown): boolean {
  return valor === null || ((typeof valor === 'string' || valor instanceof Date) && Number.isFinite(new Date(valor).getTime()));
}

function convertirFecha(valor: Date | string | null): Date | null {
  return valor === null ? null : new Date(valor);
}

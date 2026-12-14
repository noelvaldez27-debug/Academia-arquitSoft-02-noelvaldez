import { UsuarioRepository } from '../dominio';
import { ServicioConsultaUsuarios, UsuarioPublicoDTO, CicloAcademicoPublico } from './consultar-usuario.port';
import type { DocenteRepository, AlcanceDocente } from '../dominio/docente-repository';

/**
 * Caso de uso: Consultar usuario por identificador para otros módulos (CA-U07).
 * Implementa el puerto ServicioConsultaUsuarios.
 * Retorna datos incluyendo sede y carrera, sin contraseñas ni hashes (AC04).
 */
export class ConsultarUsuarioUseCase implements ServicioConsultaUsuarios {
  private listarCiclos?: () => Promise<CicloAcademicoPublico[]>;
  private consultarCiclo?: (id: string) => Promise<CicloAcademicoPublico | null>;
  private listarSedes?: () => Promise<{ id: string; nombre: string }[]>;
  private consultarMatricula?: (id: string) => Promise<string | null>;
  constructor(private readonly usuarioRepository: UsuarioRepository, private readonly docenteRepository?: DocenteRepository) {}

  public async consultarPorId(id: string): Promise<UsuarioPublicoDTO | null> {
    if (!id || id.trim() === '') {
      return null;
    }

    const usuario = await this.usuarioRepository.buscarPorId(id.trim());
    if (!usuario) {
      return null;
    }

    return {
      id: usuario.id ?? id.trim(),
      nombre: usuario.nombre,
      dni: usuario.dni ?? null,
      correo: usuario.correo,
      rol: usuario.rol,
      activo: usuario.activo,
      sedeId: usuario.sedeId ?? null,
      carrera: usuario.carrera ?? null,
      ...(usuario.condicion ? { condicion: usuario.condicion } : {}),
      alcanceAdministrador: usuario.alcanceAdministrador ?? null,
    };
  }

  consultarAlcanceDocente(id: string): Promise<AlcanceDocente | null> {
    if (!id?.trim() || !this.docenteRepository) return Promise.resolve(null);
    return this.docenteRepository.consultarAlcance(id.trim());
  }

  listarDocentesPorCurso(cursoId: string): Promise<string[]> {
    if (!cursoId?.trim() || !this.docenteRepository) return Promise.resolve([]);
    return this.docenteRepository.listarIdsPorCurso(cursoId.trim());
  }

  listarSedesActivasDocente(id: string): Promise<{ id: string; nombre: string; tipoAsignacion: import('../dominio/docente-repository').TipoAsignacionDocente }[]> {
    if (!id?.trim() || !this.docenteRepository) return Promise.resolve([]);
    return this.docenteRepository.listarSedesActivas(id.trim());
  }

  configurarConsultaCiclos(listar: () => Promise<CicloAcademicoPublico[]>, consultar: (id: string) => Promise<CicloAcademicoPublico | null>) {
    this.listarCiclos = listar;
    this.consultarCiclo = consultar;
  }

  listarCiclosAcademicos(): Promise<CicloAcademicoPublico[]> { return this.listarCiclos?.() ?? Promise.resolve([]); }
  consultarCicloAcademico(id: string): Promise<CicloAcademicoPublico | null> { return this.consultarCiclo?.(id) ?? Promise.resolve(null); }
  configurarConsultaSedes(listar: () => Promise<{ id: string; nombre: string }[]>) { this.listarSedes = listar; }
  listarSedesAcademicas(): Promise<{ id: string; nombre: string }[]> { return this.listarSedes?.() ?? Promise.resolve([]); }
  configurarConsultaMatricula(consultar: (id: string) => Promise<string | null>) { this.consultarMatricula = consultar; }
  consultarCicloMatricula(id: string): Promise<string | null> { return this.consultarMatricula?.(id) ?? Promise.resolve(null); }
}

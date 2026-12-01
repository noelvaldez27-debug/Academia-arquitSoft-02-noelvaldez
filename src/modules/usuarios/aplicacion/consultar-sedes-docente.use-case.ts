import { DocenteRepository } from '../dominio/docente-repository';
import { ErrorAccesoDenegado, RolUsuario } from '../dominio';

export interface ActorConsultaSedesDocente {
  id: string;
  rol: RolUsuario;
}

export class ConsultarSedesDocenteUseCase {
  constructor(private readonly docentes: Pick<DocenteRepository, 'listarSedesActivas'>) {}

  ejecutar(actor: ActorConsultaSedesDocente) {
    if (actor.rol !== RolUsuario.Docente) {
      throw new ErrorAccesoDenegado('Solo el docente puede consultar sus sedes vigentes.');
    }
    return this.docentes.listarSedesActivas(actor.id);
  }
}

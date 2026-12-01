import { Request, Response } from 'express';
import { RegistrarEstudianteUseCase } from '../aplicacion/registrar-estudiante.use-case';
import { RegistrarDocenteUseCase } from '../aplicacion/registrar-docente.use-case';
import { IniciarSesionUseCase } from '../aplicacion/iniciar-sesion.use-case';
import { CambiarPasswordUseCase } from '../aplicacion/cambiar-password.use-case';
import { CambiarCorreoUseCase } from '../aplicacion/cambiar-correo.use-case';
import { ListarUsuariosUseCase } from '../aplicacion/listar-usuarios.use-case';
import { DesactivarUsuarioUseCase } from '../aplicacion/desactivar-usuario.use-case';
import { ReactivarUsuarioUseCase } from '../aplicacion/reactivar-usuario.use-case';
import { RegistrarAdministradorSedeUseCase } from '../aplicacion/registrar-administrador-sede.use-case';
import { ListarSedesUseCase } from '../aplicacion/listar-sedes.use-case';
import { CrearSedeUseCase } from '../aplicacion/crear-sede.use-case';
import { GestionarDocentesUseCase } from '../aplicacion/gestionar-docentes.use-case';
import {
  RolUsuario,
  AlcanceAdministrador,
  ErrorValidacion,
  ErrorConflicto,
  ErrorAccesoDenegado,
  ErrorNoAutenticado,
  ErrorAutenticacion,
  ErrorNoEncontrado,
} from '../dominio';

/**
 * Controlador de presentación para gestión de usuarios (ADR-002, ADR-008).
 * Traduce peticiones HTTP a comandos de aplicación y desacopla errores de dominio a códigos HTTP.
 * Garantiza que nunca se retornen contraseñas ni hashes en respuestas (AC04).
 */
export class UsuarioController {
  constructor(
    private readonly registrarEstudianteUseCase: RegistrarEstudianteUseCase,
    private readonly registrarDocenteUseCase: RegistrarDocenteUseCase,
    private readonly iniciarSesionUseCase: IniciarSesionUseCase,
    private readonly cambiarPasswordUseCase: CambiarPasswordUseCase,
    private readonly cambiarCorreoUseCase: CambiarCorreoUseCase,
    private readonly listarUsuariosUseCase: ListarUsuariosUseCase,
    private readonly desactivarUsuarioUseCase: DesactivarUsuarioUseCase,
    private readonly reactivarUsuarioUseCase: ReactivarUsuarioUseCase,
    private readonly registrarAdministradorSedeUseCase: RegistrarAdministradorSedeUseCase,
    private readonly listarSedesUseCase: ListarSedesUseCase,
    private readonly crearSedeUseCase: CrearSedeUseCase,
    private readonly gestionarDocentesUseCase?: GestionarDocentesUseCase
  ) {}

  public registrarEstudiante = async (req: Request, res: Response): Promise<void> => {
    try {
      const cuerpo = req.body ?? {};
      if (Object.prototype.hasOwnProperty.call(cuerpo, 'condicion')) {
        throw new ErrorValidacion('La condición académica se deriva del ciclo y no se ingresa manualmente.');
      }
      const { nombre, dni, sedeId, carrera, cicloId } = cuerpo;
      let resultadoCiclo: 'creada' | 'recuperada' | 'vinculada' | 'existente' | undefined;
      const estudiante = await this.registrarEstudianteUseCase.ejecutar({
        nombre,
        dni,
        sedeId,
        carrera,
        cicloId,
        modoAutomatico: true,
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      }, undefined, resultado => { resultadoCiclo = resultado; });

      res.status(201).json({
        id: estudiante.id,
        nombre: estudiante.nombre,
        dni: estudiante.dni,
        correo: estudiante.correo,
        rol: estudiante.rol,
        sedeId: estudiante.sedeId,
        carrera: estudiante.carrera,
        condicion: estudiante.condicion,
        activo: estudiante.activo,
        cicloResultado: resultadoCiclo,
        credencialesDisponibles: resultadoCiclo === 'creada' || resultadoCiclo === 'recuperada',
      });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public registrarDocente = async (req: Request, res: Response): Promise<void> => {
    try {
      const { nombre, dni, cursoPrincipalId, asignacionesSede } = req.body ?? {};
      const docente = await this.registrarDocenteUseCase.ejecutar({
        nombre,
        dni,
        cursoPrincipalId,
        asignacionesSede,
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      });

      res.status(201).json({
        id: docente.id,
        nombre: docente.nombre,
        dni: docente.dni,
        correo: docente.correo,
        rol: docente.rol,
        cursoPrincipalId: docente.cursoPrincipalId,
        sedeVinculadaId: req.usuario?.alcanceAdministrador === AlcanceAdministrador.Sede ? req.usuario.sedeId : null,
        activo: docente.activo,
      });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public vincularDocenteSede = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!this.gestionarDocentesUseCase) throw new Error('Gestión de docentes no configurada.');
      const sedeId = typeof req.body?.sedeId === 'string' ? req.body.sedeId : undefined;
      const resultado = await this.gestionarDocentesUseCase.vincularSede(
        req.params.id as string, sedeId, req.body?.tipoAsignacion, this.ejecutor(req),
      );
      res.status(200).json(resultado);
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public desvincularDocenteSede = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!this.gestionarDocentesUseCase) throw new Error('Gestión de docentes no configurada.');
      const resultado = await this.gestionarDocentesUseCase.desvincularSede(
        req.params.id as string, req.params.sedeId as string, this.ejecutor(req),
      );
      res.status(200).json(resultado);
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public cambiarCursoPrincipalDocente = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!this.gestionarDocentesUseCase) throw new Error('Gestión de docentes no configurada.');
      const resultado = await this.gestionarDocentesUseCase.cambiarCursoPrincipal(
        req.params.id as string, req.body?.cursoPrincipalId, this.ejecutor(req),
      );
      res.status(200).json(resultado);
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public cambiarTipoAsignacionDocente = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!this.gestionarDocentesUseCase) throw new Error('Gestión de docentes no configurada.');
      const resultado = await this.gestionarDocentesUseCase.cambiarTipoAsignacion(
        req.params.id as string, req.params.sedeId as string, req.body?.tipoAsignacion, this.ejecutor(req),
      );
      res.status(200).json(resultado);
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public clasificarAsignacionDocente = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!this.gestionarDocentesUseCase) throw new Error('Gestión de docentes no configurada.');
      const resultado = await this.gestionarDocentesUseCase.clasificarAsignacion(
        req.params.id as string, req.params.sedeId as string, req.body?.tipoAsignacion, this.ejecutor(req),
      );
      res.status(200).json(resultado);
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  private ejecutor(req: Request) {
    return req.usuario ? {
      id: req.usuario.id, rol: req.usuario.rol, sedeId: req.usuario.sedeId,
      alcanceAdministrador: req.usuario.alcanceAdministrador,
    } : undefined;
  }

  public iniciarSesion = async (req: Request, res: Response): Promise<void> => {
    try {
      const { correo, password } = req.body ?? {};
      const resultado = await this.iniciarSesionUseCase.ejecutar({
        correo,
        password,
      });

      res.status(200).json(resultado);
    } catch {
      // Seguridad AC04 y CA-U05: ante cualquier error en login, responder el mismo mensaje genérico
      res.status(401).json({ error: 'Credenciales invalidas.' });
    }
  };

  public cambiarPassword = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.usuario) {
        res.status(401).json({ error: 'Acceso no autorizado: debe iniciar sesion.' });
        return;
      }

      const { passwordActual, passwordNueva } = req.body ?? {};
      await this.cambiarPasswordUseCase.ejecutar({
        usuarioId: req.usuario.id,
        passwordActual,
        passwordNueva,
      });

      res.status(200).json({ mensaje: 'Contrasena actualizada con exito.' });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public cambiarCorreo = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.usuario) {
        res.status(401).json({ error: 'Acceso no autorizado: debe iniciar sesion.' });
        return;
      }

      const { nuevoCorreo, passwordActual } = req.body ?? {};
      await this.cambiarCorreoUseCase.ejecutar({
        usuarioId: req.usuario.id,
        nuevoCorreo,
        passwordActual,
      });

      res.status(200).json({ mensaje: 'Correo actualizado con exito.' });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public listarUsuarios = async (req: Request, res: Response): Promise<void> => {
    try {
      const { rol, sedeId, pagina, limite, archivados, q, carrera, cicloId, estado, cursoPrincipalId, tipoAsignacion } = req.query;
      if (q !== undefined && (typeof q !== 'string' || q.trim().length > 160)) {
        res.status(400).json({ error: 'La búsqueda debe tener hasta 160 caracteres.' });
        return;
      }
      if (rol !== undefined && !Object.values(RolUsuario).includes(rol as RolUsuario)) {
        res.status(400).json({ error: 'El rol solicitado no es válido.' });
        return;
      }
      if (sedeId !== undefined && (typeof sedeId !== 'string' || !/^\d+$/.test(sedeId) ||
          !Number.isSafeInteger(Number(sedeId)) || Number(sedeId) < 1)) {
        res.status(400).json({ error: 'La sede solicitada no es válida.' });
        return;
      }
      if (carrera !== undefined && (typeof carrera !== 'string' || carrera.trim().length > 100)) {
        res.status(400).json({ error: 'La carrera debe tener hasta 100 caracteres.' });
        return;
      }
      if (estado !== undefined && !['ACTIVO', 'ARCHIVADO', 'INACTIVO'].includes(String(estado))) {
        res.status(400).json({ error: 'El estado solicitado no es válido.' });
        return;
      }
      if (cursoPrincipalId !== undefined && (typeof cursoPrincipalId !== 'string' ||
          cursoPrincipalId.trim().length === 0 || cursoPrincipalId.length > 100)) {
        res.status(400).json({ error: 'El curso principal solicitado no es válido.' });
        return;
      }
      if (tipoAsignacion !== undefined && !['TITULAR_TEORIA', 'SEMINARIO_REFUERZO', 'PENDIENTE_CLASIFICACION'].includes(String(tipoAsignacion))) {
        res.status(400).json({ error: 'El tipo de asignación solicitado no es válido.' });
        return;
      }
      if (cicloId !== undefined && (typeof cicloId !== 'string' ||
          !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(cicloId))) {
        res.status(400).json({ error: 'El ciclo académico no es válido.' });
        return;
      }
      if (archivados !== undefined && archivados !== 'true' && archivados !== 'false') {
        res.status(400).json({ error: 'archivados debe ser true o false.' });
        return;
      }
      for (const [nombre, valor, minimo, maximo] of [
        ['página', pagina, 1, Number.MAX_SAFE_INTEGER], ['límite', limite, 1, 100],
      ] as const) {
        if (valor !== undefined && (typeof valor !== 'string' || !/^\d+$/.test(valor) ||
            Number(valor) < minimo || Number(valor) > maximo)) {
          res.status(400).json({ error: `El ${nombre} solicitado no es válido.` });
          return;
        }
      }
      const resultado = await this.listarUsuariosUseCase.ejecutar({
        rol: rol as RolUsuario | undefined,
        sedeId: sedeId ? String(sedeId) : undefined,
        pagina: pagina ? parseInt(String(pagina), 10) : undefined,
        limite: limite ? parseInt(String(limite), 10) : undefined,
        ...(archivados === 'true' && { soloArchivados: true }),
        ...(typeof q === 'string' && q.trim() && { q: q.trim() }),
        ...(typeof carrera === 'string' && carrera.trim() && { carrera: carrera.trim() }),
        ...(typeof cicloId === 'string' && { cicloId }),
        ...(typeof estado === 'string' && { estado: estado as 'ACTIVO' | 'ARCHIVADO' | 'INACTIVO' }),
        ...(typeof cursoPrincipalId === 'string' && { cursoPrincipalId }),
        ...(typeof tipoAsignacion === 'string' && { tipoAsignacion: tipoAsignacion as import('../dominio').TipoAsignacionDocente }),
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      });

      res.status(200).json(resultado);
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public desactivarUsuario = async (req: Request, res: Response): Promise<void> => {
    try {
      const usuarioId = req.params.id as string;
      await this.desactivarUsuarioUseCase.ejecutar({
        usuarioId,
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      });

      res.status(200).json({ mensaje: 'Usuario desactivado con exito.' });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public reactivarUsuario = async (req: Request, res: Response): Promise<void> => {
    try {
      const usuarioId = req.params.id as string;
      await this.reactivarUsuarioUseCase.ejecutar({
        usuarioId,
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      });

      res.status(200).json({ mensaje: 'Usuario reactivado con exito.' });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public registrarAdministradorSede = async (req: Request, res: Response): Promise<void> => {
    try {
      const { nombre, correo, passwordInicial, sedeId } = req.body ?? {};
      const adminSede = await this.registrarAdministradorSedeUseCase.ejecutar({
        nombre,
        correo,
        passwordInicial,
        sedeId,
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      });

      res.status(201).json({
        id: adminSede.id,
        nombre: adminSede.nombre,
        correo: adminSede.correo,
        rol: adminSede.rol,
        alcanceAdministrador: adminSede.alcanceAdministrador,
        sedeId: adminSede.sedeId,
        activo: adminSede.activo,
      });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public listarSedes = async (req: Request, res: Response): Promise<void> => {
    try {
      const sedes = await this.listarSedesUseCase.ejecutar({
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      });

      res.status(200).json(
        sedes.map((s) => ({
          id: s.id,
          nombre: s.nombre,
        }))
      );
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  public crearSede = async (req: Request, res: Response): Promise<void> => {
    try {
      const { nombre } = req.body ?? {};
      const sede = await this.crearSedeUseCase.ejecutar({
        nombre,
        ejecutor: req.usuario
          ? {
              id: req.usuario.id,
              rol: req.usuario.rol,
              sedeId: req.usuario.sedeId,
              alcanceAdministrador: req.usuario.alcanceAdministrador,
            }
          : undefined,
      });

      res.status(201).json({
        id: sede.id,
        nombre: sede.nombre,
      });
    } catch (error) {
      this.manejarError(error, res);
    }
  };

  private manejarError(error: unknown, res: Response): void {
    if (error instanceof ErrorValidacion) {
      res.status(400).json({ error: error.message });
      return;
    }
    if (error instanceof ErrorNoEncontrado) {
      res.status(404).json({ error: error.message });
      return;
    }
    if (error instanceof ErrorConflicto) {
      res.status(409).json({ error: error.message });
      return;
    }
    if (error instanceof ErrorAccesoDenegado) {
      res.status(403).json({ error: error.message });
      return;
    }
    if (error instanceof ErrorNoAutenticado || error instanceof ErrorAutenticacion) {
      res.status(401).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
}

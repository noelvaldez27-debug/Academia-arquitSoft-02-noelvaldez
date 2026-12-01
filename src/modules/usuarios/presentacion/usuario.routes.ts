import { Router } from 'express';
import { UsuarioController } from './usuario.controller';
import { MiddlewareAutenticacion } from './autenticacion.middleware';
import { RolUsuario } from '../dominio';

/**
 * Rutas REST del módulo Gestión de Usuarios (ADR-008).
 * Define endpoints protegidos con autenticación y autorización por rol.
 */
export function crearRutasUsuario(
  controller: UsuarioController,
  middleware: MiddlewareAutenticacion
): Router {
  const router = Router();

  // POST /login - Iniciar sesión (público)
  router.post('/login', controller.iniciarSesion);

  // POST /estudiantes - Registrar estudiante (Administrador general o de sede)
  router.post(
    '/estudiantes',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.registrarEstudiante
  );

  // POST /docentes - Registrar docente (Solo Administrador general)
  router.post(
    '/docentes',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.registrarDocente
  );

  // PUT/DELETE de vínculo de sede; el caso de uso deriva el alcance de AS de la sesión.
  router.put('/docentes/:id/sedes', middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador), controller.vincularDocenteSede);
  router.delete('/docentes/:id/sedes/:sedeId', middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador), controller.desvincularDocenteSede);
  router.patch('/docentes/:id/sedes/:sedeId/tipo', middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador), controller.cambiarTipoAsignacionDocente);
  router.patch('/docentes/:id/sedes/:sedeId/clasificar', middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador), controller.clasificarAsignacionDocente);
  router.patch('/docentes/:id/curso-principal', middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador), controller.cambiarCursoPrincipalDocente);

  // POST /administradores-sede - Crear cuenta de administrador de sede (Solo Administrador general)
  router.post(
    '/administradores-sede',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.registrarAdministradorSede
  );

  // PATCH /password - Cambiar la propia contraseña (Cualquier rol autenticado)
  router.patch(
    '/password',
    middleware.autenticarParaCambiarPassword,
    controller.cambiarPassword
  );

  // PATCH /correo - Cambiar el propio correo (Solo Administrador general o de sede)
  router.patch(
    '/correo',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.cambiarCorreo
  );

  // GET / - Listar usuarios paginados con filtros (Administrador general o de sede)
  router.get(
    '/',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.listarUsuarios
  );

  // PATCH /:id/desactivar - Desactivar usuario sin borrarlo (Administrador general o de sede)
  router.patch(
    '/:id/desactivar',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.desactivarUsuario
  );

  // PATCH /:id/reactivar - Reactivar usuario inactivo (Administrador general o de sede)
  router.patch(
    '/:id/reactivar',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.reactivarUsuario
  );

  // GET /sedes - Listar sedes existentes (Cualquier administrador)
  router.get(
    '/sedes',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.listarSedes
  );

  // POST /sedes - Crear una nueva sede (Solo Administrador general)
  router.post(
    '/sedes',
    middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador),
    controller.crearSede
  );

  return router;
}

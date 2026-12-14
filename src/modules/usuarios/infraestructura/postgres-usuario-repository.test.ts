import { Pool } from 'pg';
import { PostgresUsuarioRepository } from './postgres-usuario-repository';
import { Usuario, RolUsuario, AlcanceAdministrador } from '../dominio';

describe('PostgresUsuarioRepository (Pool simulado)', () => {
  let mockPool: Partial<Pool>;
  let mockQuery: jest.Mock;

  beforeEach(() => {
    mockQuery = jest.fn();
    mockPool = {
      query: mockQuery,
    };
  });

  it('debe guardar un postulante con sede y carrera', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 10,
          nombre: 'Juan Alumno',
          dni: '12345678',
          correo: '12345678@sofia.edu',
          password_hash: 'hash_123',
          rol: 'POSTULANTE',
          activo: true,
          sede_id: 1,
          carrera: 'MEDICINA',
          alcance_administrador: null,
        },
      ],
    });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const postulante = Usuario.crearPostulante({
      nombre: 'Juan Alumno',
      dni: '12345678',
      correo: '12345678@sofia.edu',
      passwordHash: 'hash_123',
      sedeId: '1',
      carrera: 'MEDICINA',
    });

    const guardado = await repo.guardar(postulante);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO usuarios'),
      [
        'Juan Alumno',
        '12345678',
        '12345678@sofia.edu',
        'hash_123',
        RolUsuario.Postulante,
        true,
        1,
        'MEDICINA',
        null,
        null,
        null,
      ]
    );
    expect(guardado.id).toBe('10');
    expect(guardado.rol).toBe(RolUsuario.Postulante);
    expect(guardado.sedeId).toBe('1');
    expect(guardado.carrera).toBe('MEDICINA');
  });

  it('registra la asignación inicial en la misma sentencia de alta y entrega', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{
      id: 21, nombre: 'Estudiante Sintético', dni: '12345678', correo: '12345678@sofia.edu', password_hash: 'hash-sintetico',
      rol: 'POSTULANTE', activo: true, sede_id: 1, carrera: 'MEDICINA', alcance_administrador: null,
    }] });
    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const estudiante = Usuario.crearPostulante({ nombre: 'Estudiante Sintético', dni: '12345678',
      correo: '12345678@sofia.edu', passwordHash: 'hash-sintetico', sedeId: '1', carrera: 'Medicina' });
    await repo.guardar(estudiante, { administradorId: '8', referencia: 'referencia-sintetica',
      passwordHash: 'hash-sintetico', tipoPassword: 'ALEATORIA', requiereCambio: false });
    expect(mockQuery.mock.calls[0][0]).toContain('INSERT INTO auditoria_credenciales_usuarios');
    expect(mockQuery.mock.calls[0][0]).toContain("SELECT id, $12, 'ASIGNACION_INICIAL' FROM alta");
    expect(mockQuery.mock.calls[0][1]).not.toContain('contraseña-en-claro-sintética');
  });

  it('registra cambios de contraseña en la misma operación y no audita si la versión no coincide', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 7 }] });
    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    await expect(repo.cambiarPassword('7', 2, 'bcrypt-hash-sintetico', 'CAMBIO_OBLIGATORIO')).resolves.toBe(true);
    expect(mockQuery.mock.calls[0][0]).toContain('INSERT INTO auditoria_credenciales_usuarios');
    expect(mockQuery.mock.calls[0][1]).toEqual(['7', 2, 'bcrypt-hash-sintetico', 'CAMBIO_OBLIGATORIO']);

    mockQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(repo.cambiarPassword('7', 1, 'hash-sintetico', 'CAMBIO_VOLUNTARIO')).resolves.toBe(false);
    expect(mockQuery.mock.calls[1][0]).toContain('SELECT id, id, $4 FROM actualizado');
  });

  it('debe guardar un administrador general sin sede', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          nombre: 'Super Admin',
          dni: null,
          correo: 'admin@sofia.edu',
          password_hash: 'hash_admin',
          rol: 'ADMINISTRADOR',
          activo: true,
          sede_id: null,
          carrera: null,
          alcance_administrador: 'GENERAL',
        },
      ],
    });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const admin = Usuario.crearAdministradorGeneral({
      nombre: 'Super Admin',
      correo: 'admin@sofia.edu',
      passwordHash: 'hash_admin',
    });

    const guardado = await repo.guardar(admin);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO usuarios'),
      [
        'Super Admin',
        null,
        'admin@sofia.edu',
        'hash_admin',
        RolUsuario.Administrador,
        true,
        null,
        null,
        AlcanceAdministrador.General,
        null,
        null,
      ]
    );
    expect(guardado.id).toBe('1');
    expect(guardado.alcanceAdministrador).toBe(AlcanceAdministrador.General);
    expect(guardado.sedeId).toBeNull();
  });

  it('debe actualizar un usuario existente', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const admin = Usuario.crearAdministradorGeneral({
      id: '5',
      nombre: 'Admin Actualizado',
      correo: 'nuevo_correo@sofia.edu',
      passwordHash: 'hash_nuevo',
    });

    await repo.actualizar(admin);

    expect(String(mockQuery.mock.calls[0][0])).toContain('UPDATE usuarios');
    expect(String(mockQuery.mock.calls[0][0])).toContain('password_hash = $3::varchar(255)');
    expect(String(mockQuery.mock.calls[0][0])).not.toMatch(/SET[\s\S]*version_sesion\s*=/);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE usuarios'),
      [
        'Admin Actualizado',
        'nuevo_correo@sofia.edu',
        'hash_nuevo',
        true,
        null,
        null,
        5,
      ]
    );
  });

  it('debe fallar al actualizar si el usuario no tiene ID o es invalido', async () => {
    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const sinId = Usuario.crearAdministradorGeneral({
      nombre: 'Admin',
      correo: 'admin@sofia.edu',
      passwordHash: 'hash',
    });

    await expect(repo.actualizar(sinId)).rejects.toThrow(
      'No se puede actualizar un usuario sin identificador.'
    );

    const idInvalido = Usuario.crearAdministradorGeneral({
      id: 'abc',
      nombre: 'Admin',
      correo: 'admin@sofia.edu',
      passwordHash: 'hash',
    });

    await expect(repo.actualizar(idInvalido)).rejects.toThrow(
      'Identificador de usuario no valido: abc'
    );
  });

  it('debe buscar usuario por ID', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 7,
          nombre: 'Docente Maria',
          dni: '88776655',
          correo: '88776655@sofia.edu',
          password_hash: 'hash_docente',
          rol: 'DOCENTE',
          activo: true,
          sede_id: null,
          carrera: null,
          alcance_administrador: null,
        },
      ],
    });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const usuario = await repo.buscarPorId('7');

    expect(usuario?.id).toBe('7');
    expect(usuario?.rol).toBe(RolUsuario.Docente);
    expect(usuario?.dni).toBe('88776655');

    const usuarioInvalido = await repo.buscarPorId('invalido');
    expect(usuarioInvalido).toBeNull();
  });

  it('usa una proyección mínima para autorizar sesiones sin leer DNI ni hash', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{
      id: 7, nombre: 'Docente Sintético', correo: 'docente@example.test', rol: 'DOCENTE', activo: true,
      version_sesion: 3, password_provisional_hasta: null, password_cambio_obligatorio: false,
      sede_id: null, carrera: null, alcance_administrador: null,
    }] });
    const repo = new PostgresUsuarioRepository(mockPool as Pool);

    await expect(repo.buscarParaAutenticacion('7')).resolves.toEqual({
      id: '7', nombre: 'Docente Sintético', correo: 'docente@example.test', rol: RolUsuario.Docente,
      activo: true, versionSesion: 3, passwordProvisionalHasta: null,
      passwordCambioObligatorio: false, sedeId: null, carrera: null, alcanceAdministrador: null,
    });
    const sql = String(mockQuery.mock.calls[0][0]);
    expect(sql).toContain('version_sesion');
    expect(sql).toContain('password_cambio_obligatorio');
    expect(sql).not.toMatch(/\bdni\b|password_hash|condicion|curso_principal_id/i);
    expect(mockQuery.mock.calls[0][1]).toEqual([7]);

    await expect(repo.buscarParaAutenticacion('7x')).resolves.toBeNull();
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('debe buscar usuario por DNI', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 12,
          nombre: 'Alumno Test',
          dni: '12345678',
          correo: '12345678@sofia.edu',
          password_hash: 'hash',
          rol: 'POSTULANTE',
          activo: true,
          sede_id: 2,
          carrera: 'DERECHO',
          alcance_administrador: null,
        },
      ],
    });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const usuario = await repo.buscarPorDni('12345678');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE dni = $1'),
      ['12345678']
    );
    expect(usuario?.id).toBe('12');
    expect(usuario?.dni).toBe('12345678');
  });

  it('debe buscar usuario por correo insensible a mayusculas', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          nombre: 'Admin General',
          dni: null,
          correo: 'admin@sofia.edu',
          password_hash: 'hash',
          rol: 'ADMINISTRADOR',
          activo: true,
          sede_id: null,
          carrera: null,
          alcance_administrador: 'GENERAL',
        },
      ],
    });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const usuario = await repo.buscarPorCorreo('  ADMIN@sofia.edu  ');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE LOWER(correo) = LOWER($1)'),
      ['admin@sofia.edu']
    );
    expect(usuario?.correo).toBe('admin@sofia.edu');
  });

  it('debe verificar si existe un administrador general', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const existe = await repo.existeAdministradorGeneral();
    expect(existe).toBe(true);

    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const noExiste = await repo.existeAdministradorGeneral();
    expect(noExiste).toBe(false);
  });

  it('debe listar usuarios paginados con y sin filtros de rol y sede', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ total: '1' }],
    });
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 10,
          nombre: 'Alumno Hana',
          dni: '11112222',
          correo: '11112222@sofia.edu',
          rol: 'POSTULANTE',
          activo: true,
          sedeId: '1',
          carrera: 'HISTORIA',
          condicion: 'MATRICULADO',
          estado: 'ACTIVO',
          ciclos: [],
          alcance_administrador: null,
        },
      ],
    });

    const repo = new PostgresUsuarioRepository(mockPool as Pool);
    const resultado = await repo.listar({
      rol: RolUsuario.Postulante,
      sedeId: '1',
      pagina: 1,
      limite: 10,
    });

    expect(mockQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('LIMIT $3 OFFSET $4;'),
      [RolUsuario.Postulante, 1, 10, 0]
    );
    expect(resultado.total).toBe(1);
    expect(resultado.pagina).toBe(1);
    expect(resultado.limite).toBe(10);
    expect(resultado.usuarios).toHaveLength(1);
    expect(resultado.usuarios[0].sedeId).toBe('1');
    expect(resultado.usuarios[0]).not.toHaveProperty('passwordHash');
  });

  it('filtra y cuenta antes de paginar, limita resultados y corrige páginas fuera de rango', async () => {
    const query = jest.fn()
      .mockResolvedValueOnce({ rows: [{ total: '2000' }] })
      .mockResolvedValueOnce({ rows: Array.from({ length: 25 }, (_, i) => ({
        id: 1976 + i, nombre: `Estudiante ficticio ${i}`, dni: String(10000000 + i),
        correo: `ficticio${i}@sofia.edu`, rol: 'POSTULANTE', activo: true,
        sedeId: '2', carrera: 'MEDICINA', condicion: 'MATRICULADO', estado: 'ACTIVO', ciclos: [],
      })) });
    const repo = new PostgresUsuarioRepository({ query });
    const resultado = await repo.listar({ rol: RolUsuario.Postulante, sedeId: '2', carrera: 'medicina',
      cicloId: '11111111-1111-4111-8111-111111111111', estado: 'ACTIVO', q: 'Ficticio', pagina: 99, limite: 25 });
    expect(query.mock.calls[0][0]).toContain('SELECT COUNT(*)');
    expect(query.mock.calls[0][0]).toContain('EXISTS (SELECT 1 FROM postulantes_ciclo');
    expect(query.mock.calls[0][1]).toEqual(['POSTULANTE', 2, 'Ficticio', 'MEDICINA', '11111111-1111-4111-8111-111111111111']);
    expect(query.mock.calls[1][0]).toContain('ORDER BY UPPER(BTRIM(u.nombre)) ASC, u.id ASC LIMIT $6 OFFSET $7');
    expect(query.mock.calls[1][1]).toEqual(['POSTULANTE', 2, 'Ficticio', 'MEDICINA', '11111111-1111-4111-8111-111111111111', 25, 1975]);
    expect(resultado).toMatchObject({ total: 2000, pagina: 80, limite: 25 });
    expect(resultado.usuarios).toHaveLength(25);
  });

  it('usa 15 por defecto y orden alfabético estable en el padrón antes de paginar', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '2' }] }).mockResolvedValueOnce({ rows: [] });
    const repo = new PostgresUsuarioRepository({ query });
    const resultado = await repo.listar({ rol: RolUsuario.Postulante });

    expect(query.mock.calls[0][1]).toEqual(['POSTULANTE']);
    expect(query.mock.calls[1][0]).toContain('ORDER BY UPPER(BTRIM(u.nombre)) ASC, u.id ASC LIMIT $2 OFFSET $3');
    expect(query.mock.calls[1][1]).toEqual(['POSTULANTE', 15, 0]);
    expect(resultado.limite).toBe(15);
  });

  it('usa 15 por defecto en listados sin rol', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
    const resultado = await new PostgresUsuarioRepository({ query }).listar();
    expect(query.mock.calls[1][0]).toContain('ORDER BY u.id ASC LIMIT $1 OFFSET $2');
    expect(query.mock.calls[1][1]).toEqual([15, 0]);
    expect(resultado.limite).toBe(15);
  });

  it.each([RolUsuario.Administrador, RolUsuario.Docente])('ordena %s por nombre e ID antes de paginar', async rol => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol, pagina: 1, limite: 15 });
    expect(query.mock.calls[1][0]).toContain('ORDER BY UPPER(BTRIM(u.nombre)) ASC, u.id ASC LIMIT $2 OFFSET $3');
    expect(query.mock.calls[1][1]).toEqual([rol, 15, 0]);
  });

  it('deriva estado de administradores/docentes de la cuenta y filtra estado sin exigir ciclo', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '1' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Administrador, estado: 'ACTIVO' });
    const countSql = String(query.mock.calls[0][0]);
    const listadoSql = String(query.mock.calls[1][0]);
    expect(countSql).toContain('AND u.activo');
    expect(countSql).not.toContain('postulantes_ciclo');
    expect(listadoSql).toContain("WHEN u.rol <> 'POSTULANTE' AND u.activo THEN 'ACTIVO'");
    expect(listadoSql).toContain("WHEN u.rol <> 'POSTULANTE' AND NOT u.activo THEN 'INACTIVO'");
    expect(listadoSql).not.toContain('CASE WHEN u.activo AND EXISTS (SELECT 1 FROM postulantes_ciclo');
    expect(query.mock.calls[0][1]).toEqual(['ADMINISTRADOR']);
  });

  it('filtra docentes inactivos por estado de cuenta aunque no tengan sede o ciclo', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '1' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Docente, estado: 'INACTIVO' });
    expect(query.mock.calls[0][0]).toContain('AND NOT u.activo');
    expect(query.mock.calls[0][0]).not.toContain('postulantes_ciclo');
    expect(query.mock.calls[0][1]).toEqual(['DOCENTE']);
  });

  it('filtra docentes por curso principal antes del conteo y paginación', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '1' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Docente,
      sedeId: '2', cursoPrincipalId: 'biologia', estado: 'ACTIVO' });
    expect(query.mock.calls[0][0]).toContain("u.rol = 'DOCENTE' AND u.curso_principal_id = $3");
    expect(query.mock.calls[0][0]).toContain('AND u.activo');
    expect(query.mock.calls[0][1]).toEqual(['DOCENTE', 2, 'biologia']);
    expect(query.mock.calls[1][0]).toContain('ORDER BY UPPER(BTRIM(u.nombre)) ASC, u.id ASC LIMIT $4 OFFSET $5');
    expect(query.mock.calls[1][1]).toEqual(['DOCENTE', 2, 'biologia', 15, 0]);
  });

  it('filtra docentes por tipo de asignación antes del conteo y devuelve el tipo en cada sede', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '1' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Docente, sedeId: '3',
      tipoAsignacion: 'SEMINARIO_REFUERZO' });
    expect(query.mock.calls[0][0]).toContain("ds_tipo.tipo_asignacion = $3");
    expect(query.mock.calls[0][1]).toEqual(['DOCENTE', 3, 'SEMINARIO_REFUERZO']);
    expect(query.mock.calls[1][0]).toContain("'tipoAsignacion', ds.tipo_asignacion");
    expect(query.mock.calls[1][0]).toContain('ds.tipo_asignacion');
  });

  it('aísla el listado de docentes al vínculo de sede autenticado en PostgreSQL', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Docente, sedeId: '3', sedeVinculadaSoloId: '3' });
    expect(query.mock.calls[0][0]).toContain('EXISTS (SELECT 1 FROM docentes_sedes ds WHERE ds.docente_id = u.id AND ds.sede_id = $2 AND ds.desvinculado_en IS NULL)');
    expect(query.mock.calls[0][1]).toEqual(['DOCENTE', 3]);
    expect(query.mock.calls[1][0]).toContain('AS "cursoPrincipalId"');
    expect(query.mock.calls[1][0]).toContain("'tipoAsignacion', ds.tipo_asignacion");
    expect(query.mock.calls[1][0]).toContain("AS sedes");
    expect(query.mock.calls[1][0]).toContain('WHERE ds.docente_id = u.id AND ds.desvinculado_en IS NULL AND ds.sede_id = $2');
  });

  it('el administrador general mantiene todos los vínculos visibles al filtrar el listado por sede', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Docente, sedeId: '3' });
    const listado = String(query.mock.calls[1][0]);
    expect(listado).toContain('AS sedes,');
    expect(listado).toContain('WHERE ds.docente_id = u.id AND ds.desvinculado_en IS NULL),');
    expect(listado).not.toContain('WHERE ds.docente_id = u.id AND ds.desvinculado_en IS NULL AND ds.sede_id = $2');
  });

  it('clasifica estado con membresía vigente y no etiqueta una recuperación posterior como archivada', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Postulante, estado: 'ARCHIVADO' });
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain("ultima.operacion = 'ARCHIVADO'");
    expect(sql).toContain('ultima.creada_en');
    expect(sql).toContain('pc_estado.desvinculado_en IS NULL');
    expect(sql).toContain('pc_archivado.desvinculado_en >= ultima.creada_en');
  });

  it('limita archivados e inactivos a cuentas desactivadas', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
    const repo = new PostgresUsuarioRepository({ query });
    await repo.listar({ rol: RolUsuario.Postulante, estado: 'ARCHIVADO' });
    expect(String(query.mock.calls[0][0])).toContain('AND NOT u.activo AND NOT EXISTS');
    query.mockClear();
    query.mockResolvedValueOnce({ rows: [{ total: '0' }] }).mockResolvedValueOnce({ rows: [] });
    await repo.listar({ rol: RolUsuario.Postulante, estado: 'INACTIVO' });
    expect(String(query.mock.calls[0][0])).toContain('AND NOT u.activo AND NOT EXISTS');
  });

  it('conserva filtros y orden al exportar sin LIMIT ni OFFSET', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '125' }] }).mockResolvedValueOnce({ rows: [] });
    await new PostgresUsuarioRepository({ query }).listar({ rol: RolUsuario.Postulante, sedeId: '2', q: 'sintético', sinPaginacion: true });
    expect(query.mock.calls[0][1]).toEqual(['POSTULANTE', 2, 'sintético']);
    expect(query.mock.calls[1][1]).toEqual(['POSTULANTE', 2, 'sintético']);
    expect(query.mock.calls[1][0]).toContain('strpos(LOWER(u.nombre)');
    expect(query.mock.calls[1][0]).toContain('ORDER BY UPPER(BTRIM(u.nombre)) ASC, u.id ASC');
    const consultaFinal = String(query.mock.calls[1][0]).split(') ultima ON true')[1];
    expect(consultaFinal).not.toMatch(/\bLIMIT\b|\bOFFSET\b/);
  });
});

  it('aplica el mismo término literal y alcance a total y resultados antes de paginar', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ total: '1' }] }).mockResolvedValueOnce({ rows: [] });
    const repo = new PostgresUsuarioRepository({ query });
    await repo.listar({ q: "O'Connor%_", rol: RolUsuario.Postulante, sedeId: '2', soloArchivados: true, pagina: 2, limite: 10 });
    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining('strpos(LOWER(u.nombre), LOWER($3::text))'), ['POSTULANTE', 2, "O'Connor%_"]);
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('LIMIT $4 OFFSET $5'), ['POSTULANTE', 2, "O'Connor%_", 10, 0]);
    expect(query.mock.calls[1][0]).toContain("AND u.rol = 'POSTULANTE' AND NOT u.activo");
    expect(query.mock.calls[1][0]).not.toContain("O'Connor");
  });

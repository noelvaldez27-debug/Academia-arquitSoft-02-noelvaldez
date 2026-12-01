import request, { Test } from 'supertest';
import { Pool } from 'pg';
import { crearApp } from '../../../compartido/infraestructura';
import { especificacionOpenApi } from '../../../compartido/infraestructura/especificacion-openapi';
import { UsuariosModule } from '../usuarios.module';

type Metodo = 'get' | 'post' | 'put' | 'patch' | 'delete';
interface CapaRouter {
  route?: { path: string; methods: Partial<Record<Metodo, boolean>> };
  handle?: { stack?: CapaRouter[] };
}

const prefijo = '/api/usuarios';

function inventario(capas: CapaRouter[]): string[] {
  return capas.flatMap(({ route, handle }) => {
    if (!route) return inventario(handle?.stack ?? []);
    const ruta = route.path === '/' ? '' : route.path.replace(/:(\w+)/g, '{$1}');
    return Object.keys(route.methods).map(metodo => metodo + ' ' + prefijo + ruta);
  });
}

const operaciones = Object.entries(especificacionOpenApi.paths).flatMap(([ruta, metodos]) =>
  ruta.startsWith(prefijo) ? Object.entries(metodos).map(([metodo, operacion]) => ({
    ruta, metodo: metodo as Metodo, operacion,
  })) : [],
);

describe('Contrato HTTP publicado en OpenAPI (ADR-008, CA-U07)', () => {
  const pool = { query: jest.fn() } as unknown as Pool;
  const usuarios = new UsuariosModule({ pool, jwtSecret: 'jwt-de-prueba' });
  const app = crearApp({ rutasUsuarios: usuarios.router });

  it('documenta exactamente las operaciones del módulo montadas en Express', () => {
    expect(inventario(usuarios.router.stack as unknown as CapaRouter[]).sort()).toEqual(
      operaciones.map(({ metodo, ruta }) => metodo + ' ' + ruta).sort(),
    );
  });

  it('documenta el tamaño predeterminado y las opciones del padrón', () => {
    const parametros = especificacionOpenApi.paths['/api/usuarios']?.get?.parameters ?? [];
    const limite = parametros.find(parametro => 'name' in parametro && parametro.name === 'limite');
    expect(limite).toMatchObject({
      schema: { type: 'integer', default: 15, minimum: 1, maximum: 100 },
      description: expect.stringContaining('10, 15, 25, 50 y 100'),
    });
  });

  it('documenta el filtro de curso principal para listados docentes', () => {
    const parametros = especificacionOpenApi.paths['/api/usuarios']?.get?.parameters ?? [];
    expect(parametros).toContainEqual(expect.objectContaining({
      name: 'cursoPrincipalId', in: 'query', schema: { type: 'string', maxLength: 100 },
    }));
    expect(especificacionOpenApi.paths['/api/usuarios']?.get?.description).toContain('docentes vinculados a su sede');
  });

  it('documenta el filtro y la asignación tipada por sede, incluida la clasificación explícita de legados', () => {
    const parametros = especificacionOpenApi.paths['/api/usuarios']?.get?.parameters ?? [];
    expect(parametros).toContainEqual(expect.objectContaining({ name: 'tipoAsignacion', in: 'query' }));
    const alta = especificacionOpenApi.paths['/api/usuarios/docentes']?.post;
    const asignaciones = alta?.requestBody?.content?.['application/json']?.schema?.properties?.asignacionesSede;
    expect(asignaciones).toMatchObject({ type: 'array', minItems: 1 });
    expect(asignaciones?.items?.properties?.tipoAsignacion?.enum).toEqual(['TITULAR_TEORIA', 'SEMINARIO_REFUERZO']);
    expect(especificacionOpenApi.paths['/api/usuarios/docentes/{id}/sedes/{sedeId}/tipo']?.patch?.responses).toHaveProperty('409');
    expect(especificacionOpenApi.paths['/api/usuarios/docentes/{id}/sedes/{sedeId}/clasificar']?.patch?.description)
      .toContain('No infiere la responsabilidad histórica');
  });

  it('documenta el detalle del ciclo, sus agregados y el alcance por sede', () => {
    const detalle = especificacionOpenApi.paths['/api/usuarios/ciclos/{id}/detalle']?.get;
    expect(detalle?.summary).toContain('agregados históricos');
    expect(detalle?.description).toContain('sede autenticada');
    expect(detalle?.responses).toHaveProperty('403');
    expect(detalle?.responses).toHaveProperty('404');
  });

  it('documenta que la condición de alta se deriva del ciclo y no es entrada manual', () => {
    const alta = especificacionOpenApi.paths['/api/usuarios/estudiantes']?.post;
    const schema = alta?.requestBody?.content?.['application/json']?.schema;
    expect(schema?.properties).not.toHaveProperty('condicion');
    expect(alta?.responses?.['400']?.description).toContain('condición se deriva del ciclo');
  });

  it('documenta el rechazo de la ruta heredada de cambio manual de condición', () => {
    const operacion = especificacionOpenApi.paths['/api/usuarios/estudiantes/{id}/condicion']?.patch;
    expect(operacion?.deprecated).toBe(true);
    expect(Object.hasOwn(operacion ?? {}, 'requestBody')).toBe(false);
    expect(operacion?.responses).toHaveProperty('409');
    expect(operacion?.responses?.['409']?.description).toContain('no se aplicó ningún cambio');
  });

  it('documenta el alcance docente compartido, vínculo por sede y curso solo AG', () => {
    const alta = especificacionOpenApi.paths['/api/usuarios/docentes']?.post;
    expect(alta?.description).toContain('AS también puede crearla');
    expect(alta?.description).toContain('al menos una sede');
    expect(alta?.requestBody?.content?.['application/json']?.schema?.properties?.asignacionesSede).toMatchObject({ type: 'array', minItems: 1 });
    expect(alta?.description).toContain('curso debe coincidir');
    expect(especificacionOpenApi.paths['/api/usuarios/docentes/{id}/sedes']?.put?.description).toContain('sede autenticada');
    expect(especificacionOpenApi.paths['/api/usuarios/docentes/{id}/sedes/{sedeId}']?.delete?.description).toContain('fila se conserva');
    expect(especificacionOpenApi.paths['/api/usuarios/docentes/{id}/curso-principal']?.patch?.description).toContain('Solo AG');
  });

  it.each(operaciones)('$metodo $ruta devuelve la respuesta de autenticación documentada', async ({ metodo, ruta, operacion }) => {
    const rutaReal = ruta.replace(/\{id\}/, '12345678-1234-1234-1234-123456789012');
    const peticion: Test = request(app)[metodo](rutaReal);
    const respuesta = await peticion.expect(401);
    expect(operacion.responses).toHaveProperty('401');
    expect(respuesta.body.error).toEqual(expect.any(String));
    expect(pool.query).not.toHaveBeenCalled();
  });
});

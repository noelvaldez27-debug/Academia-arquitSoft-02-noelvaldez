/** Puerto de consulta que evita que Usuarios acceda directamente a tablas de Banco. */
export interface CatalogoCursosPort {
  existeCursoOficial(id: string): Promise<boolean>;
  listarCursosOficiales?(): Promise<{ id: string; nombre: string }[]>;
}

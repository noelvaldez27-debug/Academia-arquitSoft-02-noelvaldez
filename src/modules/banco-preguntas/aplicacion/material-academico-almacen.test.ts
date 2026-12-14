import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AlmacenArchivosLocal } from '../../../compartido/infraestructura/almacen-archivos-local';
import type { MaterialAcademicoRepository } from './material-academico.port';
import { MaterialAcademicoUseCase } from './material-academico.use-case';

it('CA-BP34c limpia archivos solo cuando no tienen referencias, usando un directorio temporal', async () => {
  const temporal = await mkdtemp(path.join(os.tmpdir(), 'evalua-materiales-'));
  try {
    const almacen = new AlmacenArchivosLocal(temporal);
    const referenciado = 'materiales/2/referenciado.pdf';
    const liberable = 'materiales/2/liberable.pdf';
    await mkdir(path.dirname(path.join(temporal, referenciado)), { recursive: true });
    await Promise.all([
      writeFile(path.join(temporal, referenciado), Buffer.from('%PDF referencia sintética')),
      writeFile(path.join(temporal, liberable), Buffer.from('%PDF archivo sintético')),
    ]);
    const repo = {
      reclamarLimpiezasPendientes: jest.fn().mockResolvedValue([
        { id: 'limpieza-1', materialId: 'material-1', archivoRuta: referenciado },
        { id: 'limpieza-2', materialId: 'material-2', archivoRuta: liberable },
      ]),
      archivoCompartido: jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
      posponerLimpieza: jest.fn().mockResolvedValue(undefined),
      completarLimpieza: jest.fn().mockResolvedValue(undefined),
      reintentarLimpieza: jest.fn().mockResolvedValue(undefined),
    } as unknown as MaterialAcademicoRepository;
    const caso = new MaterialAcademicoUseCase(repo, almacen, {} as never, () => 'id-sintetico', { calcular: () => 'hash-sintetico' });

    await caso.procesarLimpiezasPendientes();

    await expect(readFile(path.join(temporal, referenciado))).resolves.toEqual(Buffer.from('%PDF referencia sintética'));
    await expect(readFile(path.join(temporal, liberable))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(repo.posponerLimpieza).toHaveBeenCalledWith('limpieza-1');
    expect(repo.completarLimpieza).toHaveBeenCalledWith('limpieza-2', 'material-2', true);
  } finally {
    await rm(temporal, { recursive: true, force: true });
  }
});

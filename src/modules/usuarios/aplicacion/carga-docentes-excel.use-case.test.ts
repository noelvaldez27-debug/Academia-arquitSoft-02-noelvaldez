import { AlcanceAdministrador, RolUsuario } from '../dominio/rol-usuario';
import { CargaDocentesExcelUseCase } from './carga-docentes-excel.use-case';
import type { FilaDocenteExcel, PersistenciaCargaDocentesExcel } from './carga-docentes-excel.port';

const fila={numeroFila:2,dni:'90000001',nombre:'Docente Sintético',curso:'Álgebra',tipo:'TITULAR'};
const actor={id:'8',activo:true,rol:RolUsuario.Administrador,sedeId:'2',alcanceAdministrador:AlcanceAdministrador.Sede};
describe('CargaDocentesExcelUseCase',()=>{
  it('fija la sede de AS, clasifica una cuenta nueva y persiste una vista previa',async()=>{
    const filas:FilaDocenteExcel[]=[];const persistencia={crear:jest.fn(async(_id:string,_actor:string,_sede:string|null,_expira:Date,rows:FilaDocenteExcel[])=>filas.push(...rows))} as unknown as jest.Mocked<PersistenciaCargaDocentesExcel>;
    const usuarios={buscarPorDni:jest.fn().mockResolvedValue(null)} as never;
    const docentes={listarSedesActivas:jest.fn().mockResolvedValue([]),listarIdsPorCurso:jest.fn().mockResolvedValue([])} as never;
    const sedes={listarTodas:jest.fn().mockResolvedValue([{id:'2',nombre:'Hana'},{id:'3',nombre:'Urin'}])} as never;
    const cursos={listarCursosOficiales:jest.fn().mockResolvedValue([{id:'algebra',nombre:'Álgebra'}])};
    const lector=jest.fn().mockResolvedValue({filas:[fila],errores:[]});
    const uc=new CargaDocentesExcelUseCase(persistencia,usuarios,docentes,sedes,cursos as never,{} as never,lector,()=> 'id-sintetico',{maxBytes:1024,maxFilas:10});
    const resultado=await uc.previsualizar(Buffer.from('xlsx'),actor);
    expect(lector).toHaveBeenCalledWith(expect.any(Buffer),{sedeObligatoria:false,maxBytes:1024,maxFilas:10});
    expect(filas[0]).toMatchObject({sedeId:'2',sedeNombre:'Hana',cursoPrincipalId:'algebra',categoriaPrevia:'NUEVO'});
    expect(resultado.resumen).toMatchObject({NUEVO:1,ERROR:0});
    expect(persistencia.crear).toHaveBeenCalledTimes(1);
  });
  it('marca como error una fila que intenta indicar otra sede de AS',async()=>{
    let guardadas:FilaDocenteExcel[]=[];const persistencia={crear:jest.fn(async(_i:string,_a:string,_s:string|null,_e:Date,f:FilaDocenteExcel[])=>{guardadas=f;})} as unknown as jest.Mocked<PersistenciaCargaDocentesExcel>;
    const uc=new CargaDocentesExcelUseCase(persistencia,{buscarPorDni:jest.fn()} as never,{listarSedesActivas:jest.fn(),listarIdsPorCurso:jest.fn().mockResolvedValue([])} as never,
      {listarTodas:jest.fn().mockResolvedValue([{id:'2',nombre:'Hana'},{id:'3',nombre:'Urin'}])} as never,
      {listarCursosOficiales:jest.fn().mockResolvedValue([{id:'algebra',nombre:'Álgebra'}])} as never,{} as never,
      jest.fn().mockResolvedValue({filas:[{...fila,sede:'Urin'}],errores:[]}),()=> 'id',{maxBytes:1024,maxFilas:10});
    await uc.previsualizar(Buffer.from('xlsx'),actor);
    expect(guardadas[0]).toMatchObject({categoriaPrevia:'ERROR',detalle:expect.stringContaining('solo puede importar')});
  });
  it('marca el conflicto si ya existe titular activo para el curso y sede',async()=>{
    let guardadas:FilaDocenteExcel[]=[];const persistencia={crear:jest.fn(async(_i:string,_a:string,_s:string|null,_e:Date,f:FilaDocenteExcel[])=>{guardadas=f;})} as unknown as jest.Mocked<PersistenciaCargaDocentesExcel>;
    const docentes={listarIdsPorCurso:jest.fn().mockResolvedValue(['99']),listarSedesActivas:jest.fn().mockResolvedValue([{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA'}])};
    const uc=new CargaDocentesExcelUseCase(persistencia,{buscarPorDni:jest.fn().mockResolvedValue(null)} as never,docentes as never,
      {listarTodas:jest.fn().mockResolvedValue([{id:'2',nombre:'Hana'}])} as never,
      {listarCursosOficiales:jest.fn().mockResolvedValue([{id:'algebra',nombre:'Álgebra'}])} as never,{} as never,
      jest.fn().mockResolvedValue({filas:[fila],errores:[]}),()=> 'id',{maxBytes:1024,maxFilas:10});
    await uc.previsualizar(Buffer.from('xlsx'),actor);
    expect(guardadas[0]).toMatchObject({categoriaPrevia:'CONFLICTO',detalle:'Ya existe un titular activo para este curso y sede.'});
  });
});

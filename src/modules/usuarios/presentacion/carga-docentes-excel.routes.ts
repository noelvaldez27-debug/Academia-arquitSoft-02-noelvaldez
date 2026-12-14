import { Router, type Response } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { RolUsuario, ErrorAccesoDenegado, ErrorConflicto, ErrorNoEncontrado, ErrorValidacion } from '../dominio';
import type { CargaDocentesExcelUseCase } from '../aplicacion/carga-docentes-excel.use-case';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';

export function crearRutasCargaDocentesExcel(uc:CargaDocentesExcelUseCase, auth:MiddlewareAutenticacion, maxMb:number){
  const router=Router(); const admin=auth.requerirRol(RolUsuario.Administrador);
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:Math.floor(maxMb*1024*1024),files:1,fields:0}}).single('archivo');
  router.get('/docentes/excel/plantilla',auth.autenticar,admin,async(req,res)=>{const general=req.usuario?.alcanceAdministrador==='GENERAL';const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Docentes');const headers=general?['DNI','NOMBRE','CURSO','TIPO','SEDE']:['DNI','NOMBRE','CURSO','TIPO'];ws.addRow(headers);ws.views=[{state:'frozen',ySplit:1}];ws.columns=headers.map(header=>({header,width:24}));res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition','attachment; filename="plantilla-docentes.xlsx"');await wb.xlsx.write(res);res.end();});
  router.post('/docentes/excel/previsualizaciones',auth.autenticar,admin,(req,res,next)=>upload(req,res,e=>{if(e){const error=e instanceof multer.MulterError&&e.code==='LIMIT_FILE_SIZE'?`El archivo supera el límite de ${maxMb} MB.`:'No se pudo recibir el archivo Excel. Adjunta un único .xlsx o .xls válido.';res.status(400).json({error});return;}next();}),async(req,res)=>{try{if(!req.file)throw new ErrorValidacion('Adjunta un archivo Excel .xlsx o .xls.');if(!/\.(xlsx|xls)$/i.test(req.file.originalname))throw new ErrorValidacion('La extensión debe ser .xlsx o .xls. Guarda una copia en uno de esos formatos.');res.status(201).json(await uc.previsualizar(req.file.buffer,req.usuario));}catch(e){responder(res,e);}});
  router.get('/docentes/excel/previsualizaciones/:id',auth.autenticar,admin,async(req,res)=>{try{const id=String(req.params.id);uuid(id);const pagina=numero(req.query.pagina,1,10000),limite=numero(req.query.limite,20,100);res.json(await uc.consultar(id,req.usuario,pagina,limite));}catch(e){responder(res,e);}});
  router.post('/docentes/excel/previsualizaciones/:id/confirmar',auth.autenticar,admin,async(req,res)=>{try{const id=String(req.params.id);uuid(id);res.status(202).json(await uc.confirmar(id,req.usuario));}catch(e){responder(res,e);}});
  return router;
}
function numero(v:unknown,def:number,max:number){if(v===undefined)return def;if(typeof v!=='string'||!/^[1-9]\d*$/.test(v)||Number(v)>max)throw new ErrorValidacion('La paginación indicada es inválida.');return Number(v);}
function uuid(id:string){if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))throw new ErrorValidacion('El identificador de vista previa debe ser UUID válido.');}
function responder(res:Response,e:unknown){if(e instanceof ErrorValidacion)res.status(400).json({error:e.message});else if(e instanceof ErrorAccesoDenegado)res.status(403).json({error:e.message});else if(e instanceof ErrorNoEncontrado)res.status(404).json({error:e.message});else if(e instanceof ErrorConflicto)res.status(409).json({error:e.message});else res.status(500).json({error:'No se pudo procesar la carga de docentes.'});}

import { Pool } from 'pg';
import { AlmacenArchivos } from '../../compartido/aplicacion/almacen-archivos';
import { ServicioIA } from '../../compartido/aplicacion/servicio-ia';
import { ServicioIASimulado } from '../../compartido/infraestructura/servicio-ia-simulado';
import { ExtraerTextoUseCase } from './aplicacion/extraer-texto.use-case';
import { ProcesarSeparataUseCase } from './aplicacion/procesar-separata.use-case';
import { ExtractorDocxAdapter } from './infraestructura/extractor-docx.adapter';
import { ExtractorPdfAdapter } from './infraestructura/extractor-pdf.adapter';
import { PostgresPreguntaRepository } from './infraestructura/postgres-pregunta-repository';
import { PostgresSeparataRepository } from './infraestructura/postgres-separata-repository';
import { RabbitmqSeparataAdapter } from './infraestructura/rabbitmq-separata.adapter';
import { SeparataWorker } from './infraestructura/separata.worker';
import { ProcesarEntregaPreguntasUseCase } from './aplicacion/procesar-entrega-preguntas.use-case';
import { PostgresEntregaPreguntasRepository } from './infraestructura/postgres-entrega-preguntas-repository';
import { RabbitmqEntregaPreguntasAdapter } from './infraestructura/rabbitmq-entrega-preguntas.adapter';
import { EntregaPreguntasWorker } from './infraestructura/entrega-preguntas.worker';
import { PostgresEntregaAdministrativaPdfRepository } from './infraestructura/postgres-entrega-administrativa-pdf.repository';
import { RabbitmqEntregaAdministrativaPdfAdapter } from './infraestructura/rabbitmq-entrega-administrativa-pdf.adapter';
import { ProcesarEntregaAdministrativaPdfUseCase } from './aplicacion/procesar-entrega-administrativa-pdf.use-case';
import { ExtractorPdfAdministrativoAdapter } from './infraestructura/extractor-pdf-administrativo.adapter';
import { TesseractOcrAdapter } from './infraestructura/tesseract-ocr.adapter';
import { Sha256ContenidoAdapter } from './infraestructura/sha256-contenido.adapter';
import { PostgresMaterialExtraccionRepository } from './infraestructura/postgres-material-extraccion.repository';
import { ProcesarExtraccionMaterialUseCase } from './aplicacion/procesar-extraccion-material.use-case';
import { PostgresSeleccionSimulacroRepository } from './infraestructura/postgres-seleccion-simulacro.repository';

export function crearWorkerSeparatas(pool: Pool, almacen: AlmacenArchivos, ia: ServicioIA, generarId: () => string) {
  const extraer = new ExtraerTextoUseCase({
    'application/pdf': new ExtractorPdfAdapter(),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': new ExtractorDocxAdapter(),
  }, ia);
  const procesar = new ProcesarSeparataUseCase(
    new PostgresSeparataRepository(pool), new PostgresPreguntaRepository(pool), almacen, extraer, ia, generarId,
  );
  const separatas = new SeparataWorker(pool, new RabbitmqSeparataAdapter(pool), procesar);
  const pdfAdministrativoHabilitado = process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true';
  const repoMateriales=new PostgresMaterialExtraccionRepository(pool);
  const procesarMateriales=new ProcesarExtraccionMaterialUseCase(repoMateriales,almacen,{
    'application/pdf':new ExtractorPdfAdministrativoAdapter(new TesseractOcrAdapter()),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document':new ExtractorDocxAdapter(),
  },new TesseractOcrAdapter(),generarId);
  const entregas=new EntregaPreguntasWorker(pool,new RabbitmqEntregaPreguntasAdapter(pool),
    new ProcesarEntregaPreguntasUseCase(new PostgresEntregaPreguntasRepository(pool),almacen,{
      'application/pdf':new ExtractorPdfAdapter(),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document':new ExtractorDocxAdapter(),
    },generarId),pdfAdministrativoHabilitado?new RabbitmqEntregaAdministrativaPdfAdapter(pool):undefined,
    pdfAdministrativoHabilitado?new ProcesarEntregaAdministrativaPdfUseCase(new PostgresEntregaAdministrativaPdfRepository(pool),almacen,
      new ExtractorPdfAdministrativoAdapter(new TesseractOcrAdapter()),new Sha256ContenidoAdapter(),generarId):undefined,
    repoMateriales,procesarMateriales,new PostgresSeleccionSimulacroRepository(pool,generarId,new ServicioIASimulado()));
  return {
    ejecutar: async (): Promise<never> => {
      await Promise.all([separatas.ejecutar(), entregas.ejecutar()]);
      throw new Error('Los workers finalizaron inesperadamente.');
    },
  };
}

import express, { Application, Request, Response, Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { especificacionOpenApi } from './especificacion-openapi';

export interface OpcionesServidor {
  rutasUsuarios?: Router;
  rutasBancoPreguntas?: Router;
  rutasRanking?: Router;
  rutasRendicion?: Router;
  rutasResultados?: Router;
  rutasAnalitica?: Router;
  rutasOpenApiAdicionales?: Record<string, object>;
}

export function crearApp(opciones?: OpcionesServidor): Application {
  const app = express();

  // El cuerpo ampliado solo admite imágenes acotadas en revisión/versionado de preguntas.
  app.use('/api/banco-preguntas/entregas/:id/propuestas/:propuestaId/validar', express.json({ limit: '2mb' }));
  app.use('/api/banco-preguntas/preguntas/:id/versiones', express.json({ limit: '2mb' }));
  app.use('/api/banco-preguntas/importaciones-examen-pdf/:id/revision', express.json({ limit: '8mb' }));
  app.use('/api/banco-preguntas/importaciones-examen-pdf/:id/confirmar', express.json({ limit: '256kb' }));
  app.use('/api/banco-preguntas/simulacros/:simulacroId/preguntas-texto', express.json({ limit: '2mb' }));
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  if (opciones?.rutasUsuarios) {
    app.use('/api/usuarios', opciones.rutasUsuarios);
  }

  if (opciones?.rutasBancoPreguntas) app.use('/api/banco-preguntas', opciones.rutasBancoPreguntas);
  if (opciones?.rutasRanking) app.use('/api/v1/rankings', opciones.rutasRanking);

  if (opciones?.rutasRendicion) app.use('/api/v1/examenes', opciones.rutasRendicion);
  if (opciones?.rutasResultados) app.use('/api/v1/resultados', opciones.rutasResultados);
  if (opciones?.rutasAnalitica) app.use('/api/v1/analitica', opciones.rutasAnalitica);

  const documentacion = {
    ...especificacionOpenApi,
    paths: { ...especificacionOpenApi.paths, ...opciones?.rutasOpenApiAdicionales },
  };
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(documentacion));

  return app;
}

import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { ServicioIA } from '../../compartido/aplicacion/servicio-ia';
import { crearConsultaNombresCursos, crearConsultaPreguntasHistoricas } from '../banco-preguntas';
import { crearConsultaIntentosCerrados } from '../rendicion-examen';
import type { ConsultaResultadosInterna } from '../resultados';
import type { MiddlewareAutenticacion } from '../usuarios';
import { ConsultarHistorialUseCase } from './aplicacion/consultar-historial.use-case';
import { ConsultarEstadisticasUseCase } from './aplicacion/consultar-estadisticas.use-case';
import { GenerarRecomendacionUseCase } from './aplicacion/generar-recomendacion.use-case';
import { PostgresRecomendacionRepository } from './infraestructura/postgres-recomendacion-repository';
import { crearRutasAnalitica } from './presentacion/analitica.routes';
import type { ProveedorRecomendacion } from './aplicacion/generar-recomendacion.use-case';

import type { CacheConsultas } from '../../compartido/aplicacion/cache-consultas.port';
import type { ServicioConsultaUsuarios } from '../usuarios';

export class AnaliticaModule {
  readonly rutas;

  constructor(pool: Pool, auth: MiddlewareAutenticacion,
    resultados: ConsultaResultadosInterna & { paraAnalitica: ConstructorParameters<typeof ConsultarEstadisticasUseCase>[0] },
    consultarAlcanceDocente: ServicioConsultaUsuarios['consultarAlcanceDocente'],
    ia?: Pick<ServicioIA, 'recomendar'>, cacheConsultas?: CacheConsultas,
    nombresSimulacros: (ids: string[]) => Promise<{ id: string; nombre: string }[]> = async () => [],
    proveedorRecomendacion: ProveedorRecomendacion = 'DESCONOCIDO') {
    const intentos = crearConsultaIntentosCerrados(pool);
    const preguntas = crearConsultaPreguntasHistoricas(pool);
    const historial = new ConsultarHistorialUseCase(resultados.porPostulante, intentos, nombresSimulacros);
    const recomendacion = new GenerarRecomendacionUseCase(
      historial, new PostgresRecomendacionRepository(pool),
      ids => createHash('sha256').update(JSON.stringify(ids)).digest('hex'),
      crearConsultaNombresCursos(pool, cacheConsultas), preguntas,
      ia && (cursos => ia.recomendar(cursos.map(curso => curso.nombre),
        cursos.map(({ desempeno, temas }) => ({ desempeno, temas })))),
      () => console.error('Fallo del proveedor de recomendaciones de Analitica.'),
      proveedorRecomendacion,
    );
    const estadisticas = new ConsultarEstadisticasUseCase(resultados.paraAnalitica, intentos, preguntas, consultarAlcanceDocente);
    this.rutas = crearRutasAnalitica(auth, historial, recomendacion, estadisticas);
  }
}

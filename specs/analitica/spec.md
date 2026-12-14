# SDD · Analítica del Estudiante

SDD aprobada por el usuario. Alcance del Sprint 2: backend REST y datos para gráficos.

## Trazabilidad

- HU08, RF09 y RF11 requieren conservar el historial entre ciclos y mostrar desempeño por curso y evolución individual.
- HU09 y RF13 requieren identificar cursos débiles y generar recomendaciones de refuerzo. C4 niveles 1–3 y el diseño de patrones contemplan IA. ADR-010 y RC14 exigen usar ServicioIA y su adaptador simulado en pruebas.
- HU10 y RF12 requieren tasas de error grupales por pregunta y tema para docentes. La SDD del módulo 5 cubre agregados por curso asignado, pero no acredita el cumplimiento de RF12. RF12 se implementa en Analítica. Los temas sin evidencia histórica se identifican como no clasificados.
- RF20, AC04, RC15 y RC16 rigen autenticación, acceso, sede y conservación del historial. El acceso a reportes existentes se conserva bajo sus reglas actuales.
- ADR-001, ADR-002 y ADR-008 rigen límites modulares, capas y API REST. RC07 y ADR-015 rigen datos definitivos y migraciones. RC05 y RC06 asignan Redis a la rendición y RabbitMQ a puntajes y rankings. C4 nivel 3 describe tanto consulta de resultados disponibles como acceso a tablas propias de Analítica. El diseño de patrones plantea Observer cuando sea necesario. Analítica consulta las estadísticas y persiste las recomendaciones y su trazabilidad.
- AC01 protege la entrega de la nota individual. AC02, AC03 y AC08 orientan la disponibilidad, el costo y el crecimiento. AC05 exige preservar límites modulares. AC06 orienta la estructura de datos de los gráficos del Sprint 3. La validación integral con k6 corresponde a una fase posterior.
- El diseño interno no detalla el módulo 6. La composición propuesta en src/modules/analitica/ conecta los puertos de aplicación con adaptadores de infraestructura y rutas Express. El dominio contiene las reglas estadísticas aprobadas y la raíz de composición inyecta los contratos públicos.

## Fuentes y límites

| Propietario | Contrato o dato verificado | Uso propuesto |
| --- | --- | --- |
| Usuarios | MiddlewareAutenticacion, roles y consulta pública de usuarios | Identidad del JWT y verificación de cuenta activa. La sede actual no sustituye una sede histórica faltante. |
| Resultados | ConsultaResultadosInterna.porPostulante y porSimulacro, paginados por examenId de 100 en 100 | Nota definitiva en centésimos, conteos por curso y corrección congelada por pregunta. Para la evolución falta fecha de cierre. La salida individual omite el detalle por pregunta. |
| Rendición | consultasReportes.porSimulacro, con inicio, cierre y dimensiones históricas si existen | Cierre del intento como fecha del historial. Para el historial individual se propone una consulta pública por lote de IDs de examen, limitada al postulante. |
| Banco de Preguntas | ConsultaSimulacros y claves congeladas. Banco ya controla asignaciones docentes por curso | Metadatos del simulacro y nombres de curso si están disponibles por contrato público. Para RF12 se conserva la versión congelada de cada pregunta y se añade la referencia de tema en nuevas versiones cuando haya clasificación verificable. Analítica no consume claves. |
| Ranking y Reportes | Ranking definitivo y reportes con autorización propia. Sin contrato público de datos para Analítica | No se requiere para la consulta individual. Los agregados docentes existentes siguen sujetos a sus asignaciones. |

Se reutilizan la nota de 0 a 1000, los conteos congelados y la regla de cero puntos para errores y omisiones. Se aplica el mismo criterio a libres y matriculados. Los cambios posteriores del Banco no recalifican los intentos. No se generan inscripciones ni dimensiones históricas.

La matrícula derivada por HU27/RF33 se refleja en Analítica únicamente a través de las dimensiones congeladas por Rendición. Analítica no infiere ni reescribe condiciones para intentos existentes.

## Reglas aprobadas

### Revisión de autorización docente por sede

Las consultas docentes se limitan al curso único asignado y a sedes actualmente vinculadas, con alcance validado por el backend. Desvincular una sede corta su acceso futuro sin borrar estadísticas ni modificar intentos históricos. Las consultas del administrador de sede siguen restringidas a la sede autenticada. Implementación y pruebas se registran en tarea aditiva 9.

La ruta docente obtiene curso y sedes activas desde el puerto público de Usuarios. Sin vínculo activo se deniega; por defecto solo agrega intentos de las sedes actualmente vinculadas y un `sedeId` explícito fuera de ese conjunto produce 403. Las dimensiones congeladas de intentos anteriores no se modifican.

Implementación task9/task52: cada consulta docente valida cuenta activa, curso principal y vínculos actuales desde el puerto Usuarios. Pruebas sintéticas deniegan cuenta inactiva, docente sin curso/sede y filtro de sede ajeno, preservando los agregados históricos autorizados.

1. **Historial.** Una observación por simulacro válido y calificado, ordenada por cierre del intento. Incluye simulacro, fecha, nota definitiva de 0 a 1000 y conteos de respuestas. Sin calificaciones, la lista queda vacía. La primera versión ofrece evolución por simulacro.
2. **Desempeño.** Calcular correctas sobre correctas más incorrectas más omitidas. Sumar los conteos de cada curso antes de dividir para dar igual peso a cada pregunta. Mostrar dos decimales con mitad hacia arriba. Omitir cursos sin evaluaciones y conservar el cero de los cursos evaluados sin aciertos. Las estadísticas se basan en resultados y cursos congelados.
3. **Prioridades.** Seleccionar hasta tres cursos con al menos cinco evaluaciones y menos del 60 % de aciertos. Comparar fracciones exactas antes de redondear, ordenar por porcentaje ascendente, mayor número de evaluaciones e ID estable. Distinguir evidencia insuficiente de ausencia de prioridades. La selección no modifica la nota ni define aprobación, fortalezas o probabilidad de ingreso.
4. **Recomendaciones.** Generar por solicitud explícita, con ServicioIA y solo datos académicos mínimos. Gemini redacta refuerzo, repaso y ejercicios a partir de prioridades calculadas en el backend. Sin proveedor disponible o con respuesta inválida, usar plantilla local y declarar el origen. Aplicar tiempos de espera, registrar fallos sin datos sensibles y deduplicar solicitudes concurrentes. Reutilizar por postulante, huella de resultados definitivos y versión de reglas. Persistir fecha, huella, versión, cursos seleccionados, contenido, origen y vigencia. Un nuevo resultado invalida la recomendación para la siguiente solicitud. Toda prueba utiliza IA simulada. Una llamada real durante desarrollo requiere autorización explícita.
5. **RF12.** Agrupar intentos definitivos por pregunta en su versión histórica y por tema histórico dentro de su curso. Ofrecer filtros por simulacro, curso, tema y sede histórica. Contar exposiciones válidas, aciertos, errores y omisiones, y dividir cada conteo por el total de exposiciones en su grupo. Las omisiones tienen su propia tasa. Conservar registros sin tema bajo la clasificación desconocida. No reconstruir temas usando el Banco actual o IA. Separar versiones con cambios relevantes en contenido o clave. No exponer claves ni respuestas individuales.
6. **Autorización.** Postulante con acceso a historial, evolución, desempeño y recomendación propios. Docente con agregados de sus cursos asignados. Administrador de sede con agregados de su sede histórica, excluyendo sede desconocida. Administrador general con agregados de todas las sedes, incluida información histórica incompleta identificada como tal. Los administradores no reciben analítica individual ni recomendaciones.
7. **Actualización.** Los nuevos resultados aparecen en la siguiente consulta. Consultar fuentes definitivas mediante operaciones por lote y sin recalificar. Usar tablas de Analítica para recomendaciones, sin proyección estadística, Redis o worker adicional en esta versión.

## Criterios de aceptación

El catálogo de temas pertenece al Banco. Cada tema tiene ID estable, curso, nombre único dentro del curso y estado activo. El administrador general gestiona el catálogo. La asignación es opcional y conserva los permisos y la revalidación de preguntas y propuestas. El congelamiento conserva el ID y nombre verificados en ese momento. Las versiones antiguas sin tema se informan como no clasificadas. RF13 puede utilizar los temas históricos disponibles como contexto académico complementario.

- CA-AE01 (HU08, RF09, RF11). Con cero, uno o varios simulacros se devuelve el historial propio con orden y fechas verificables. Los puntajes coinciden con Resultados, incluidos 0 y 1000. Se pueden consumir las series desde el futuro frontend.
- CA-AE02 (HU08, RF11). Los conteos y porcentajes por curso respetan las reglas aprobadas. Se prueban denominadores distintos, redondeo, ceros y cursos sin evaluación. Editar el Banco no altera estadísticas históricas.
- CA-AE03 (HU09, RF13). Las debilidades y recomendaciones se ajustan a los criterios aprobados y funcionan con el adaptador simulado. Se comprueban el umbral, el mínimo de evidencia, los desempates, la ausencia de prioridades, la renovación, la concurrencia y el mecanismo alternativo.
- CA-AE04 (RF20, AC04, RC15). Se valida el rol y el propietario en el servidor y se comprueban cuentas inactivas, accesos ajenos y permisos por sede y curso cuando apliquen. Las respuestas no incluyen claves ni datos personales ajenos al uso.
- CA-AE05 (HU10, RF12). Los roles autorizados reciben tasas agrupadas por curso, pregunta y tema dentro de su alcance histórico. Se verifican versiones, filtros y restricciones docentes. Se conserva el aislamiento y se distingue la falta de metadatos históricos.
- CA-AE06 (AC01, AC05, AC08). Un resultado nuevo aparece conforme a la estrategia aprobada, sin duplicaciones. Se documentan rutas en OpenAPI, regresión Jest y métricas reales, y se comprueban los flujos críticos en Docker Compose con IA simulada. Objetivos locales de cobertura: 80 % de líneas y 70 % de ramas.
- CA-AE07 (HU33, RF39). Los filtros e historial muestran el nombre descriptivo de cada simulacro cuando corresponde y conservan la referencia interna y todos los datos históricos, métricas y snapshots.
- CA-AE10 (HU48, RF61). Desgloses DEMO muestran conteos/tasa por curso; solo la ruta propia por simulacro DEMO puede incorporar esa evidencia a una recomendación aislada. Las agregaciones ordinarias siguen excluyendo demos; temas deben ser verificables y el proveedor queda identificado sin inferirlo en datos históricos.

## API implementada

- GET /api/v1/analitica/mi-historial devuelve evolución y desempeño por curso del postulante autenticado.
- POST /api/v1/analitica/mi-recomendacion obtiene o genera la recomendación vigente del postulante autenticado.
- POST /api/v1/analitica/mi-recomendacion/demostracion/{simulacroId} obtiene una recomendación separada solo para una calificación DEMO propia y no añade sus métricas al historial/agregados ordinarios.

### CA-AE10 · resultado DEMO y recomendación aislada (RF61/HU48)
La nota individual muestra por curso aciertos, errores, omisiones y tasa de acierto derivada de conteos. Un endpoint separado verifica el intento/resultado propio y la marca persistida DEMO, y construye el contexto solo con ese simulacro. Los temas se mencionan solo si aparecen en el snapshot exacto. El proveedor se identifica como SIMULADO, GEMINI, LOCAL o DESCONOCIDO; no se envía contenido al proveedor hasta que Gemini real sea autorizado expresamente. Registros históricos de proveedor conservan estado DESCONOCIDO, sin inferencias.
- GET /api/v1/analitica/estadisticas devuelve agregados por curso, tema y versión de pregunta. Los filtros son simulacroId, cursoId, temaId y sedeId. El valor sin-clasificar filtra temas desconocidos. Las referencias públicas de versión son los simulacros congelados correspondientes, agrupados por contenido y clave. La huella de agrupación permanece interna.
- En Banco, GET y POST /api/banco-preguntas/cursos/{cursoId}/temas listan o crean temas. PUT /api/banco-preguntas/temas/{id} renombra y PATCH /api/banco-preguntas/temas/{id}/desactivar desactiva. Los flujos existentes de preguntas y revisión aceptan temaId opcional.

La migración 015 incorpora el catálogo y verifica la asignación en la escritura, con bloqueo de la fila del tema durante la validación. La migración 016 guarda las recomendaciones por postulante, huella y versión de reglas. La vigencia se determina comparando la huella de los intentos definitivos y la versión actual de las reglas. La generación usa un bloqueo transaccional por clave para deduplicar solicitudes. No se comparten IDs personales con el proveedor.

## Validación local

- TypeScript compiló y Jest aprobó 428 pruebas en 87 suites. Cobertura de Analítica: 98,35 % de líneas (238/242) y 85,71 % de ramas (108/126). Cobertura global: 89,69 % de líneas y 83,03 % de ramas.
- El proyecto Compose aislado aplicó las migraciones y ejecutó `pruebas/verificar-analitica-compose.cjs` con el proveedor simulado y con plantillas locales. Se comprobaron compatibilidad de versiones anteriores, nombres históricos tras edición y desactivación, restricciones de tema por curso y estado, RF12 con permisos JWT, llegada de resultados definitivos, generación concurrente y renovación de RF13.
- La compatibilidad se comprobó en un esquema transaccional aislado que aplica las migraciones 001–014, inserta una versión previa sin tema y luego aplica las migraciones 015–016.
- GitHub Actions aprobó la compilación con Node.js 20 y Jest con cobertura para el commit de implementación `e021a2d`. [Ejecución 45702048073](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45702048073)
- El recorrido con IA simulada verificó el origen `ia` y el recorrido con plantillas deterministas verificó el origen `local`. El proveedor Gemini real queda fuera de la evidencia.

## Integraciones y límites históricos

- Banco de Preguntas posee el catálogo de temas y conserva el identificador y nombre con la pregunta congelada. Los cambios de nombre, clasificación o estado se mantienen separados de las versiones ya congeladas.
- Rendición expone los cierres de intentos y su sede histórica mediante consultas por lote. Resultados expone páginas de calificaciones definitivas con filtro opcional por simulacro. Analítica usa los conteos ya calculados y conserva el puntaje original.
- Los registros previos sin tema verificable contribuyen a las estadísticas por pregunta y curso cuando esos datos existen. Para los agregados por tema se muestran como no clasificados. Una sede histórica desconocida solo aparece en consultas sin filtro de sede y dentro de los permisos aplicables.

## Adenda aprobada · interfaz de Analítica docente

La vista docente muestra su curso principal como solo lectura, limita el filtro de sedes a sus vínculos vigentes y usa nombres comprensibles de simulacro. Las vistas por curso, tema y pregunta mantienen los snapshots y clasificaciones históricas; no se obtienen temas ni preguntas de otro curso. La UI simplifica entradas sin reemplazar controles de autorización del backend.

### Adenda HU33/RF39 — nombres en Analítica

Historial, filtros y referencias de simulacro mostrarán el nombre descriptivo asociado cuando la consulta lo exponga. El identificador permanece disponible como referencia técnica; datos, métricas y snapshots existentes no se modifican. Analítica obtiene el nombre por contrato público, sin consultar tablas privadas de Banco.

## Revisión de análisis: analítica por sede y simulacro · RF45

- **CA-AE08 (aprobado):** historial, agregados, filtros y recomendaciones respetan sede, curso y simulacro autorizados en backend; docentes quedan limitados a curso principal y sedes vigentes. Métricas, snapshots, cálculo histórico y privacidad de claves no cambian; distintos IDs de simulacro no se presentan como comparables. La historia sin procedencia verificable se preserva no clasificada y sin sede inferida.

### CA-AE08 aprobado · analítica por sede/simulacro

Historial, métricas, filtros y recomendaciones respetan sede, curso y simulacro autorizados en servidor; docente requiere cuenta activa, curso principal y sedes vigentes. Se conservan escala, snapshots, cálculos y claves protegidas. No se comparan IDs de examen distintos; registros antiguos sin procedencia quedan sin clasificar y no se asignan arbitrariamente.

### Estado vigente de RF45 · análisis actualizado

Se confirma autorización por sede/curso/simulacro, conservación de historia, escala y snapshots, y no comparar exámenes distintos. Analítica solicita a Resultados páginas con filtro de simulacro/sede y verifica la sede contra el cierre exacto del intento. Los registros históricos sin origen probado no reciben sede inferida y las métricas originales no se recalculan.

### Adaptación al flujo académico semanal · CA-AE09 completado

**CA-AE09 / RF50, RF53–54:** Analítica se calcula desde resultados persistidos y metadatos de preguntas del snapshot publicado exacto asociado a cada `simulacroId`. Conserva escala, filtros e historia por sede/curso/simulacro y no compara IDs distintos. Obtiene el snapshot por la API pública de Banco; la proyección histórica se limita a enunciado, alternativas y tema necesarios para agrupar métricas. No consulta claves, borradores, documentos originales ni propuestas de extracción, y no expone contenido de preguntas en respuestas de Analítica. El seguimiento semanal pertenece a Banco.

### Banco 41 · privacidad y procedencia del snapshot

La consulta de preguntas históricas parte de `versiones_simulacro.preguntas`, no del banco editable. El adaptador de Banco proyecta únicamente los campos visibles requeridos por Analítica y calcula una huella interna de esos campos sin transportar ni usar la clave. Rendición sigue siendo la fuente del cierre/participación y Resultados la fuente de puntajes. Los roles, curso y sede se validan antes de agregar datos; historia sin procedencia demostrable conserva las reglas vigentes.

### Recomendación específica para simulacros de demostración · CA-AE03 / RF61
La recomendación DEMO es explícita, owner-only y separada de agregados de evaluaciones ordinarias. Conserva proveedor/procedencia; los registros históricos quedan `DESCONOCIDO` y no se infiere Gemini. La migración 061 se aplicó localmente tras backup verificado. La ruta está en OpenAPI; una solicitud sin token devuelve 401. El adaptador simulado y las pruebas no realizan llamadas externas. Pendiente validar la respuesta autorizada del titular DEMO y contrastar las recomendaciones con los resultados pertinentes.

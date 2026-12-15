# Sprint 2: Implementación y validación de la arquitectura de software

### Rendimiento de inicio · diagnóstico fase 1 · 2026-12-15

Se instrumentó optativamente el contexto HTTP, el pool, las transacciones y
las consultas de bloqueo del inicio en la campaña aislada. El lanzador conserva
la conciliación con código 99 y mantiene el fallo del umbral. La prueba
PostgreSQL verifica inicio concurrente único, permisos de sede y propietario,
recuperación, snapshot de 100 preguntas y coordinación con el cierre. Pasaron
5 suites/13 pruebas focalizadas, 4 pruebas Node y 5 casos PowerShell.
La equivalencia de proyección se comprobó en estado estable; el flujo
productivo permanece intacto. Véase `pruebas/carga/uso-k6.md`.
No se ejecutó una nueva carga masiva ni se modificó AWS.

### Banco 51 · estado de implementación al 2026-12-12

Se añadieron los modos persistidos `IA` y `DETERMINISTA`, checkpoint de resultado por curso (máximo tres intentos), selección simulada por curso con referencias efímeras y revalidación PostgreSQL antes de guardar. Se conserva el selector determinista para solicitudes previas; el modo IA del worker Banco usa solo `ServicioIASimulado`. El adaptador Gemini reconoce un contrato de IDs existente, pero falla cerrado por defecto y no está conectado a esta cola. No se envían datos académicos externamente. La migración aditiva 053 crea modo/proveedor y resultados por curso.

Validación focalizada previa: 6 suites/24 pruebas PASS y build PASS. Evidencia PostgreSQL informada por el usuario contra `evalua_net_test`: 1 suite/10 pruebas PASS, 37.118 s. El fixture crea un esquema independiente por escenario y cubre RF50, selección simulada, conservación manual, reintentos, pool insuficiente (RV 0 candidatas y los otros 16 cursos suficientes), idempotencia/concurrencia, retiros/auditoría, reemplazo, snapshots y revalidación de vigencia. Las migraciones pertinentes se aplicaron solo en esquemas temporales; `git diff --check` PASS. Banco 51 queda cerrado únicamente para `IA` simulada y modo determinista. No hubo llamadas reales a Gemini. La autorización/activación y validación con proveedor real permanecen pendientes de RC17/RF53.

### Banco 52 · selección inteligente de Actualidad · 2026-12-12

Implementación Banco 52 en Sprint 2 como continuación de RF50 y la selección asíncrona existente. Se usa checkpoint separado para Actualidad —sin incorporarla al catálogo de 17 cursos— en el job/outbox/worker. El flujo conserva selección manual, completa solo déficits, valida candidatas vigentes por sede y congela 96–100; soporta `IA` simulada y `DETERMINISTA` explícitos, límite de tres intentos y bloqueo por insuficiencia. La migración aditiva 055 añade ámbito geográfico nullable. RF50/CA-BP25 no fijan cuotas por ámbito: el metadato solo aporta cobertura cuando el AS lo clasifica explícitamente; históricos permanecen NULL, AS clasifica su sede y AG conserva lectura. Los selectores favorecen variedad temática/geográfica cuando hay datos, sin excluir registros no clasificados. Gemini real permanece bloqueado.

Validación inicial Codex 2026-12-12 (histórica, previa a la autorización de acceso local): 6 suites/24 PASS; las 15 pruebas PostgreSQL fueron omitidas. Esta evidencia queda supersedida por la ejecución real registrada más abajo; la migración 054 nunca se aplicó a la base principal.

Seguimiento de fixture 2026-12-12: se corrigió el rango accidental 7–10, que generaba `actualidad-10` —válida según todas las reglas— fuera del pool previsto de siete, se añadió una aserción de identidades exactas y se sembró el borrador determinista faltante. La hipótesis inicial de doble conversión fue descartada tras instrumentación; la causa SQL confirmada y validación final aparecen en la evidencia siguiente.

Validación integral Banco 52 2026-12-12: PostgreSQL aislado ejecutó 2 suites/17 pruebas PASS con migraciones 054/055 en schemas efímeros, clasificando datos legados sin asignarles ámbito por defecto y validando sede, versionado y datos que recibe el selector. Las pruebas focalizadas pasaron 8 suites/37, el build backend y `git diff --check` PASS. SQLSTATE `22023` documentado arriba fue corregido en la subetapa previa con `jsonb_array_elements_text`; no quedan llamadas repetidas ante esa respuesta válida. No se usó Gemini real ni se aplicaron migraciones operativas. Banco 52 se cierra para modos simulado/determinista; la autorización y validación del proveedor real siguen pendientes por RC17/RF53. Banco 53 no se inició.

### Evidencia consolidada posterior a la exposición · 2026-12-01

Rendición task14 y Frontend F3.4 se completan técnicamente: integraciones PostgreSQL aisladas de programación/snapshot 2/2, HTTP Rendición 2/2, OpenAPI Banco 2/2, Playwright Banco 4/4 escritorio/móvil y Jest/compilaciones focalizadas aprobados. Se ajustaron fixtures para incluir `sede_id`, existente desde migración 029, y para mantener sede/ventana estables en el mock HTTP. No se aplicó migración 035 a la base operativa. Las integraciones PostgreSQL de Resultados y Banco mencionadas antes fueron reportadas por el usuario y no se repitieron.

F5.4 queda técnicamente completada: exportación Excel filtrada 5/5 y descarga del cuadernillo verificada en Playwright con API simulada (2/2 escritorio/móvil); las pruebas previas del repositorio confirman alcance por sede y exclusión de claves y el generador entrega PDF sintético sin clave. El primer intento E2E usó un localizador de etiqueta incompatible con el control; se corrigió a rol y la repetición focalizada pasó. La usabilidad de cuadernillo sigue sujeta a AC06 humana. AC03 y AC06 siguen pendientes. No se ejecutó k6. La consulta npm falló por DNS, así que no hay resultado actual de vulnerabilidades. Sprint 2 permanece abierto.

La tarea de validación 10 registra un corpus inicial completamente sintético. Ocho suites/25 pruebas relacionadas aprobaron con `NODE_OPTIONS=--experimental-vm-modules`; abarca extracción PDF local, contenido ambiguo, propuestas sin claves, DOCX, IA simulada únicamente para separatas, errores seguros, alcance por sede y PDF sin clave. No establece una métrica estadística de fidelidad ni cubre extracción automática de imágenes/fórmulas incrustadas, por lo que AC10 sigue pendiente.

El workflow CI se ajustó con PostgreSQL efímero para integraciones aisladas y artefactos de cobertura/Playwright retenidos 7 días. El YAML se validó localmente. La primera ejecución remota sigue pendiente del push autorizado; este cambio no equivale a CI aprobada.

Estado de migraciones comprobado con una consulta operativa en transacción de solo lectura (`BEGIN ... READ ONLY`, `ROLLBACK`): 034 está aplicada y 035 permanece pendiente. La 034 copia únicamente la sede derivable de la instantánea verificable; 035 deja nulas las ventanas legadas y no hace backfill de sede. El migrador registra nombre completo único; los números 021 y 022 duplicados corresponden a migraciones históricas independientes y las posteriores agregadas se aplicaron antes de 023. No se aplicó ninguna migración durante esta sesión.

### Evidencia de continuidad posterior a la exposición

El usuario confirmó PASS en la base aislada `evalua_net_test` para las integraciones de sede en Resultados, contenido visual de Banco y modelo de Banco por sede. Resultados task12 y Banco task29 se cierran con esa evidencia más Playwright Banco 4/4 PASS (13.9 s, escritorio/móvil 2/2 por perfil). El intento inicial sin permiso local no llegó a descubrir pruebas; con acceso local se ejecutó y se corrigieron dos recorridos desactualizados (sede obligatoria para AG y curso docente de solo lectura). No se aplicaron migraciones operativas ni se ejecutó Docker/k6.

F5.4: la UI existente presenta el ranking/reportes por alcance y permite exportar Excel. Se agregó regresión de filtro de sede, carrera y condición al exportar; Jest frontend focalizado 5/5 PASS. Playwright y validación humana del cuadernillo y los filtros siguen pendientes.

F6.4: analítica presenta nombres del catálogo oficial de cursos en agrupaciones y detalles, conservando IDs para filas históricas sin correspondencia; métricas y permisos no cambian. Jest focalizado de Analítica 6/6 PASS. La auditoría npm de backend y frontend no obtuvo datos por DNS `ENOTFOUND registry.npmjs.org`; no declarar estado de vulnerabilidades actual.

Rendición task14: se añadió prueba de integración PostgreSQL aislada para aplicar migración 035 dentro de un esquema transaccional sintético y verificar programación válida, rechazo por sede/estado de validación/snapshot, y simulacro inexistente. El entorno Codex no tiene `USUARIOS_TEST_DATABASE_URL`; Jest reportó 1 suite/1 prueba skipped. No se aplicó la migración a la base operativa.

### Continuación: programación de simulacros por sede (parcial)

Se implementó en backend la persistencia compatible de ventanas (migración 035, sin backfill de datos legados), los permisos de programación AG/AS, validación de preguntas seleccionadas con versión validada de la sede, disponibilidad de nuevos intentos según ciclo/sede/ventana y el vencimiento efectivo limitado por el fin programado. Se extendió el puerto público Banco→Rendición y OpenAPI, y se preservó la serialización de fechas en caché. Evidencia actual: Jest focalizado 15/15 en seis suites, compilación backend y `git diff --check` aprobados. La suite HTTP quedó bloqueada por `connect EACCES 127.0.0.1` al abrir Supertest en este sandbox; nueva integración PostgreSQL 035 no ejecutada por falta de acceso local. Interfaz F3.4 y pruebas navegador/manual pendientes; task14 sigue abierta. No se aplicó migración operativa, no hubo Docker, k6 ni Gemini real. AC03/AC06 pendientes; Sprint 2 abierto y Sprint 3 no iniciado.

Corrección de integración: la publicación de Banco copia ahora sede y ventana al snapshot inmutable; regresión focalizada del repositorio de publicación y snapshots 11/11 en dos suites, build backend y diff check aprobados. No modifica claves ni contenido, ni habilita cambios posteriores a publicar.

Guion de carga actualizado, sin ejecutar k6: `preparar-humo.cjs` exige un simulacro ficticio ya configurado con sede, preguntas seleccionadas por flujo oficial y ventana actualmente abierta; crea la cohorte de carga en esa misma sede y evita DNIs repetidos dentro del lote. El script mantiene topes/umbrales y aislamiento del ejecutor. `node --check` y parser PowerShell aprobados. Docker CLI sigue inaccesible por `permission denied` en el pipe de Docker Desktop; no se corrieron k6 ni campañas. `npm audit --omit=dev --json` no obtuvo respuesta por `ENOTFOUND registry.npmjs.org`. Task8i, AC03 y AC06 siguen pendientes; task9 Postman se mantiene excluida por instrucción maestra.

El generador local de dashboard usa exclusivamente `resumen.json` y `recursos.txt`; no estima datos ni llama servicios externos. Se generó el HTML histórico `docs/evidencias/campana-k6/dashboard-historico.html` a partir de las ejecuciones ya conservadas de 3 y 50 VU. La gráfica conserva la lectura de 50 VU como incumplida; no se ejecutaron escalones adicionales.

F3.4 parcial: la sección Simulacros está disponible para AG y AS. AG asigna sede al crear y ambos perfiles programan por UI; AS consume solo opciones filtradas por su sede y el servidor vuelve a validar el permiso. El horario se captura como hora local y se envía ISO; cantidades y selección validada siguen en Entregas. Jest UI 3/3, backend focalizado 33/33 en siete suites, builds backend/frontend y diff check aprobados. E2E, HTTP/OpenAPI con listener y PostgreSQL aislado siguen pendientes; no cerrar task14/F3.4.

Playwright focalizado de configuración/programación inició la vista previa local, pero no emitió salida durante aproximadamente 60 segundos; se interrumpió. La validación E2E queda pendiente de repetición desde PowerShell/Chrome.

Fuente: enunciado del docente (curso IS-488 Arquitectura de Software).

En este sprint, los estudiantes llevarán a código la arquitectura documentada en el Sprint 1, implementando una primera versión funcional del proyecto.

## Actividades

1. Implementar el estilo arquitectónico.
2. Aplicar el enfoque o patrón arquitectónico (ejemplo: Clean Architecture, MVC).
3. Especificaciones SDD de las funcionalidades implementadas, incluyendo criterios de aceptación y tareas técnicas.
4. Endpoints REST funcionales y documentados con OpenAPI/Swagger.
5. Analizar el comportamiento de la base de datos y la estrategia de caché.
6. Aplicar principios SOLID y patrones de diseño cuando corresponda.
7. Implementar pruebas automatizadas con Jest para validar las funcionalidades y reglas de negocio. Se recomienda integrar estas pruebas en un flujo CI/CD mediante GitHub Actions, para automatizar su ejecución ante cada cambio en el código.
8. Ejecutar pruebas basadas en los escenarios de atributos de calidad definidos en el Sprint 1, utilizando herramientas adecuadas como Postman, k6 (simular progresivamente hasta 2,000 usuarios virtuales concurrentes), Jest, entre otros.

## Entregables

- Código fuente organizado según la arquitectura propuesta.
- Primera versión funcional del proyecto.
- Documentación de API mediante OpenAPI/Swagger.
- Pruebas automatizadas con Jest y reporte de cobertura.
- Evidencias y resultados de validación de los atributos de calidad.

## Criterio fundamental

Se evaluará que la implementación respete las decisiones arquitectónicas documentadas y que los estudiantes puedan demostrar, mediante pruebas, si la solución responde a los atributos de calidad establecidos.

## Notas del proyecto (no forman parte del enunciado)

- Se implementan los 6 módulos del backend completos, no solo los prioritarios.
- La aplicación web se desarrolla y verifica localmente en el Sprint 2 según la [SDD del frontend](../specs/frontend/spec.md). El Sprint 3 recibe la aplicación para la integración final y el despliegue en AWS. Las referencias a Sprint 3 para tareas del cliente en las auditorías históricas reflejan el plan anterior. La planificación web no modifica la evidencia ni el estado de AC01–AC08.
- Las pruebas de carga con k6 llegan hasta 2,000 usuarios virtuales, aunque el atributo AC03 define un objetivo de 5,000 conexiones (ver `04-atributos-de-calidad.md`).
- En las pruebas automatizadas y de carga se usa el adaptador simulado de `ServicioIA`, nunca la IA real.

## Avance funcional de Gestión de Usuarios

La ampliación aprobada de padrón (HU23/HU24, RF27/RF28, AC09 y CA-U15–U18) ya está implementada en tareas SDD 37–41 y F1.4/F1.5. PostgreSQL aplica búsqueda y filtros antes de contar/paginar; el administrador de sede queda limitado en servidor a su sede y el general conserva alcance global. La interfaz ofrece tabla compacta, filtros combinables, páginas 10/25/50/100, detalles, registro y operaciones protegidas en ventanas accesibles. El catálogo de carrera y ciclos procede de datos reales.

La consolidación conserva el historial de CA-U13, pero aclara que nuevas importaciones eligen ciclo destino y clasifican automáticamente; las cargas históricas mantienen su resultado persistido. La política actual permite cambio voluntario desde Mi cuenta, mientras que un restablecimiento administrativo y credenciales provisionales anteriores con requisito pendiente mantienen el cambio obligatorio; la contraseña inicial nueva de estudiante no lo exige.

Evidencia inicial de la ampliación (antes de la regresión completa): `npm run build` backend y `frontend/npm run build` aprobados; una primera ejecución de pruebas focalizadas informó 27 pruebas. Al agregarse casos adicionales de autorización y clasificación de estado, una ejecución posterior informó 32 pruebas en cuatro suites. Son alcances distintos, no resultados contradictorios. La verificación posterior está registrada abajo con los resultados completos que aportó el usuario y la regresión frontend ejecutada en esta sesión.
## Auditoría de cierre funcional y validación pendiente

Base revisada: commit `a5cddf0`. El backend tiene seis módulos y 73 tareas funcionales marcadas. La auditoría reutiliza los resultados de los cierres de módulo y distingue las pruebas funcionales del cumplimiento de escenarios de calidad. La revisión fue documental y estática, sin ejecutar carga ni repetir los recorridos por módulo.

### A. Actividades del enunciado

| Actividad original | Estado | Evidencia y brecha |
| --- | --- | --- |
| 1. Implementar el estilo arquitectónico. | Cumplida para el backend | `src/index.ts` compone seis módulos en una API Express. Compose ejecuta los consumidores del mismo código y los servicios de apoyo. ADR-001 y C4 N2–N3. Kubernetes, EC2 y servicios administrados corresponden a otro alcance. |
| 2. Aplicar el enfoque o patrón arquitectónico (ejemplo: Clean Architecture, MVC). | Parcial | Capas, puertos y adaptadores presentes. Las aplicaciones de Banco importan contratos de aplicación compartidos, una excepción literal a la regla de depender solo del Dominio. Varios adaptadores y contratos se publican por `index.ts`, y la composición de Rendición recibe APIs públicas de Banco y Usuarios. Aclarar la excepción de los puertos compartidos y comprobar dependencias estáticamente antes de plantear cambios. |
| 3. Especificaciones SDD de las funcionalidades implementadas, incluyendo criterios de aceptación y tareas técnicas. | Cumplida | Las seis carpetas de `specs/` contienen SDD y tareas. Los 73 ítems funcionales contabilizados son 25+12+10+9+9+8. Se conserva la limitación explícita de HU11 sobre inscritos. |
| 4. Endpoints REST funcionales y documentados con OpenAPI/Swagger. | Parcial | Swagger combina la especificación central y cinco mapas adicionales. Hay pruebas de inventario en Usuarios y Banco, y recorridos HTTP por módulo. Falta contraste global de métodos, estados y esquemas, incluyendo respuestas condicionales y errores. El servidor local usa HTTP. El cifrado en tránsito se evalúa por separado según AC04. |
| 5. Analizar el comportamiento de la base de datos y la estrategia de caché. | Parcial | Migraciones SQL, compatibilidad, transacciones y recorridos reales. Falta caracterizar consultas, bloqueos, pool, memoria Redis y recuperación PostgreSQL/Redis en escenarios representativos. La evidencia justifica mantener el diseño actual hasta medirlo. |
| 6. Aplicar principios SOLID y patrones de diseño cuando corresponda. | Cumplida en el alcance revisado | Repository, Adapter, inyección por constructor y segregación de interfaces observables en casos de uso y adaptadores. El reemplazo de IA por un adaptador simulado demuestra sustitución en los recorridos. Outbox y mensajería asíncrona son mecanismos implementados. Observer figura como alternativa en el diseño, sin acreditación como patrón independiente del código. |
| 7. Implementar pruebas automatizadas con Jest para validar las funcionalidades y reglas de negocio. Se recomienda integrar estas pruebas en un flujo CI/CD mediante GitHub Actions, para automatizar su ejecución ante cada cambio en el código. | Cumplida | Jest, Supertest y CI con Node.js 20. Cobertura y regresión local de 428 pruebas y 87 suites. El workflow valida compilación y Jest con cobertura. Los recorridos de infraestructura se ejecutaron aparte. |
| 8. Ejecutar pruebas basadas en los escenarios de atributos de calidad definidos en el Sprint 1, utilizando herramientas adecuadas como Postman, k6 (simular progresivamente hasta 2,000 usuarios virtuales concurrentes), Jest, entre otros. | Parcial | Existe evidencia puntual para AC01, autorización, ampliación de sedes y recuperación de ciertos fallos. Falta la campaña integral y k6. Postman es una herramienta posible según el enunciado. No hay colección versionada y los recorridos actuales utilizan Swagger, Supertest y scripts. |

### B. Trazabilidad funcional y evidencia reutilizable

Las rutas se indican por familia. El detalle de métodos y contratos está en los archivos OpenAPI y en las SDD enlazadas.

| Requisitos | Implementación y rutas | Evidencia y brecha |
| --- | --- | --- |
| RF01–02, RF19–26 | Usuarios. `/api/usuarios`, login, estudiantes, docentes, sedes, cambios de cuenta, activación, administradores y cargas masivas. JWT, hash y alcance por sede. | [SDD Usuarios](../specs/usuarios/spec.md), `verificar-usuarios-compose.cjs`, CI 45526873308. RF25 se satisface mediante seed explícito e idempotente. Compose migra el esquema al arrancar y el operador ejecuta el seed con las variables sintéticas. Confirmar si la rúbrica exige automatizar ese paso. |
| RF03, RF15–18 | Banco. `/api/banco-preguntas`, preguntas por curso, temas, separatas, propuestas y revisión. Worker y puertos ServicioIA/AlmacenArchivos. | [SDD Banco](../specs/banco-preguntas/spec.md), contrato Swagger, `verificar-banco-compose.cjs`, CI 45532258705. Extracción multimodal y propuestas probadas con adaptador o transporte simulado. |
| RF04–06 | Rendición. `/api/v1/examenes`, iniciar, consultar, registrar y finalizar. Simulacro único congelado, reloj del servidor, revisión de marcas y reintento. | [SDD Rendición](../specs/rendicion-examen/spec.md), `verificar-rendicion-compose.cjs`, CI 45536622028. Falta demostrar la parte en dispositivo, incluida la sincronización automática del cliente web, en Sprint 3. |
| RF07–09 | Resultados. `GET /api/v1/resultados/{id}` responde 202 mientras procesa y 200 al disponer de nota. Analítica consume historial definitivo. | [SDD Resultados](../specs/resultados/spec.md), `verificar-resultados-compose.cjs`, CI 45541070460. 1124 ms del cierre a la primera consulta exitosa en un recorrido con sondeo. Es una observación individual. Falta evidencia distribuida bajo concurrencia y, para la experiencia visual, frontend. |
| RF10, RF14 y HU11 | Ranking y Reportes. `/api/v1/rankings`, rankings general, carrera y sede, reportes y Excel. | [SDD Ranking](../specs/ranking-reportes/spec.md), `verificar-ranking-compose.cjs`, CI 45663589106. Participación y calificación comprobadas. La inscripción por simulacro permanece no disponible por falta de registro de origen. El dato requiere decisión propia sin inferirlo de intentos ni de matrículas. |
| RF09, RF11–13 | Analítica. `GET /api/v1/analitica/mi-historial`, `GET /api/v1/analitica/estadisticas` y `POST /api/v1/analitica/mi-recomendacion`. | [SDD Analítica](../specs/analitica/spec.md), `verificar-analitica-compose.cjs`. RF12 preserva versión y tema históricos, con categoría no clasificada. RF13 verifica renovación y deduplicación con proveedor simulado y plantillas. RF11 tiene datos para gráficos, pendientes en Sprint 3. |

La referencia más reciente es [CI de a5cddf0](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45702298593), que aprobó instalación, compilación y Jest con cobertura. Los procedimientos y condiciones de Compose están en [Despliegue local](despliegue.md). Se reutilizan las evidencias previas por módulo en las revisiones de solo documentación o de alcance acotado.

### C. Correspondencia de arquitectura y API

- **ADR-001–002 y C4.** Proceso HTTP único y workers separados por responsabilidad operativa, compartiendo la base de código. Los contratos públicos de cierre, claves congeladas, resultados definitivos y asignaciones conectan módulos. Rendición reutiliza el servicio público de congelamiento de Banco dentro de una transacción coordinada. En las rutas revisadas no se observó acceso directo de Analítica o Ranking a tablas de otros módulos. El C4 describe trabajadores y contratos a nivel lógico. Para la evidencia final conviene indexar los procesos reales de Compose y puertas de integración, conservando las vistas objetivo para Sprint 3.
- **ADR-003 y RC05–07.** Redis es almacenamiento temporal autoritativo para respuestas activas, con AOF y operaciones Lua atómicas. PostgreSQL conserva intentos, versión congelada, calificación, ranking y recomendación. El cierre sella las marcas, consolida y registra el evento definitivo. Rendición retira los datos temporales después del despacho. La versión congelada se persiste en PostgreSQL. Conviene verificar con el usuario si la referencia a fichas activas en RC05 se satisface con el estado de sesión en Redis o exige una definición adicional.
- **ADR-004, ADR-009 y ADR-016.** RabbitMQ procesa cierres, proyección de rankings, separatas y carga masiva. Rendición y Banco tienen bandejas de salida persistentes. Ranking reconcilia estado y proyección; Resultados deduplica por examen y usa confirmaciones y reintentos con cola de fallos. Hay evidencia de caída y recuperación del broker. El tiempo de recuperación y el vaciado de backlog bajo saturación quedan pendientes.
- **ADR-007–008.** JWT, hash y autorización por rol/sede comprobados en recorridos. El middleware verifica actividad de cuenta contra PostgreSQL por solicitud. Resultados distingue 202 pendiente con `Retry-After`, 404 ajeno o inexistente y 503 temporal. Las familias presentan convenciones distintas de estado y envoltorio de error. La brecha es comprobar el contrato real de cada familia, no imponer uniformidad sin necesidad. Por ejemplo, Banco documenta estados genéricos reutilizados y las respuestas de temas carecen de esquema concreto en varias operaciones. Verificar también multipart, Excel, esquemas alternativos de recomendaciones y ejemplos de errores.
- **ADR-010–015.** IA y almacenamiento están tras adaptadores; los recorridos usan datos sintéticos, simulación y disco local. Las migraciones 001–016 se aplican por orden, con transacciones y control de ejecución. Las pruebas 015–016 conservaron una versión anterior sin tema en esquema aislado. Los pasos cloud, cliente web y cifrado del entorno final corresponden a su fase. La URL local usa HTTP y `/health` solo responde por el proceso HTTP.
- **Persistencia y consistencia.** PostgreSQL aplica unicidad de intento por postulante y simulacro, unicidad de calificación por examen, referencias e índices locales y bloqueos de cierre/recomendación. Las instantáneas conservan sede, carrera, condición y tema cuando existe evidencia. Los vínculos entre algunos datos de módulos se validan por contratos y no todos tienen FK entre módulos. Reutilizar las pruebas de idempotencia y compatibilidad. Medir consultas de autorización, consolidación, proyecciones, paginación y estadísticas amplias antes de decidir índices o caché. Redis no se usa para cachear ranking, Analítica ni autenticación. El ranking es una proyección PostgreSQL y la recomendación se reutiliza por huella y versión.

### D. Matriz de atributos de calidad

Los umbrales textuales provienen de [Atributos de calidad](01-analisis-de-sistema/04-atributos-de-calidad.md). Las métricas adicionales son propuestas de medición, sujetas a aprobación cuando impliquen un criterio cuantitativo.

| Atributo | Estímulo y entorno | Respuesta y umbral originales | Evidencia, estado y prueba pendiente |
| --- | --- | --- | --- |
| AC01 Rendimiento | Postulante envía examen durante un simulacro. | Nota propia en «pocos segundos» y ranking general puede tardar «algunos minutos». Sin cifra exacta. | Parcial. 1124 ms con sondeo en un recorrido aislado. Medir p50/p95/p99 de cierre a nota disponible y de cierre general a ranking, incluyendo fallos y backlog. Acordar límites y percentil. |
| AC02 Disponibilidad | Horas críticas de simulacro o examen oficial en tres sedes. | Disponible «casi al 100 %». Sin ventana ni porcentaje preciso. | Parcial. Healthchecks y recuperación del broker; /health solo confirma proceso. Medir proporción de operaciones válidas, tiempo de indisponibilidad y recuperación por sede durante ventana aprobada. |
| AC03 Escalabilidad | Simulacro masivo y aumento de sedes/matrícula. | Objetivo 5 000 conexiones simultáneas. Sprint 2 mide progresivamente hasta 2 000 VU con k6. | Pendiente para concurrencia. Documentar curva hasta el máximo seguro y diferencia entre VU, conexiones y solicitudes por unidad de tiempo. La ejecución de 2 000 VU no acredita 5 000 conexiones. |
| AC04 Seguridad | Acceso a información personal y académica por roles y sedes. | Protección mediante cifrado y autorización. Sin umbral numérico. | Parcial. Hash de contraseñas, JWT y pruebas de propietario/rol/sede. Verificar matriz negativa transversal y delimitar evidencia de cifrado en tránsito y en reposo. Hash no acredita cifrado de datos. |
| AC05 Mantenibilidad | Incorporación de sede o módulo durante evolución. | Incorporar sin afectar lo existente. Sin métrica numérica. | Parcial. Alta de sede basada en tablas, contratos públicos y regresión. Documentar alcance de cambios y ejecutar un caso de nueva sede con recorridos seleccionados y revisión de dependencias. |
| AC06 Usabilidad | Personas con poca experiencia consultan resultados, ranking, gráficos o recomendaciones. | Interfaz sencilla y comprensible. Sin escala de aceptación. | No verificable con la API sola. En Sprint 3 proponer tasa de tareas completadas, errores y tiempo, con guion y criterios acordados. |
| AC07 Resiliencia ante conectividad intermitente | Pérdida de red a mitad del examen y recuperación. | Conservar respuestas en el dispositivo y sincronizar automáticamente sin pérdida. | Parcial. API soporta revisiones, reintentos y vencimiento. Demostrar conservación y envío automático en cliente del Sprint 3. En backend medir marcas confirmadas, duplicadas y perdidas ante reintentos permitidos. |
| AC08 Eficiencia de costos | Carga habitual y pico de simulacro. | Infraestructura mínima en días regulares y escalar solo en picos. Sin presupuesto ni política cuantitativa. | Parcial. Compose y arquitectura de servicios reutilizables; Kubernetes es objetivo, EC2 corresponde a Sprint 3. Medir consumo base/pico y tiempo de recuperación local; dejar costo y escalado real para su entorno. |

### E–G. Brechas, evidencias reutilizables y pendientes

Jest incluye casos unitarios, de rutas y composición con dobles. Compose aporta la integración de PostgreSQL, Redis y RabbitMQ, compatibilidad incremental, concurrencia de cierre y recomendación, duplicados, recuperación de RabbitMQ, histórico y exportación. Verificar la cobertura en el reporte local, distinguida del éxito de CI. La extracción del resumen local coincide con los valores globales registrados (89,69 % líneas y 83,03 % ramas). En orden de módulos 1–6, líneas/ramas: Usuarios 91,37/84,13, Banco 87,38/79,27, Rendición 85,39/84,38, Resultados 79,61/93,33, Ranking 91,86/78,74 y Analítica 98,35/85,71. Son cifras descriptivas del reporte local, no una medida de atributos de calidad ni un umbral general exigido.

Quedan pendientes un inventario contractual consolidado, observación de PostgreSQL y Redis bajo tráfico y fallos controlados, caracterización de concurrencia y un acta que distinga lo demostrable en backend de los escenarios pendientes del Sprint 3. No se justifica repetir cada recorrido histórico completo. Repetir el flujo transversal o el recorrido afectado si la versión o el escenario ya no coincide.

### H. Plan de carga para aprobación

1. Usar k6 contra un entorno Compose propio y aislado, con volúmenes y credenciales sintéticos, URL privada, datos de tres sedes y proveedor simulado. Registrar SHA, versiones, configuración, CPU/RAM, disco, sistema, topología, tamaño del conjunto, distribución de sedes, semillas, recursos del generador y tiempos de espera. Mantener el reloj y el plazo de examen coherentes con cada escenario.
2. Propuesta de escalones VU, no umbrales de calidad: humo a 1–10 y mesetas a 50, 100, 250, 500, 1 000, 1 500 y 2 000, con rampa y periodo estable acordados. Cerrar con descenso y recuperación de colas. Mantener separados el generador y la API si la saturación local impide atribuir el cuello de botella. Documentar el máximo seguro alcanzado.
3. Modelar inicio de sesión e intento, consulta, edición de marcas con revisiones, cierre y sondeo de nota. Medir un pico coordinado de cierres y una mezcla proporcional de ranking e historial. Añadir un escenario separado con fallos controlados para distinguir resiliencia de saturación. Limitar recomendaciones a casos representativos con IA simulada y reservar una fase separada para exportaciones o cargas masivas administrativas.
4. Capturar latencias p50/p95/p99 y duración de cierre a nota/ranking, solicitudes/segundo, resultados/segundo, errores inesperados (separados de 202 o conflictos esperados), conexiones, procesos y recursos de API, worker y generador. Observar pool y bloqueos PostgreSQL, memoria y latencia Redis, backlog/confirmaciones RabbitMQ. Reconciliar intentos cerrados y calificaciones sin duplicación, historial e invariantes por sede.
5. Detener el escalado si falla una verificación de integridad o aislamiento, si el generador deja de sostener el escenario, si aparecen reinicios, agotamiento de recursos, indisponibilidad sostenida o backlog que crece sin recuperarse. Acordar antes de ejecutar las ventanas y valores cuantitativos para errores, memoria, latencia y recuperación. Conservar el diagnóstico aunque un escalón quede incompleto. Aceptar según los escenarios AC01–08 aplicables y los criterios aprobados; sin extrapolar a producción ni a 5 000 conexiones.

### I–J. Trabajo restante y decisiones

| Tarea | Objetivo y prioridad | Dependencia | Aceptación y evidencia |
| --- | --- | --- | --- |
| V1. Acordar criterios medibles | Alta. Traducir términos de AC01–02 y AC08, delimitar AC04 y fases de AC06–07. Decidir interpretación RC05 y arranque RF25. | Aprobación del usuario/docente según rúbrica. | Matriz aprobada con métricas, ventanas, límites y alcance. Mantener los textos originales. |
| V2. Verificar contratos y permisos | Alta. Contrastar rutas, Swagger, roles, sedes, esquemas y códigos reales. | V1 para alcance de cifrado. | Inventario de rutas y prueba dirigida de divergencias confirmadas, incluyendo una sede nueva y cuentas inactivas. Si aparece una corrección, separar su aprobación e implementación. |
| V3. Caracterizar PostgreSQL, Redis y recuperación | Alta. Medir acceso, bloqueos, estado temporal, reinicios y consistencia. | Entorno aislado y ventanas V1. | Serie de métricas y evidencia reproducible de respuestas consolidadas, recuperación y ausencia de duplicados. Declarar fallos y límites alcanzados. |
| V4. Preparar y ejecutar carga escalonada | Alta. Demostrar AC01–03 y recolectar evidencia de AC08. | V1, entorno V3 disponible, aprobación separada de ejecución. | Guiones y configuración versionables, tablas de escalones alcanzados, latencia, errores y recursos, reconciliación y diagnóstico de interrupciones. |
| V5. Resolver alcance de HU11 | Media. Confirmar si se acepta inscripción no disponible o se exige fuente autorizada. | Decisión de negocio y fuente. | Decisión trazable; si se exige implementación, criterio y prueba con inscripciones verificables. |
| V6. Consolidar acta de Sprint 2 | Alta para cierre. Registrar resultados y brechas aceptadas por fase. | V1–V5. | Matriz final con resultados por SHA, alcance backend y pendientes explícitos del Sprint 3. |

Para autorizar la siguiente etapa, confirmar V1, el alcance de V2–V4 y el tratamiento de HU11. La propuesta preserva las reglas aprobadas del backend y mantiene las correcciones y ejecuciones pendientes de autorización.

### Criterios técnicos aprobados para la siguiente etapa

AC01 se operacionalizó inicialmente con p95 de hasta 2 s para REST habitual, 1 s para registrar respuestas, 5 s hasta nota y 3 s para ranking. Estos números fueron una adición de proyecto al texto cualitativo original, que no fijó valores. La adenda aprobada el 2026-12-03 establece como versión vigente para nuevas campañas `rendimiento-v2-2026-12-03`: 4 s, 3 s, 10 s y 5 s respectivamente. Se conservan los errores técnicos <1 %, checks/conciliación 100 % e invariantes de integridad. Los límites son máximos bajo alta concurrencia, no metas recomendadas de uso rutinario. Las corridas previas mantienen sus criterios y clasificación; no se recalculan. Estados esperados, como HTTP 202 en procesamiento, se miden aparte. El 99,9 % de disponibilidad sigue siendo un objetivo propuesto. Una prueba local no acredita disponibilidad mensual o anual.

La versión de criterios se guarda en `pruebas/carga/criterios-rendimiento.json` y se identifica en evidencia nueva. El dashboard marca las ejecuciones antiguas sin versión como históricas y no las reclasifica. AC01 y AC03 siguen pendientes de campaña con evidencia. El escenario de k6 aún representa un examen sintético de una pregunta; antes de concluir sobre el uso real debe evaluarse un simulacro representativo de 100 preguntas.

El impacto de las nuevas reglas y sus criterios se registra en la [SDD de validación](../specs/validacion-sprint-2/spec.md). Los escenarios de cifrado del entorno desplegado, cliente offline y usabilidad de la aplicación se conservan en la matriz con sus dependencias de Sprint 3.

### Preparación del guion k6

El guion `pruebas/carga/simulacro.k6.js` exige activación explícita, una API en loopback y un archivo JSON local con una cuenta sintética distinta por VU. Impide redirecciones. Antes de una ejecución autorizada, crear cuentas y simulacros desechables mediante API o la carga masiva del entorno aislado. Cada escalón usa un simulacro nuevo con al menos una pregunta habilitada y una duración que cubra la fase y los reintentos. Conservar las credenciales sintéticas fuera de Git. Configurar ambos proveedores simulados en Compose y no habilitar Gemini.

Plan de ejecución posterior: humo, luego 50, 100, 250, 500, 1 000, 1 500 y 2 000 VU como máximo. Un lanzamiento independiente por escalón permite reconciliar intentos y notas antes de seguir. Cada VU autentica, inicia, consulta, registra una marca, espera la ventana configurada, cierra, sondea la nota y consulta ranking propio. La duración medida incluye el cierre y el intervalo de sondeo. Las comprobaciones funcionales se reportan aparte de la tasa de errores técnicos. El guion mide ranking propio, mientras que la disponibilidad del ranking general definitivo debe medirse con un observador del cierre general y su proyección.

Parámetros previstos: `API_LOCAL`, `SIMULACRO_ID`, `USUARIOS_SINTETICOS`, `MARCA_SEGUNDOS` y `VUS`. `AUTORIZAR_CARGA=si` se utiliza exclusivamente tras aprobación. La invocación posterior será `k6 run --out json=RUTA_LOCAL_DE_EVIDENCIAS pruebas/carga/simulacro.k6.js`. Guardar salida original, resumen, recursos Docker y generador, métricas de PostgreSQL, Redis y RabbitMQ, SHA y características del equipo. Detener antes del siguiente escalón ante saturación persistente o fallo de integridad. La estabilización sostenida y el observador de ranking definitivo deben calibrarse durante el humo autorizado. El valor de 2 000 VU es el máximo previsto y no un resultado obtenido.

La autorización posterior confirmó la gestión mínima de ciclos, el padrón previo al primer intento y la excepción de importación para nuevo ciclo. El detalle de decisiones y criterios está en la [SDD de validación](../specs/validacion-sprint-2/spec.md).

### Evidencia incremental de gestión de cuentas

El seguimiento de CA-VS01–02 está en la [SDD de validación](../specs/validacion-sprint-2/spec.md). Las rutas de entrega y archivado incorporadas tienen contrato OpenAPI y recorrido local reproducible. La evidencia de este recorrido no acredita todavía la recuperación en nuevos ciclos ni el padrón de HU11.

### HU11 y validación de cuentas

Las tareas 4 y 5 implementaron y validaron la recuperación para ciclos y el padrón histórico de simulacros. Las migraciones 020–021 respetan datos existentes. Los simulacros nuevos requieren habilitación explícita y el reporte conserva como desconocidos los indicadores de padrón que no pueden verificarse en simulacros anteriores. Ver el recorrido Compose y los contratos en la [SDD de validación](../specs/validacion-sprint-2/spec.md).

### Resultados controlados de la etapa de validación

Entorno: proyecto Docker Compose aislado con datos sintéticos, 8 CPU y 3,74 GiB disponibles para Docker Engine 29.5.3. Se conservaron volúmenes. Las cifras observadas corresponden a muestras funcionales pequeñas, sin tráfico masivo.

- **PostgreSQL.** Se analizaron lecturas con EXPLAIN (ANALYZE, BUFFERS, TIMING OFF). La consulta de cuenta usó usuarios_pkey (0,454 ms). La comprobación de intentos activos usó examenes_rendicion_vencimiento (0,049 ms y cero coincidencias). La lectura del padrón usó la clave primaria mediante Bitmap Index Scan (0,094 ms). Estos planes corresponden al conjunto pequeño de prueba. El acceso por postulante en actividad y los filtros de padrón merecen observación bajo carga antes de decidir índices.
- **Persistencia PostgreSQL.** Tras reiniciar únicamente su contenedor, una consulta volvió a responder en 1 908 ms desde el inicio de la operación de reinicio. Coincidieron las cantidades de cuentas, intentos, notas y miembros de padrón antes y después (15, 4, 4 y 2). Las pruebas de ciclo, padrón y reactivación complementan la comprobación de integridad y preservación histórica.
- **Redis.** Es almacenamiento temporal de marcas vigentes, con scripts atómicos, AOF activo y eliminación tras consolidación y despacho. No se añade caché de consultas. En un intento sintético la caída devolvió 503. La consulta volvió a responder 16 501 ms después del primer 503 observado y devolvió la marca exacta confirmada anteriormente. El intervalo incluye el tiempo transcurrido entre la detección y el reinicio manual. AOF e inicio de Redis reportaron estado correcto. El intervalo desde la solicitud de finalizar hasta confirmar el reporte fue de 1 956 ms en ese recorrido, incluida la consulta repetida del cierre general y del reporte.
- **Consumo puntual sin carga.** El backend usó 41,99 MiB, PostgreSQL 48,73 MiB, Redis 5,801 MiB y RabbitMQ 127,6 MiB. La política de expiración de Redis depende del cierre y despacho del intento, con AOF para reinicio. Falta observar crecimiento y saturación durante el escenario k6.
- **Reproducción.** En el proyecto aislado, ejecutar `pruebas/verificar-credenciales-compose.cjs` con VERIFICAR_ARCHIVO, VERIFICAR_PADRON y VERIFICAR_REDIS en si. Tras LISTO_REDIS detener solo el Redis de la prueba y reiniciarlo tras REDIS_INTERRUMPIDO. Registrar el intervalo observado, estado AOF y las marcas recuperadas. La recuperación del broker permanece respaldada por recorridos anteriores.

| Atributo | Resultado actualizado y alcance |
| --- | --- |
| AC01 | Parcial. Consulta, cierre y proyección funcionales en Compose. Los p95 aprobados requieren la campaña escalonada. |
| AC02 | Parcial. Recuperación de dependencias observada durante interrupciones controladas. El objetivo propuesto de 99,9 % requiere una ventana representativa de operación. |
| AC03 | Pendiente de la campaña hasta 2 000 VU. La integración y la medición puntual tienen un alcance distinto. |
| AC04 | Parcial. Autorización y límites por sede, hash, JWT, expiración, entrega de un uso y revocación verificadas. El cifrado del entorno desplegado sigue pendiente de su fase. |
| AC05 | Evidencia favorable del backend. Regresión, contratos públicos, prueba de capas y alta de sede probada en la evidencia anterior. Ampliar con cambios futuros si aplica. |
| AC06 | Pendiente de interfaz web y evaluación de tareas con usuarios. |
| AC07 | Parcial. Recuperación de marcas confirmadas en el backend, rechazo temporal y conservación vía AOF. Guardado y sincronización automática en dispositivo dependen del Sprint 3. |
| AC08 | Parcial. Consumo base local registrado. Falta el perfil de pico y la evidencia de costo y escalado en el entorno previsto. |

En la reevaluación de las ocho actividades, 1, 2, 3, 4, 5, 6 y 7 cuentan con evidencia para el alcance local del backend. La actividad 8 permanece parcial hasta obtener evidencias de carga y documentar los escenarios que se validarán en Sprint 3. El Sprint 2 sigue abierto.

### Guion final para campaña autorizada

El guion actualizado requiere un ciclo sintético independiente por escalón, un simulacro nuevo y un postulante distinto por VU. Preparar miembros mediante carga explícita de ciclo, consumir el Excel provisional y cambiar contraseñas antes de la medición. Guardar la lista JSON de correos y contraseñas sintéticas fuera de Git y proporcionar el administrador sintético mediante variables de entorno. Los nombres de configuración añadidos son CICLO_ID, ADMIN_SINTETICO_CORREO y ADMIN_SINTETICO_PASSWORD. El correo administrativo de prueba debe usar un dominio .invalid. La API debe escuchar en loopback y usar ambos proveedores simulados.

Antes de medir, setup habilita el simulacro y exige un padrón con exactamente VUS postulantes y cero intentos. Cada VU ejecuta el flujo de examen. Después, teardown solicita el cierre general y verifica el reporte definitivo con todos los inscritos, participantes, finalizados y calificados esperados. Registra por separado la latencia hasta el ranking definitivo. Los p95 aprobados permanecen en el guion. Mantener la captura de recursos fuera de k6, conservar salidas por escalón y detener el aumento de concurrencia ante errores de integridad, saturación o backlog sin recuperación.

Tras autorización, comenzar con 1–10 VU para calibrar la ventana y continuar con 50, 100, 250, 500, 1 000, 1 500 y 2 000 según capacidad del entorno. Dar por terminado cada escalón solo tras reconciliar el reporte y estabilizar los recursos. Ejecutar desde la máquina de pruebas con la CLI de k6 y el interruptor AUTORIZAR_CARGA=si. Este cambio se verificó por sintaxis de JavaScript. El humo k6 y la campaña siguen pendientes de autorización.

### Humo k6 y autorización pendiente de la campaña

Humo local aprobado con k6 1.0.0 sobre el código de d2c7616 y el guion con límite de 10 VU en modo humo. Se usaron 3 usuarios sintéticos distintos, distribuidos entre las sedes de prueba, un simulacro, un intento por VU y ambos proveedores de IA simulados. Compose no publicó puertos. El generador compartió el espacio de red del backend y apuntó a 127.0.0.1. Equipo Docker: 8 CPU y 4 015 656 960 bytes de RAM. Los estados de los servicios y las salidas originales se conservan en [evidencias](evidencias/humo-k6/).

- k6 terminó con código 0, 3 iteraciones sin interrupciones, 35 solicitudes HTTP, 24 comprobaciones aprobadas y 0 errores técnicos. PostgreSQL confirmó 3 inscritos, 3 intentos, 3 finalizados y 3 resultados. El reporte definitivo reconcilió la misma cohorte, con 0 no participantes. Redis respondió PONG y RabbitMQ completó su ping.
- Los p95 observados fueron 310,96 ms para REST habitual, 132,25 ms para registro de respuestas, 1 201,40 ms hasta la nota y 19,13 ms para consultas de ranking. El cierre general hasta el ranking definitivo tomó 3 082 ms en una observación separada. Los p95 de esta muestra sirven para verificar instrumentación y flujo. La capacidad concurrente y la estabilidad sostenida requieren la campaña.

| Atributo | Requisito original y evidencia actual | Pendiente y estado |
| --- | --- | --- |
| AC01 Rendimiento | Nota en pocos segundos y ranking posterior. El humo aprobó los cuatro p95 técnicos. | **Parcial.** Confirmar bajo carga con la API y los workers. La presentación de nota corresponde al frontend. |
| AC02 Disponibilidad | Casi 100 % durante momentos críticos para las tres sedes. Sin errores técnicos en el humo y recuperación de dependencias en Compose. | **Parcial.** Medir disponibilidad operativa en ventana representativa del despliegue. El objetivo propuesto de 99,9 % sigue sin acreditarse. |
| AC03 Escalabilidad | Objetivo de 5 000 conexiones y validación académica hasta 2 000 VU. Humo de 3 VU. | **Pendiente de capacidad.** Ejecutar escalones y distinguir conexiones, VU, solicitudes y participantes. |
| AC04 Seguridad | Cifrado y acceso por rol/sede. Pruebas JWT, revocación, hash y entrega de uso único, más autenticación real sintética en el humo. | **Parcial.** Acreditar cifrado en tránsito y reposo en el despliegue previsto. |
| AC05 Mantenibilidad | Incorporar sedes o módulos sin afectar lo existente. Alta de sede previa, puertos, verificación de dependencias, contratos y regresión. | **Evidencia favorable del backend.** La evidencia de una sede nueva es directa; la de un futuro módulo es arquitectónica, sin ejercicio de incorporación. |
| AC06 Usabilidad | Resultados, ranking, gráficos y recomendaciones comprensibles. El backend entrega datos para las pantallas. | **Pendiente del frontend.** Evaluar tareas con usuarios cuando exista la interfaz. |
| AC07 Resiliencia | Guardar en dispositivo y sincronizar tras perder conectividad. El backend conserva marcas confirmadas y soporta reintentos; Redis recuperó una marca tras reinicio. | **Parcial.** Comprobar persistencia y sincronización automática en dispositivo con el frontend. |
| AC08 Costos | Infraestructura mínima habitual y escalado en picos. Se registró consumo local base. | **Parcial.** Medir pico y recuperación, y validar costo y escalado en su fase de despliegue. |

Las actividades 1 a 7 mantienen evidencia en el alcance local del backend. La actividad 8 continúa parcial.

**Plan definitivo sujeto a autorización.** Usar simulacro y ciclo sintéticos nuevos en cada escalón (50, 100, 250, 500, 1 000, 1 500 y 2 000 VU), un integrante por VU y cero intentos al inicio. Verificar padrón y fase de estabilización antes de avanzar. Usar los 8 CPU y 3,74 GiB de la VM Docker como línea base observada, no como capacidad garantizada. Registrar CPU, RAM, disco, red y capacidad efectiva del generador. Separar el generador en un equipo propio de pruebas si compite con la API; conservar acceso aislado al objetivo. No aumentar concurrencia si el generador satura o falla la conciliación.

Conservar NDJSON, resumen, SHA, versiones, parámetros, recursos, latencias p50/p95/p99, solicitudes por segundo, códigos esperados y técnicos por separado, tiempos cierre–nota y cierre–ranking, pool y bloqueos PostgreSQL, memoria y latencia Redis y backlog de RabbitMQ. Los p95 aprobados son 2 s REST habitual, 1 s registro, 5 s nota y 3 s consultas de ranking. Errores técnicos inferiores al 1 %. Detener ante pérdida de integridad, reinicios, indisponibilidad sostenida o cola sin recuperación. Registrar el último escalón válido y la causa concreta de cualquier interrupción.

### Campaña de carga. Primer escalón y detención

Se ejecutó el primer escalón de 50 VU contra el proyecto Compose sintético evalua-campana-k6. El backend probó ec8ef9b con Docker Engine 29.5.3, 8 CPU, 4 015 656 960 bytes de memoria asignada y k6 1.0.0. El generador compartió el espacio de red del backend y usó loopback. La red era interna, no había puertos publicados y ambos proveedores de IA estaban simulados. [Evidencias originales](evidencias/campana-k6/vu-50-20261125-220851/)

| Escalón | VU configurados / máximo observado | Iteraciones / HTTP / comprobaciones | REST p95 / registro p95 / nota p95 / ranking p95 | Errores técnicos | Cierre general a ranking | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| 50 | 50 / 50 | 50 / 670 / 353 de 353 | 3 643,08 / 417,68 / 5 910,30 / 21,60 ms | 0 de 670, 0,00 % | 2 040 ms, una observación | No cumple REST habitual (máximo 2 s) ni nota definitiva (máximo 5 s). k6: código 99. |

Rendimiento observado: 40,93 solicitudes/s durante 16,4 s. PostgreSQL confirmó 50 inscritos, 50 intentos de 50 postulantes distintos, 50 finalizados y 50 calificados con 1000 puntos esperados. HU11 reconcilió 50 participantes, cero activos al cierre, cero no participantes y 100 % de participación. Redis respondió PONG. RabbitMQ respondió al ping y las colas reportaron cero mensajes listos y sin confirmar al final. No hubo reinicios ni OOM registrados. Las cifras reflejan un escenario sintético de una pregunta y una iteración por VU.

Las muestras de CPU de Docker alcanzaron 97,17 % para el backend y 62,60 % para k6, con 46,89 y 25,71 MiB de memoria en esas muestras. PostgreSQL alcanzó 21,72 % de CPU y RabbitMQ 85,37 %. Redis registró un pico de memoria de 1 369 560 bytes. Son máximos de las muestras recolectadas, no de todo instante de ejecución. PostgreSQL reportó cero interbloqueos acumulados en el proyecto. Sin perfilado en el momento del pico, estas cifras no atribuyen causalidad ni descartan competencia por recursos en el host.

En las muestras HTTP, por percentil de rango cercano, iniciar el examen alcanzó 4,03 s y consultar el intento 2,63 s. La autenticación alcanzó 6,18 s, observada aparte del umbral de REST habitual. Conviene medir espera de pool, retención de transacciones, tiempo de autenticación y cola de resultados durante un escalón equivalente antes de cambiar código. El uso de bcryptjs y los tiempos de inicio son puntos de investigación, no causas confirmadas. No se cambiaron backend, reglas, seguridad ni umbrales. La regresión vigente se mantiene en 451 pruebas y 95 suites.

**Máximo ejecutado: 50 VU.** Ningún escalón de campaña cumplió todos los criterios. El mayor ensayo que los cumplió sigue siendo el humo de 3 VU, fuera de la campaña. Se omitieron 100, 250, 500, 1 000, 1 500 y 2 000 VU según el criterio de interrupción. La tarea 8 permanece abierta.

Para reproducir bajo autorización, levantar Docker Compose con la sobreescritura `pruebas/carga/compose.aislado.yml`, proyecto `evalua-campana-k6`, credenciales sintéticas con dominio .invalid y ambos proveedores simulados. Sembrar el administrador, esperar /health y proporcionar ADMIN_SINTETICO_CORREO y ADMIN_SINTETICO_PASSWORD en el entorno del proceso. Ejecutar primero `pruebas/carga/ejecutar-escalon.ps1 -Usuarios 3 -Autorizado` desde el repositorio. El parámetro Proyecto permite un proyecto aislado con sufijo. Solo repetir con 50 si el humo y la conciliación pasan y la corrida está autorizada. El guion prepara cohortes nuevas, conserva métricas crudas y revierte los archivos temporales de credenciales. Comparar cada intento posterior con el original y mantener el avance condicionado a los umbrales, integridad y estabilidad.

| Atributo | Estado tras el escalón y criterio pendiente |
| --- | --- |
| AC01 Rendimiento | Incumplido a 50 VU para REST habitual y nota. Registro y consulta de ranking cumplieron en ese escalón. Investigar y repetir con los mismos criterios. |
| AC02 Disponibilidad | Parcial. Sin errores técnicos en 16,4 s y con recuperación controlada previa. El objetivo de 99,9 % requiere una ventana representativa en el despliegue. |
| AC03 Escalabilidad | Pendiente. Se observaron 50 VU y 50 intentos, con incumplimiento de dos umbrales. Capacidad de 2 000 VU y objetivo de 5 000 conexiones sin acreditar. |
| AC04 Seguridad | Parcial. Roles, alcance por sede, credenciales de un uso, hash y JWT se mantienen. Cifrado del entorno desplegado requiere validación de su fase. |
| AC05 Mantenibilidad | Evidencia favorable del backend. Regresión, reglas de dependencia y contratos públicos comprobados. |
| AC06 Usabilidad | Pendiente del frontend y sus pruebas con usuarios. |
| AC07 Resiliencia | Parcial. Persistencia y recuperación de una marca confirmada comprobadas en Docker. Falta persistencia y sincronización automática en el dispositivo. |
| AC08 Eficiencia de costos | Parcial. Consumo local registrado. Falta perfil de picos superiores, costo y escalado en el entorno de despliegue. |

Actividades del docente: 1–7 con evidencia local del backend; actividad 8 parcial. El Sprint 2 permanece abierto.

### Optimización y revalidación de AC01

Se reutilizó la VM Docker de 8 CPU y 3,74 GiB, la red interna sin publicar puertos, k6 1.0.0, datos sintéticos, una pregunta, una iteración por VU y ambos proveedores simulados. Las dos repeticiones de 50 VU con el perfil activo sirven para comparar el mismo método de instrumentación. La línea base sin perfil se conserva por separado.

| Ejecución | VU | REST p95 | Marca p95 | Nota p95 | Ranking p95 | Cierre general a ranking | HTTP / s | Error técnico | Aceptación |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Original sin perfil | 50 | 3 643,08 ms | 417,68 ms | 5 910,30 ms | 21,60 ms | 2 040 ms | 40,93 | 0/670 | Falla REST y nota |
| Diagnóstico sin optimizar, con perfil | 50 | 2 963,13 ms | 295,59 ms | 7 339,55 ms | 68,75 ms | 2 046 ms | 47,15 | 0/771 | Falla REST y nota |
| Humo optimizado, con perfil | 3 | 96,60 ms | 71,78 ms | 560,60 ms | 5,36 ms | 2 044 ms | 7,14 | 0/31 | Cumple |
| Optimizado, con perfil | 50 | 4 849,45 ms | 1 017,69 ms | 1 853,50 ms | 149,62 ms | 3 078 ms | 28,43 | 0/470 | Falla REST y marca |

Se publican lotes de eventos de cierre por un único canal con confirmación del broker antes de marcar las filas. Si falla la confirmación, las filas permanecen disponibles para reintento. El consumidor conserva deduplicación. En 50 VU las conexiones de publicación bajaron de 50 a 2; el máximo medido por conexión pasó de 373,87 a 64,95 ms. La nota pasó a cumplir. El cierre general a ranking es una medición individual por escalón. Las solicitudes por segundo incluyen el sondeo; al cambiar el número de consultas a Resultados, esa cifra no mide únicamente la capacidad de la API.

DB_POOL_MAX_API amplió el pool de la API de 10 a 20; los workers mantienen su configuración anterior. El total de adquisiciones bajó de 2 176 a 1 217 en las ventanas observadas, con menos sondeos. El máximo de espera observado subió de 1 762,57 a 3 613,46 ms; esta prueba conjunta no demuestra un beneficio del ajuste de pool ni aísla su efecto. El máximo de demora del event loop subió de 477,10 a 900,73 ms. El máximo de bcrypt medido desde Node subió de 826,72 a 2 190,52 ms. Son motivos para perfilar CPU y superposición entre autenticación e inicio antes de cambiar el mecanismo de hash o la topología. Los tiempos del worker para lectura y escritura de resultado no mostraron una demora comparable. El máximo de Redis desde la API fue de 691,95 ms en la repetición; esa cifra incluye planificación del event loop.

En las muestras de CPU con perfil, la API alcanzó 102,13 % antes y 100,64 % después, y k6 27,60 % y 13,38 %. RSS máxima observada de la API: 117,50 y 103,90 MiB. Redis siguió respondiendo y el broker quedó sin mensajes listos ni sin confirmar. Las tres ejecuciones de 50 VU conservaron 50 notas esperadas, 50 intentos finalizados y 50 postulantes distintos. La optimización no modifica calificación, padrón, protección de credenciales ni contratos REST. TypeScript y Jest pasaron con 453 pruebas en 95 suites, global 85,20 % líneas y 76,05 % ramas, Rendición 81,84 % y 74,49 %. No hubo migración ni cambio de OpenAPI.

Evidencias: [perfil anterior](evidencias/campana-k6/vu-50-20261125-222615/), [humo optimizado](evidencias/campana-k6/vu-3-20261125-222955/) y [50 VU optimizados](evidencias/campana-k6/vu-50-20261125-223032/). Para reproducir el perfil, añadir `pruebas/carga/compose.perfil.yml` al Compose aislado. Las muestras por segundo reportan duración desde el proceso y no equivalen a tiempo de ejecución del servidor SQL o Redis.

**Decisión de parada.** Ningún escalón de campaña aprobó todos los umbrales. Máximo ejecutado y observado: 50 VU. El mayor ensayo válido sigue siendo el humo de 3 VU. La intervención acotada terminó sin escalar más allá de 50. Para otra intervención, proponer medir el coste de bcrypt y la concurrencia de inicio con el pool en 10 y 20 por separado, manteniendo las rondas, el control de acceso y el diseño modular.

| AC | Estado tras revalidar |
| --- | --- |
| AC01 | Incumplido a 50 VU para REST y registro, aunque el p95 de nota y consulta de ranking cumple. |
| AC02 | Parcial. Sin errores técnicos en la muestra; falta observar disponibilidad prolongada en el despliegue. |
| AC03 | Pendiente. Se observaron 50 VU, con dos umbrales incumplidos. No se validó capacidad hasta 2 000 VU. |
| AC04 | Parcial. Controles existentes y regresión conservados; cifrado del despliegue pendiente. |
| AC05 | Evidencia favorable del backend. El ajuste conserva los puertos, la separación modular y los contratos. |
| AC06 | Pendiente del frontend y de pruebas con usuarios. |
| AC07 | Parcial. Evidencia de persistencia de backend y recuperación previa; falta el flujo offline del dispositivo. |
| AC08 | Parcial. Consumo local medido; costo, escalado y capacidad del despliegue pendientes. |

Las actividades 1–7 conservan evidencia para el alcance local del backend. La actividad 8 y la tarea 8 siguen abiertas. El Sprint 2 permanece abierto.

### Revalidación oficial con pool 10

Se conserva la publicación por lotes y se fija el valor predeterminado de la API en 10 conexiones. En la comparación instrumentada, los pools de 10 y 20 tuvieron REST p95 de 3 717,60 y 3 705,02 ms, registro de 437,82 y 1 162,07 ms, y nota de 2 619,50 y 1 655,75 ms. La espera máxima de adquisición fue 2 568,52 y 2 950,39 ms. Docker muestreó máximos de CPU de 119,85 % y 143,67 % en la API y de 104,94 % y 69,28 % en k6. Los máximos de RSS de la API fueron 117,39 y 117,75 MiB. Una corrida por configuración no caracteriza la variabilidad. El [diagnóstico de la SDD](../specs/validacion-sprint-2/spec.md#comparación-de-pools-y-perfil-separado-de-autenticación) documenta esperas, colas, tiempos desde Node y autenticación.

| Corrida sin perfil | REST p95 ≤ 2 000 ms | Registro p95 ≤ 1 000 ms | Nota p95 ≤ 5 000 ms | Ranking p95 ≤ 3 000 ms | Errores técnicos < 1 % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original, 50 VU | 3 643,08 | 417,68 | 5 910,30 | 21,60 | 0/670 |
| Configuración final, 3 VU | 244,82 | 71,60 | 1 072,80 | 11,31 | 0/33 |
| Configuración final, 50 VU | 7 898,74 | 1 056,23 | 4 873,20 | 235,84 | 0/540 |

El humo aprobó 24 comprobaciones. La revalidación de 50 VU completó 353 de 353 comprobaciones y 50 de 50 iteraciones, incluida la conciliación de HU11 y las 50 notas esperadas en PostgreSQL. El cierre general convergió al ranking en 1 043 ms. Redis respondió PONG y RabbitMQ no dejó mensajes listos ni sin confirmar. Jest verificó el reintento simulado de un lote fallido y la conservación de la bandeja de salida. Docker acreditó el flujo normal y el drenado de colas. No se indujo una caída adicional del broker durante k6.

La autenticación dedica CPU a bcrypt y el perfil detectó demora del event loop bajo concurrencia. Se midió espera de conexiones separada del tiempo de consulta observado desde Node. La muestra no establece cuánto del incumplimiento oficial corresponde a bcrypt, al pool, a SQL o a su interacción. La VM de Docker tuvo 8 CPU y 3,74 GiB. En el escalón oficial los máximos muestreados fueron 119,45 % de CPU y 57,19 MiB en la API y 34,88 % de CPU en el generador. Completó sus 50 iteraciones. La evidencia no demuestra saturación de memoria, un límite del generador ni que cambiar la infraestructura corrija el incumplimiento.

TypeScript compiló. Pasaron 13 pruebas específicas en 4 suites y la regresión de 453 pruebas en 95 suites. Cobertura global de 85,20 % de líneas y 76,05 % de ramas. Las pruebas específicas forman parte de la regresión. No hubo migraciones ni cambios de contrato. Los proveedores de IA fueron simulados.

| AC | Estado vigente |
| --- | --- |
| AC01 | Incumplido a 50 VU en REST habitual y registro. Cumplen nota, ranking y errores técnicos. |
| AC02 | Parcial. Sin errores técnicos durante la corrida y con recuperación controlada previa. Disponibilidad operativa pendiente. |
| AC03 | Pendiente. Máximo ejecutado de 50 VU y mayor ensayo conforme de 3 VU. Sin capacidad acreditada a 2 000 VU. |
| AC04 | Parcial. Controles de acceso, sesiones y hash cubiertos. Cifrado en el despliegue pendiente. |
| AC05 | Evidencia favorable del backend mediante contratos, capas, regresión y alta de sede. |
| AC06 | Pendiente del frontend y evaluación con usuarios. |
| AC07 | Parcial. Persistencia y recuperación controlada del backend. Sincronización en dispositivo pendiente. |
| AC08 | Parcial. Consumo local medido. Costos y escalado en el entorno previsto pendientes. |

Las actividades 1 a 7 conservan sus evidencias locales del backend. La actividad 8 queda parcial y la tarea 8 abierta. La campaña se detuvo con código 99 al incumplir dos umbrales. Evidencias de [humo sin perfil](evidencias/campana-k6/vu-3-20261125-224408/) y [revalidación de 50 VU sin perfil](evidencias/campana-k6/vu-50-20261125-224455/).

### Protección de las evidencias de carga

La exportación de nueve resúmenes históricos incluía datos de autenticación del entorno sintético. Se redactaron esos valores en el historial local antes de publicar. Se conservaron las métricas, comprobaciones, fechas y resultados. Las claves de firma de los dos entornos de prueba se rotaron y se verificó que las nuevas claves rechazan las firmas anteriores.

El guion k6 exporta únicamente métricas, comprobaciones y metadatos de la ejecución. El lanzador guarda los artefactos en un directorio temporal y los mueve al repositorio solo después de comprobar que no exponen credenciales. El workflow CI ejecuta las pruebas sintéticas del exportador. La validación de esta corrección no requirió solicitudes HTTP ni una campaña de carga.

GitHub Actions validó en `aed5518` la instalación reproducible con Node.js 20, la compilación de TypeScript, la comprobación del exportador y Jest con cobertura. La medición local de referencia permanece en 453 pruebas de 95 suites y 85,20 % de líneas y 76,05 % de ramas. Se mantienen los resultados de carga y la matriz AC01–AC08. [Ejecución de CI](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45752880302).

## Caché de consultas validada localmente

Cache-Aside con Redis aislado, 32 MiB de maxmemory y allkeys-lru. TTL en segundos: simulacro visible 3600, temas 120, nombres de cursos y sedes 300. La migración 022 avanza generaciones en la transacción de escritura. Se excluyen autenticación, permisos, calificaciones, ranking y estadísticas.

En Compose aislado, 20 lecturas de la misma versión requirieron 20 SELECT sin caché, 1 con caché inicialmente vacía y 0 con caché caliente. Sedes cambió 20 lecturas de catálogo por 20 lecturas de generación y fue más lenta en la muestra. Se verificaron carga de configuración, expiración, caída temporal, rollback y cambios de los catálogos, aislamiento del propietario y consolidación sin pérdida de la marca. El archivo de verificación se ejecuta dentro del backend con cuentas sintéticas y VERIFICAR_CATALOGOS=si. No es una prueba de capacidad.

Compilación de TypeScript aprobada. Jest aprobó 456 pruebas en 98 suites, con 85,20 % de líneas y 75,73 % de ramas. Véase la [SDD](../specs/cache-consultas/spec.md). Se mantienen las evidencias previas de carga y la tarea 8 abierta.
## Fundamentos de la aplicación web

Fase 0 implementada con React, TypeScript, Tailwind, Vite, React Router y nginx. Se verificaron rutas protegidas, menú por rol, sesión en memoria, errores de acceso y recarga. Jest/Testing Library aprobó 6 pruebas y Playwright 4 recorridos de escritorio y móvil emulado. nginx sirvió una ruta directa y pasó las consultas de login y sedes contra el backend local de Compose. AC06 continúa pendiente de flujos funcionales y evaluación con usuarios. La Fase 1 espera autorización. Véase la [SDD](../specs/frontend/spec.md).

### Fase 1 · Acceso y cuenta

F1.1 incorporó el cambio de contraseña inicial y voluntario, cambio de correo administrativo y descarte de la sesión ante 401 autenticado. Jest del frontend: 7 pruebas, 88,95 % de líneas y 57,66 % de ramas. Evidencia de esta ejecución con respuestas simuladas.

### Fase 1 · Gestión de Usuarios web

Acceso y cuenta, listados por rol y sede, estudiantes, docentes, administradores de sede, archivo y recuperación por DNI, sedes, ciclos y cargas Excel. Se incorporó GET /api/usuarios/cargas-masivas con alcance administrativo, paginación y OpenAPI. La regresión aprobó 458 pruebas backend y 9 frontend. Playwright aprobó 8 recorridos simulados. En Compose aislado se comprobaron la API de credenciales y el historial por sede, y se verificaron en navegador el historial y detalle de cargas y el alta y cierre de ciclos a través de nginx. La [SDD web](../specs/frontend/spec.md) registra las métricas, las limitaciones y la diferencia entre estas evidencias. La Fase 2 y el cierre del Sprint 2 quedan pendientes.

### Consolidación de Gestión de Usuarios

La búsqueda de usuarios usa PostgreSQL antes de paginar, con el alcance administrativo vigente. Regresión local: backend 459 pruebas, 84,95 % de líneas y 75,48 % de ramas; frontend 13 pruebas, 76,19 % de líneas y 63,23 % de ramas; Playwright 8 recorridos. Se añadió el trabajo de CI para compilación, Jest con cobertura y Playwright Chromium. La cobertura de frontend permanece por debajo del objetivo técnico recomendado. [SDD](../specs/frontend/spec.md).

La consolidación de Fase 1 quedó publicada por avance directo en 4d474c5. Los trabajos de backend y frontend aprobaron en [GitHub Actions 45823085433](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45823085433).

### Fase 2 · Banco de Preguntas web

F2.1 y F2.2 completadas localmente. Se incorporaron catálogos paginados de cursos, simulacros y asignaciones, e historial de separatas con filtros y alcance por autor. Se verificó el editor de cinco alternativas, orden de preguntas, configuración, autorización de material, revisión y aprobación por el docente responsable. La regresión aprobó 461 pruebas de backend y 15 de frontend. Playwright aprobó 12 recorridos simulados. Compose aislado verificó PostgreSQL, RabbitMQ, PDF e imagen con IA simulada. Las pantallas de Banco y Separatas se verificaron en navegador por nginx. La [SDD](../specs/frontend/spec.md) registra coberturas y limitaciones. Los commits de Fase 2 quedan locales y Fase 3 espera autorización.

### Consolidación de Banco de Preguntas

Jest backend 461 pruebas y frontend 17. Cobertura web global 64,42 % de líneas y 52,80 % de ramas. Compilación web y 12 recorridos Playwright aprobados.

Banco de Preguntas quedó publicado por avance directo hasta 0e7c8e0. CI aprobó backend y frontend tras acotar el selector del editor de simulacros en Chromium. [Ejecución 45872738322](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45872738322)

### Fase 3 · Rendición web

F3.1 y F3.2 completadas. Listado autorizado por padrón, vistas virtual e impresa, cronómetro basado en el servidor, cola local de 24 horas, reanudación, idempotencia, conciliación y cierre. El backend aprobó 462 pruebas. El frontend aprobó 21 pruebas Jest y 20 recorridos Playwright de regresión. La prueba en Compose aislado verificó IndexedDB, acceso por padrón, reentrada, reconexión y persistencia de respuestas confirmadas. El vencimiento y la pérdida simulada de confirmación se cubrieron en Playwright. Publicada por avance directo hasta `ea2420c` con ambos trabajos aprobados. [SDD](../specs/frontend/spec.md) · [GitHub Actions](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45880719042)

### Fase 4 · Procesamiento de Resultados web

F4.1 completada localmente. Mi nota muestra fecha, puntaje definitivo y conteos totales y por curso. El sondeo distingue pendiente de cero puntos, sigue Retry-After y tiene espera acotada. Se reutilizaron los contratos REST vigentes. Regresión aprobada con 462 pruebas backend, 28 Jest de frontend y 20 recorridos Playwright. Compose aislado verificó la nota y las restricciones de acceso con cuentas sintéticas. Una ejecución local midió 2855 ms desde el clic de cierre hasta la nota visible. La validación integral y la tarea 8 de Sprint 2 siguen abiertas. [SDD](../specs/frontend/spec.md#fase-4--mi-nota)
La consolidación de Fase 4 muestra los nombres de los cursos mediante el contrato interno de Banco, con consulta posterior a la autorización del resultado propio.

### Fase 5 · Ranking y Reportes web

F5.1 y F5.2 completadas localmente. Mi posición muestra puntaje y puestos propios. El panel administrativo conserva los empates y pagina las filas recibidas. Participación distingue padrón desconocido de tasa cero. Resultados y Cuadro de mérito permiten exportar Excel con los filtros aplicados. El docente consulta solo agregados autorizados. El recorrido sintético en Compose confirmó estados provisional y definitivo, privacidad, participación y lectura del Excel descargado.

Regresión aprobada con 462 pruebas Jest de backend, 34 de frontend y 20 recorridos Playwright. Ranking y Reportes web alcanzó 98,97 % de líneas y 86,73 % de ramas. La cobertura global web quedó en 59,20 % de líneas y 49,19 % de ramas. Sigue pendiente consolidarla después de la Fase 6. El Sprint 2 continúa abierto.

Para la validación integral, la paginación del ranking y del cuadro de mérito divide en el navegador una respuesta completa. Cambiar de página evita otra consulta, pero el tamaño transferido y la memoria inicial crecen con las filas del ámbito autorizado. La validación integral debe medir el volumen de respuesta y el tiempo de carga y navegación con un conjunto representativo antes de decidir si corresponde paginar en el servidor.

### Fase 6 · Analítica del Estudiante web

F6.1 implementada con historial, evolución y rendimiento propio, recomendación por solicitud y estadísticas por curso, tema y pregunta en los ámbitos autorizados. Compilaron backend y frontend. Regresión aprobada con 462 pruebas de backend, 41 de frontend y 22 recorridos Playwright. Analítica web obtuvo 100 % de líneas y 82,81 % de ramas. Cobertura global web en 62,33 % de líneas y 51,16 % de ramas. Compose aislado confirmó historial, filtros, permisos y reutilización de la recomendación de IA simulada. F6.2, la evaluación AC06, la consolidación de cobertura y las actividades pendientes del Sprint 2 requieren autorización. [SDD web](../specs/frontend/spec.md#fase-6--analítica-del-estudiante)

### F6.2 · Estado de la validación integral

| Actividad de validación | Estado y evidencia |
| --- | --- |
| 1. Análisis y decisiones | Validada para el alcance aprobado. SDD y reglas registradas. |
| 2. Guion escalonado | Validada como preparación. Escalones restantes sujetos a autorización. |
| 3. RF21, ciclos y padrón | Validada para el alcance local. Decisiones y contratos documentados. |
| 4. Recuperación, sesiones y archivo | Validada para el alcance local con pruebas de Usuarios y autorización. |
| 5. Ciclo, padrón, HU11 e histórico | Validada en Compose local con datos sintéticos. |
| 6. Arquitectura y contratos | Validada localmente con regresión, Supertest y Swagger. |
| 7. PostgreSQL, Redis y recuperación | Validada para las pruebas controladas históricas. No equivale a disponibilidad operativa. |
| 8. Campaña masiva | Parcial. Humo conforme con 3 VU. REST habitual y registro incumplieron a 50 VU. 8i sigue pendiente. |

| Criterio | Estado actual y límite |
| --- | --- |
| AC01 | Parcial. El recorrido local confirma nota y ranking. Se conservan los incumplimientos oficiales de REST y registro a 50 VU. |
| AC02 | Parcial. Hay recuperación controlada local. Falta disponibilidad en una ventana operativa representativa. |
| AC03 | Pendiente de capacidad. Se conservan el humo de 3 VU y el escalón de 50 VU. |
| AC04 | Parcial. Roles, propietario, sede, sesión y entrega temporal tienen evidencia local. Queda pendiente la evidencia de cifrado en el entorno previsto. |
| AC05 | Parcial. Contratos, regresión y alta de sede respaldan mantenibilidad. Queda pendiente evaluar una ampliación real de módulos. |
| AC06 | Pendiente de evaluación humana. [Protocolo e instrumento](../specs/frontend/usabilidad-ac06.md). |
| AC07 | Validado para el escenario local de desconexión y retorno. IndexedDB conserva marcas y se comprueba la sincronización y persistencia tras el cierre. |
| AC08 | Parcial. Se conserva el consumo base local. Queda pendiente evaluar costo y escalado en el entorno previsto. |

### Revalidación acotada de 3 y 50 VU · 26 de noviembre de 2026

Compose interno sin puertos publicados, VM Docker de 8 CPU y 3,74 GiB, Engine 29.5.3 y k6 1.0.0. Se reutilizaron las imágenes locales con dist de e0b4416 montado en solo lectura, migraciones vigentes, pool API de 10, proveedores simulados y un proyecto nuevo. A diferencia de la línea histórica, Redis de consultas estaba habilitado y el volumen se inició limpio. La comparación entre ejecuciones orienta el diagnóstico. El diseño no permite atribuir los cambios a la caché o a una sola variable. Dos arranques de preparación fallaron antes de iniciar k6. Se resolvieron al sembrar la cuenta sintética y esperar /health en el mismo arranque.

Cada celda de latencia muestra p50 / p95 / p99 en ms, obtenidos por interpolación lineal de las muestras NDJSON. Los umbrales se evalúan con el p95 de k6.

| VU y muestra | REST habitual | Registro | Cierre a nota | Ranking HTTP | HTTP/s | Errores técnicos |
| --- | --- | --- | --- | --- | ---: | --- |
| 3 histórica | 49 / 245 / 305 | 65 / 72 / 72 | 1071 / 1073 / 1073 | 9 / 11 / 12 | 7,76 | 0/33 |
| 3 actual | 58 / 133 / 134 | 72 / 75 / 75 | 612 / 628 / 630 | 14 / 19 / 19 | 6,71 | 0/31 |
| 50 histórica | 898 / 7899 / 8415 | 877 / 1056 / 1124 | 4571 / 4873 / 5048 | 209 / 236 / 262 | 25,41 | 0/540 |
| 50 actual | 487 / 3451 / 5624 | 341 / 571 / 1898 | 1844 / 2248 / 2283 | 11 / 35 / 46 | 36,78 | 0/493 |

Límites vigentes en ms: REST 2000, registro 1000, nota 5000 y ranking HTTP 3000. Error técnico inferior al 1 % y todas las comprobaciones correctas. Humo conforme. A 50 VU falló solo REST habitual (código 99). El inicio acumuló 38 de las 41 muestras REST habituales por encima de 2 s y tuvo p95 de 5373,40 ms. Consultar el intento tuvo p95 de 2302,71 ms y finalizar 195,37 ms. Login p95 fue 6614,86 ms, frente a 11208,31 ms en la muestra histórica. El cierre general a ranking definitivo tomó 2054 ms a 3 VU y 2040 ms a 50 VU. Es una observación por escalón y el sondeo forma parte del tiempo. Las solicitudes por segundo incluyen sondeos y distintas duraciones de ejecución.

A 50 VU completaron 50 de 50 iteraciones y 353 de 353 comprobaciones. PostgreSQL concilió 50 inscritos, 50 intentos finalizados, 50 calificaciones esperadas y cero intentos o resultados duplicados. Redis respondió PONG con pico de 1422200 bytes. RabbitMQ terminó con cero mensajes listos y cero sin confirmar en todas las colas listadas. Máximos muestreados de CPU y memoria del contenedor a 50 VU: API 113,51 % y 68,50 MiB, PostgreSQL 17,67 % y 79,63 MiB, Redis de respuestas 2,34 % y 4,99 MiB, Redis de caché 1,56 % y 4,74 MiB, RabbitMQ 156,29 % y 186,10 MiB, worker de resultados 1,24 % y 29,40 MiB, k6 12,71 % y 34,42 MiB. CPU de Docker se expresa respecto de un núcleo. Las muestras no atribuyen el retraso a un proceso concreto.

El inicio y su solapamiento con autenticación siguen siendo el punto a aislar. La espera del pool y la demora del event loop ya se observaron en los perfiles históricos. Esta corrida sin perfil no proporciona una causa nueva para cambiar SQL, índices, seguridad, Redis, RabbitMQ o paginación del ranking. La consulta de ranking propio del guion tampoco representa la carga de una proyección administrativa voluminosa. Se mantuvieron el backend y los umbrales. Cambió solo el ejecutor para recibir credenciales sintéticas y conciliar duplicados.

AC01 sigue parcial por REST a 50 VU y AC03 sigue pendiente de capacidad. Se mantienen AC02, AC04, AC05 y AC08 parciales, AC07 validado para el escenario local y AC06 pendiente de voluntarios. Actividades 1–7 conservan evidencia local. Actividad 8 y tarea 8i siguen abiertas. Mayor ensayo íntegramente conforme: 3 VU. Máximo ejecutado: 50 VU.

Evidencia asignada a esta revalidación: [3 VU](evidencias/campana-k6/vu-3-20261126-182410/) y [50 VU](evidencias/campana-k6/vu-50-20261126-182449/).
Regresión posterior a k6: compilación backend, 462 pruebas Jest backend, 43 frontend y dos pruebas del exportador. Cobertura backend de 84,66 % de líneas y 74,90 % de ramas. Frontend 64,60 % y 52,94 %. La verificación de credenciales del exportador aprobó para ambas carpetas.

### Ampliación de gestión de estudiantes · SDD 37–41 / F1.4–F1.5

Implementadas la consulta paginada y filtrada en PostgreSQL, las opciones de catálogo limitadas por sede y la interfaz compacta con ventanas accesibles para los flujos existentes. El estado combina cuenta, membresía académica y auditoría de archivo. Se conserva la centralización de PostgreSQL y el aislamiento de administradores de sede. La validación local focalizada y su estado se registran en PROGRESO.md; las suites HTTP/OpenAPI con sockets están sujetas al permiso del entorno local. Esta ampliación no cierra el Sprint 2 ni inicia el Sprint 3.

### Revalidación de regresiones del padrón · noviembre 2026

El usuario ejecutó desde PowerShell 512/512 pruebas Jest backend (108 suites), contratos REST/OpenAPI y compilación backend; frontend 47/50 antes de corregir tres casos de `aplicacion.test.tsx`, y compilación frontend aprobada. En esta sesión, `frontend/src/app/aplicacion.test.tsx` pasó 16/16 y la regresión Jest completa frontend pasó 50/50 en 12 suites; `frontend/npm run build` pasó. Se actualizó el test al parámetro `limite=25` y a las ventanas de detalle/confirmación; el test verifica que la vista de Ciclos no solicite opciones exclusivas del padrón. Playwright se revisó y sus selectores/mocks obsoletos se actualizaron, pero no se ejecutó. No se cambió backend, base de datos ni `.env`, no hubo carga ni push.

Seguimiento Playwright: el usuario informó 28/32, con cuatro fallos en dos recorridos de `frontend/e2e/usuarios.spec.ts` reproducidos en escritorio y móvil. Las causas fueron no cerrar el diálogo modal de historial antes del restablecimiento y rellenar el alta sin abrir su ventana. Se actualizaron ambos recorridos, incluido ciclo obligatorio y acciones de condición/archivo dentro de sus diálogos. El intento focalizado en esta sesión inició el servidor de vista previa pero no llegó a reportar inicio del navegador ni resultado; se interrumpió. Por tanto, Playwright queda sin verificar y no se declara aprobado. No cambió código de aplicación, backend, base de datos ni `.env`.

Revalidación posterior informada por el usuario: 0/4 en la ejecución focalizada de los recorridos de credenciales y administración de sede (escritorio/móvil). Los contextos E2E muestran que el modal compartido no restauraba explícitamente el foco al control abridor al cerrarse por estado React. El ciclo sí aparece en el diálogo de alta y en la respuesta simulada; el fallo se debía al localizador por etiqueta, actualizado a `getByRole('combobox', { name: 'Ciclo académico', exact: true })`. Se añadió restauración de foco en `Ventana` y prueba unitaria. Validación local: Jest frontend 51/51 (12 suites), compilación aprobada. El intento local focalizado Chrome volvió a iniciar solo el servidor de vista previa y quedó sin salida de Playwright/Chrome durante 50 segundos; se interrumpió. E2E sigue sin aprobar ni verificar. Sin cambios de backend, BD, `.env` o Docker; sin commit ni push.

Seguimiento focalizado informado por el usuario: Playwright volvió a 0/4. El error de foco persistió porque el estado de carga y el resultado del historial usaban dos instancias diferentes de `Ventana`: React desmontaba el modal de carga y montaba otro para el resultado, perdiéndose la referencia estable al abridor. Se unificaron ambos estados en una sola ventana y se añadió una prueba de integración con respuesta diferida que verifica continuidad del mismo `<dialog>` y recuperación del foco. Se especificó `exact: true` en confirmación de condición y archivado. La revisión de ambos recorridos añadió aserciones para condición actualizada, archivado lógico, recuperación, una sola solicitud de restablecimiento y limpieza de la clave temporal. La ejecución 0/4 precede estas correcciones; E2E sigue pendiente de nueva validación.

Validación posterior: Jest frontend 51/51 en 12 suites y compilación aprobados; focalizadas de gestión/controles 3/3. El intento Playwright Chrome quedó sin salida tras iniciar el servidor de vista previa durante 30 segundos y fue interrumpido; no hay aprobación E2E nueva. El 0/4 informado por el usuario corresponde a la ejecución previa a estas correcciones.

Seguimiento focalizado informado por el usuario: Playwright 0/4. La búsqueda por etiqueta del secreto coincidía con el botón Cerrar y el `output` estaba correctamente enmascarado. El recorrido ahora identifica el `output` mediante rol/nombre exactos y valida máscara, mostrar, ocultar, borrar al cerrar y solicitud única. La condición REST vacía era una regresión funcional: el selector controlado no actualizaba el estado mientras el alta sintética carecía de condición; ahora el formulario conserva el valor seleccionado desde el control inicial. Se añadió una prueba que valida selección `LIBRE` y cuerpo REST exacto después de confirmar. Jest focalizado 3/3, suite frontend 51/51 y compilación aprobados. No se repitió Playwright por instrucción; sigue pendiente.

Cierre de la regresión automatizada de Gestión de Usuarios (confirmado por el usuario desde PowerShell/Chrome): Playwright focalizado 4/4 en 12.1 s y suite completa 32/32 en 39.1 s; escritorio 16/16, móvil 16/16. Las cuatro focalizadas están incluidas en la suite de 32. Backend Jest 512/512 en 108 suites y frontend Jest 51/51 en 12 suites; compilaciones de ambos aprobadas. Total sin duplicar: 595 pruebas completas aprobadas.

Las ejecuciones Jest/Playwright usan datos sintéticos y API simulada; este resultado automatizado no representa pruebas manuales contra el sistema real. Se mantienen en el historial las corridas previas 28/32 y 0/4, con causas y correcciones registradas (modales/foco, selector del ciclo, accesibilidad/nombres ambiguos, secreto enmascarado y selector de condición sin actualización). La validación E2E de estas tareas queda aprobada. AC06 (usabilidad humana) y AC03 (capacidad) continúan pendientes; no se afirma capacidad para 2,000 usuarios concurrentes. Sprint 2 no se cierra y Sprint 3 no inicia.

Incidencia del padrón: el endpoint `/api/usuarios/estudiantes/opciones` fallaba con 500 por `SELECT DISTINCT ca.id::text ... ORDER BY ca.id`, expresión de orden no incluida en la selección distinta. Se ordena ahora por `ca.id::text`. Los tipos revisados coinciden con migraciones 001/002/020 (integer para sede/usuarios, UUID para ciclos y vínculo); se conserva el filtro por sede. Se incorporó log interno limitado al tipo y SQLSTATE de cinco caracteres, sin mensaje/stack/valores sensibles; la API mantiene el error genérico.

Validación relacionada: 7 pruebas aprobadas en 3 suites; una integración PostgreSQL omitida por falta de DB de pruebas accesible; build backend aprobado. La integración pendiente verifica error SQL original `42P10`, salida global y filtro de sede usando tablas temporales y rollback. No se tocaron servicios Compose ni datos. La confirmación manual desde el sistema real sigue pendiente.

Verificación posterior de la incidencia de `/estudiantes/opciones`: el usuario confirmó integración con PostgreSQL real 1/1 en 4.102 s y validación manual después de reconstruir Docker: ocho servicios operativos, `/health` ok y padrón de 22 estudiantes visible. Tarea SDD 42 completada con esa evidencia; la prueba PG de este entorno permaneció omitida por restricción de acceso y la BD no fue tocada por Codex.

Adenda aprobada al padrón (HU23/RF27/AC09, CA-U15/U16, F1.4a/tarea 43): 15 registros por defecto; tamaños 10/15/25/50/100; orden A–Z por nombre completo en PostgreSQL con ID secundario previo a paginación; área tabular de altura limitada, scroll interno y cabecera fija, controles de página siempre debajo y mejor aprovechamiento del ancho responsivo. Las tareas 43/F1.4a se implementaron y validaron: página inicial 15 y tamaños 10/15/25/50/100; SQL ordena por nombre y luego ID antes de paginar; tabla de altura limitada con scroll/cabecera fija y paginación inferior; diseño responsivo. Filtros, selección, permisos, aislamiento y diálogos se conservan. Pruebas focalizadas: backend 28/28 en 2 suites y frontend 17/17 en 2 suites; compilaciones backend y frontend aprobadas. No se ejecutaron E2E ni integración PG en esta etapa. La tarea 42 permanece cerrada con evidencia PostgreSQL real y validación manual aportadas por el usuario. Sprint 2 continúa abierto.

### Mejoras aprobadas derivadas de pruebas manuales · noviembre de 2026

Las adendas HU25–HU29/RF29–RF34 y SDD/tareas 44–52 (Usuarios), 13–15 (Banco), 11 (Rendición), 10 (Ranking), 9 (Analítica) y F1.6–F1.9 (Frontend) quedan registradas antes de implementar. Se identificó la causa del estado erróneo de cuentas no estudiantiles en el SQL de listado; se confirmó que el backend ya deniega mutaciones de ciclo a AS, pero frontend muestra formulario de creación a ambos perfiles. Mensajes y contraseñas temporales requieren limpieza al cambiar rol/contexto. También se identificó que la condición se puede seleccionar manualmente y que el curso es many-to-many sin vínculo docente-sede.

Actualización de auditoría reportada por el usuario para SDD50–52: `evalua_net_test` no contiene tablas permanentes. La base operativa `evalua_net` contiene 31 tablas; el usuario ejecutó la auditoría dentro de `BEGIN TRANSACTION READ ONLY` y finalizó con `ROLLBACK`. Curso y referencias: 0 filas; docentes con más de un curso: 0; no se modificaron datos ni estructura. Esta inspección read-only no es una validación de migración ni autoriza su aplicación en producción. Falta verificar explícitamente docentes sin asignación antes de cualquier restricción obligatoria. Las pruebas aisladas de migraciones siguen pendientes; AC03/AC06 continúan pendientes y Sprint 2 permanece abierto.

Task44 cerró con corrección de estado por rol, cobertura Jest 32/32 en dos suites y compilación backend aprobada (commit local `4c1725d`). Task45 limpió el contexto transitorio al cambiar tipo de usuario; Jest focalizado frontend 1/1 y build frontend aprobaron. Quedó confirmado en `965ad59`. No se ejecutó Playwright ni validación manual.

Task46 completa la tabla administrativa de cuentas de sede para el administrador general: PostgreSQL proporciona orden alfabético estable por nombre e ID antes de paginar; el tamaño inicial es 15 y la interfaz permite 10/15/25/50/100; búsqueda, filtros de sede/estado y sedes visibles se conservan. Alta y detalles son ventanas, y las acciones de estado se ofrecen dentro de Detalles, respetando las protecciones de cuenta propia y administrador general. La contraseña se administra desde Mi cuenta. OpenAPI indica el nuevo default. Evidencia local: backend focalizado 34/34 (2 suites), frontend `gestion.test.tsx` 3/3 y compilaciones backend/frontend aprobadas. Pruebas sintéticas recorrieron filtros Hana/Urin/Central, alta y acción de estado. No se ejecutaron E2E ni PostgreSQL real. Task46 queda verificada; 47–52 siguen pendientes. Los commits locales `a207073`, `4c1725d` y `965ad59` no se publicaron. Sprint 2 permanece abierto; AC06 humana y AC03 de capacidad pendientes.

Task47 sigue abierta por la integración PostgreSQL pendiente. Implementación en curso: nueva consulta `GET /api/usuarios/ciclos/{id}/detalle`; el administrador general puede consultar todo o filtrar por sede, y el administrador de sede queda limitado a su sede autenticada. Las métricas usan membresías únicas, auditan archivo dentro del intervalo del vínculo y agrupan por sede/carrera sin multiplicar por filas de auditoría. Las mutaciones existentes permanecen AG-only. El usuario aclaró que la distribución solicitada es por carrera conforme a RF31/CA-U23. Pruebas locales: 11 unitarias/de ruta en 3 suites y 1 aserción OpenAPI aprobadas; integración PostgreSQL omitida por falta de `USUARIOS_TEST_DATABASE_URL`. La suite HTTP completa también encontró `connect EACCES 127.0.0.1` en el sandbox; la compilación backend aprobó. Para completar esta verificación se requiere ejecutar `npm test -- --runInBand src/modules/usuarios/infraestructura/postgres-ciclos-academicos.integration.test.ts` contra una base aislada. No se usaron DB operativa, Docker, `.env`, E2E ni push.

Actualización de evidencia: el usuario ejecutó la integración anterior con PostgreSQL real en `evalua_net_test`: 1/1 suite y 1/1 prueba aprobadas; 239 ms de prueba, 5.549 s total y variables temporales eliminadas. Con las pruebas directas de ruta, el inventario OpenAPI/Express 1/1, las pruebas unitarias focalizadas y build backend aprobado, task47 cumple CA-U22/U23 y queda completada. Se conserva como limitación ambiental que la suite HTTP Supertest no enlaza loopback (`connect EACCES`); las verificaciones directas no dependen de ello. No repetimos PG ni modificamos bases o contenedores. SDD 48 es la siguiente tarea; Sprint 2 permanece abierto.

Task48/F1.7 completada: el detalle de ciclo se presenta en diálogo accesible y adaptable, define el cálculo de las métricas, muestra agregados por carrera, permite filtro por sede solo a AG y conserva el alcance de AS derivado de sesión. La navegación abre el padrón con ciclo y sede seleccionada cuando corresponde; crear y cerrar continúan AG-only. Jest focalizado frontend: 21/21 en dos suites (`gestion.test.tsx`, `aplicacion.test.tsx`); compilación TypeScript/Vite aprobada. No se ejecutaron E2E ni pruebas manuales. AC06 de usabilidad humana sigue pendiente; Sprint 2 sigue abierto y Sprint 3 no iniciado.

Task49/RF33, Rendición task11 y Frontend F1.9 completadas: nuevas altas REST y Excel no admiten condición manual; las altas de ciclo derivan MATRICULADO y recuperación/vinculación solo completan condición nula, preservando valores históricos explícitos. El padrón muestra MATRICULADO solo con evidencia de membresía. Rendición deriva la condición al congelar un padrón válido; intentos y snapshots anteriores no se reescriben. Ranking y Analítica siguen consumiendo dimensiones congeladas. Validaciones de esta sesión: backend 38/38 en cinco suites, contrato OpenAPI estático 1/1, Rendición 4/4, frontend 6/6 y builds backend/frontend aprobados. Supertest no pudo enlazar loopback por `connect EACCES`; no se ejecutó PostgreSQL real, Docker ni validación manual. Sprint 2 sigue abierto; Sprint 3 no iniciado.

La auditoría requerida ya fue aportada: PostgreSQL operativo `evalua_net`, en solo lectura (`BEGIN TRANSACTION READ ONLY`/`ROLLBACK`), con cero cursos/referencias y cero docentes con cursos múltiples; `evalua_net_test` está vacía. Se retoma SDD50. La migración se diseñará para instalaciones no vacías, preservará IDs/referencias y abortará ante mapeo ambiguo o docentes sin exactamente un curso; la cuenta de docentes sin asignación no fue incluida en la auditoría y permanece por verificar. No se aplican migraciones en la base operativa. Pruebas PostgreSQL/Docker/acceso HTTP local que el sandbox no permita se agruparán para ejecución del usuario en base aislada. No se modificó Banco, esquema ni datos por esta auditoría. Sprint 2 sigue abierto; Sprint 3 no iniciado.

Avance SDD50/Banco13/Usuarios50–51: migraciones locales 025/026, consulta del catálogo oficial ordenada y lectura autorizada AG/AS/docentes; preserva IDs/historial y aborta ante relaciones ambiguas, docentes sin curso o con asignaciones múltiples. AG selecciona el curso al registrar docente; Usuarios valida por el puerto público de Banco. La consulta del padrón filtra docentes por la relación activa de sede. Jest backend 60/60 en 7 suites, frontend 6/6, compilaciones backend/frontend aprobadas. Cinco pruebas PostgreSQL aisladas omitidas por falta de URL; un intento HTTP de Supertest falló por `connect EACCES 127.0.0.1`. No se aplicaron migraciones ni se tocó `evalua_net`/Docker. Tasks 13/50/51 siguen pendientes de PostgreSQL; task52 queda pendiente de protección de los módulos consumidores. Sprint 2 sigue abierto.

Actualización de evidencia para Banco 13 / Usuarios 50–51, aportada por el usuario: sobre PostgreSQL aislado `evalua_net_test`, las pruebas de migraciones 025 y 026 pasaron en 2/2 suites y 5/5 pruebas, 7.854 s; las variables temporales se eliminaron. La migración 025 conserva IDs y referencias existentes y aborta/revierte si una referencia no tiene mapeo. La auditoría operativa fue separada, `BEGIN TRANSACTION READ ONLY` y `ROLLBACK`: 31 tablas, cero cursos/referencias y conteo docente 0/0/0/0 (total/sin curso/un curso/varios cursos). `docente_id` es text e `usuarios.id` integer; la migración compara mediante `u.id::text`, misma conversión probada por la auditoría. No se modificó el esquema ni los datos operativos y no se aplicaron migraciones a `evalua_net`. Banco 13 y Usuarios 50 quedan cerradas; Usuarios 51 se registrará en commit separado. Sprint 2 sigue abierto; Sprint 3 no iniciado.

Usuarios 51 se marca completada con esa misma evidencia real: sus tres casos de migración validaron curso único preservando ID/hash/asignación, rollback sin DDL para cero cursos y asignaciones múltiples, y relación de sedes vacía sin inferencias. Las 5/5 pruebas combinadas no se repitieron. Compatibilidad `text`/`integer` se confirmó en migración 026 y auditoría. No hubo cambios en la base operativa; Sprint 2 sigue abierto y Sprint 3 no iniciado.

Task52 y tareas relacionadas Banco14–15, Ranking10, Analítica9 y F1.8: implementación revisada; Usuarios52 y Banco15 permanecen abiertos hasta validar PostgreSQL/HTTP. Usuarios permite alta AG/AS con curso oficial inicial; AS queda vinculado por sesión, y DNI existente solo puede asociarse desde AS con curso coincidente, sin cambiar cuenta ni credenciales. AS administra únicamente su sede; AG puede gestionar todos los vínculos, cambiar curso y estado global. El puerto de Usuarios informa curso, estado activo y sedes activas. Banco permite trabajo académico solo a cuenta activa con curso y vínculo vigente; Ranking/Analítica limitan sus agregados al curso y sedes vigentes. UI incluye sección Docentes compartida AG/AS y acciones por permiso.

Evidencia local de esta revisión: Jest backend focalizado 65/65 en 10 suites, comprobaciones estáticas OpenAPI/Express 2/2, Jest frontend `gestion.test.tsx` 8/8, build backend y build frontend TypeScript/Vite aprobados. La nueva integración PostgreSQL de `PostgresDocenteRepository` quedó escrita, pero no ejecutada porque falta `USUARIOS_TEST_DATABASE_URL`. La suite de rutas/contrato HTTP completa no pudo enlazar `127.0.0.1` por `connect EACCES` del sandbox; queda pendiente para PowerShell y no se declara aprobada. No se conectó a bases PostgreSQL, no se aplicaron migraciones, no se tocó Docker ni `.env`, no hubo pruebas manuales/Gemini/carga ni push. Las pruebas locales usaron fixtures sintéticos y adaptadores simulados. AC03 y AC06 siguen pendientes; Sprint 2 permanece abierto y Sprint 3 no iniciado.

Corrección acotada de task52 CA-U26: el usuario informó que la primera integración `PostgresDocenteRepository` en `evalua_net_test` encontró incompatibilidad PostgreSQL en `listarIdsPorCurso`: `SELECT DISTINCT u.id::text` ordenaba por `u.id`. El repositorio no tiene otro SELECT DISTINCT combinado con ORDER BY; su `array_agg` ordenado es válido. Se quitó DISTINCT innecesario porque `EXISTS` mantiene cardinalidad uno por usuario, se dejó el ORDER BY por ID y se añadió aserción unitaria de regresión. Jest local: 7/7 pruebas de repositorio; integración omitida por ausencia de `USUARIOS_TEST_DATABASE_URL`; build backend aprobado. HTTP/OpenAPI: usuario confirmó 80/80 en dos suites y 13.501 s; no se repitió, al no cambiar rutas/contratos. Usuarios52 y Banco15 siguen abiertos hasta repetir la integración PostgreSQL con el comando consignado en PROGRESO.md/tasks.md. No se modificó base operativa ni Docker, no se hizo push. AC03/AC06 pendientes; Sprint 2 abierto.

Segundo defecto hallado durante CA-U26: el usuario confirmó que `registrarNuevo` devolvía correctamente conflicto por docente duplicado en PostgreSQL, pero el intento de consultar historial después fallaba porque el `23505` había abortado la transacción explícita, aunque el repositorio capturó la excepción. La transacción de prueba se conserva porque permite verificar el historial con rollback, y se mantiene la comprobación de conflicto. El repositorio ahora usa `ON CONFLICT DO NOTHING` en el INSERT de cuenta/relación CTE y convierte cero filas a conflicto de dominio sin abortar la transacción; errores no relacionados con unicidad se propagan para rollback por el dueño transaccional. No cambia atomicidad, DNI único ni las relaciones históricas. Jest del repositorio: 7/7; integración local omitida por falta de `USUARIOS_TEST_DATABASE_URL`; build backend y diff check aprobados. La integración PostgreSQL real debe repetirse antes de cerrar Usuarios52/Banco15. HTTP/OpenAPI 80/80 aportado anteriormente no fue repetido porque el contrato no cambió. No hubo cambios operativos ni push; AC03/AC06 pendientes, Sprint 2 abierto.

Actualización final: el usuario confirmó que la integración PostgreSQL de `postgres-docente-repository.integration.test.ts` pasó en `evalua_net_test` después de `91253ca`: 1/1 suite y 1/1 prueba para CA-U26 (340 ms, 5.745 s total), cubriendo alcance, curso único, vínculo histórico, conflicto duplicado y lectura posterior del historial. En esta sesión, la suite HTTP focalizada de Banco aprobó 2/2 pruebas (1 suite, 6.44 s) después de corregir el fixture sintético para inyectar el puerto público de Usuarios y alcance docente activo; el 403 anterior era causado por el mock incompleto. Se conserva la denegación fail-closed si falta el puerto. El usuario había confirmado previamente las pruebas HTTP de Usuarios: 80/80 en 2 suites, 13.501 s. Se cierran Usuarios52 y Banco15 y se registra evidencia en sus SDD/tasks. Las pruebas automatizadas aisladas no sustituyen las pruebas manuales del producto. No hubo cambios en la base operativa, Docker o `.env`, ni push. AC03/AC06 continúan pendientes; Sprint 2 sigue abierto y Sprint 3 no iniciado.

Validación técnica consolidada: se cerró F1.6 al cotejarla con Usuarios 46 y su evidencia previa (backend 34/34, frontend 3/3 y builds), sin código adicional. La regresión backend completa pasó 119/119 suites ejecutadas (5 omitidas) y 569/569 pruebas ejecutadas (8 omitidas) tras corregir imports de tipos entre casos de uso de Ranking/Analítica y Usuarios que incumplían el test de arquitectura. La suite frontend pasó 12/12 y 58/58; ambos builds aprobaron. Playwright Chrome en `usuarios.spec.ts`, `navegacion.spec.ts`, `banco.spec.ts`: primer pase 14/18 mostró cuatro aserciones de navegación obsoletas por el nuevo destino Docentes para AG/AS; con el recorrido actualizado, 18/18 pasaron en 32.4 s en escritorios y móviles. Son pruebas automatizadas con API simulada. La ejecución previa completa 32/32 aportada por el usuario permanece como evidencia separada.

Revisión estática de migraciones: `023`, `024`, `025`, `026` se ordenan por prefijo numérico; el migrador aplica cada archivo en transacción y Compose espera al servicio de migraciones antes de backend/workers. Las 025/026 ya pasaron las integraciones PostgreSQL aisladas informadas por el usuario; CA-U26 también pasó 1/1. No se repitieron ni se aplicaron a la base operativa. Al actualizar Docker, revisar/resguardar la base destino: 025 puede abortar sin mapeo ante colisiones/cursos referenciados desconocidos; 026 aborta si docentes no tienen exactamente un curso oficial o existen asignaciones huérfanas. El servicio Compose aplicará automáticamente solo nombres aún ausentes de `migraciones_control`.

No se reconstruyó Docker ni se hicieron pruebas manuales/carga. AC03 y AC06/F6.2c siguen pendientes; Sprint 2 abierto, Sprint 3 no iniciado; sin push.

### Cierre de Usuarios 56 · alta docente multisedes

AG elige una o más sedes y el curso oficial único; AS recibe exclusivamente su sede autenticada. El caso de uso conserva DNI único y curso coincidente para reutilizar cuenta; las credenciales existentes no se regeneran y los vínculos repetidos son idempotentes. La creación de cuenta y todos los vínculos iniciales, y la adición de vínculos a una cuenta existente, se ejecutan en una sentencia SQL cada una. No se requiere migración: `docentes_sedes` ya admite varios vínculos históricos. El modal conserva los datos ante error y muestra respuestas seguras validadas para 400/422/409.

Evidencia: backend focalizado 16 aprobados/40 filtrados en 3 suites; Supertest de registro docente 2/2 (46 filtrados) con loopback autorizado; frontend de gestión y cliente REST 17/17 en 2 suites; builds backend/frontend y `git diff --check` aprobados. La primera ejecución Supertest se bloqueó por `EACCES` en sandbox; la ejecución elevada focalizada pasó. Integración PostgreSQL real informada por el usuario en `evalua_net_test`: PASS, 1/1 suite y prueba, 533 ms del caso y 7.542 s total. El cuerpo de la prueba, cuyo título menciona CA-U26, también comprueba CA-U30: alta inicial con dos sedes, repetición idempotente de vínculos y conteo persistente de dos filas activas; comprueba además conservar historial al desvincular. La reutilización por DNI y conservación de credenciales se cubren en las pruebas focalizadas del caso de uso. PostgreSQL healthy, variables temporales eliminadas. No se tocó base operativa, Docker, migraciones ni `.env`; Playwright y pruebas humanas siguen pendientes. AC03/AC06 continúan abiertos, Sprint 2 no se cierra y Sprint 3 no inicia.

F1.10 y F1.11 se registran completas con pruebas sintéticas. Próxima tarea: Banco 16 (Separatas del docente restringidas al curso asignado).

### Auditoría arquitectónica y del inventario Docker — 30 de noviembre de 2026

La revisión documental confirma el monolito modular definido por ADR-001: los seis módulos son componentes internos de una sola API y comparten PostgreSQL mediante sus límites internos. `worker-resultados` y `worker-separatas` son procesos auxiliares Node.js/TypeScript de la misma base de código para tareas asíncronas con RabbitMQ, no microservicios. Se conservan ambos procesos y las dos instancias Redis: la de respuestas temporales con AOF y la caché descartable con límite de memoria/LRU. Compose define nueve servicios: ocho contenedores permanentes (frontend, backend, PostgreSQL, RabbitMQ, dos Redis y dos workers) y el contenedor puntual `migraciones`, que termina después de aplicar los SQL pendientes y antes del backend/workers. No se alteró la arquitectura ni la configuración funcional de Compose; solo sus comentarios descriptivos.

La inspección de solo lectura de Docker Desktop encontró 14 proyectos antiguos detenidos o creados, cada uno con recursos Compose separados; sus nombres y guiones del repositorio corresponden a validación. Propuesta de conservar temporalmente por AC03: `evalua-campana-k6`, `evalua-campana-k6-f62`, `evalua-campana-k6-f62b`, `evalua-campana-k6-f62c` y `evalua-humo-k6`. La evidencia cruda comprobable en el repositorio está en `docs/evidencias/campana-k6/` y `docs/evidencias/humo-k6/`; mantener los proyectos de carga hasta confirmar si algún sufijo se necesita para reproducir las corridas. Candidatos a retirar, tras aprobación: `evalua-analitica`, `evalua-banco`, `evalua-cache-control`, `evalua-ciclos-validacion`, `evalua-credenciales-validacion`, `evalua-ranking-validacion`, `evalua-rendicion-validacion`, `evalua-resultados-validacion` y `evalua-tarea23`. Sus resultados históricos, pruebas/guiones y procedimientos están registrados en documentación/SDD; no todos cuentan con un directorio de evidencia cruda independiente.

Todos los contenedores PostgreSQL usan una instancia y volumen por proyecto; mismo nombre de base no implica almacenamiento compartido. No se inspeccionó el contenido de los volúmenes ni se acreditó que sea sintético o descartable. También hay volúmenes anónimos que requieren identificación antes de retirar datos. Por tanto, la propuesta inicial es quitar solamente contenedores detenidos y redes de proyectos aprobados, sin `-v` ni eliminación de imágenes; conservar todos los volúmenes hasta revisar o respaldar su contenido. El estado de salida 137 observado en algunos contenedores no se interpreta como prueba de OOM. No se ejecutó limpieza, inicio/parada, consulta de base, migración, prueba o reconstrucción.

Se corrigieron las referencias antiguas del despliegue y C4 Nivel 2; esta auditoría no demuestra capacidad AC03 ni cierra AC06. AC03 y AC06 siguen pendientes, Sprint 2 permanece abierto y Sprint 3 no iniciado. En el corte de esa nota la limpieza aún esperaba autorización; el inventario posterior y su ejecución se documentan debajo.

#### Inventario previo a la limpieza autorizada — 30/11/2026

Inspección Docker de solo lectura: los nueve proyectos autorizados suman 59 contenedores, todos detenidos (`Exited`), nueve redes default con etiqueta exacta del proyecto y cero endpoints adjuntos, 36 volúmenes nombrados (cuatro por proyecto) y un volumen anónimo de Redis Cache en `evalua-cache-control` (`6dfc84823ce928f904598a43b359acc9e378ee2b082198b5e58b3b4505a8dc7a`). Los IDs de las redes, conteos y prefijos de volúmenes están registrados en PROGRESO.md. Los datos de los volúmenes no se inspeccionaron y ninguno se eliminará.

`docker diff` encontró dos capas escribibles que obligan a conservar contenedores: `evalua-cache-control-frontend-1` añade recursos estáticos de la SPA; `evalua-ranking-validacion-backend-1` añade `/tmp/evalua-ranking-validacion.json`, contenido no determinado. Se preservan ambos y sus redes. El subconjunto autorizado para retiro es 57 contenedores detenidos y siete redes vacías exclusivas. Proyecto principal, cinco proyectos AC03, imágenes, volúmenes, archivos de configuración y evidencias permanecen fuera del alcance. La auditoría no inspeccionó datos de bases ni los contenidos de volúmenes.

#### Resultado de la limpieza selectiva

Tras un preflight final con IDs completos y etiquetas exactas se retiraron 57 contenedores detenidos y siete redes: `evalua-analitica` 7/7, `evalua-banco` 5/5, `evalua-cache-control` 8/9, `evalua-ciclos-validacion` 7/7, `evalua-credenciales-validacion` 7/7, `evalua-ranking-validacion` 6/7, `evalua-rendicion-validacion` 6/6, `evalua-resultados-validacion` 7/7 y `evalua-tarea23` 4/4. Permanecen un contenedor y una red en cache-control y ranking por las capas escribibles que no se podían descartar con seguridad.

Verificación posterior: `docker compose ls -a` muestra el proyecto principal, los cinco proyectos AC03 intactos y los dos proyectos parciales preservados. Los IDs de contenedores del principal y de cada proyecto AC03 se mantuvieron idénticos; principal: ocho servicios permanentes activos y el migrador `Exited (0)`. Los 65 volúmenes globales e IDs de imágenes coinciden con el inventario previo. Los 36 volúmenes nombrados y un volumen anónimo de los nueve proyectos siguen presentes. No se borraron volúmenes/imágenes, no se consultaron ni modificaron bases de datos, no se ejecutaron migraciones, reinicios ni pruebas. Las dos verificaciones previas que fallaron durante el preflight se detuvieron antes de cualquier eliminación.

### Adenda de alcance aprobada por pruebas manuales — tareas en preparación

Se registran las observaciones HU30–HU32/RF35–RF38 y las tareas nuevas en SDD de Usuarios, Frontend, Banco, Ranking y Analítica. El detalle de ciclo requiere distribución compacta sin alterar las métricas ni el aislamiento; la navegación debe usar la ruta de Usuarios existente y aplicar filtros del lado servidor. La condición académica se conserva de solo lectura por RF33. Gestión docente requiere filtros/tabla compacta, endpoint de vínculo coherente con OpenAPI, errores dentro de diálogos y selección obligatoria de sedes en alta AG con escritura atómica. Separatas, Desempeño y Analítica deben limitarse al curso y sedes vigentes del docente, también en backend.

Estas son observaciones manuales aún no corregidas ni verificadas por automatización. Se conserva la evidencia histórica, no se reabren tareas completadas. AC03 y AC06 siguen pendientes; no se ejecutaron pruebas, validación humana adicional, migraciones, operaciones de datos ni cambios de Docker. Próximo paso: revisar contratos y componentes de la primera tarea nueva (Usuarios 53), implementar y probar de forma focalizada.

### Usuarios 53 — ciclo y navegación
Implementada la presentación compacta y adaptable del detalle sin cambiar sus agregados. La ruta AG usa Usuarios existente y pasa rol/ciclo/sede; el servidor recibe los filtros al abrir el padrón. AS no ve selector de sede ni distribución redundante de una sola sede. La ventana del ciclo mantiene cierre/acción accesibles y limita el scroll al cuerpo; el cambio es optativo en `Ventana` para no alterar otras ventanas.

Validación real local: `gestion.test.tsx` 9/9 y compilación TypeScript/Vite aprobadas. No se ejecutaron E2E, integración PostgreSQL ni validación manual. Se conserva pendiente AC06 humana. Próxima tarea: Usuarios 54.

### Usuarios 54 — condición académica de solo lectura
Se corrigió una mutación real: el endpoint heredado actualizaba `usuarios.condicion` directamente. La UI ya no ofrece ese control, el caso de uso ahora rechaza la solicitud sin un puerto de escritura y el repositorio ya no implementa el UPDATE. OpenAPI mantiene el path deprecated y describe el 409 seguro. La condición registrada y los snapshots se conservan; el vínculo al ciclo sigue siendo el origen de la matrícula.

Pruebas reales: caso de uso 1/1; OpenAPI dirigido 1/1 (33 filtradas); Jest de gestión 9/9; builds backend/frontend aprobados. Suite HTTP de rutas no disponible por `connect EACCES 127.0.0.1`; validación manual queda pendiente. Se cierra task54, AC06 continúa abierto. Siguiente paso: task55.

### Usuarios 55 — filtros, tabla y rutas de docentes
Se agregó `cursoPrincipalId` a filtros de listado, controlador, caso de uso, repositorio SQL y OpenAPI. El filtro se ejecuta antes de total/página y no cambia el orden estable. La selección de sede mantiene aislamiento: AS solo recibe su sede y sus vínculos autorizados; AG obtiene todas las sedes asociadas aunque filtre el conjunto por una de ellas. La lista docente es compacta, omite correo/DNI y deja las acciones autorizadas dentro de Detalles. Se corrigió el 404 al usar las rutas existentes `/docentes/{id}/sedes` y `/docentes/{id}/curso-principal`; las acciones que alteran alcance requieren confirmación.

Resultados: Jest backend focalizado 40/40 en 3 suites; OpenAPI focalizado 1 aprobado/34 filtrados; Supertest de curso/estado/actor de sede 1 aprobado/47 filtrados; Jest frontend de gestión 10/10; builds backend y frontend aprobados. El Supertest se ejecutó con elevación de loopback y datos sintéticos; no tocó PostgreSQL. Pruebas humanas siguen pendientes. Próximo paso: task56, alta AG multisedes atómica y errores en ventana.

### Banco 16 / Frontend F2.3 — alcance docente de Separatas

Se completó la consulta autenticada `GET /api/banco-preguntas/mi-curso`: el backend resuelve el curso oficial mediante el puerto público de Usuarios y exige cuenta activa, curso único y sede vigente. La interfaz docente muestra el curso en solo lectura, limita el historial y no presenta selector/búsqueda; AG conserva el catálogo completo. El endpoint no admite curso indicado por el cliente. La subida sigue validando el alcance en backend, incluido el rechazo de curso manipulado antes de guardar. OpenAPI actualizado.

Resultados reales focalizados: casos de uso backend 13/13 en 2 suites; frontend Separatas 2/2; contrato HTTP/OpenAPI 2/2 (listener local autorizado); compilaciones backend y frontend aprobadas. Datos sintéticos y API simulada; sin acceso a PostgreSQL/Docker, migraciones o validación manual. Tarea Banco 16 y F2.3 cerradas. F5.3 y F6.3 siguen pendientes; AC03/AC06 permanecen abiertos, Sprint 2 abierto y Sprint 3 no iniciado.

### Adenda aprobada HU33/RF39 — nombres de simulacro (en preparación)

El usuario aprobó que AG ingrese un nombre descriptivo obligatorio al crear simulacros. Se conservan IDs internos, duración, preguntas, elegibilidad, rendición, calificación, ranking y snapshots. La migración pendiente 027 asignará `Simulacro anterior — {ID}` a registros existentes y debe preservar sus referencias. Los nombres deben aparecer en opciones/listados pertinentes de estudiantes, docentes y administradores. Análisis, requisitos, criterios y SDD de Banco, Rendición, Resultados, Ranking, Analítica, Usuarios y Frontend fueron ampliados aditivamente; el historial de tareas completadas permanece.

El primer desarrollo pendiente es Banco17: nombre, migración compatible, formulario/listado AG y OpenAPI; no se ejecutará la migración sobre la base operativa. Después se propagará el nombre por las opciones públicas y vistas, y se completará F5.3 con curso/sedes de alcance docente. El código parcial de Usuarios57 (consulta de sedes propias) está sin validar. En esta adenda documental no se ejecutaron pruebas ni compilaciones. AC03/AC06 siguen pendientes, Sprint 2 permanece abierto y Sprint 3 no inicia.

### Continuidad de HU32/HU33 y RF38/RF39 · 01/12/2026
La implementación local añadió nombre obligatorio, migración compatible 027 y su integración sintética; opciones de Banco para AG/AS y para docentes filtradas por curso; consulta autenticada de sedes activas propias en Usuarios; y presentación de nombres en Rendición, Resultados, Ranking y Analítica. El filtro de pregunta de Analítica se aplica también en backend. Los criterios de curso único, aislamiento de sedes, autorización y snapshots se conservan.

Resultados reales: frontend Jest focalizado de Banco/Rendición/Resultados/Ranking/Analítica aprobó 5 suites y 20/20 pruebas. Backend focalizado aprobó 11 suites y 35/35 pruebas unitarias; la prueba de integración de migración fue omitida por no disponer de `USUARIOS_TEST_DATABASE_URL`. El contrato HTTP/OpenAPI de Banco aprobó 1 suite y 2/2 pruebas al ejecutarse con acceso a loopback; el intento previo en sandbox informó `connect EACCES 127.0.0.1`. Compilaciones backend TypeScript y frontend TypeScript/Vite aprobaron. La suite E2E Banco con Chrome se inició, pero no informó lanzamiento/resultados dentro de unos 30 segundos y se interrumpió; queda pendiente y no se considera aprobada. No se aplicó migración ni se accedió a la base operativa o Docker.

Banco 17 y Frontend F2.4 permanecen abiertos hasta validar la migración 027 en `evalua_net_test`; comando desde la raíz con `USUARIOS_TEST_DATABASE_URL` temporal: `npm test -- --runInBand src/modules/banco-preguntas/infraestructura/nombres-simulacro.integration.test.ts`. Usuarios56 conserva pendiente su prueba PostgreSQL real de alta multisedes. Usuarios57, Banco18, Rendición12, Resultados10, Ranking11, Analítica10 y Frontend F3.3/F4.2/F5.3/F6.3 tienen implementación y pruebas sintéticas registradas en sus tareas. Las pruebas de usabilidad AC06 y capacidad AC03 siguen pendientes. Sprint 2 permanece abierto y Sprint 3 no iniciado.

### Cierre de Banco 17 y Frontend F2.4 · evidencia posterior
El usuario confirmó la integración PostgreSQL real de CA-BP09 en la base aislada `evalua_net_test`: 1/1 suite y 1/1 prueba PASS, 182 ms el caso y 3.221 s total. Se comprobó que 027 asigna nombres legibles a configuraciones y snapshots sin cambiar IDs o contenido; PostgreSQL reportó healthy y las variables temporales fueron eliminadas. La migración no se aplicó a la base operativa.

La corrida focalizada Playwright con Chrome aprobó 6/6 pruebas en 13.9 s: creación/listado de simulacro, nombre al iniciar/reanudar rendición e historial, en escritorio y móvil. Resultado del usuario PostgreSQL y E2E automatizado se distinguen de pruebas manuales: no se realizó verificación humana. Con los Jest (20/20 frontend y 35/35 backend), contrato HTTP/OpenAPI (2/2) y builds ya registrados, Banco17 y F2.4 quedan cerradas. AC03 y AC06 siguen pendientes; no se cierra Sprint 2 ni se inicia Sprint 3.

## Adenda de análisis y planificación por sede · 1 de diciembre de 2026

Se registró una revisión funcional aprobada para preparación de simulacros por sede: responsabilidades docente titular/refuerzo, banco lógico separado por sede, documentos de preguntas con seguimiento, programación y rendición temporal, cuadernillo protegido y resultados/analítica por sede y simulacro. Impacta a los seis módulos y la aplicación web, sin modificar el monolito modular, Clean Architecture, PostgreSQL central, Redis/RabbitMQ ni contratos implementados en esta fase.

La adenda RF40–RF45/HU34–HU37 y los criterios candidatos están en análisis y SDD; todavía no están implementados ni se actualizó OpenAPI. Las tareas nuevas quedan abiertas. Historiales sin procedencia verificable no se asignarán a una sede. Decisiones de permisos docentes, formato/clave, publicación, horarios, reutilización, descarga y transferencia externa están agrupadas con recomendaciones en `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md`. No se cambia ADR ni C4 estructural; Nivel 3 registra la futura necesidad de actualizar la vista de responsabilidades al aprobar contratos.

Postman queda planificado para después de estabilizar OpenAPI; no se creó colección. En `package.json` solo se identificó `pdf-parse` como herramienta de lectura, no un generador PDF dedicado; la opción se evaluará antes de añadir dependencias. En las Skills disponibles no se encontró una especializada en Frontend Design/UI-UX/design system; Playwright es herramienta E2E y las Skills existentes del repositorio son para implementación, pruebas Jest y cierre de sesión. No se instaló nada.

Evidencia de esta sesión: revisión documental y Git únicamente. No se ejecutaron Jest, compilaciones, Playwright, Postman, PostgreSQL, Docker, Gemini ni pruebas de carga. AC03/AC06 siguen pendientes; no se cierra Sprint 2 ni inicia Sprint 3.

## Registro previo de reglas y bloque Usuarios · estado corregido en adenda posterior

**Registro anterior, supersedido por la corrección posterior de este documento:** se anotó que el usuario confirmó las reglas RF40–RF45, incluyendo roles/formato/clave de entrega, publicación completa, ingreso tardío, reutilización y descarga. La adenda de estado vigente al final clasifica esos detalles como pendientes según el prompt actual.

Se completó Usuarios task58 (documentación/criterios) y quedan abiertos los pasos 59–62 de aplicación, migración compatible, contratos/OpenAPI, UI y validación. La migración 028 se diseñará con clasificación pendiente explícita y unicidad de titular en PostgreSQL; no se aplicará a la base operativa. No se inició Banco ni el flujo de simulacros.

Se definió el sistema de diseño en `docs/frontend/sistema-diseno.md`, reutilizando tokens ya presentes, y se añadió referencia a la Skill `evalua-net-ui`. Esta guía es la alternativa versionada si el catálogo activo no descubre la Skill personal.

## Corrección de estado del análisis por sede · 1 de diciembre de 2026

La fase actual es solo análisis/planificación: no implementa funcionalidades, migraciones ni interfaces. Se confirman tipo docente por vínculo, banco lógicamente aislado por sede sobre PostgreSQL central y catálogo compartido; AG tiene supervisión global y AS administra/supervisa su sede. Central no tiene privilegios especiales. Se mantienen intento único, persistencia/idempotencia, recuperación, cierre, snapshots y claves protegidas.

El párrafo anterior conserva el estado de la fase previa; la confirmación más reciente del usuario aprobó esos doce puntos. Solo reemplazos/preguntas sobrantes quedan para Banco y no bloquean Usuarios. No se ejecutaron pruebas/compilaciones ni se accedió a PostgreSQL, Docker o Gemini durante la fase documental anterior. AC03/AC06 continúan pendientes, Sprint 2 abierto y Sprint 3 no iniciado.

### Confirmación de reglas y alcance vigente

Las doce reglas enumeradas por el usuario están aprobadas. La Skill `evalua-net-ui` ahora aparece en el catálogo activo y se aplica con `docs/frontend/sistema-diseno.md`. Esta continuación implementa solo Usuarios 59–62; no Banco ni Simulacros.

### Estado de implementación Usuarios 59–62

Usuarios 59–62 y Frontend F1.12 están completadas: tipo por vínculo docente-sede, alta y gestión por AG/AS, filtro, clasificación explícita de legados, cambio controlado de tipo, auditoría y contratos OpenAPI. Se conserva la asignación legada sin inferencia. Backend focalizado: 75/75 en 6 suites; Supertest posterior: filtro 1/1, alta CA-U30 1/1 y clasificación protegida 1/1. Frontend: gestión 11/11 más regresión de clasificación 1/1. Builds backend y frontend aprobados.

El usuario ejecutó la integración PostgreSQL real en `evalua_net_test`: `asignaciones-docente.integration.test.ts` PASS 1/1 para CA-U31/U32; 618 ms el caso, 5.088 s total. Verificó conservación de vínculos legados, clasificación, multisedes, unicidad concurrente y curso único. No repetir sin causa y no aplicar la migración 028 a la base operativa. Playwright y validación manual siguen pendientes. Registro histórico de la etapa de Usuarios, supersedido el 1 de diciembre de 2026 por la autorización para continuar Banco y por la aprobación explícita de reemplazos/sobrantes. Las evidencias de Usuarios y los estados AC03/AC06 se conservan.

### Banco por sede: decisión aprobada y diseño task19 · 1 de diciembre de 2026

Quedaron aprobados los procedimientos antes pendientes: reemplazo prepublicación solo con pregunta validada del mismo curso/sede; cambios de contenido crean una versión que debe validar el docente, preservando anteriores; publicación congela la versión. Se permite sobreentrega, pero todas las preguntas deben validarse, el administrador elige exactamente la cantidad configurada y las sobrantes permanecen únicamente en el banco de su sede sin selección automática. No se comparten preguntas entre sedes ni se duplican dentro del examen. El diseño CA-BP10–12/RF42–44 y task19 quedó actualizado. Evidencia de esta continuación: documentación y Git únicamente; no hubo cambios de código, pruebas, migraciones o acceso a PostgreSQL/Docker. AC03/AC06 siguen pendientes; Sprint 2 abierto, Sprint 3 no iniciado.

Banco task20 evalúa que el backend carece de generador PDF (`pdf-parse` solo lee) y define un puerto de aplicación más adaptador de generación. Antes de publicación el PDF usa selección explícita actual; después usa snapshot congelado. El endpoint aplicará AG global/AS propia, no cacheará la descarga y excluirá claves/datos de respuesta correcta en origen. Se añadieron tareas 21–26 para esquema, casos de uso/aislamiento, API, interfaz, PDF y validación. Diseño documental; sin pruebas ni cambios operativos.

Banco task21: migración 029 y prueba PostgreSQL sintética preparadas para alcance/versionado por sede, backfill no clasificado, conteos por curso, deduplicación y congelamiento. `npm run build` aprobó; Jest de integración mostró 1 suite/1 prueba skipped al no existir `USUARIOS_TEST_DATABASE_URL`, requerido para `evalua_net_test`. No se aplicó la migración. La integración real sigue pendiente en task26 y no se declara aprobada.

Banco task22: dominio versionado y políticas de validación, selección por cupo, reemplazo prepublicación, sin duplicados, sobreentrega y bloqueo de publicación incompleta. Prueba focalizada final: 10/10; build backend y `git diff --check` aprobados. Primer intento 9/10 por fixture de cupo mal preparado, corregido antes de cerrar. La prueba usa datos sintéticos.

Banco task23 implementa repositorio transaccional, clave idempotente con huella, outbox Rabbit, selección y publicación congelada. Migraciones 030/031 añaden outbox y serialización. Pruebas focalizadas: 9/9 aprobadas; build y diff-check aprobados. La integración PostgreSQL real para migraciones 029–031 permanece pendiente (1 suite/1 prueba skipped por falta de `USUARIOS_TEST_DATABASE_URL`) y queda en task28; no se ejecutó SQL real.

Banco task24: entrega de DOCX/PDF limitada al docente titular activo, su curso y sede, y simulacro no publicado. El archivo original se almacena, el contenido se valida por firma/tamaño y la clave idempotente se ata a SHA-256. El puerto público Usuarios expone el tipo de vínculo sin leer tablas desde Banco. Regresión focalizada 34/34 en cuatro suites; build/diff-check aprobados.

Banco task25: procesamiento asíncrono con outbox y cola RabbitMQ propia, integrada en el runtime worker existente; publica únicamente ID opaco y el consumidor usa bloqueo por entrega, reintentos limitados y cola de fallos. El extractor local PDF/DOCX propone preguntas y alternativas a partir de texto; no decide claves, que quedan bajo responsabilidad del docente. Jest: 4 suites/17 pruebas PASS; build backend y diff-check PASS. No se ejecutaron integraciones PostgreSQL/Rabbit reales ni se aplicaron migraciones 029–032. El archivo original se conserva, pero extracción de imágenes, fórmulas y gráficos sigue pendiente de implementación/verificación; no se usó Gemini ni Docker. Próximo: task26 API/OpenAPI; luego interfaz, PDF y validación agrupada task29.

Banco task26: API REST/OpenAPI implementada con carga idempotente, seguimiento limitado por rol/sede, revisión docente con clave explícita, versionado de cambios, cantidades por curso, candidatas sin respuestas correctas, selección exacta y publicación. El administrador AS usa sede autenticada, incluidas opciones de simulacro filtradas en SQL; AG conserva alcance global. Jest focalizado 31/31 en 5 suites, contrato HTTP/OpenAPI 2/2 (loopback autorizado), build backend y diff-check aprobados. Sin prueba PostgreSQL. Próximo: UI de Banco/entregas task27.

### Implementación tasks 26–27 · 1 de diciembre de 2026

La interfaz de entregas ofrece al docente únicamente sedes con vínculo titular vigente y simulacros no publicados de su curso/sede; permite cargar DOCX/PDF, consultar el procesamiento, descargar su original y revisar o rechazar propuestas. La clave correcta solo se incorpora en la validación explícita del docente. AG mantiene alcance global y AS opera en su sede para configurar cupos, consultar candidatas validadas, seleccionar exactamente la cantidad y confirmar publicación. El backend vuelve a verificar permisos.

Rutas de apoyo reflejadas en OpenAPI: GET /mi-curso/sedes, GET /mi-curso/simulacros?sedeId=... y GET /entregas/{id}/archivo. La descarga del original revalida el alcance y no serializa la ruta almacenada al cliente. Las opciones administrativas incluyen sedeId para filtrar; las opciones de selección no exponen claves.

Evidencia de task27: backend focalizado 19/19 en 3 suites; contrato HTTP/OpenAPI 2/2; frontend 2/2; compilaciones backend y frontend aprobadas. Datos sintéticos y API simulada. Sin PostgreSQL real, Playwright ni validación manual; migraciones 029–032 no aplicadas a la base operativa. Task28 (cuadernillo PDF) y task29 (validación agrupada) siguen abiertas.

### Banco task28 - cuadernillo PDF (evidencia histórica del estado parcial)

Se incorporó el puerto GeneradorCuadernillo, la consulta transaccional del alcance desde PostgreSQL, la selección vigente antes de publicar y el snapshot congelado después; el repositorio proyecta preguntas/alternativas sin correcta, y AG/AS reciben una descarga application/pdf con Cache-Control: no-store. La UI permite solicitarla para el simulacro seleccionado. OpenAPI registra la respuesta binaria.

Evidencias reales: Jest de aplicación/repositorio/PDFKit 8/8 en 3 suites; contrato HTTP/OpenAPI 2/2; frontend de entregas y descarga 2/2; builds backend y frontend aprobados. No se hizo integración PostgreSQL real, Playwright, prueba manual ni aplicación de migraciones. La instalación de PDFKit reportó 21 vulnerabilidades en el árbol resultante y avisos de paquetes deprecados; no se ejecutó npm audit fix.

Esta nota describe el estado previo a la autorización posterior y se conserva como historial; su diagnóstico fue resuelto por la implementación vigente de Banco 28, registrada a continuación. Task29 conserva las integraciones PostgreSQL y la validación E2E agrupadas.

### Banco 28 · contenido visual versionado y seguro

El contenido visual reside en `contenido.visuales` dentro de cada versión inmutable, limitado a fórmulas/descripciones textuales, tablas e imágenes/diagramas PNG o JPEG con texto alternativo. El docente corrige o complementa la propuesta en el flujo de revisión existente. Se eliminan metadatos de imagen antes de persistir y de generar PDF. La migración 033 valida la forma del objeto visual y conserva contenido legado. La selección y el snapshot exigen la versión validada exacta de la misma sede; PDF y Rendición reciben una proyección sin claves, soluciones ni documento original.

Revalidación observada: Jest backend 14/14 en 5 suites, Jest frontend 4/4 en 2 suites, builds backend/frontend y `git diff --check` aprobados. Contrato HTTP/OpenAPI 2/2 aprobado en la ejecución focalizada previa, no repetida. La integración nueva `contenido-visual-pregunta.integration.test.ts` se ejecutó sin `USUARIOS_TEST_DATABASE_URL` y quedó omitida (1 test skipped); falta correrla con PostgreSQL aislado `evalua_net_test`. El intento único `npm run test:e2e -- e2e/banco.spec.ts` inició la vista previa, pero no produjo resultados en ~70 s y se interrumpió; E2E sigue pendiente. No se aplicó migración a la base operativa. Banco task28 implementada; task29 permanece abierta. F5.4 sigue parcial por sus entregables de resultados/ranking y E2E; AC03 y AC06 siguen pendientes.

### Diseño RF43 / Rendición task13

La SDD define programación por sede con reloj de servidor y vencimiento individual `min(inicio del intento + duración, fin programado)`. AS administra su sede y AG conserva alcance global; matrícula/eligibilidad, intento único, snapshots, recuperación, sincronización, claves y modalidades virtual/impresa siguen vigentes. Programación legada sin procedencia no se completa por inferencia, y no se modifica tras abrir la ventana. Banco expone los metadatos por puerto público para evitar acceso cruzado a sus tablas. Task13 queda cerrada como diseño; task14 implementará migración/contrato/validación, sin aplicar cambios a la base operativa.

### Resultados por sede y adaptaciones esenciales de Ranking/Analítica

Resultados 11 implementada: el cierre de Rendición transmite la sede del intento; Resultados la persiste y filtra sus consultas internas por simulacro/sede. Migración 034 asigna sede a legado solo por coincidencia exacta con un intento que registra sede; el resto se conserva sin clasificación. Ranking compara sede y simulacro del resultado frente al intento histórico. Analítica aplica filtros autorizados y valida cada cierre. No se cambiaron permisos, cálculo, snapshots ni contratos HTTP públicos. Swagger está disponible en `http://localhost:3000/api-docs/` y reúne los seis módulos.

Validación real: compilaciones backend y frontend aprobadas; Jest focalizado: 13 suites aprobaron, 24 pruebas pasaron y la integración PostgreSQL quedó omitida por no tener configurada la URL aislada; el contrato REST/OpenAPI aprobó 1/1. La corrida inicial encontró una sede incoherente en el fixture de Ranking; corregido el fixture, la siguiente corrida aprobó. Falta ejecutar `postgres-resultados-sede.integration.test.ts` en `evalua_net_test`; no aplicar esta migración sobre la base operativa. AC03/AC06 pendientes, Sprint 2 abierto.

### Ejecutor k6 en Windows PowerShell

`ejecutar-escalon.ps1` lee la salida JSON de `docker inspect` para comparar la etiqueta `com.docker.compose.project`, evitando el error de parseo de claves con puntos y conservando las verificaciones de aislamiento. La sintaxis PowerShell y la lectura sintética pasaron; no se pudo validar contra Docker porque el socket de Docker Desktop devolvió permiso denegado. No se ejecutaron k6 ni campañas. El escalado sigue sujeto a autorización y a resolver el umbral fallido conocido en 50 VU.

### Continuación técnica: AC10, k6 y revisión focalizada de UI

AC10: se amplió el extractor local del flujo confidencial de preguntas. DOCX convierte tablas a filas estructuradas y conserva imágenes PNG/JPEG en la ubicación observada del documento; las fórmulas legibles se conservan como texto. PDF extrae imagen y la adjunta a la propuesta solo si la página contiene una pregunta estructurada; si hay más de una, genera una advertencia sin asociarla. El docente ve esa advertencia, conserva acceso al original y puede corregir la propuesta en la revisión existente. Las propuestas siguen pendientes y con clave nula. El corpus solo usa documentos ficticios.

Validación AC10: Jest focalizado de corpus DOCX/PDF, extractor y caso de uso: 3 suites y 10 pruebas aprobadas; frontend de revisión de entregas: 1 suite y 2 pruebas aprobadas. Builds backend y frontend aprobados. Los ejemplos cubren: tabla/imagen/formula textual en DOCX; texto matemático/tabla e imagen en PDF con pregunta única; y página PDF con dos preguntas en la que la imagen se advierte sin asignación. Esta matriz describe casos de regresión, no porcentaje de fidelidad ni aprobación de AC10. AC10 permanece pendiente de evaluación humana representativa y fijación del umbral. Sin Gemini ni migraciones.

k6: se corrigió la discrepancia entre credenciales de administrador `ADMIN_GENERAL_*` y `ADMIN_SINTETICO_*`: el preparador ahora recibe las mismas credenciales `.invalid` que el motor y PowerShell las transmite explícitamente al contenedor aislado. El ciclo sintético se calcula desde la fecha de ejecución; se valida simulacro con sede indicada, ventana abierta y preguntas elegidas por el flujo oficial antes de crear el padrón. Utilidades: 3/3 pruebas; syntax check de Node y parser AST PowerShell aprobados. No se ejecutaron HTTP, Docker ni k6; las comprobaciones de proyecto, red interna, ausencia de puertos y proveedores simulados se conservaron. Dashboard previo basado en datos observados permanece sin alteraciones; no se justificaron optimizaciones adicionales sin perfilamiento autorizado. AC03 continúa pendiente; 50 VU históricamente incumplió umbrales.

UI/UX: la revisión estática de rutas/perfiles (AG, AS, docente, postulante) y tokens/componentes se cotejó con el sistema de diseño. La única inconsistencia demostrada dentro de este alcance era que una asociación visual no reconocida no se explicaba durante la revisión; ahora se muestra una nota accesible vinculada al original. Playwright de navegación para cuatro roles se intentó con Chrome, pero no inició/emitió resultados y se interrumpió; no se declara aprobada esa validación ni AC06. La auditoría npm raíz/frontend se intentó una sola vez y ambas consultas fallaron por DNS `ENOTFOUND registry.npmjs.org`; no se obtuvo informe de vulnerabilidades.

Configuración: `docker-compose.yml` publica el backend como `${PORT:-3000}:3000`; con el valor predeterminado, `http://localhost:3000/health` es la dirección directa correcta. La 034 sigue aplicada y la 035 pendiente según la última evidencia de lectura; no se aplicó migración ni se reinició Docker. Se conservó el workflow CI vigente con PostgreSQL efímero y artefactos, sin ejecutarlo remotamente. AC03/AC06/AC10 siguen pendientes, Sprint 2 abierto y Sprint 3 no iniciado.

Excepción de publicación autorizada (2026-12-01): se publica la credencial fija de prueba del servicio PostgreSQL definido en `.github/workflows/ci.yml` únicamente para el job efímero de Actions. No se reutiliza en Compose local/operativo ni en despliegues; la instancia `evalua_net_test` se crea y elimina con la ejecución. La excepción no incluye credenciales, tokens o datos reales. Se mantiene registrada para que futuras auditorías distingan esta configuración de un secreto operativo.

### Correcciones de la ejecución CI #46807074607 · 2026-12-01

Registros aportados por el usuario: backend 144/146 suites, 679/681 pruebas; Playwright 28/34. Compilaciones, Jest frontend y exportador k6 aprobaron. Se corrigió el 401 ausente en OpenAPI de programación, el análisis de dominio compartido y límites de aplicación (puerto de hash y contrato de consultas docentes), y los escenarios E2E con los permisos/rutas vigentes y matrícula derivada del ciclo. Validación local focalizada: backend 3 suites/8 pruebas, Playwright Chrome 12/12 en escritorio/móvil, ambas compilaciones aprobadas. La nueva [ejecución CI #46810685958](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/46810685958), commit `6e5348b`, terminó `success`: Jest con cobertura backend, PostgreSQL efímero, compilaciones, exportador k6 seguro, Jest frontend y Playwright aprobaron; los artefactos de cobertura/reportes se cargaron correctamente. No se atribuyen recuentos ni porcentajes distintos de los disponibles. AC03/AC06/AC10 permanecen pendientes; Sprint 2 abierto.

### Optimización experimental de bcrypt · 2026-12-02

Se cambió el adaptador de usuarios a bcrypt nativo asíncrono (6.0.0), detrás del puerto existente, manteniendo costo 10, hashes almacenados y contratos. bcryptjs queda como dependencia de desarrollo para verificar compatibilidad histórica. Jest focalizado de autenticación y seed: 7 suites/28 pruebas aprobadas; build backend, sintaxis de perfiladores y PowerShell aprobados. Compose aislado configura UV_THREADPOOL_SIZE=4/8 y elimina publicaciones de puertos de PostgreSQL, frontend, backend y RabbitMQ; su red permanece interna.

La ejecución local fue Windows/Node 24.18.0. El paquete declara compatibilidad Node >=18, Windows x64/arm64 y Linux musl; no se ejecutó runtime Node20 Alpine ni CI. No se reconstruyó Docker, no se usó base de datos ni migraciones, y no se ejecutaron perfiles o campañas k6. Las mediciones de 100 VU y bcryptjs anteriores son evidencia aportada por el usuario y solo motivan la hipótesis; no hay todavía comparación posterior ni prueba de que el cambio reduzca p95. Mantener tarea 8l, AC03, AC06 y Sprint 2 abiertos.

### Diagnóstico controlado a 500 VU · 2026-12-02

La evidencia existente completó checks y conciliación funcional, pero no rendimiento (k6 exit 99): p95 habitual 6,755.1 ms, inicio 7,085.35 ms y cierre-a-nota 15,165.05 ms. CPU máxima: backend 783.4%, generador 391.7% en otra muestra; PostgreSQL 58.0%, RabbitMQ 64.1% y Redis 6.6%. Hubo 4,318 consultas a resultados. Pool wait, demora de consultas/transacciones y profundidad de cola durante la ejecución no están disponibles, así que no se afirma una causa única. Se autorizó instrumentación opcional aislada y una proyección PostgreSQL mínima por petición protegida; no se autorizó cambiar el flujo de exámenes ni ejecutar otra carga. AC03 permanece pendiente.

### Instrumentación aislada y proyección de autenticación · 2026-12-02

Se completaron las tareas autorizadas 8m y Usuarios 65. El perfil optativo, default 0, registra event loop, CPU/memoria del proceso y contenedores, adquisición pool, consultas/transacciones PG y estado/espera/proceso de ambas colas de Resultados. El runner conserva verificaciones de proyecto/red/proveedores sintéticos y captura las métricas solo al habilitar la variable; el escenario y umbrales no cambian. La consulta de autenticación conserva lectura PostgreSQL por petición y usa campos mínimos sin DNI/hash; no usa caché ni modifica revocación, permisos, credenciales, JWT o HTTP.

Validaciones observadas: Jest 52/52 en 4 suites; compilación backend, `node --check`, parser AST de PowerShell y `git diff --check` aprobados. No se ejecutó Docker, integración PostgreSQL, perfil ni k6. Los cambios locales anteriores y la evidencia histórica se conservaron; no hubo commit ni push. 8l y AC03 siguen abiertos, Sprint 2 sigue abierto.

### Optimización controlada con evidencia 50/100/250 VU · 2026-12-03

Resultados reportados por el usuario: 50/100 VU aprobados; 250 VU no aprobado para REST habitual (p95 3 245,59 ms), guardado (1 631,99 ms) y obtención de nota (6 745,55 ms). Checks y conciliación 100%, errores técnicos 0%. El análisis de métricas por ruta, TTFB y recursos, con sus límites de atribución, queda en `specs/validacion-sprint-2/spec.md`. El código usa `FOR UPDATE` en el GET de examen pese a ser lectura; se registra como mejora acotada separar este acceso manteniendo bloqueo en escritura/finalización. No se retira la protección idempotente del worker sin evidencia de redelivery. No se ejecutó carga ni se modificaron las evidencias. AC03 continúa pendiente.

Optimización 8o: se eliminó el `FOR UPDATE` innecesario de la lectura GET de un intento. La lectura y la propiedad siguen verificándose; las rutas de modificación conservan el bloqueo. Jest focalizado 3 suites/8 pruebas y build backend aprobaron. La implementación no altera rutas ni cuerpos REST. Sin prueba PostgreSQL o campaña k6 de esta modificación, no se afirma mejora de capacidad; AC03 permanece pendiente. No se modificaron datos/evidencias, no se ejecutó Docker y no se hicieron commits/push.

### Evidencia 50/100/250 y planificación escalable · 2026-12-03
La campaña 13:06–13:10 obtuvo 50/100 aprobadas y 250 no aprobado. En 250: habitual p95 2 444,30 ms, guardado 786,22 ms, ranking 353,09 ms, cierre-a-nota 5 754,10 ms; checks y conciliación 100%, errores 0. El backend llegó a 752,91% CPU en muestra puntual (8 CPU disponibles en el entorno), RabbitMQ 100,34%, PostgreSQL 41,24%, worker de resultados 0,92% y generador 19,70%. La campaña 500 anterior mostró generador 391,72%, posible competencia por CPU en esa prueba. La evidencia no incluye instrumentación interna durante aceptación, no permite atribuir wait/SQL/worker ni probar sostenibilidad; las colas estaban vacías al cierre. Se documentó el diseño de perfil Compose aislado y pasos k6 exactos, sin tocar Compose principal ni ejecutar carga. AC03 continúa pendiente; no se afirma soporte de 2 000.

### Validación local del perfil escalable · 2026-12-03

El override de pruebas añade procesos API `api-perf`, workers Resultados configurables y Nginx sobre red interna; el backend base sigue siendo el único ejecutor de tareas programadas. CPU, memoria y pools son configurables; el runner comprueba las réplicas, servicios aislados y el presupuesto de conexiones frente al máximo real de PostgreSQL, dejando reserva de 20. La campaña admite escalón inicial, conserva la carga/umbrales, prepara cohortes y simulacro sintéticos con preguntas validadas, registra conciliación/JSON/CSV/dashboard y termina con código de error al incumplir umbrales.

Jest focalizado 75/75 (8 suites), pruebas Node 4/4, compilación backend, parser PowerShell, Compose estático y diff-check aprobaron. No se levantó Docker, ni PostgreSQL, ni se ejecutó k6. A 250 VU permanecen p95 habitual 2 444,30 ms y cierre-a-nota 5 754,10 ms sobre sus umbrales; presión máxima backend 752,91% en muestra histórica. Sin instrumentación de aceptación no se asigna una causa única. El generador permanece en el host Docker, por lo que las cargas grandes no prueban capacidad independiente. Recursos actuales no verificados; no se declara soporte de 1 500–2 000 usuarios. Tareas 8o/8p/8q, AC03 y Sprint 2 quedan abiertos.

Validación de la enmienda de criterios (2026-12-03): Node `--test pruebas/carga/preparar-humo.test.cjs pruebas/carga/evidencia-segura.test.mjs` aprobó 8/8. Sintaxis Node de preparador, resumen, dashboard, verificador y guion k6, más AST de ambos scripts PowerShell, aprobados. No se ejecutaron Docker ni k6; esta validación estática no acredita latencia ni capacidad. AC01/AC03 siguen pendientes.

## Consolidación de pruebas y rendimiento antes de commits · 2026-12-03

Git verificó main=f18d2c8, 309 commits y sincronización exacta con origin/main; 517 rutas locales pendientes (50 modificadas, 467 nuevas), sin stage inicial. El CI #70 se registra como aprobado según el reporte del usuario; en esta sesión no se verificó remotamente porque gh no está disponible y la página web de Actions no abrió.

El usuario reporta backend Jest 148 suites/697 pruebas aprobadas, cobertura 80,13 % sentencias, 74,34 % ramas, 76,43 % funciones y 83,55 % líneas. Frontend cuenta con una validación anterior de 15 suites/69 Jest y Playwright 34/34 (17 desktop, 17 móvil), cobertura 70,16/68,13/66,03/75,70 %. No se repitieron estas regresiones; la evidencia frontend anterior no se presenta como posterior a las últimas optimizaciones.

La revisión de los resúmenes rendimiento-v2 confirma aprobaciones al menos una vez a 50, 100, 200, 250, 300, 350, 400, 450, 500 y 600 VU. Hubo variabilidad en 250/450/500/600; el resultado 600 de 3461,99/2006,88/7922,90/641,45 ms p95 aprobó, pero tres corridas 600 posteriores no, así que 600 no es sostenible de forma consistente. 700 falló (habitual p95 5972,97 ms) y 1000 fue evaluado/no aprobado (habitual 6626,50 ms; cierre-nota 14485,90 ms). 650/750/800 y 1300–2000 están pendientes; 2000 no está validado. Checks y conciliación fueron 100 %, errores técnicos 0 % en las ejecuciones revisadas. Las iteraciones completadas no equivalen a PASS. Se conservan los límites aprobados de rendimiento-v2-2026-12-03 y las clasificaciones previas. El perfil local registrado tuvo 8 CPU/~3,74 GiB; no se atribuye causalidad exclusiva al hardware, ni se garantiza capacidad productiva. El caso de carga usa una sola pregunta y requiere una evaluación representativa de 100.

Se excluyen del commit 43 ficheros NDJSON crudos no rastreados (437 741 119 bytes; 53 archivos/450 890 008 bytes en total), que permanecen en disco. Se conservan resúmenes JSON, CSV, dashboards y artefactos pequeños. El escaneo de patrones de alta confianza en artefactos livianos no encontró credenciales; no se hallaron respaldos ni archivos .env entre los cambios. La auditoría anterior reportó 21 vulnerabilidades en el árbol PDFKit (20 moderadas/1 crítica) sin separación producción/desarrollo; npm audit posterior no recibió advisories por ENOTFOUND. No afirmar ausencia actual de vulnerabilidades.

La evidencia detallada de estabilidad por escalón, estado de AC03 y limitación del examen sintético queda en la SDD de validación. AC03/06/10 siguen abiertas; Sprint 2 no se cierra y Sprint 3 no inicia.

Modernización estética del frontend (2026-12-06): actualizados tokens, acentos por módulo, encabezado compacto y estilos compartidos de controles/estados. Validación final focalizada de aplicación, editor y Separatas: 3 suites/20 pruebas aprobadas; compilación frontend y `git diff --check` aprobados. No se ejecutó Playwright ni evaluación humana AC06. F7.5, AC06 y Sprint 2 permanecen abiertos.

Preparación repetible k6 (2026-12-04): se corrigió la colisión de DNI entre lotes sintéticos persistidos; el preparador reintenta solo el 409 exacto de DNI duplicado y nunca elimina datos ni reintenta otros conflictos. Node focalizado 7/7 y sintaxis aprobadas; no se ejecutaron HTTP ni carga. Evidencia histórica nueva: 400 VU tuvo una corrida no aprobada (habitual p95 3616,74 ms) y otra aprobada (3014,57 ms); 450 VU no aprobada (5100,81 ms). No hay estabilidad demostrada a 400 ni aprobación de AC03. Ver task 8s en `specs/validacion-sprint-2/tasks.md`.
Validaciones de consolidación (Codex, 2026-12-03): pruebas focalizadas Node 8/8 PASS; node --check del preparador, resumen seguro, dashboard, verificador y script k6 PASS; AST de los dos runners PowerShell PASS. Tres combinaciones de docker compose config --quiet aprobaron con variables sintéticas temporales de pool/hilos; no arrancaron servicios. No se ejecutaron Jest integral, Playwright, compilaciones, k6 ni campañas en esta consolidación. git diff --check se verificará al cerrar la preparación.

### Revisión de reglas académicas semanales · 2026-12-06 (plan documental)

El usuario aprobó un nuevo flujo que sustituye la preparación docente de preguntas por simulacro. Se actualizan HU38–HU43/RF46–RF54 y el plan técnico, preservando el registro histórico. Se mantienen los seis módulos, roles, arquitectura, rendición y notas existentes. Las nuevas funciones no están implementadas por esta actualización; tareas Banco 32–42 y frontend F7.6–F7.10 están pendientes. El Sprint 2 no se cierra ni se cambia su estado por esta adenda; AC03, AC06 y AC10 no reciben aprobaciones nuevas.

### Planificación académica semanal · Etapa 2 · 2026-12-06
Se precisaron calendario y fechas límite antes de codificar. La tarea Banco 32 se registra completada en documentación. Código local en curso para Banco 33: migración 040 (pendiente de validar en PostgreSQL aislado), calendario backend/frontend, límites por semana, temas con revisiones históricas, importación XLSX con plantilla/preview/confirmación e interfaz de consulta para docentes. No se declara CA-BP15 aprobada hasta terminar Jest, compilaciones e integración aislada. Ciclos históricos permanecen intactos. No se aplicó migración operativa ni se ejecutó Docker, k6 o Playwright.

### Resultado de validación focalizada · 2026-12-06
Backend compiló; Jest de calendario/ciclos/caso de uso/parser y rutas: 5 suites/15 pruebas aprobadas. Frontend planificación y aplicación: 2 suites/20 pruebas aprobadas y compilación aprobada; Vite mantiene una advertencia de bundle >500 kB. `git diff --check` aprobado. La migración 040 aún requiere ejecución de integración en PostgreSQL aislado; Playwright/revisión visual humana no ejecutados. Por ello Banco 33 y F7.7a permanecen abiertos. No se afirma AC03/AC06 ni cierre de Sprint 2.

### Corrección consolidada de Etapa 2 · 2026-12-06
La planificación quedó con escritura AS limitada por el backend a su sede autenticada, consulta global/por sede para AG y lectura acotada para docentes. Los filtros SQL conservan los cursos sin temas; la UI deriva estados pendientes del catálogo sin insertar temas. Gestión de Usuarios oculta Sedes a AS, restringe el alta de estudiante a Estudiantes y cierra/desmonta formularios correctamente. Codex ejecutó 2 suites/9 pruebas backend y 4 suites/39 pruebas frontend, todas PASS; builds backend y frontend PASS. La compilación frontend conserva advertencia de bundle 511,53 kB. La integración 040 que el usuario había reportado aprobada precede a un cambio en la consulta SQL, así que se solicita repetirla en PostgreSQL aislado; no se tocó la base local ni se ejecutaron migraciones. Playwright actualizado pero no aprobado: el intento de navegador fue interrumpido sin resultado. Revisión humana AC06 sigue pendiente; Sprint 2 abierto.

### Formato matricial y correcciones de planificación · 2026-12-07
Se actualizó el formato a hoja única, 17 cursos oficiales y N semanas derivadas del ciclo; temas por líneas y preview con celda de origen. Se corrigieron el conteo de semanas y las fechas/historial por versión. Evidencia Codex: parser/caso de uso 15/15, rutas Supertest 6/6, frontend 7/7; compilaciones backend/frontend PASS. La integración PostgreSQL 040 se omitió por falta de conexión de pruebas aislada. Playwright detecta dos proyectos, pero la ejecución real quedó sin salida del navegador e interrumpida; no se aprueba. El archivo original del rechazo manual no está disponible, por lo que su causa concreta sigue pendiente. Banco 33 y F7.7a/b continúan abiertas; AC03 y AC06 siguen pendientes, Sprint 2 abierto.

### Planificación académica común por ciclo · 2026-12-08
El temario pasa a ser común por ciclo/semana/curso. AG registra/importa/edita; AS consulta y define su límite de sede; docentes consultan su curso. La migración 041 conserva origen e historial, separa fechas límite locales y aborta ante divergencias entre sedes. Validación Codex: backend 3 suites/22 pruebas PASS y build PASS; frontend Planificación 8/8 y build PASS (aviso de chunk Vite >500 kB). La integración PostgreSQL 041 se omitió por falta de conexión aislada. Playwright de navegador no ejecutado; `--list` reconoció 2 casos (escritorio y móvil). `git diff --check` PASS, con avisos informativos LF/CRLF. No se aplicó migración ni se tocaron servicios. Banco 33c y F7.7c siguen abiertas; AC03/AC06 y Sprint 2 mantienen su estado.

Actualización de interfaz · 2026-12-08: cursos ordenados A–Z antes de paginar, 10 por defecto con opciones 10/15/25, controles y total bajo la tabla y reinicio de página al cambiar ciclo, semana, curso o búsqueda. Cada curso con temas tiene una acción Editar y una Historial; los diálogos permiten escoger el tema y conservar la trazabilidad individual. Jest focalizado 10/10 PASS y build frontend PASS (aviso Vite: chunk 518,23 kB). No se ejecutó Playwright. F7.7c continúa abierta hasta integración de migración 041, E2E y revisión visual.
### Importación masiva de docentes · evidencia técnica local · 2026-12-08
En desarrollo según RF55/CA-U35: migration 042 y almacenamiento docente separado del pipeline de estudiantes; template/preview paginada/confirmación protegidas por alcance; registro y vínculos reutilizan el caso de uso individual; procesamiento con outbox/RabbitMQ; tipo de asignación visible por sede. No aplicar migration operativa antes de su validación aislada.

Resultados Codex: backend parser/caso de uso 2 suites/6 PASS y build PASS; PostgreSQL integration 042 omitida por no existir conexión configurada con `evalua_net_test`; contrato OpenAPI enumeró rutas, 8 verificaciones pasaron y 36 llamadas HTTP fallaron por `EACCES` loopback. Frontend gestión 1 suite/18 PASS y build PASS, con aviso Vite sobre bundle 522,78 kB. Pendientes: prueba PostgreSQL aislada, HTTP de aislamiento entre sedes y validación del worker con RabbitMQ de pruebas. Task 72 sigue abierta. Sin cambios en datos operativos, sin commit/push, Sprint 2 continúa abierto.

### Interoperabilidad de importación Excel · 2026-12-08
Estudiantes, docentes y planificación aceptan XLSX/OOXML y XLS/BIFF. La extensión se valida en el endpoint y el contenido por firma; se dejó de depender de tipos MIME variables entre Excel, LibreOffice y navegadores. Un lector común adapta las celdas sin reemplazar las validaciones funcionales. Las plantillas descargables continúan como XLSX.

Validación focalizada: backend 7 suites/91 pruebas PASS (incluye fixtures openpyxl y libros XLS sintéticos), frontend 3 suites/29 PASS, compilaciones backend/frontend PASS. El archivo usado en la incidencia manual no se conservó: el rechazo histórico exacto no se puede reproducir, pero las restricciones de `.xls` y MIME rígido encontradas en código están corregidas. La auditoría npm de instalación reportó 26 hallazgos en el árbol total, no atribuidos todos a SheetJS. Véanse las tareas 73 de Usuarios y 34 de Banco y `PROGRESO.md`. Sin cambios de reglas, base, migraciones, commits, push ni despliegues.

### Exportación XLSX de padrones · 2026-12-09
Se implementó RF56/HU45/CA-U36 para los padrones de Estudiantes y Docentes: acciones Registrar, Importar Excel y Exportar Excel; plantilla solo dentro del diálogo de importación; descarga de todos los registros filtrados dentro del alcance AG/AS y sin datos de credenciales. La tarea 74 de Usuarios se cierra con validación focalizada.

Validación Codex: backend 5 suites/80 pruebas PASS (consulta/caso de uso y generador 30, rutas 4, contrato OpenAPI 46); frontend 2 suites/27 pruebas PASS; compilaciones backend/frontend y `git diff --check` aprobados. El build frontend muestra el aviso de bundle JS superior a 500 kB.

Evidencia manual reportada: la carga masiva de docentes de Central procesó 16 registros nuevos sin errores ni conflictos. Se mantiene separada y no reemplaza las pruebas automatizadas pendientes del worker RabbitMQ (tarea 72).

### Material académico semanal · implementación local etapa 3 · 2026-12-09
Se añadió migración 043 (no aplicada), repositorio/versionado y auditoría, endpoints protegidos y pantallas por rol para publicación, sustitución, retiro lógico, ocultamiento administrativo, seguimiento y consulta estudiantil por sede/ciclo. La publicación no activa extracción ni IA. Resultados de validación focalizada de esta intervención se añadirán únicamente después de ejecutar las suites y builds; integración PostgreSQL, aislamiento HTTP, Playwright/revisión visual continúan pendientes si el sandbox bloquea la conexión. No se cierra Sprint 2.

Validación Codex de etapa 3 (2026-12-09): backend focalizado 2 suites/15 pruebas PASS; frontend 2 suites/6 PASS; compilaciones backend y frontend PASS. La integración PostgreSQL 043 no se ejecutó al faltar una URL que garantice localhost/evalua_net_test; no se aplicó la migración. E2E y revisión visual manual pendientes; no se cierra Sprint 2.

Corrección final registrada (2026-12-09): el endpoint UI de ocultamiento se alineó con OpenAPI; ciclo de estudiante se deriva desde Usuarios, y se añadieron fecha límite visible y tipo de material en el agrupamiento estudiante. Banco ya usa el puerto público de Usuarios para nombres/ciclo, sin consultas directas desde su repositorio a tablas de otros módulos. Validación final Codex: Backend 17/17 Jest focalizadas, Frontend 7/7, ambos builds PASS. La integración 043, Playwright y revisión visual siguen pendientes; Sprint 2 abierto.

Actualización final de evidencia (2026-12-09): el backend focalizado aumentó a 19/19 tras cubrir reemplazo exitoso/versionado y el rechazo de ocultamiento entre sedes; el frontend permanece en 7/7 y ambas compilaciones PASS. PostgreSQL 043 y revisión E2E/visual pendientes.

Recuento final backend etapa 3 actualizado (2026-12-09): 2 suites/20 pruebas focalizadas PASS tras añadir el caso de límite 20 MiB; build backend PASS. La integración PostgreSQL 043 sigue pendiente.

### Ajuste posterior de materiales semanales · 2026-12-09
El usuario confirmó la aplicación local previa de 043. La corrección agrega migración 044 aditiva, sin crear tareas de limpieza para datos anteriores. Las vistas/API limitan listados al estado vigente publicado u oculto; se retira el historial público, se agrega republicación administrativa con auditoría y se implementa cola recuperable de archivos para reemplazo/retiro, respetando referencias. Validación Codex: backend 21 pruebas de caso de uso y 5 HTTP/OpenAPI PASS; frontend 9 PASS; builds backend/frontend PASS. Integración PostgreSQL 044 omitida por no tener URL aislada segura; E2E/revisión manual no ejecutados. La evidencia previa de 043 corresponde a la confirmación del usuario y no se repitió.

Aclaración de evidencia PostgreSQL 044: el intento real desde Codex contra `localhost:5434/evalua_net_test` falló con `ECONNREFUSED` en IPv4 e IPv6 antes de crear el esquema temporal. No se aplicó 044 ni se tocaron tablas/datos. La integración continúa pendiente; la prueba manual debe ejecutarse cuando PostgreSQL aislado esté activo.

### Cierre de etapa 3 · materiales semanales · 2026-12-09
Se actualizaron las descripciones de cabecera por rol, filtros estudiantiles de semana/curso, identificación persistente de sede para AS mediante un endpoint protegido que devuelve solo la sede autenticada, búsqueda por nombre en seguimiento y presentación segura de materiales ocultos al docente. Backend focalizado 3 suites/31 PASS, frontend 2 suites/12 PASS, builds backend/frontend PASS; Playwright con Chrome 8/8 PASS entre escritorio/móvil y los cuatro roles, mediante API simulada. Se comprobó en pruebas el aislamiento de consulta/archivo, descarga estudiantil publicada, bloqueo de material oculto por acceso directo, entregas tardías con reloj controlado y limpieza recuperable en almacenamiento temporal preservando referencias. Evidencia manual aportada por el usuario: ciclo de publicación, sustitución, ocultamiento, consulta y seguimiento; migración 044 ya aplicada localmente por el usuario. No se tocaron datos ni migraciones en esta intervención. AC03/AC06 continúan pendientes; Sprint 2 sigue abierto.

Nota de contrato no relacionada con materiales: la validación REST transversal detectó que GET `/api/banco-preguntas/planificacion/excel/plantilla` omite la respuesta 401 en OpenAPI aunque la ruta la devuelve. Se registra como pendiente de Banco 33c, sin alterar esa ruta en este cierre.

### Etapa 4 · extracción automática de materiales semanales · 2026-12-09
Implementación parcial registrada en `PROGRESO.md`: migración aditiva 045, outbox transaccional, worker existente con reintentos acotados, extractor literal de texto/PDF/DOCX/imagen y propuestas privadas, endpoints OpenAPI y supervisión compacta para AG/AS. La API simulada prueba aislamiento por rol; no se expone extracción a docentes/estudiantes. Validaciones Codex: backend focalizado 6 suites/24 pruebas PASS y rutas HTTP/OpenAPI 1 suite/10 PASS; Jest frontend 1 suite/12 PASS; compilaciones backend/frontend PASS; `git diff --check` PASS. Playwright Chrome 8/8 PASS serializado (los cuatro roles en escritorio/móvil); la corrida previa paralela fue 7/8, el AS-escritorio pasó en la repetición focalizada y corrida posterior. PostgreSQL 045 no validado ni aplicado; recuperación RabbitMQ y OCR real/corpus representativo pendientes. No se declaran AC10, AC03, AC06 ni cierre del Sprint 2.

Corrección posterior de concurrencia de extracción · 2026-12-09: PostgreSQL aislado PASS para 043/044/045, 1 suite/1 prueba (5.293 s); se validó exclusión concurrente, expiración/recuperación de lease, fence de resultados viejos, reintento, republicación outbox al vencer el lease y estados no procesables. Jest focalizado 3 suites/34 PASS y build backend PASS. La migración 045 solo corrió en schema aleatorio temporal dentro de `evalua_net_test`; no se tocó la base operativa. La validación de caída/reconexión contra RabbitMQ real y OCR/corpus siguen pendientes.

### Evidencia complementaria · etapa 4 del Banco (2026-12-09)
Se corrigió la contaminación de alternativas por rótulos gráficos detectables y se añadió referencia compartida al original con estado ambiguo para asociación no determinada. El detalle administrativo muestra visuales, alternativas y estado de clave; el reproceso es idempotente y respeta lease/token. Pruebas focalizadas: backend 4 suites/30 PASS y frontend 1 suite/13 PASS; compilaciones backend/frontend PASS. Son datos sintéticos; OCR fue simulado. PostgreSQL y Playwright no se ejecutaron para esta corrección. No se declara fidelidad AC10 ni se cierra etapa 4/ Sprint 2.
Validación adicional PostgreSQL para reproceso: integración preparada bajo schema aleatorio con guard de destino evalua_net_test; Jest omitió 1 suite porque no había URL local autorizada. No se modificó ninguna base. La validación real queda pendiente.
Revalidación tras deduplicar una referencia compartida: parser 10/10 PASS y build backend PASS. El total conjunto 30/30 corresponde a la revisión anterior al ajuste puntual; no se presenta la integración PostgreSQL omitida como aprobada.

### Validación real de Tesseract OCR · 2026-12-09
El fallo inicial no era del binario: Tesseract 5.5.1 y `spa` estaban instalados y el proceso tenía permisos; retornaba 0 con `Empty page!!` porque la PNG del fixture solo contenía figuras. La falta de fuentes en Alpine impedía rasterizar el texto del PDF de prueba. El fixture ahora genera páginas escaneadas sintéticas con texto rasterizado; las fuentes DejaVu se instalan exclusivamente en la etapa Docker `ocr-test`, manteniendo el runtime predeterminado sin ese peso adicional. El OCR completo PSM 3 también mezclaba renglones de dos columnas; se implementó detección del gutter y reconocimiento secuencial de columnas con PSM 6.

Evidencia real aislada: Tesseract OCR de PNG y JPG reconocido; página de una columna 10/10 preguntas con A–E completas; PDF escaneado sintético de cinco páginas y dos columnas: 100/100 preguntas fieles con cinco alternativas exactas, 0 incompletas y 0 claves asignadas. Corrida final 33.308 s, RSS observado 150,765,568 bytes. Build backend PASS; pruebas focalizadas de OCR 5/5 y extractor PDF 6/6 PASS; diff check PASS. Se limita la página a 12 megapíxeles. AC10/etapa 4 siguen abiertas: falta corpus más diverso de visuales y revisión humana; no se afirma capacidad en Render ni se avanza a etapa 5.
### Corrección puntual de regresiones backend · 2026-12-09
OpenAPI ahora incluye 401 en la descarga de plantilla de planificación. Se eliminaron las cinco dependencias de capa reportadas usando puertos de aplicación e inyección en la composición. Los fallos de idempotencia de entrega PDF y registro docente se localizaron en mocks incompletos: hash constante para distintos bytes y ausencia de respuesta por defecto en listarSedesActivas; la implementación real de PostgreSQL conserva la comparación de SHA-256, simulacro y administrador.

Evidencia Codex: suites focalizadas 4/4 suites, 26/26 pruebas PASS; Jest backend completo 163/183 suites activas aprobadas, 854/877 pruebas PASS, 0 fallidas y 20 suites/23 pruebas omitidas porque la variable de conexión a PostgreSQL aislado no está configurada. Build TypeScript PASS y git diff --check PASS. La integración PostgreSQL 043–046 reportada anteriormente por el usuario no se repitió.

En pruebas sintéticas persisten advertencias PDF.js por fuentes estándar bajo URL file://; el PDF de referencia terminó de procesarse y PDFParse extrajo texto, pero no se certifica fidelidad espacial bajo fallback. Pendiente evaluar una configuración portable de fuentes en una corrección específica. Sin commit/push; Sprint 2 permanece abierto.

### Inicio de implementación de simulacro integral RF50 · 2026-12-10
Task37 parcial: Banco ahora contiene la distribución confirmada en el dominio, exige las 17 cuotas académicas/95 preguntas y organiza la consulta de snapshot por el orden del examen; la validación de dominio bloquea cualquier publicación que no alcance 100 preguntas únicas en las 18 categorías. No se cambió frontend ni se aplicó/creó migración. Las preguntas/candidatas de Actualidad no están representadas todavía en la selección persistida vigente, por lo que un borrador con 95 académicas no puede publicarse. Selección asíncrona y persistencia de Actualidad permanecen pendientes en task37/38; la tarea no se marca completa. Pruebas focalizadas Codex: 3 suites/28 PASS; build backend PASS. No se ejecutó PostgreSQL ni se modificaron datos.

### Banco 37 · avance de persistencia de Actualidad · 2026-12-10
La migración 047 y el backend permiten registrar, consultar y seleccionar preguntas de Actualidad como categoría independiente por sede. La publicación ordena 95 preguntas académicas en 1–95 y cinco preguntas de Actualidad en 96–100 dentro de una versión integral; el catálogo oficial continúa con 17 cursos y los históricos se conservan. La validación PostgreSQL aislada está preparada, pero no se ejecutó por falta de `USUARIOS_TEST_DATABASE_URL`; no se aplicaron migraciones operativas. Banco 37 continúa abierto por la selección asíncrona académica/armado y diagnóstico del borrador, además de la validación aislada. Banco 38 no iniciado.

Evidencia final Banco 37 (2026-12-10): validación Codex focalizada 9 suites/53 pruebas PASS; integración PostgreSQL aislada omitida (falta `USUARIOS_TEST_DATABASE_URL`), compilación backend PASS y `git diff --check` PASS. La suite HTTP pasó tras ejecutarse con permiso local por `connect EACCES` en sandbox. La migración 047 no está validada contra PostgreSQL real ni aplicada en base operativa. Banco 37 sigue abierta; Banco 38 no iniciado.

Corrección de migración 047 y validación (2026-12-10): PostgreSQL real aislado rechazó inicialmente el uso inexistente de `jsonb_object_length(jsonb)`. Se reemplazó por una comparación del objeto JSONB con el objeto exacto A–E. La repetición de la integración en `evalua_net_test` aprobó 1/1 (3.006 s) y verificó catálogo de 17 cursos, persistencia/selección, alcance por sede y protección histórica, dentro de schema efímero. No se aplicó 047 a la base principal. Sumadas las validaciones focalizadas: 10 suites/54 pruebas PASS. Se revalida build y diff-check tras el ajuste.

### Banco 37 · selección asíncrona y publicación integral · 2026-12-10
Se implementó backend para guardar selecciones progresivamente, completar déficits académicos en el worker RabbitMQ con job/outbox idempotente y diagnosticar las 18 categorías. La publicación vuelve a exigir 95 preguntas académicas y cinco de Actualidad en orden, con cuotas, contenido, clave, sede y semana válidos. La migración 048 agrega ámbito a nuevos borradores, tablas de solicitud/outbox y congelamiento de selección/snapshot; no se aplicó en la base principal. Validación Codex: 46 pruebas en 7 suites PASS, build backend PASS; la integración PostgreSQL (1 suite) quedó omitida porque localhost:5434 no respondió. Banco 37 permanece abierta a la espera de la ejecución real en evalua_net_test; Banco 38 no iniciada.

Aclaración de validación de Banco 37 (2026-12-10): se intentó la prueba PostgreSQL aislada contra evalua_net_test:5434; falló antes de crear el schema temporal por ECONNREFUSED en IPv6 e IPv4. No se ejecutó SQL ni se aplicó la migración 048. El hito permanece abierto hasta repetir la integración con el contenedor de pruebas disponible.

Corrección/validación PostgreSQL Banco 37 (2026-12-10): el fixture fallaba porque faltaban las dependencias de 025. Se añadieron las migraciones 012 (asignaciones docentes) y 015 (temas del banco) antes de 025 y se prepararon temas sintéticos para satisfacer su trigger. La integración contra evalua_net_test pasó 1/1 suite y prueba en 6.221 s, usando schema temporal eliminado al finalizar; verificó selección y publicación 100 preguntas (95 académicas + 5 Actualidad), rechazos, idempotencia, aislamiento y congelamiento. Sin cambios a base principal.

### Revisión final de Banco 37 · 2026-12-10

La regresión general de backend con PostgreSQL aislado en `localhost:5434/evalua_net_test` aprobó 191/191 suites y 914/914 pruebas; 0 fallidas, 0 omitidas, 113.162 s. Cobertura: statements 79.47%, branches 71.38%, functions 76.51%, lines 85.12%. La compilación backend y `git diff --check` aprobaron. La regresión incluye arquitectura modular, OpenAPI/contratos y compatibilidad de los módulos.

La integración de Banco 37 respalda el borrador y publicación integral de 100 preguntas (95 académicas y 5 de Actualidad), cuotas/orden, catálogo de 17 cursos, idempotencia/concurrencia, permisos por sede, rechazo de publicación incompleta/incorrecta e inmutabilidad. Banco 37 queda abierto únicamente por el comportamiento pendiente de identificar las preguntas afectadas al retirar una fuente vinculada e invalidar su revisión solo en borradores editables, preservando snapshots históricos. No se avanza a Banco 38. Migraciones 047/048 no aplicadas a la base principal; no se realizaron commit ni push.

### Cierre Banco 37 · retiro de fuentes e invalidación de revisión · 2026-12-10

Se incorporó migración aditiva 049. La relación material–versión es explícita y acotada a sede, curso y tema; al retirar una fuente se identifican las preguntas vinculadas y se marca revisión pendiente solo en selecciones de borradores sin snapshot. El diagnóstico/publicación rechaza la pregunta afectada hasta que el borrador seleccione una versión vigente validada. La auditoría es idempotente y transaccional; las referencias de archivo evitan limpieza prematura. Los snapshots publicados y las tablas históricas de resultados/calificaciones no se modifican.

Evidencia: 5 suites/38 pruebas focalizadas aprobadas, incluyendo arquitectura y PostgreSQL aislado; regresión backend 191 suites/917 pruebas aprobadas, sin fallos ni omisiones. Cobertura statements 79.49%, branches 71.44%, functions 76.58%, lines 85.15% (anterior: 914 pruebas y 85.12% líneas). Build y diff-check aprobados. La migración se probó solo en schema temporal de `evalua_net_test`, no en la base principal. Banco 37 cerrado; Banco 38 no iniciado.

### Banco 38 · procedencia de preguntas de Actualidad · 2026-12-10
Se resolvió CA-BP19 con ingreso manual y revisión de fuente por AS. Se almacena URL, fecha de publicación, fecha de consulta del servidor, clave y sustento; el sistema valida forma y coherencia, sin consultar proveedores externos ni Gemini. AS modifica solo su sede y AG supervisa en lectura. Validación focalizada: 5 suites/18 pruebas PASS, integración PostgreSQL aislada 1/1 PASS, build y diff-check PASS. No se requirió migración y no se aplicó SQL operativo.

### Banco 39 · revisión administrativa y publicación integral · 2026-12-11
Se validó detalle del borrador, corrección con nueva versión pendiente, aprobación, reemplazo de candidata aprobada de la misma sede/categoría, programación y publicación. AG conserva lectura global; solo AS modifica dentro de su sede. Publicar requiere 100 preguntas únicas en orden RF50 (95 académicas y cinco de Actualidad), cuotas, claves/alternativas, procedencia y contexto válidos; el snapshot queda congelado. No se habilitó la carga administrativa PDF.

Resultados: 9 suites/43 pruebas focalizadas PASS, incluidas dos integraciones PostgreSQL aisladas, OpenAPI y arquitectura; `npm run build` PASS. La migración aditiva 050 se probó únicamente en schemas temporales de `evalua_net_test`, no en la base principal. Banco 39 cerrado; Banco 40 no iniciado. Sin commit ni push.
### Banco 40 · avance parcial inicial · 2026-12-11 (histórico)
Se corrigió el orden del cuadernillo para seguir RF50 antes de publicación y preservar el orden del snapshot después. Las integraciones verifican snapshot único de 100 preguntas, 17 cursos más Actualidad, Actualidad al final y omisión de claves. El examen conserva su proyección sin claves; el cierre existente espera los intentos iniciados y sus resultados.

Evidencia inicial: 10 suites/17 pruebas focalizadas PASS para snapshot/cuadernillo. En ese momento el solucionario seguía pendiente de la decisión de ausencias; esa decisión y estado se actualizaron posteriormente en la adenda siguiente. Banco 41 no iniciado.

### Banco 40 · cierre global y solucionario · 2026-12-11
Se implementó la regla aprobada: después de `fin_programado`, el worker genera el cierre; solo completa si todos los intentos iniciados están cerrados y calificados. Los habilitados sin intento quedan marcados `ausente_en` en el padrón, sin crear intentos ni resultados ficticios. Migración aditiva `051_ausencia_cierre_simulacro.sql`; validada únicamente en schema temporal de `evalua_net_test`.

Results publica `GET /api/v1/resultados/simulacros/{id}/solucionario` solo después del cierre global, para participantes y AG/AS según alcance. Banco lee exclusivamente el snapshot publicado; verifica 100 preguntas RF50, alternativas y clave, preservando sustento/visuales disponibles. Examen y cuadernillo conservan la proyección sin claves; la ruta de calificación no cambió.

Validación real focalizada: 11 suites/19 pruebas PASS, incluidas 2 integraciones PostgreSQL aisladas (cierre/migración 051 y snapshot integral 100 con orden, sustento y visuales), autorización HTTP, OpenAPI, arquitectura y cierre de Rendición. `npm run build` y `git diff --check` PASS. Banco 40, Rendición 16 y Resultados 13 cerradas; Banco 41 no iniciado. No se aplicó migración a la base principal ni se hicieron commits/push.

### Banco 41 · integración semanal de Resultados, Ranking y Analítica · 2026-12-11

Ranking/Reportes consumen intentos y cierre desde Rendición y notas de Resultados, manteniendo filtros por simulacro/sede, los cálculos existentes y el carácter definitivo solo tras el cierre global. Analítica consulta el snapshot publicado vía API pública de Banco con proyección limitada a enunciado, alternativas y tema; no transporta claves, borradores ni recursos confidenciales. Resultados conserva el solucionario RF50 protegido por cierre, participación y sede. No se modificó frontend ni se requirió migración.

Validación: 9 suites/15 pruebas focalizadas PASS; integración PostgreSQL aislada 1/1 PASS; regresión backend con cobertura 196/196 suites y 933/933 pruebas PASS, 0 omitidas; cobertura 79.63% statements, 71.86% branches, 76.83% functions y 85.43% líneas, desde 85.15% líneas anterior. Build y `git diff --check` PASS. El primer intento sin `NODE_OPTIONS=--experimental-vm-modules` tuvo nueve fallas de configuración PDF.js; la regresión repetida con la variable requerida aprobó íntegramente. Banco 41 queda cerrado; Banco 42 no iniciado. Sin migraciones principales ni commits/push.

### F7.10b · regresión integrada frontend · evidencia parcial 2026-12-11

Se añadió el escenario Playwright `frontend/e2e/simulacro-integral.spec.ts` para AS, AG, docente y estudiante en los perfiles escritorio/móvil; los endpoints REST están simulados con datos ficticios. Cubre creación y configuración, tres páginas RF50 y contador `/100`, selección progresiva, Actualidad, selección asíncrona con `Idempotency-Key`, revisión/aprobación, programación/publicación, AG de solo lectura, ausencia de acceso administrativo docente, rendición sin clave y consulta explícita del snapshot. La carga administrativa PDF permanece oculta por defecto. Los casos Playwright observados quedaron aprobados: los ocho casos de los cuatro recorridos principales en la ejecución inicial y los dos casos de revisión/programación/publicación en la corrida focalizada posterior; el runner no proporcionó resumen ni código de salida final, por lo que la ejecución consolidada queda pendiente. Estas pruebas no utilizaron HTTP/backend real.

La regresión Jest del frontend con cobertura obtuvo 20/20 suites y 131/131 pruebas aprobadas, 0 omitidas; cobertura: statements 72.16%, branches 71.95%, functions 69.80%, líneas 78.78%. Las dos expectativas obsoletas de “Separatas” en `aplicacion.test.tsx` se actualizaron a la navegación vigente: publicación de material semanal por el docente con su sede/curso asignados y menú administrativo PDF oculto; se conservaron las pruebas de `separatas.test.tsx`. Playwright imprimió `ok` para sus 10 casos escritorio/móvil, incluidos teclado y foco, pero no cerró el proceso ni produjo resumen/código de salida; el `Wait-Job` envolvente venció a 55 s con código 124, que no es el exit code del runner. `npm run build` y `git diff --check` aprobaron (TypeScript y Vite; aviso informativo por bundle JS de 583.19 kB). F7.10b permanece abierta hasta lograr el resumen y exit code Playwright 0. AC06 sigue pendiente de revisión visual/usabilidad humana. Playwright usa API simulada; no representa HTTP real ni permisos efectivos del backend.

**Cierre con evidencia consolidada del usuario · 2026-12-11:** la ejecución de Playwright se realizó en la laptop del usuario desde PowerShell con Chrome y `PLAYWRIGHT_PORT=52706`. El comando `npm run test:e2e -- e2e/simulacro-integral.spec.ts --workers=1` finalizó con código real 0: 10/10 aprobadas, 0 fallidas y 0 omitidas, 17.7 s; cinco escenarios de escritorio y cinco móviles. API simulada, no HTTP real. Junto con Jest 20/20 suites y 131/131 pruebas, cobertura statements 72.16%, branches 71.95%, functions 69.80%, líneas 78.78%; build y `git diff --check` aprobados, F7.10b se cierra en criterios automatizados. El aviso Vite por bundle 583.19 kB queda registrado sin optimización en este alcance. AC06 sigue pendiente de validación visual humana; las pruebas HTTP reales también siguen pendientes. Esta evidencia posterior reemplaza la limitación de cierre E2E registrada en los párrafos anteriores.

### Preparación de datos de demostración DEMO 02 · 2026-12-13
La preparación de PDFs y manifiestos sintéticos se documenta en `PROGRESO.md` y `specs/banco-preguntas/tasks.md`; no equivale a carga/validación académica ni a cierre de banco. El frontend de carga DEMO opt-in cuenta con pruebas focalizadas, pero la operación contra PostgreSQL habitual sigue pendiente de sesión AS autenticada. Al recargar Chrome, la sesión de administrador de sede Central redirigió a `/acceso`; no se ingresaron credenciales ni se ejecutaron mutaciones. El opt-in quedó apagado y el sistema recuperado: ocho servicios activos, health/frontend HTTP 200. Mantener la instancia DEMO 02 sin publicar y Gemini real deshabilitado.

### Corrección de autorización en consultas heredadas de Banco · 2026-12-11
RF41/CA-BP10 aplicado a las lecturas usadas por la pantalla Preguntas: AS consulta temas comunes y preguntas exclusivamente de su sede; AG conserva alcance global y los permisos docentes no cambian. El repositorio filtra por la sede autenticada antes de búsqueda, tema/estado, total y paginación, excluyendo filas históricas sin sede demostrable. La UI de AS es de solo lectura y no ofrece acciones heredadas reservadas al AG. Backend 5 suites/20 pruebas, frontend 1 suite/3 pruebas, arquitectura y ambas compilaciones aprobadas. La integración PostgreSQL aislada quedó pendiente (SKIP, sin `USUARIOS_TEST_DATABASE_URL`); no se modificaron datos ni contenedores.

### Continuación Resultados/Analítica y Banco 55 · 2026-12-13
El backend completo registró 204 suites aprobadas y 1 omitida; 1006 pruebas aprobadas y 3 omitidas; cobertura 79.27% sentencias, 71.18% ramas, 77.77% funciones, 84.97% líneas. Frontend Jest: 22 suites/145 pruebas PASS; cobertura 71.97%, 71.48%, 69.52%, 79.22%, respectivamente. Builds de backend/frontend y `git diff --check` PASS. Playwright focalizado con API simulada: 12/12 simulacro y 2/2 importación, escritorio/móvil, exit 0 en ejecuciones separadas. El intento E2E amplio fue interrumpido por fallos heredados fuera del alcance; no se considera completo.

El solucionario PDF y la recomendación específica DEMO están implementados/documentados y tienen Jest/build; las migraciones 060/061 fueron aplicadas al Compose local tras backup validado. HTTP sin token devuelve 401 para ambas rutas. Faltan validaciones positivas con sesión autorizada y, para el PDF, inspección visual del archivo descargado. Banco 55/CA-BP28 sigue abierto por cotejo humano AC10 y sesión AS autenticada. La advertencia de bundle >500 kB queda registrada sin optimización en este alcance.

### Evidencia posterior del solucionario DEMO 01 · 2026-12-13
El titular autorizado confirmó en Compose el resultado DEMO 01 de 220 puntos (22/78/0) y el detalle por 18 categorías. El PDF descargado autenticadamente tiene 14 páginas A4, 100 preguntas/500 alternativas y 100 claves coincidentes con el snapshot por consulta de solo lectura; el snapshot incluye cinco sustentos y una fórmula, exportada como texto, sin imágenes rasterizadas. El resultado y la recomendación se identifican como DEMO/IA simulada; `Curso prioritario 3` queda como placeholder pendiente, no como recomendación personalizada aprobada. No se modificó el intento ni el snapshot.
### Validación de solucionario PDF, materiales semanales y gestión de borradores · 2026-12-14

La prueba focalizada del adaptador del solucionario confirmó generación desde un snapshot sintético RF50 de 100 preguntas, 500 alternativas, claves, resumen y elemento visual; para PDF.js/Jest requiere `NODE_OPTIONS=--experimental-vm-modules`. La consulta y autorización continúan en backend. Para materiales semanales se reutilizan las rutas existentes de reemplazo/retiro de propiedad del docente, con confirmación y retiro lógico; no se agregaron endpoints ni migraciones.

Banco 56/RF62 añade migración aditiva 062, edición segura del borrador, aislamiento AS por sede, consulta AG de solo lectura y retiro lógico conservando relaciones. El filtro de integración PostgreSQL aislado pasó 3 escenarios; 22 pruebas fuera del filtro quedaron sin ejecutar. Builds backend/frontend y Jest frontend (3 suites/42 pruebas) aprobados. Los 14 casos E2E focalizados imprimieron `ok` en API simulada para escritorio/móvil, pero el proceso no produjo resumen final y se interrumpió con exit 1; por tanto sigue pendiente una ejecución Playwright consolidada exit 0 y la verificación autenticada del UI en Compose. No se cuenta como validación HTTP funcional.

### OCR del examen UNSCH real · 2026-12-14
La corrida final de solo lectura sobre el PDF escaneado (13 páginas) produjo 80 propuestas, con 45 preguntas que contienen cinco alternativas, 42 advertencias y cero claves explícitas. Se conservaron correcciones de segmentación de dos columnas, numeración original y separación entre clave detectada y clave validada. El resultado no cumple fidelidad suficiente para cargar 100 preguntas; se detuvieron más pruebas OCR. El procesamiento no modificó la importación habitual (59 propuestas previas), DEMO 01/02 ni datos. La migración aditiva 064 pasó integración en un esquema temporal aislado, pero sigue pendiente en el entorno habitual. AC10 continúa pendiente.

### Carga agrupada de 100 preguntas de texto RF50 · 2026-12-14
Se implementó el endpoint de Banco de Preguntas protegido por JWT de AS, validación por lote y persistencia transaccional de preguntas y versiones; se reutiliza el flujo de configuración/programación existente. Jest focalizado: 3 suites/11 pruebas aprobadas, incluida integración en `evalua_net_test` con esquema aleatorio para 95+5, duración 1440, reintento idéntico y rechazo de carga distinta. Build backend PASS. La integración falló una vez por un fixture que omitió `SET search_path`; se verificó y retiró su configuración/17 cuotas sintéticas de `evalua_net_test`, luego se corrigió el fixture y la ejecución final pasó. No hubo cambios en la base habitual. Validar semántica y claves sigue siendo responsabilidad de revisión explícita AS; no se cargó el simulacro.
### Publicación atómica y padrón de Rendición · 2026-12-14

La ruta de publicación por AS conserva la validación RF50 de Banco y ahora coordina la creación del padrón de Rendición dentro de la misma transacción PostgreSQL que congela el snapshot. El padrón incluye postulantes activos vinculados al ciclo y sede persistidos del simulacro; un fallo revierte snapshot y padrón. No se requiere aprobación posterior de AG en nuevas publicaciones. La operación AG existente queda como recuperación de simulacros legados publicados que no tienen padrón y se rechaza sobre borradores. Evidencia local: 8 suites/32 pruebas focalizadas PASS, build backend y health HTTP 200 PASS; PostgreSQL aislado no disponible en esta ejecución. La habilitación de SIMULACRO - 1 (24 postulantes) continúa pendiente de sesión AG y verificación real.

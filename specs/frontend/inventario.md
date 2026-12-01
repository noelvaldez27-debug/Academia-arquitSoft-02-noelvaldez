# Inventario de pantallas

Los verbos se aplican al prefijo del módulo: U = /api/usuarios, B = /api/banco-preguntas, E = /api/v1/examenes, R = /api/v1/resultados, Q = /api/v1/rankings y A = /api/v1/analitica. AG significa administrador general, AS administrador de sede, D docente y P postulante. Las autorizaciones de AS siempre se limitan a su sede. Los CA remiten a la SDD del módulo o de validación. Cada fila indica el comportamiento visible que se verificará.

## Comunes

| Pantalla y rol | Módulo · RF · HU | Función y REST | Carga · error · vacío | Dependencia y aceptación |
| --- | --- | --- | --- | --- |
| Inicio de sesión · todos | U · RF20 · HU20 | Formulario, POST /login | Validando · acceso inválido genérico · formulario inicial | F0. CA-U05/06: deriva a su rol o a cambio inicial. |
| Cambio inicial y cuenta · todos autenticados según estado | U · RF02/26 · HU02/21/22 | PATCH /password; PATCH /correo solo AG/AS | Guardando · credencial/validación/conflicto · formulario vacío | Sesión. CA-U08/09, CA-VS01: el cambio desde Mi cuenta es voluntario; exigen cambio antes del menú solo los restablecimientos administrativos y credenciales antiguas ya pendientes. |
| Inicio por rol, acceso restringido y sesión vencida · todos | U · RF20 · HU20 | Marco, navegación, salida local y retorno a POST /login | Acceso por resolver · 401/403 · ruta inexistente o sin acciones autorizadas | Sesión y guardas. CA-U06: respeta accesos directos y elimina vistas privadas al salir. |

## Administrador general y administrador de sede

| Pantalla y rol | Módulo · RF · HU | Función y REST | Carga · error · vacío | Dependencia y aceptación |
| --- | --- | --- | --- | --- |
| Usuarios y estudiantes · AG/AS | U · RF23/24 · HU16–18 | GET raíz y /sedes; PATCH /{id}/desactivar y /{id}/reactivar; PATCH heredado /estudiantes/{id}/condicion (deprecated, responde 409 sin escribir); POST /estudiantes/archivar | Listando/guardando · acceso, conflicto o archivo bloqueado · filtro sin coincidencias | Sesión y sedes. CA-U10/11, CA-VS01/02: paginación, acciones según rol, archivo individual o lote y control de intento activo. La condición deriva del ciclo (RF33). |
| Gestión de docentes · AG/AS | U · RF34/36 · HU29/31 | GET raíz con q, sede, cursoPrincipalId y estado; PUT/DELETE /docentes/{id}/sedes; PATCH /docentes/{id}/curso-principal; PATCH /{id}/desactivar/reactivar | Filtros/listado · acceso o dato inválido · sin coincidencias | Catálogo oficial y vínculos; AS queda limitado en backend a su sede. CA-U26/29: fila única y compacta, datos personales en Detalles, acciones autorizadas y confirmadas. |
| Padrón compacto y detalles · AG/AS | U · RF27/28 · HU23/24 | GET raíz paginado con q, sede, carrera, ciclo y estado; GET opciones autorizadas; acciones existentes del estudiante | Cargando/actualizando · filtros inválidos, acceso fuera de sede · sin coincidencias | PostgreSQL, ciclos, sedes y sesión. CA-U15–18: total y opciones limitados por servidor, página estable y diálogos accesibles. |
| Alta, recuperación y entrega individual · AG/AS | U · RF01/02/22 · HU01/02/16 | GET /sedes y /ciclos; POST /estudiantes; POST /estudiantes/{id}/credenciales | Guardando/descargando · DNI existente o entrega consumida/vencida · formulario sin completar | Sedes y ciclos. CA-U01/02, CA-VS01: recuperación explícita para nuevo ciclo, conserva identidad y entrega por el administrador autorizado. |
| Importación Excel y seguimiento · AG/AS | U · RF21/22 · HU02/15/16 | GET /sedes y /ciclos; POST /cargas-masivas; GET /cargas-masivas/{id}; POST /cargas-masivas/{id}/credenciales | Subiendo/en cola · formato, filas inválidas o entrega no disponible · sin filas procesables/entrega | Sedes, ciclo destino y referencia de carga. La modalidad explícita descrita en CA-U13/CA-VS01/04 es histórica: las solicitudes nuevas requieren ciclo destino y clasificación automática; cargas antiguas conservan su resultado. |
| Ciclos académicos · AG/AS | U · RF09/24 revisados · HU01/08/18 | GET /ciclos para ambos; POST /ciclos y /ciclos/{id}/cierre solo AG | Consultando/cerrando · fechas o intentos pendientes · sin ciclos | U y estado en E. CA-VS02/04: conserva historial, muestra bloqueo y limita cambios a AG. |
| Ranking administrativo · AG/AS | Q · RF10 · HU07/11 | GET /{simulacroId}, filtros sede/carrera permitidos | Consultando · publicación provisional/definitiva · contexto o permiso inválido · sin posiciones | Catálogo Banco para AG, referencia para AS. CA-RR01/03: tabla paginada que respeta ámbito y visibilidad y conserva empates. |
| Participación, resultados y cuadro de méritos · AG/AS | Q · RF14 · HU11 | GET /{simulacroId}/reportes/{tipo}, tipo participacion/resultados/meritos; descarga con formato=xlsx | Consultando/descargando · filtro/permiso · sin resultados, tasa cero y padrón desconocido diferenciados | Simulacro, sede y padrón histórico. CA-RR04, CA-VS03: filtros, denominador aplicable y Excel en su alcance. |
| Estadísticas académicas · AG/AS | A · RF12/20 · HU10 como origen del agregado | GET /estadisticas | Consultando · filtros o permiso · sin exposiciones o tema sin clasificar | Referencias de curso, simulacro y tema. Sede histórica seleccionable para AG y ámbito impuesto por API para AS. CA-AE04/05: tablas y gráficos de tasas sin claves de evaluación. |

## Exclusivas del administrador general

| Pantalla y rol | Módulo · RF · HU | Función y REST | Carga · error · vacío | Dependencia y aceptación |
| --- | --- | --- | --- | --- |
| Alta de docente · AG/AS | U · RF19/34 · HU14/29 | POST /docentes | Guardando · DNI/curso inválido o duplicado · formulario inicial | Usuarios y catálogo oficial. CA-U03/U26; AG administra sedes y curso, AS solo vínculo de su sede y curso inicial. |
| Alta de administrador de sede · AG | U · RF25 · HU19 | GET /sedes; POST /administradores-sede | Guardando · correo duplicado/sede inválida · sin sedes | Sedes. CA-U04/12: solo alta de administradores de sede; administrador general inicial por seed. |
| Sedes · AG | U · RF22 · HU01/19 | GET y POST /sedes | Listando/guardando · nombre duplicado · sin sedes | U. CA-U14: sede nueva disponible para altas sin cambios de código. |
| Curso, temas y asignaciones · AG | B · RF03/12/20 · HU03/10 | POST /cursos; GET/POST /cursos/{cursoId}/temas; PUT /temas/{id}; PATCH /temas/{id}/desactivar; PUT/DELETE /cursos/{cursoId}/docentes/{docenteId}; GET raíz U con filtro docente | Consultando/guardando · conflicto · curso sin temas | ID de curso y docentes de U. CA-BP01, CA-RR03/04, CA-AE05: temas y asignaciones autorizados; histórico se conserva. |
| Banco por curso y editor de preguntas · AG | B · RF03 · HU03 | GET/POST /cursos/{cursoId}/preguntas; PUT /preguntas/{id} | Consultando/guardando · opciones inválidas o conflicto · sin preguntas | Curso/temas. CA-BP01/06: cinco alternativas, una correcta, sin alterar versiones congeladas. |
| Configuración y gestión del simulacro · AG | B/E · RF03/04/07 · HU03/04/11 | POST /simulacros, GET/PUT /simulacros/{id} (B); POST /simulacros/{id}/habilitar y /simulacros/{id}/cierre (E) | Guardando/habilitando/cerrando · conflicto de estado · sin preguntas o padrón vacío | Preguntas, ciclo y padrón. CA-RE02/05, CA-VS03, CA-RR02: orden, duración y versión, padrón confirmado y cierre con procesamiento pendiente. |
| Autorización de separata · AG | B · RF15–18 · HU12/13 | GET /separatas/{id} y /separatas/{id}/archivo; PUT /separatas/{id}/autorizacion | Consultando/guardando · archivo o autorización no disponible · sin autorización | Referencia de separata. CA-BP03–06 y ADR-009–011: registrar alcance autorizado; revisión humana antes de incorporar. |

## Docente y revisión compartida

| Pantalla y rol | Módulo · RF · HU | Función y REST | Carga · error · vacío | Dependencia y aceptación |
| --- | --- | --- | --- | --- |
| Subir separata · D | B · RF15–17/38 · HU12/32 | GET /mi-curso; POST /cursos/{cursoId}/separatas | Consultando curso/subiendo/procesando · curso no asignado, formato/tamaño/error de extracción · sin archivo | Curso actual de Usuarios, solo lectura. CA-BP02–04/08: el docente no busca ni elige cursos; la API valida el curso asignado. AG conserva el catálogo completo. |
| Estado, archivo y revisión de propuestas · D propietario, AG según acción | B · RF16–18/03 · HU12/13 | GET /separatas/{id} y /separatas/{id}/archivo; PUT /propuestas/{id}; POST /propuestas/{id}/aprobar o /descartar | Procesando/guardando · error de extracción/propuesta o permiso · sin propuestas | Separata y autorización. CA-BP03–06: edición y descarte según permiso; aprobación solo del docente responsable, reevaluación tras cambios cuando corresponda. |
| Desempeño del grupo · D | Q/A · RF12 · HU10 | GET /{simulacroId}/reportes/cursos/{cursoId} (Q); GET /estadisticas (A) | Consultando · curso sin asignación · sin datos agregados | Curso asignado e ID de simulacro. CA-RR03/04 y CA-AE04/05: presenta agregados y temas/preguntas con error dentro de su asignación. |

## Estudiante o postulante

| Pantalla y rol | Módulo · RF · HU | Función y REST | Carga · error · vacío | Dependencia y aceptación |
| --- | --- | --- | --- | --- |
| Acceso y reanudación de simulacro · P | E · RF04–06 · HU04/05 | POST /iniciar; GET /{id} | Abriendo · inhabilitado/no inscrito/vencido · sin referencia | Referencia y sesión activa. CA-RE01/02, CA-VS03: recupera el intento único y comprueba padrón. |
| Rendición virtual y ficha impresa · P | E · RF04–07 · HU04/05 | GET /{id}; PUT /{id}/respuestas; POST /{id}/finalizar | Guardado local/sincronización/cierre · conflicto o vencimiento · pregunta sin marca | Intento y reloj del servidor. CA-RE02–06: virtual muestra enunciado, impresa usa orden; marcar, sustituir, borrar, reconciliar y finalizar sin revelar claves. |
| Nota individual · P propietario | R · RF07/08 · HU06 | GET /api/v1/resultados/{id} · GET /api/v1/examenes/simulacros · GET /api/v1/examenes/{id} | Consulta · pendiente · pausa · error/sesión/recurso no disponible · sin simulacros finalizados | Enlace desde el cierre o selección de intento propio. CA-PR05: puntaje y conteos definitivos por curso, incluido puntaje cero y fecha del examen. |
| Posición propia · P | Q · RF10 · HU07 | GET /{simulacroId}/propio | Consultando/publicación pendiente · acceso no disponible · sin posición | Simulacro del resultado/historial. CA-RR01/03: muestra posición propia en ámbitos disponibles. |
| Historial y desempeño · P | A · RF09/11 · HU08 | GET /mi-historial | Consultando · error recuperable · sin historial o sin datos por curso | Resultados definitivos. CA-AE01/02/04, CA-VS04: tendencia y barras accesibles, conserva resultados entre ciclos. |
| Recomendación de refuerzo · P | A · RF13 · HU09 | POST /mi-recomendacion | Consultando/generando · error temporal · evidencia insuficiente o sin prioridades | Historial propio. CA-AE03/04: presenta contenido retornado y alternativa local cuando el backend la use. |

## Descubrimiento de recursos

OpenAPI y las rutas permiten crear cursos y simulacros y operar con IDs conocidos. No se identificaron listados generales de cursos, simulacros disponibles, asignaciones, separatas ni cargas previas. GET de simulacro es por ID y su alcance se verifica por ruta; el postulante inicia con la referencia y la API comprueba la elegibilidad. El historial aporta IDs de simulacros rendidos y la creación devuelve referencias para continuar en el mismo flujo. El menú puede admitir referencias conocidas si el usuario aprueba cómo se distribuyen y recuperan. Los nombres o listas ausentes no deben inferirse ni descargarse ampliando permisos. Si son necesarios para el recorrido académico, registrar el impacto y validar el cambio por separado. La interfaz no incluye matrícula, pagos ni transmisión de clases.

## Contratos incorporados al finalizar Fase 2

Usuarios incorpora historial paginado de cargas con alcance por sede y búsqueda de usuarios por q antes de paginar. Banco incorpora GET /cursos, GET /simulacros, GET /cursos/{cursoId}/docentes y GET /separatas. Cursos admite búsqueda por nombre. Simulacros admite filtro por referencia. Las asignaciones se consultan por curso. Separatas admite curso y estado, con consulta global del administrador general y consulta propia del docente. Las vistas usan selectores y listados para recuperar referencias. El identificador y el tipo del archivo identifican separatas históricas porque el modelo no conserva el nombre original.

## Rendición web

El listado del postulante usa GET /api/v1/examenes/simulacros. Véanse los criterios de elegibilidad en la SDD de Rendición. La modalidad impresa mantiene el número y las letras de la versión congelada. La transición a Mi nota conserva la referencia del intento para la Fase 4.

## Trazabilidad de F6.2

El inventario agrupa pantallas, variantes y acciones dentro de destinos compartidos. La prueba de navegación verifica los destinos de menú de los cuatro roles en escritorio y móvil emulado. Los recorridos críticos documentados a continuación tienen evidencia funcional adicional.

| Módulo | Evidencia | Alcance pendiente |
| --- | --- | --- |
| M1 · RF01–02, RF19–26 · CA-U y CA-VS01/02 | API real de altas y ciclo, acceso por rol y cierre web. Pruebas específicas de archivo, cuenta y carga Excel. | Revalidar todas las variantes de recuperación y carga con la misma sesión integral. |
| M2 · RF03, RF15–18 · CA-BP | Curso, asignación, preguntas y configuración por API real. Editor y separatas tienen pruebas de navegador específicas. | Repetir todas las combinaciones de archivo, autorización y revisión en el mismo ciclo. |
| M3 · RF04–07 · CA-RE, AC07 | Inicio propio, padrón congelado, sincronización al recuperar red, persistencia y cierre en Compose. Vencimiento en Playwright. | Ejercicios de recuperación operativa a otra escala. |
| M4 · RF07–08 · CA-PR | Nota propia, worker, cero y desglose en Compose. | Validación de rendimiento bajo carga autorizada. |
| M5 · RF10, RF14 · CA-RR, CA-VS03 | Posición, publicación, participación y Excel en Compose. | Costo de paginación local con conjuntos representativos. |
| M6 · RF09, RF11–13 · CA-AE | Historial y recomendación propios, estadísticas autorizadas e IA simulada en Compose. | Evaluación humana AC06. |

## Revisión aprobada HU33/RF39 — nombres de simulacro

La decisión anterior de operar únicamente con referencias conocidas queda superada para la identificación visible: AG ingresa un nombre descriptivo obligatorio; los listados y selectores pertinentes de estudiantes, docentes y administradores muestran ese nombre, manteniendo el ID interno para solicitudes. La migración 027 asignará a los simulacros antiguos «Simulacro anterior — {ID}» sin cambiar sus relaciones. La selección docente se limita a su curso y sus sedes activas. Esto no cambia elegibilidad, preguntas congeladas, rendición, resultados ni ranking.

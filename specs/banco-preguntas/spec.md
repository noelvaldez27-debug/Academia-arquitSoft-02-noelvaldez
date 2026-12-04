# Especificación — Banco de Preguntas

> HU03, HU12, HU13 · RF03, RF15–RF18 · RC12 · AC04, AC05 · ADR-007–012, ADR-015

## Alcance

Gestionar el banco por curso y procesar las separatas subidas por docentes. La API pública del módulo debe permitir que Rendición consulte configuración y preguntas, y que Procesamiento de Resultados consulte las claves por su puerto interno. C4 N3 asigna la configuración de evaluaciones a este módulo. El administrador general crea y gestiona la configuración. El contrato incluye identificador único, duración y una lista ordenada de preguntas seleccionadas explícitamente. Solo se seleccionan preguntas aprobadas y habilitadas (C4 N3, RF06). Rendición aplica el tiempo y administra el intento.

## Criterios de aceptación

- **CA-BP01 · Banco por curso.** El administrador general puede cargar y editar preguntas directamente. Cada curso tiene identificador único y nombre. Cada pregunta tiene cinco alternativas, de A a E, y una sola correcta.
- **CA-BP02 · Subida.** Un docente o encargado académico autorizado puede subir DOCX, PDF, JPG, JPEG o PNG para un curso. El máximo es configurable y su valor inicial es 20 MB por archivo. El docente convierte los archivos .doc antiguos a .docx antes de la subida. Un formato no admitido o un archivo que supera el máximo se rechaza antes de guardarlo. El original se guarda mediante AlmacenArchivos y la solicitud se confirma antes de la extracción.
- **CA-BP03 · Extracción.** El worker consume SeparataSubida desde RabbitMQ. Lee localmente Word y PDF con texto. Para imágenes y PDF escaneados solicita la lectura multimodal a ServicioIA según ADR-011. Una extracción fallida queda en ERROR_EXTRACCION y el docente puede consultar su estado y motivo en el módulo.
- **CA-BP04 · Propuestas.** El worker pide a ServicioIA preguntas con alternativas a partir del texto extraído. Guarda el resultado como propuestas y una entrega repetida no genera duplicados.
- **CA-BP05 · Revisión.** Un docente o encargado académico autorizado puede revisar las propuestas de sus propias separatas. El administrador general puede revisar todas las separatas. El encargado académico usa el rol Docente existente. El administrador general puede corregir y descartar. La incorporación definitiva requiere la aprobación del docente responsable. Cualquier modificación posterior invalida esa aprobación hasta que el docente vuelva a validar la propuesta (RF18, RC12). Solo aprobarla incorpora la pregunta al banco. Descartarla conserva el estado RECHAZADA.
- **CA-BP06 · Aislamiento.** Banco de Preguntas usa autenticación y autorización de la API pública de Usuarios. Cada módulo consulta sus propias tablas. Los endpoints REST se documentan en OpenAPI. Las claves se entregan mediante el puerto interno de evaluación.

## Persistencia y estados

PostgreSQL conserva las preguntas, separatas, propuestas y su estado mediante migraciones SQL. El original se guarda en disco local a través de AlmacenArchivos en Sprint 2. Redis no interviene en este flujo.

- Separata: SUBIDA → EN_EXTRACCION → TEXTO_EXTRAIDO → PREGUNTAS_PROPUESTAS, con ERROR_EXTRACCION para la extracción fallida.
- Propuesta: PROPUESTA → APROBADA o RECHAZADA.

## Procesamiento externo

Solo puede enviarse a Gemini contenido académico cuya transferencia esté autorizada. La regla cubre el texto extraído, las imágenes y los PDF escaneados. Se excluyen datos personales, credenciales e información confidencial. Las pruebas y CI usan el proveedor simulado.

El administrador general comprueba los permisos sobre el contenido antes de autorizar el procesamiento externo. La autorización registra identificador de separata, identificador del autorizador, fecha, estado y alcance. El worker comprueba que la autorización vigente cubre el material que va a transferir. Las pruebas usan contenido sintético y proveedores simulados. Una llamada real requiere autorización específica.

## Adenda HU28/HU29 · Catálogo compartido y docentes

El catálogo oficial de 17 cursos es común al Banco y a todas las sedes. La identidad se normaliza para evitar duplicados por mayúsculas, tildes, espacios y alias aprobados; su inicialización/actualización es idempotente y conserva IDs y referencias de preguntas, temas, separatas y versiones. Solo AG lo gestiona; AS y docentes lo consultan. Debe verificarse la correspondencia persistida antes de canonicalizar filas existentes. La migración reutiliza el ID de una fila que coincida inequívocamente por nombre normalizado; crea un ID determinista solo cuando no hay coincidencia ni colisión. Alias o referencias sin mapeo inequívoco abortan antes de modificar.

Catálogo canónico en orden alfabético: Álgebra, Anatomía, Aritmética, Biología, Cívica, Economía, Física, Geografía, Geometría, Historia del Perú, Historia Universal, Lenguaje, Literatura, Química, Razonamiento Matemático, Razonamiento Verbal y Trigonometría. Las abreviaturas existentes se mapearán solo después de revisar `evalua_net_test`; no se inventarán equivalencias.

Cada docente posee una cuenta y un curso principal único. La relación con sedes es separada y admite una o más; el curso es el mismo en todas. AS gestiona solo sus vínculos; AG puede administrar todos y modificar curso principal. La migración preserva identificadores e historial y aborta sin modificar si encuentra cursos múltiples no resolubles de forma inequívoca. Operaciones de Banco respetan el curso, y consultas académicas la sede autorizada.

Para la autorización docente, Banco consulta el puerto público de Usuarios; no lee `usuarios` ni mantiene una segunda asignación de curso. El acceso docente requiere el curso principal coincidente y al menos una sede activa. El catálogo/banco de preguntas sigue compartido por curso, conforme al modelo actual que no particiona preguntas por sede. La gestión del curso principal y de vínculos de sede pertenece a Usuarios; las rutas heredadas de asignación de docentes a cursos no deben mutar `asignaciones_docentes_banco` después de la migración.

- **CA-BP07:** catálogo compartido, con 17 cursos oficiales ordenados alfabéticamente, sin duplicar identidades normalizadas; su seed es idempotente y gestión restringida a AG.
- **CA-BP08:** curso principal único por docente y asignaciones de sede independientes. Las rutas de gestión de catálogo/asignaciones comprueban rol en backend. Docente opera únicamente en el curso asignado y ámbitos de sede permitidos; banco y referencias históricos no se duplican ni eliminan.
- **CA-BP09:** el nombre descriptivo del simulacro es obligatorio para nuevas configuraciones y aparece en los listados autorizados. La migración asigna nombres de transición a la configuración anterior preservando su ID y referencias; no altera la elegibilidad, preguntas, rendición ni calificación.

Implementación task52: Banco consume exclusivamente el puerto `ServicioConsultaUsuarios` para resolver docentes del curso y su alcance. Acciones de creación/revisión de separatas y consulta de catálogos validan cuenta activa, curso principal y al menos un vínculo de sede vigente; sin el estado activo o la sede se deniega el acceso. Rendición y Resultados mantienen los controles postulante existentes.

Verificación de CA-BP08 (tarea 15): `contrato-openapi.test.ts` aprobó 2/2 pruebas HTTP con actores sintéticos AG, AS y docente. El fixture inyecta `ServicioConsultaUsuarios` y alcance activo; la ausencia de ese puerto conserva el comportamiento seguro de denegación. La integración PostgreSQL de Usuarios 52 confirmó curso único y vínculos históricos en `evalua_net_test`; no hubo cambios en la base operativa.

## Adenda aprobada · restricción docente de Separatas

En el flujo de Separatas, el docente ve su curso principal oficial como dato de solo lectura. No se solicitan otros cursos ni hay búsqueda/paginación de catálogo para ese perfil. El servidor debe rechazar cargas con curso distinto al obtenido del alcance público de Usuarios; AG conserva su gestión del catálogo completo. Se mantienen formato, límites, almacenamiento, procesamiento y revisión vigentes. Evidencia simulada no equivale a llamada real a Gemini.

Para que la interfaz recupere el curso vigente sin confiar en referencias del navegador, Banco expone `GET /api/banco-preguntas/mi-curso`, autenticado y exclusivo para docente. La implementación consulta `ServicioConsultaUsuarios` y el catálogo oficial local de Banco; exige cuenta activa, curso único y al menos un vínculo de sede vigente. No acepta identificadores de curso en la petición ni expone asignaciones de otras cuentas. Si la cuenta o el alcance no están vigentes, responde acceso denegado. Es una lectura de la API pública del módulo y no modifica el catálogo ni agrega dependencias o tablas.

### Verificación de task16 / F2.3

La UI docente presenta el curso como lectura, omite el selector y búsqueda del catálogo, y limita el historial al curso asignado. AG conserva el catálogo y selección completos. `GET /mi-curso` está documentado en OpenAPI y el contrato comprueba autenticación y denegación a AG/AS. El caso de uso de subida conserva la validación de curso/sede y rechaza un curso manipulado antes de almacenar el archivo. Jest focalizado: casos de uso 13/13 en 2 suites, frontend 2/2 y HTTP/OpenAPI 2/2; compilaciones backend/frontend aprobadas. Se usaron actores sintéticos y API simulada. No se aplicaron migraciones, no se accedió a PostgreSQL/Docker y la validación manual queda pendiente.

### Nombres descriptivos de simulacro · HU33/RF39

La creación AG requiere `nombre`; el ID interno existente no cambia y no se renombra por el nombre visible. La migración 027 añade el campo requerido y asigna a cada simulacro previo `Simulacro anterior — {ID}`, sin modificar duración, pregunta JSON, ciclos habilitados, intentos ni resultados. El listado de administración y los contratos de opciones exponen el nombre, manteniendo el ID para operaciones.

Para desempeño, el docente autenticado obtiene únicamente simulacros que incluyen preguntas de su curso principal, con nombre, duración y cantidad de preguntas del curso. No se exponen IDs ni contenidos de preguntas ajenas. AG mantiene el catálogo general; los filtros de sede siguen validados por el endpoint de Ranking.

Verificación de CA-BP09/tarea17: el usuario ejecutó la integración `nombres-simulacro.integration.test.ts` contra PostgreSQL aislado `evalua_net_test`: PASS, 1/1 suite y 1/1 prueba (182 ms; 3.221 s total). Se comprobaron nombres de transición en configuración y snapshot conservando IDs/duración/contenido; PostgreSQL healthy y variables temporales eliminadas. No se aplicó migración a la base operativa. E2E focalizados Banco/Rendición/Analítica con Chrome pasaron 6/6 en escritorio y móvil (13.9 s). Banco17 queda completa; no supone aprobación de AC03/AC06.

## Revisión de análisis: banco por sede y entregas confidenciales · RF41/RF42/RF44

La regla anterior de banco compartido por curso queda sustituida en el análisis: cada sede administra un banco lógicamente separado en la base central; no hay copia automática entre sedes. El catálogo oficial de 17 cursos permanece compartido. Propuesta de modelo: asociar preguntas, entregas y versiones a sede y, cuando corresponda, simulacro/curso. La relación concreta entre pregunta reutilizable y simulacro requiere decisión de sobrantes/reemplazos/reutilización.

La entrega de documentos de preguntas es un flujo distinto de Separatas y de la generación de propuestas desde material de estudio. Se plantea reutilizar AlmacenArchivos, RabbitMQ y extractores existentes solo si permiten confidencialidad, deduplicación/idempotencia, versionado y revisión. La evidencia de extracción debe mostrar estado y errores sin declarar válido el contenido automáticamente. La autorización vigente para enviar separatas a Gemini no cubre estos documentos confidenciales; hasta aprobación explícita, no transferirlos a servicio externo. No se modifica ahora OpenAPI ni se crea una cola/tablas nuevas.

- **CA-BP10 (aprobado; implementación pendiente):** consultas y mutaciones del Banco se filtran por sede en backend; AG puede consultar todas; AS y docente solo el alcance autorizado; cursos siguen en catálogo compartido. Preguntas históricas sin procedencia demostrable no se asignan arbitrariamente.
- **CA-BP11 (versión de análisis inicial, sustituida por la resolución vigente al final):** recepción y proceso asíncrono identifican sede, curso, simulacro, docente y versión; estados reales por entrega. La asignación de responsables, formatos, clave y verificación fue concretada en la resolución posterior.
- **CA-BP12 (versión de análisis inicial, sustituida por la resolución vigente al final):** cuadernillo por examen sin claves, respuestas correctas, soluciones ni explicaciones. Los perfiles y el momento de descarga fueron concretados en la resolución posterior.

### Registro histórico de propuestas RF42–RF44 — ver estado vigente abajo

Solo titulares de teoría asignados al simulacro pueden entregar preguntas. Refuerzo usa únicamente el flujo de separatas/materiales y no entrega preguntas de examen. La entrega inicial admite DOCX/PDF con contenido visual y matemático. El docente debe aportar clave y validar extracción; IA no decide claves. AS configura cantidad por curso y no se publica mientras falte una pregunta completa/validada. El contenido confidencial no se transfiere a Gemini sin autorización específica. Se conserva el original y las versiones auditables. Preguntas pueden reutilizarse en simulacros futuros de la misma sede, nunca se propagan automáticamente a otra sede.

El administrador puede obtener el único cuadernillo consolidado antes de publicar. La salida omite claves, respuestas marcadas, soluciones y explicaciones; se conservan virtual e impresa. Los criterios y tareas de Banco siguen sin implementación en el alcance actual.

### Estado vigente de SDD · actualización de análisis

RF41/CA-BP10 está confirmado: banco aislado lógicamente por sede en PostgreSQL central, sin copias automáticas; catálogo compartido; AG global y AS de su sede. Preguntas históricas sin procedencia demostrable no reciben sede inferida.

CA-BP11 está aprobado: solo titulares entregan preguntas para simulacros; refuerzo conserva Separatas/materiales y no entrega preguntas. Formatos iniciales Word/PDF, con imágenes, fórmulas y tablas. El docente proporciona las claves correctas y valida extracción; la IA no decide respuestas. Flujo confidencial distinto de Separatas, procesamiento asíncrono y seguimiento verificable. No enviar documentos confidenciales a Gemini sin autorización; pruebas con simulación.

CA-BP12 está aprobado: AG descarga en su ámbito global y AS en su sede, incluso antes de publicar; el cuadernillo consolidado omite claves, respuestas correctas marcadas y soluciones. Preguntas pueden reutilizarse en futuros simulacros de la misma sede. Solo quedan pendientes los procedimientos para reemplazos y preguntas sobrantes; no bloquean Usuarios. La solución técnica de PDF se evalúa en su futura tarea sin dependencia anticipada.

### Resolución aprobada de reemplazos y sobrantes · HU34/HU36, RF42–RF44

El 2026-12-01 el usuario aprobó: antes de publicar se puede reemplazar una selección por preguntas validadas del mismo curso y sede; una modificación de contenido crea nueva versión y requiere validación docente; las versiones previas y su trazabilidad se conservan sin borrar preguntas históricas. Publicar congela la versión del simulacro. Se permite entregar más preguntas que las requeridas; todas deben validarse, y el administrador selecciona explícitamente el número configurado. Las válidas no seleccionadas permanecen en el banco de su sede para futuros simulacros, nunca se agregan automáticamente, nunca exceden el cupo y no se comparten entre sedes. No se permiten preguntas duplicadas dentro del mismo simulacro.

Esta resolución supersede la frase anterior de decisiones pendientes; esa mención queda como historial. Los criterios vigentes son CA-BP10 (aislamiento y alcance por sede sin inferencia histórica), CA-BP11 (entrega confidencial y validación humana/versionada) y CA-BP12 (selección exacta, sustitución previa a publicación, congelamiento y cuadernillo sin claves). Las tareas de implementación se agregan después de cerrar el diseño, sin cambiar los IDs internos ni eliminar datos.

### Implementación task25 · procesamiento de entregas confidenciales

Las entregas usan un outbox y una cola durable RabbitMQ propia (`banco-preguntas.entrega-confidencial`), separada de Separatas dentro del proceso worker existente. Los mensajes contienen únicamente el identificador opaco de entrega; el consumidor evita procesamiento concurrente por entrega, permite reintentos limitados y deja los fallos terminales en una cola durable. El estado/propuestas se persisten idempotentemente y los errores al docente son genéricos, sin registrar contenido documental.

La extracción actual es local y textual mediante los adaptadores existentes PDF/DOCX. El parser propone únicamente preguntas y alternativas reconocidas en texto; nunca extrae ni decide la clave correcta, que queda para el docente. El texto extraído y el original quedan disponibles para revisión posterior. Límite conocido: la extracción estructurada de imágenes, fórmulas y gráficos incrustados no está implementada/verificada por esta tarea; los documentos originales sí se conservan. No se envía contenido a Gemini. Jest focalizado de worker, adaptadores y repositorio: 4 suites/17 pruebas PASS; build backend PASS. La migración 032 y las migraciones 029–031 requieren validación PostgreSQL real pendiente en task29; no se aplicaron a base operativa.

### Contrato API task26 · entregas y selección por sede

La carga docente es multipart con `Idempotency-Key`; sede, curso y simulacro se contrastan con el vínculo titular vigente en Usuarios. Seguimiento se filtra en backend: docente solo ve sus entregas; AS solo la sede autenticada; AG puede consultar alcance global o filtrar por sede. Las respuestas nunca incluyen ruta física, SHA-256 ni clave correcta. El docente responsable valida una propuesta aportando explícitamente su clave; cada aprobación crea la pregunta versionada. Rechazo y validación son idempotentemente protegidos por estado. Solo AG/AS pueden fijar cantidad, consultar candidatas, seleccionar preguntas o publicar; AS usa su sede de sesión y AG verifica sede contra configuración. Selección exige cupo exacto, validez, curso/sede coincidente, no duplicidad; publicación queda congelada. Estas rutas REST se documentan en OpenAPI y las comprobaciones de alcance permanecen en backend.

Operaciones añadidas por task26: `POST /entregas` (multipart, docente titular), `GET /simulacros/{id}/entregas`, `GET /entregas/{id}`, `POST /entregas/{id}/propuestas/{propuestaId}/validar|rechazar`, `POST /preguntas/{id}/versiones`, `POST /preguntas/{id}/versiones/{numero}/validar`, `PUT /simulacros/{id}/cursos/{cursoId}/cantidad|seleccion`, `GET /simulacros/{id}/cursos/{cursoId}/candidatas` y `POST /simulacros/{id}/publicar`. Una pregunta de sede no se puede sobrescribir mediante la edición heredada; nuevas versiones se agregan y validan por docente titular vigente. OpenAPI refleja rutas y cuerpos; se prueba que las rutas permanezcan autenticadas.

`GET /simulacros/opciones` filtra las opciones de AS por su sede autenticada directamente en SQL, sin aceptar una sede libre desde el navegador; AG mantiene consulta global. La prueba de catálogo verifica el parámetro de sede y el caso de uso rechaza sesiones AS sin sede.

**Criterios verificables añadidos a CA-BP10–BP12:**
- CA-BP10: todo registro nuevo de pregunta/entrega/configuración queda asociado explícitamente a una sede; consultas y comandos aplican el alcance del actor en backend. Registros legados sin procedencia demostrable quedan no clasificados, fuera del alcance sede, sin inferencia ni borrado.
- CA-BP11: solo titular de teoría vigente puede entregar preguntas DOCX/PDF; cada paquete conserva original, sede, curso, autoría, estados asíncronos y versiones. La clave la aporta el docente y la validación de extracción es humana. No se envía material confidencial a Gemini sin autorización específica. Una edición crea versión pendiente de validación; las anteriores no se sobrescriben.
- CA-BP12: AS configura cantidades por curso; solo se seleccionan preguntas completas, validadas, del mismo curso/sede y sin duplicados. Puede haber sobrantes validadas en el banco de la sede, nunca agregadas automáticamente. Antes de publicar puede reemplazarse la selección bajo esos mismos límites. Publicar congela la selección y versión. El cuadernillo único está disponible a AG global y AS de su sede aun antes de publicar, respeta el contenido visual y excluye claves, marcas de respuesta, soluciones y explicaciones.

**Diseño técnico CA-BP12:** el caso de uso depende de un puerto `GeneradorCuadernillo`; la infraestructura produce y transmite `application/pdf`. Para un simulacro sin publicar se usa su selección explícita actual; publicado, se usa únicamente la versión congelada. La proyección de salida no contiene el campo `correcta` ni datos de claves. El endpoint autentica AG con alcance global y AS con su sede; solicitud fuera del alcance no revela si el recurso existe. El documento agrupa cursos, numera preguntas, muestra alternativas A–E y conserva los bloques gráficos soportados. La respuesta usa `Cache-Control: no-store` y nombre de descarga neutral. El backend no tiene generador PDF existente (`pdf-parse` solo lee); se permite una dependencia concreta pequeña encapsulada por el adaptador, evaluada durante task25.

### Persistencia asíncrona de entregas (task23)

La aceptación de una entrega y la fila pendiente de publicación a RabbitMQ se escriben en una misma transacción. La clave de idempotencia se restringe por sede y se compara con SHA-256 del archivo y su contexto; reintentos iguales devuelven el registro existente y reutilizar la clave con contenido/contexto distinto es conflicto. La migración incremental no presupone que no haya filas creadas tras 029: la huella puede quedar nula en filas preexistentes, mientras toda nueva solicitud debe aportar huella válida; el outbox se repuebla con entregas `RECIBIDA` no publicadas y el consumidor debe ser idempotente. El mensaje Rabbit contiene solo ID opaco de entrega, nunca el documento ni clave de respuesta.

### Implementación tasks 26–27 · 1 de diciembre de 2026

La interfaz de entregas ofrece al docente únicamente sedes con vínculo titular vigente y simulacros no publicados de su curso/sede; permite cargar DOCX/PDF, consultar el procesamiento, descargar su original y revisar o rechazar propuestas. La clave correcta solo se incorpora en la validación explícita del docente. AG mantiene alcance global y AS opera en su sede para configurar cupos, consultar candidatas validadas, seleccionar exactamente la cantidad y confirmar publicación. El backend vuelve a verificar permisos.

### Adenda aprobada Sprint 3 · carga directa administrativa de PDF

**CA-BP13:** además del flujo opcional de entregas docentes, AG/AS pueden iniciar desde un simulacro de su alcance una carga de documento PDF para extraer preguntas de varios cursos de esa misma sede. Las propuestas permanecen pendientes; la persona administradora puede asignar el curso, revisar/corregir el contenido y proporcionar la clave correcta manualmente. La selección final respeta los cupos configurados por curso, no agrega sobrantes, y publicación exige que todas las preguntas requeridas estén completas y validadas. Las rutas y consultas siempre limitan sede conforme al actor. No se inventan preguntas, alternativas ni claves.

**CA-BP14:** el selector docente muestra únicamente simulacros no publicados de su sede titular/curso principal que tengan cantidad requerida configurada para ese curso. Si la consulta termina sin opciones, la interfaz explica ese prerrequisito; un fallo de API se presenta como error. El backend vuelve a validar titularidad, sede, curso y disponibilidad en el alta.

### Modelo inicial de entrega administrativa PDF (etapa de dominio/persistencia)

La entidad `EntregaAdministrativaPdf` modela una carga de un administrador a un simulacro de una sede, con clave idempotente, SHA-256, referencia a `AlmacenArchivos` y estados de recepción/proceso/revisión/error. La sede del documento debe coincidir con la sede del simulacro; el repositorio comprueba este alcance y rechaza simulacros publicados. El registro se distingue de las entregas de docentes y no asigna cursos ni crea propuestas hasta etapas posteriores. Migración 037 agrega tabla e índice sin modificar registros anteriores. UI y extracción quedan pendientes; el outbox/Rabbit se incorpora en la etapa de procesamiento descrita debajo.

#### API de recepción y consulta (validación focalizada)
`POST /api/banco-preguntas/simulacros/{simulacroId}/entregas-administrativas-pdf` requiere administrador autenticado, PDF dentro del límite configurado y `Idempotency-Key`. El AG indica `sedeId`; el AS queda fijado a su sede de sesión. Solo recibe simulacros de esa sede aún no publicados. La respuesta expone ID, estado y si fue repetida; no expone la ruta de almacenamiento ni el hash. La repetición compatible devuelve el registro existente y elimina el archivo temporal nuevo; los errores de persistencia también intentan eliminarlo.

`GET /api/banco-preguntas/entregas-administrativas-pdf/{id}` devuelve únicamente estado e identificadores no confidenciales. El repositorio recibe alcance global (`null`) para AG y una lista limitada a la sede de sesión para AS; un registro ajeno se presenta como no encontrado. La integración de 037 usa `simulacro_id text`, compatible con `configuraciones_simulacro.id text` del esquema vigente.

La integración real de CA-BP13 reportada por el usuario aplicó la migración 037 y validó persistencia, idempotencia y alcance en `evalua_net_test` (1 suite/1 prueba PASS, 4.793 s). La tarea 37 queda cerrada para este alcance; 037 no se aplicó en producción.

#### Procesamiento asíncrono administrativo (etapa actual)
El alta nueva de una entrega registra también su evento outbox en la misma transacción. El worker existente del proceso `worker-separatas` publicará el UUID en una cola durable propia y un consumidor separado del flujo de separatas recuperará el original desde `AlmacenArchivos`, verificando SHA-256. El consumidor serializa por entrega y no procesa dos veces un estado terminal. Mientras no exista extracción de preguntas, el estado final de esta etapa es `PENDIENTE_EXTRACCION`, nunca `PENDIENTE_REVISION` ni completado. Los errores de lectura/integridad se reintentan de forma acotada y terminan en `ERROR` con mensaje seguro. El payload de Rabbit solo contiene el ID de la entrega.

La migración aditiva 038 incorpora el outbox y habilita el estado `PENDIENTE_EXTRACCION`; también crea eventos para entregas anteriores que sigan en `RECIBIDA`. Registro y evento se confirman atómicamente y la idempotencia no genera un segundo evento. Una integración efímera aplica 037/038 y comprueba backfill, outbox único y progresión de estado; queda como task39 porque no se ejecutó PostgreSQL para esta nueva migración en esta sesión.

Validación de task38: Jest focalizado 6 suites/26 pruebas PASS, incluyendo el nuevo consumidor, outbox simulado y regresión de workers existentes; compilación backend PASS. La prueba real reportada por el usuario para task37 (migración 037) se conserva, sin repetirla.

Este flujo conserva el PDF original solo para el proceso autorizado de revisión. Antes de habilitarlo en Render, se requiere almacenamiento durable compartido entre API y worker y una estrategia local de OCR/layout para PDF escaneado y lectura de columnas. El volumen local actual no es durable en Render y el extractor `pdf-parse` solo obtiene texto de PDF con capa textual. No se envían documentos a Gemini ni se incorpora un proveedor, servicio de pago, nueva infraestructura o dependencia OCR hasta aprobar una propuesta técnica con evaluación de privacidad y coste. Los diagramas, fórmulas e imágenes no se representan como fidelidad de página únicamente por extraer texto: cualquier asociación incierta debe advertirse y corregirse en revisión.

Rutas de apoyo reflejadas en OpenAPI: GET /mi-curso/sedes, GET /mi-curso/simulacros?sedeId=... y GET /entregas/{id}/archivo. La descarga del original revalida el alcance y no serializa la ruta almacenada al cliente. Las opciones administrativas incluyen sedeId para filtrar; las opciones de selección no exponen claves.

Evidencia de task27: backend focalizado 19/19 en 3 suites; contrato HTTP/OpenAPI 2/2; frontend 2/2; compilaciones backend y frontend aprobadas. Datos sintéticos y API simulada. Sin PostgreSQL real, Playwright ni validación manual; migraciones 029–032 no aplicadas a la base operativa. Task28 (cuadernillo PDF) y task29 (validación agrupada) siguen abiertas.

### Banco task28 - cuadernillo PDF (implementación parcial)

Se incorporó el puerto GeneradorCuadernillo, la consulta transaccional del alcance desde PostgreSQL, la selección vigente antes de publicar y el snapshot congelado después; el repositorio proyecta preguntas/alternativas sin correcta, y AG/AS reciben una descarga application/pdf con Cache-Control: no-store. La UI permite solicitarla para el simulacro seleccionado. OpenAPI registra la respuesta binaria.

Evidencias reales: Jest de aplicación/repositorio/PDFKit 8/8 en 3 suites; contrato HTTP/OpenAPI 2/2; frontend de entregas y descarga 2/2; builds backend y frontend aprobados. No se hizo integración PostgreSQL real, Playwright, prueba manual ni aplicación de migraciones. La instalación de PDFKit reportó 21 vulnerabilidades en el árbol resultante y avisos de paquetes deprecados; no se ejecutó npm audit fix.

La nota anterior reflejaba el estado previo a la autorización de implementación de Banco 28 y queda conservada como historial. La solución vigente representa elementos visuales en el JSON `visuales` de cada versión de pregunta: fórmula/diagrama textual, tabla, imagen o diagrama raster PNG/JPEG con texto alternativo; el docente edita/corrige el contenido durante la revisión propuesta, sin flujo manual independiente. Los metadatos de imagen se eliminan antes de persistir. Migración 033 añade controles compatibles de estructura y no transforma filas históricas. La selección previa y el snapshot publicado solo consultan versiones `VALIDADA` de la sede configurada; la rendición virtual recibe el snapshot con los visuales y sin clave, mientras PDFKit los dibuja sin clave, soluciones ni original.

Adenda de extracción AC10 (2026-12-01): los adaptadores locales pueden aportar marcadores estructurados de tablas e imágenes incrustadas a la propuesta de la pregunta; no se llama a Gemini. En PDF, una imagen solo se adjunta automáticamente si hay exactamente una pregunta estructurada en su página. Si la asociación es ambigua, no se adivina: el docente consulta el original conservado y usa los controles de corrección/adjunto existentes. Los cuadros y fórmulas se conservan como texto/estructura cuando la extracción determinista los reconoce; toda propuesta queda pendiente y sin clave correcta. La evaluación usa corpus DOCX/PDF sintético, informa cobertura por tipo y requiere valoración humana antes de fijar umbral o cerrar AC10.

Metodología actual del corpus: `src/modules/banco-preguntas/infraestructura/fixtures/ac10-sintetico-visual.docx` y documentos PDF generados en memoria en `corpus-confidencial-sintetico.test.ts`. Ejecutar con `$env:NODE_OPTIONS='--experimental-vm-modules'; npm test -- --runInBand src/modules/banco-preguntas/infraestructura/corpus-confidencial-sintetico.test.ts`. Por formato y tipo se anotan casos reconocidos, advertidos y sin asociación; la prueba actual contiene ejemplos funcionales, no un conjunto estadístico representativo ni un porcentaje AC10.

Banco 28 queda implementada con evidencia focalizada: backend 23/23 en seis suites, frontend 4/4 en dos suites, contrato HTTP/OpenAPI 2/2 y builds backend/frontend aprobados. PostgreSQL aislado para la migración 033 y Playwright siguen pendientes dentro de task29; migraciones no aplicadas a la base operativa. AC03 y AC06 permanecen pendientes.

### Adenda técnica de CA-VS05 · diciembre de 2026

Las rutas protegidas de Banco, incluida `PUT /api/banco-preguntas/simulacros/{id}/programacion`, documentan HTTP 401 para sesión ausente o inválida. El tipo visual sin dependencias externas pertenece a `src/compartido/dominio`; el cálculo SHA-256 se inyecta desde infraestructura mediante un puerto del caso de uso. Banco consume consultas de Usuarios mediante un contrato estructural inyectado y no importa implementaciones ni tablas.

### Resolución técnica CA-BP13 — extracción administrativa local (2026-12-04)

La autorización del usuario reemplaza las recomendaciones históricas que diferían esta funcionalidad. La API y el worker existentes procesan los PDF administrativos sin crear otro servicio. PDF-Parse extrae texto por página; Tesseract local con idioma español, `--psm 3` (segmentación automática de página/columnas) se invoca solo para páginas con capa textual insuficiente. El original queda en `AlmacenArchivos`; el worker no usa Gemini con estas cargas. Las preguntas se guardan como propuestas con curso y clave nulos, estado pendiente y referencia de página. AG/AS del ámbito corrigen contenido, asignan curso oficial y aportan la clave antes de insertar una versión validada al banco. La publicación y rendición siguen usando las selecciones y snapshots existentes.

Controles locales implementados: una página a la vez, máximo 300 páginas y 5 minutos por documento; captura de página hasta 1000 px/1,5 MB; Tesseract con un hilo y timeout de 20 s por página; salida OCR ≤1 MB; visuales incrustados ≤500 KB cada uno/4 MB por documento; máximo 500 preguntas. Los límites son guardas de implementación, no evidencia de que Render Free o exámenes de 100 preguntas cumplan capacidad o fidelidad. OCR de dos columnas usa auto-layout; fórmulas y asociación de visuales requieren revisión humana. Ante OCR ausente, timeout o resultado dudoso, se conserva el PDF y se informa error/aviso sin crear una respuesta correcta.

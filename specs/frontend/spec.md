# Especificación general del frontend de EVALUA-NET

## Alcance y auditoría

Sprint 2, planificación terminada y Fase 0 pendiente de aprobación. El alcance incluye las interfaces de los seis módulos y su verificación local contra REST. Sprint 3 recibe la aplicación para la integración final, el despliegue académico, la actualización técnica y la demostración de hasta cinco minutos.

Base revisada: main y referencia local origin/main en 9081a76. No existe frontend/ en el árbol, en el directorio de trabajo ni en el historial consultado. No se localizaron componentes web, prototipos, wireframes ni activos de marca. Las imágenes de docs son diagramas C4 y de diseño interno. El C4 de contexto define los actores, el de contenedores separa navegador y API, y los niveles de componentes y código describen los contratos internos, incluido el cierre asíncrono. Los seis módulos y sus 73 tareas originales están completos. La referencia registrada es 453 pruebas en 95 suites, 85,20 % de líneas y 76,05 % de ramas, con CI aprobado. Quedan 7 de 8 tareas de validación completas. [Evidencia vigente](../../docs/sprint-2.md#revalidación-oficial-con-pool-10).

Fuentes: [análisis RF01–26](../../docs/01-analisis-de-sistema/03-requisitos-funcionales.md), [HU01–22](../../docs/01-analisis-de-sistema/02-historias-del-usuario.md), [restricciones](../../docs/01-analisis-de-sistema/05-restricciones.md), [AC01–08](../../docs/01-analisis-de-sistema/04-atributos-de-calidad.md), [ADR](../../docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md), [C4](../../docs/04-modelo-c4/), [diseño interno](../../docs/03-diseno-de-software/diseno-interno-de-modulos.md) y SDD de [Usuarios](../usuarios/spec.md), [Banco](../banco-preguntas/spec.md), [Rendición](../rendicion-examen/spec.md), [Resultados](../resultados/spec.md), [Ranking](../ranking-reportes/spec.md), [Analítica](../analitica/spec.md) y [validación](../validacion-sprint-2/spec.md). Las revisiones aprobadas de credenciales, ciclos, archivo y padrón prevalecen sobre las reglas originales en los casos que modifican.

## Arquitectura e integración

ADR-014 fija SPA React + Tailwind CSS en frontend/, con nginx. ADR-008 fija JWT. RC01, RC03 y RC08 exigen navegador de computadora y celular, REST y guardado local durante el examen. El C4 nivel 2 todavía describe el framework como pendiente; se aplica ADR-014. La API sigue siendo el monolito modular y conserva sus reglas y contratos.

Se propone TypeScript, Vite y React Router para tipado, compilación y rutas anidadas por rol. Ventajas: DTO verificables, compilación estática y navegación directa. Costos: toolchain y librería de rutas adicionales, configuración de fallback SPA y manejo de sesión al recargar. La estructura propuesta es frontend/src/app para composición, rutas y sesión, frontend/src/compartido para componentes y transporte, y frontend/src/funcionalidades para las seis áreas. Las pantallas consumen adaptadores REST tipados, los adaptadores mapean DTO y el transporte compartido maneja autenticación, cancelación, errores y formatos. nginx serviría los activos y reenviaría /api al backend bajo el mismo origen con fallback SPA exclusivo para rutas de interfaz. Compose local será el punto de arranque y de prueba. TLS público y evidencia del despliegue quedan en Sprint 3.

Contrato de referencia: [servidor](../../src/compartido/infraestructura/servidor.ts) y [OpenAPI](../../src/compartido/infraestructura/especificacion-openapi.ts), que reúne las operaciones por módulo. JSON para operaciones ordinarias, multipart para Excel y separatas, binario para descargas. Consumir identificadores opacos, sus filtros y la paginación definida por cada endpoint. El transporte debe tolerar errores JSON y respuestas sin cuerpo. Mostrar 400/422 junto al campo cuando aplique, 401 con reingreso, 403 con acceso restringido, 404 con recurso no disponible, 409 con conciliación o conflicto, 413/415 con instrucciones de archivo y 5xx con recuperación explícita. Reintentar automáticamente lecturas y operaciones cuya idempotencia esté documentada. Cancelar sondeos al desmontar, perder conexión o cambiar de sesión. Estados pendientes, resultados vacíos y datos históricos desconocidos tienen mensajes distintos.

## Seguridad, sesión y examen

- Propuesta de sesión: Bearer JWT en memoria, contexto de usuario del inicio de sesión para menús y guardas, reingreso al recargar o vencer. Salir limpia estado de sesión y vistas privadas. El backend controla revocación y permisos por cuenta, rol, propietario, autoría, sede y curso. Evitar tokens en URL, consolas, almacenamiento persistente y telemetría.
- Cuando el inicio devuelve cambioPasswordRequerido, dirigir a PATCH /api/usuarios/password y restringir la navegación. Tras cambiar la clave, pedir inicio de sesión con la nueva credencial. Para el menú administrativo, usar rol y sedeId del login según la invariante vigente de Usuarios, con sede nula para AG y sede asignada para AS. La credencial nueva de postulante tiene 24 horas de vigencia. Mantener cambio voluntario para todos y correo propio solo para administradores. Gestionar 401 durante un examen sin perder marcas pendientes y reanudar únicamente con la misma cuenta e intento.
- Validar formatos y campos para orientar al usuario. Enviar únicamente los datos requeridos. Tratar enunciados, errores y recomendaciones como texto. No mostrar secretos, hashes ni claves de evaluación al postulante. Los controles de edición de una pregunta y su alternativa correcta son exclusivos del personal autorizado en Banco. Las entregas temporales de credenciales se descargan una sola vez por la operación autorizada, sin vista previa, caché ni reenvío automático.
- Propuesta offline: IndexedDB limitada a marcas, revisiones, identificadores de operación y metadatos mínimos por cuenta e intento. Persistir antes de enviar; serializar cambios por pregunta, usar la revisión base y el mismo ID en reintentos. Releer tras conflicto y pedir reconciliación si una marca más reciente difiere. Al recuperar red, sincronizar automáticamente dentro de la vigencia y distinguir guardada localmente de confirmada. El servidor fija plazo y versión. Al vencer, mostrar marcas no confirmadas sin prometer su incorporación. Antes de finalizar, sincronizar mientras el plazo lo permita e informar las pendientes. Limpiar datos locales tras cierre confirmado y definir retención para intentos abandonados.
- Sondear el resultado propio mientras devuelva 202, respetando Retry-After, con límite de espera y opción de retomar la consulta. Distinguir calificación pendiente de error. Confirmar la publicación del ranking según su contrato. Ni nota, ni posición, ni tasas académicas se calculan en el navegador.

## Diseño y navegación propuestos

Identidad provisional: texto EVALUA-NET y Academia Sofía, sin adoptar un logotipo gráfico hasta contar con el activo aprobado. Paleta propuesta: azul marino #14243A para navegación, azul #1D4ED8 para acciones, fondo #F8FAFC, texto #0F172A, verde #166534, ámbar #92400E y rojo #B91C1C para estados acompañados de texto. Tipografía de sistema, con números tabulares en cronómetro y puntajes. Validar contrastes en las combinaciones finales.

Componentes: marco por rol, menú y encabezado, entradas con etiqueta y ayuda, selector de sede y filtros, tabla paginada, carga de archivos y desglose de filas, confirmaciones con foco gestionado, estado de carga/vacío/error, indicador de procesamiento, descarga protegida, tarjeta de nota, selector de alternativas, cronómetro y aviso de sincronización. Gráficos de evolución y barras por curso con tabla equivalente. En móvil, menú plegable y formularios en una columna; tablas densas con encabezados y desplazamiento controlado. Propuesta de accesibilidad: WCAG 2.2 AA, teclado, foco visible, reflujo, nombres accesibles y anuncios de sincronización que eviten interrumpir al responder.

La entrada autenticada será la primera tarea del rol, con accesos a los demás flujos. Inicio por rol reutiliza el marco, sin consultas ni métricas adicionales. Administrador general: Usuarios → Banco → Simulacros → Reportes → Analítica. Administrador de sede: Estudiantes → Reportes → Analítica. Docente: Separatas → Desempeño del grupo. Postulante: Simulacro → Nota → Posición; Historial → Recomendación. Cuenta y salida en todos los menús. Las rutas internas son propuestas. La navegación usa el ID devuelto al crear un recurso, el ID del intento o del historial y referencias conocidas, sujeto a la decisión de descubrimiento del inventario.

## Inventario y trazabilidad

El [inventario](inventario.md) asigna rol, módulo, RF, HU, operaciones, estados, dependencias y criterios por pantalla. Una vista puede agrupar alta, edición o descarga sin crear rutas redundantes. Los criterios de las SDD de backend son la referencia funcional; los criterios del inventario describen la evidencia visible.

## Validación y aceptación

- Componentes y formularios con Jest, entorno DOM y Testing Library propuesto: etiquetas y errores, foco, estados, confirmaciones, formatos, teclado y navegación por rol. Pruebas de adaptadores con respuestas controladas y pruebas de contrato sobre la API de Compose.
- Recorridos de navegador con Playwright propuesto, cuentas y archivos sintéticos e IA simulada. Cubrir acceso, cambio inicial, revocación al archivar, aislamiento por rol y sede, carga normal y por ciclo, entrega de un uso, separación de autoría y asignación docente, revisión de separatas, habilitación y cierre, ambas modalidades, retrasos, errores y descargas. Registrar navegador, dispositivo, SHA, datos sintéticos y resultados.
- AC06: con participantes con poca experiencia y autorización para la prueba, pedir que localicen la nota, indiquen su posición, interpreten un gráfico y expliquen cuál es su refuerzo. Registrar por tarea finalización sin ayuda, tiempo, errores y comprensión, con guion y resultados anonimizados en computadora y celular. Acordar muestra y metas antes de evaluar. Propuesta inicial: cinco participantes, al menos cuatro completan cada tarea sin ayuda y cero errores críticos de interpretación. Registrar tiempos para comparar iteraciones.
- AC07: simular pérdida de red durante marcas, recarga, reconexión antes y después del plazo, respuestas repetidas, revisiones obsoletas y reingreso. Comparar por revisión las marcas locales, confirmadas y definitivas. AC04: comprobar aislamiento, expiración, ausencia de secretos y claves en respuestas del postulante y descargas restringidas. La evidencia de HTTPS desplegado queda en Sprint 3.
- AC01: medir en recorrido controlado tiempo visible de cierre a nota y diferenciar tiempo del servidor y demora del sondeo. La evidencia oficial a 50 VU sigue incumpliendo REST habitual y registro. AC03 sigue pendiente: 3 VU es el mayor ensayo conforme y 50 VU el máximo ejecutado. Las pruebas de interfaz no acreditan capacidad. AC02: probar recuperación visible ante indisponibilidad local; disponibilidad en operación queda pendiente. AC05: crear sede desde el flujo y comprobar que se refleja sin recompilar. AC08: conservar evidencia local de Compose; costo y escalado efectivo corresponden al entorno desplegado.
- Cierre web: aceptar cada fila aplicable con su rol y estados, recorrido Compose documentado, compilación, pruebas y cobertura registradas. Validar accesibilidad automática y manual (teclado, lector de pantalla y pantallas estrechas). Registrar brechas y aprobación del usuario. La validación de carga tiene su propia autorización y mantiene abierto el Sprint 2.

## Decisiones para aprobar juntas

1. Técnica: estructura de SPA, TypeScript/Vite/React Router, Jest con Testing Library, Playwright, proxy nginx bajo el mismo origen, sesión en memoria y reingreso tras recarga. Confirmar retención de pendientes IndexedDB y tratamiento de equipos compartidos.
2. Visual: identidad provisional, paleta, navegación por rol, gráficos con alternativa tabular y objetivo de accesibilidad. Confirmar si existe material institucional externo que deba usarse.
3. Funcional y contractual: fuentes de referencia para seleccionar cursos, simulacros y separatas, y recuperación de referencias de cargas. Aprobar el recorrido con referencias conocidas o autorizar un análisis de impacto contractual aparte si se necesitan listados. Validar qué abre la navegación inicial para cada rol.
4. Evidencia: aprobar guion, muestra y metas AC06 y matriz de navegadores/dispositivos de prueba. Los umbrales de carga vigentes se conservan.

El [plan por fases](tasks.md) comienza tras la aprobación expresa de la Fase 0.

## Alcance ejecutable de la Fase 0

La aprobación habilita la SPA y su infraestructura local. Las rutas por rol muestran un marco básico y destinos de navegación. Las pantallas operativas de los módulos se implementan en sus fases asignadas. La pantalla base puede probar el inicio de sesión con el contrato vigente. Para credencial provisional se reserva una ruta protegida. El formulario de cambio inicial y el resto de Gestión de Usuarios corresponden a Fase 1.

### Referencias y endpoints faltantes

- Cursos: existe POST y consultas de temas, preguntas y separatas por curso. Falta GET de catálogo navegable para los flujos que necesiten seleccionar un curso. ID devuelto al crear como referencia disponible.
- Simulacros: Banco expone detalle administrativo por ID y Rendición inicia con simulacroId. Falta un listado de simulacros elegibles para el postulante. Conservar la referencia del flujo de configuración o del historial aplicable.
- Separatas y cargas Excel: hay alta y estado por ID, sin listados de historial. Conservar la referencia devuelta durante el flujo activo y definir recuperación antes de ofrecer un historial.
- Asignaciones docentes: hay alta y retiro por curso y docente; falta lectura pública del catálogo de asignaciones. Las comprobaciones de acceso existentes siguen en el backend.
- Login devuelve rol, sedeId y cambioPasswordRequerido cuando aplica. Permite componer el menú en memoria. La base de Fase 0 no requiere endpoints nuevos.

### Evidencia de Fase 0

Compilación local con TypeScript y Vite y compilación de imagen nginx sobre Node 20 aprobadas. Jest y Testing Library aprobaron 6 pruebas en 2 suites, con 92,00 % de líneas y 60,75 % de ramas. Playwright en Edge aprobó 4 recorridos, escritorio y emulación Pixel 7, con API simulada en navegador. Las capturas reales se escriben en frontend/test-results. En Compose aislado, nginx respondió 200 para una ruta SPA directa, POST de inicio de sesión y GET autenticado de sedes con PostgreSQL y el backend local. Las pantallas del panel muestran navegación de base y destinos reservados. Se mantiene pendiente la evaluación AC06 con usuarios y los flujos de las fases funcionales.

F1.1 conecta la cuenta a PATCH /api/usuarios/password y PATCH /api/usuarios/correo. Tras un cambio exitoso se vuelve al acceso. Un 401 de una consulta privada descarta el JWT correspondiente. El panel y la cuenta se restringen mientras el backend informe cambio provisional.

F1.2 agrega listados paginados, altas de estudiantes y personal, condición académica, archivo individual y masivo, recuperación por DNI y ciclo, sedes y ciclos. La búsqueda por nombre, DNI y correo se aplica en PostgreSQL antes de contar/paginar (consolidación F1.C); filtros de rol, sede y archivo también son del servidor. El backend vigente permite actualizar la condición del estudiante. El resto de los campos del perfil y los datos de terceros carecen de operación de edición aprobada.

F1.3 añade GET /api/usuarios/cargas-masivas como lectura paginada del módulo propietario Usuarios. El administrador general consulta el conjunto global; el administrador de sede, exclusivamente su sede. El historial devuelve estado, fecha, referencia y si la carga es propia. La descarga conserva su validación independiente de responsable y uso único.

### Evidencia de Gestión de Usuarios

F1.1–F1.3 completadas. Compilaciones TypeScript de backend y de la SPA aprobadas. Jest backend: 458 pruebas en 99 suites, 84,98 % de líneas y 75,58 % de ramas. Jest y Testing Library frontend: 9 pruebas en 2 suites, 66,32 % de líneas y 39,16 % de ramas globales. El directorio funcionalidades/usuarios obtuvo 47,61 % de líneas y 24,89 % de ramas en Jest. La cobertura quedó por debajo del objetivo recomendado. Los 8 recorridos Playwright con respuestas simuladas aprobaron para escritorio y móvil emulado. Compose aislado verificó la API real de credenciales, aislamiento de sede, historial paginado, ciclo y recuperación. En navegador con nginx y API real se verificaron login, historial y detalle de carga, alta y cierre de ciclo y salida. Las capturas locales usan datos sintéticos.

El sondeo revisa el detalle cada tres segundos mientras el estado real sea pendiente o procesando. Se detiene al finalizar, cambiar de carga, salir de la pantalla o recibir un error. En este último caso el usuario puede reintentar. La descarga genera una URL temporal para el archivo binario y la revoca. La API conserva la autoridad sobre disponibilidad, titular y consumo único.

### Consolidación de Fase 1

GET /api/usuarios admite q (hasta 160 caracteres) y busca coincidencias literales parciales en nombre, DNI o correo en PostgreSQL. Aplica el alcance, los filtros y el total antes de paginar. Interfaz con espera de 300 ms y vuelta a la página 1. Los índices vigentes de unicidad sobre DNI y correo no cubren coincidencias parciales sobre tres campos. Se conserva el esquema de índices hasta disponer de un plan representativo que justifique uno nuevo.

Regresión local: backend 459 pruebas en 99 suites, 84,95 % de líneas y 75,48 % de ramas. Frontend 13 pruebas, 76,19 % de líneas y 63,23 % de ramas globales. En funcionalidades/usuarios, 63,59 % de líneas y 60,52 % de ramas. Las ramas de mutaciones y errores de Excel y padrón conservan brechas de cobertura instrumentada, aunque Playwright aprobó ocho recorridos simulados. Compose comprobó búsqueda real de un registro situado fuera de la primera página y restricción por sede.

### Banco de Preguntas

F2.1 incorpora selectores con GET /api/banco-preguntas/cursos, GET /simulacros y GET /cursos/{cursoId}/docentes, paginados. Cursos reutiliza la generación Cache-Aside. Los docentes consultan cursos para la subida autorizable. Configuraciones y asignaciones permanecen restringidas al administrador general. Las preguntas se filtran sobre el curso ya seleccionado con el contrato existente. La edición de preguntas provenientes de propuestas corresponde al flujo de revisión. El editor conserva el orden y utiliza la API de Rendición solo para habilitar padrón y solicitar cierre general según el inventario.

F2.2 añade historial de separatas paginado por curso y estado. El administrador general verifica el original y registra o revoca el alcance de transferencia. El docente puede subir separatas y aprobar exclusivamente sus propuestas. Ambos perfiles revisan y corrigen dentro de su ámbito. Se usa el contrato existente que devuelve a revisión toda propuesta corregida. El historial no devuelve texto extraído ni rutas del almacén. El detalle usa estados reales y detiene el sondeo al cerrar, alcanzar un estado terminal, detectar un bloqueo de autorización o agotar 30 consultas. El acceso admite actualización manual.

Validación de Fase 2: backend 461 pruebas en 100 suites, 84,59 % de líneas y 74,86 % de ramas. Frontend 15 pruebas en 3 suites, 63,14 % de líneas y 50,99 % de ramas globales. El directorio Banco de Preguntas obtuvo 44,96 % de líneas y 31,79 % de ramas en Jest. Playwright aprobó 12 recorridos en escritorio y móvil emulado, con API simulada. El script verificar-banco-compose.cjs comprobó la API real y PostgreSQL, RabbitMQ, extracción sintética PDF e imagen con IA simulada, historial con aislamiento por autor, autorización, revalidación, descarte, asignaciones y orden sin claves. Se verificó en navegador el acceso a Banco y Separatas por nginx. Las capturas con datos sintéticos se conservaron localmente.

Consolidación F2.C: pruebas de edición, alternativas en blanco, cambio de clave, reintento, revalidación y descarte confirmado. Jest web 17 pruebas, global 64,42 % de líneas y 52,80 % de ramas; en Banco 47,98 % y 36,40 %. La cobertura instrumentada sigue por debajo del objetivo; los recorridos Playwright y Compose verifican flujos adicionales.

### Rendición de Exámenes

F3.1 usa GET /api/v1/examenes/simulacros, POST /iniciar y GET /{id}. La ficha impresa y la vista virtual comparten intento y orden. La cuenta regresiva usa el tiempo restante informado por el servidor y un reloj monotónico local; el backend sigue decidiendo vigencia y cierre. El catálogo muestra referencia y fecha disponible, porque el modelo de simulacro no tiene título.

### Sincronización en Rendición

Las operaciones se guardan en IndexedDB antes de enviarse. Se identifican por cuenta e intento, número de pregunta, revisión inicial e ID idempotente. El cliente envía en orden, relee el intento antes de cada lote y conserva el mismo ID si pierde la respuesta de confirmación. Ante un conflicto relee el estado y pide aceptar la marca confirmada antes de volver a marcar. La interfaz diferencia confirmadas y pendientes y advierte antes de salir. No se almacenan JWT, contraseñas, DNI ni claves correctas.

Las operaciones tienen caducidad de 24 horas y se purgan al acceder a la cola y al vencer el temporizador de retención mientras el intento está abierto. El almacenamiento del navegador permanece inaccesible para la aplicación cuando está cerrada y las entradas expiradas se purgan al volver a abrir la cola. Las marcas se eliminan al confirmar el cierre. La retención local no modifica el plazo del intento. El cliente bloquea marcas en cero y sondea hasta que el servidor confirme su cierre automático. El enlace de cierre pasa la referencia del intento a Mi nota.

## Fase 4 · Mi nota

El postulante consulta su intento desde el enlace de cierre o selecciona uno finalizado de `GET /api/v1/examenes/simulacros`. `GET /api/v1/resultados/{id}` determina si la calificación está pendiente, disponible o inaccesible. La vista muestra el puntaje definitivo sobre 1000 con dos decimales y los conteos totales y por curso. El simulacro se identifica por su referencia. Resultados resuelve los nombres de los cursos mediante el contrato interno de Banco después de validar al propietario y devuelve cursoNombre. Si el catálogo no contiene el curso, la pantalla conserva su identificador. La fecha procede del inicio del intento propio en `GET /api/v1/examenes/{id}`, consultado una vez al recibir la calificación. Si esa lectura falla, la fecha queda sin confirmar y la nota sigue visible con sesión válida.

Cuando la API devuelve 202, cada nueva consulta se programa tras la anterior y respeta `Retry-After` en segundos, con un mínimo de 2 segundos. La espera automática dura hasta 60 segundos por consulta iniciada por el usuario. La calificación definitiva, los errores, el cambio de intento, la salida de la pantalla y el vencimiento de sesión detienen el sondeo. El usuario puede retomarlo al agotar el plazo o tras un fallo temporal. Un 404 se muestra como resultado no disponible. El propietario y el rol se validan en la API.

La ejecución local del 26 de noviembre de 2026 aprobó 462 pruebas Jest de backend, 28 de frontend y 20 recorridos Playwright de regresión con respuestas simuladas. La cobertura de Mi nota fue 97,61 % de líneas y 87,23 % de ramas. La cobertura global del frontend quedó en 55,23 % de líneas y 44,59 % de ramas, pendiente de consolidación tras Fase 6.

En Compose aislado con nginx, API, RabbitMQ, worker de Resultados y datos sintéticos, el recorrido desde el clic de cierre hasta la nota definitiva visible duró 2855 ms en una ejecución. Incluye navegación, procesamiento y cualquier demora de consulta del navegador, sin desglose de esos tiempos ni evaluación de capacidad. Se verificaron la fecha, el cero definitivo, el desglose y el rechazo a otro postulante (404) y a un administrador (403). El script `pruebas/verificar-rendicion-web-compose.cjs` habilita esta comprobación con `EVALUA_VERIFICAR_NOTA=si` y guarda una captura local en `frontend/evidencias-locales/mi-nota-compose.png`.

Verificación reproducible: con Compose aislado, nginx y una cuenta administrativa sintética sembrada, establecer EVALUA_RENDICION_URL, EVALUA_ADMIN_SINTETICO_CORREO y EVALUA_ADMIN_SINTETICO_PASSWORD en el entorno del proceso y ejecutar node pruebas/verificar-rendicion-web-compose.cjs. El recorrido crea un padrón y dos postulantes sintéticos, comprueba permisos, conserva operaciones sin conexión, reanuda tras reingresar en otra pestaña y verifica marcas definitivas. PLAYWRIGHT_CHANNEL permite usar el navegador instalado.

Evidencia F3.1–F3.2. Compilaciones de backend y web aprobadas. Jest backend 462 pruebas en 101 suites, 84,65 % de líneas y 74,93 % de ramas. Jest y Testing Library frontend 21 pruebas en cinco suites, 51,56 % de líneas y 42,14 % de ramas globales. En Rendición, Jest instrumentó 20,13 % de líneas y 12,14 % de ramas. Los recorridos de navegador para IndexedDB no se incluyen en esa cifra. Playwright aprobó 20 recorridos de regresión con API simulada y los 8 específicos de Rendición volvieron a aprobar tras el último ajuste de cierre. El recorrido nginx/Compose con API real verificó que un postulante ajeno al padrón no pueda descubrir ni abrir el simulacro, que se reanude el mismo intento en otra pestaña y que las marcas sincronizadas sobrevivan al cierre.


## Fase 5 · Ranking y Reportes

Mi posición lista los simulacros con intento propio y consulta únicamente su proyección individual. El panel administrativo consulta los ámbitos de carrera y sede que la API autoriza y conserva el orden y los puestos recibidos, incluidos los empates. La tabla pagina localmente porque el contrato devuelve la proyección completa. El administrador general selecciona del catálogo de Banco. La sede usa una referencia conocida y el servidor aplica su ámbito.

Participación, Resultados y Cuadro de mérito reutilizan los filtros de carrera y sede y admiten condición histórica e intervalo de inicio. Cada exportación usa la ruta y los filtros de la vista consultada. Participación muestra los siete indicadores del backend. Un valor nulo se muestra como «No disponible» y una tasa válida de cero como «0 %». El docente elige un curso y consulta los agregados de su asignación con la referencia del simulacro. La API devuelve 403 para un curso sin asignación.

Compose aislado con datos sintéticos verificó la posición individual provisional y definitiva, el rechazo del acceso al ranking administrativo por un postulante y el rechazo del resultado propio ajeno. En la vista administrativa se comprobaron el padrón y sus indicadores, el cuadro de mérito y la lectura del Excel descargado. El recorrido se reproduce activando EVALUA_VERIFICAR_RANKING=si en el script de verificación de Rendición web. Las capturas se guardan localmente como mi-posicion-compose.png y participacion-compose.png.

La paginación local limita las filas visibles por página. Para la validación integral se conserva el pendiente de medir tamaño transferido, carga inicial y navegación con un ámbito representativo. La API entrega la proyección completa.

## Fase 6 · Analítica del Estudiante

Mi historial usa GET /api/v1/analitica/mi-historial. La línea de evolución usa el orden cronológico del contrato y la escala de 0 a 1000. La tabla compara el puntaje, la fecha y los conteos de cada simulacro. Las barras de rendimiento se dibujan con el porcentaje del backend y se acompañan de conteos y porcentajes textuales. Un cero evaluado se conserva y los cursos sin evaluaciones quedan fuera. El historial y RF12 identifican los cursos con las referencias del contrato.

Analítica administrativa y Desempeño del grupo consultan GET /api/v1/analitica/estadisticas. Las agrupaciones por curso, tema y pregunta muestran exposiciones, conteos y tasas de aciertos, errores y omisiones. El filtro por sede histórica se ofrece al administrador general. La API impone la sede del administrador de sede y limita los cursos del docente a sus asignaciones. El docente conserva la consulta de agregados de Ranking y Reportes. Los datos históricos sin tema se pueden consultar con sin-clasificar.

Mi recomendación solicita POST /api/v1/analitica/mi-recomendacion al pulsar el botón. Distingue evidencia insuficiente, ausencia de prioridades y recomendación vigente, e identifica el origen informado. El backend selecciona hasta tres cursos con al menos cinco evaluaciones y menos del 60 % de aciertos, reutiliza el resultado vigente y lo actualiza en la siguiente solicitud si aparecen nuevas calificaciones. El origen local identifica el respaldo determinista. El frontend presenta el contenido tal como se recibe.

La regresión aprobó 462 pruebas Jest backend y 41 frontend, más 22 recorridos Playwright. Analítica web obtuvo 100 % de líneas y 82,81 % de ramas. El recorrido real de nginx y API en Compose aislado verificó historial vacío y luego un simulacro sintético con cero puntos y cinco preguntas, filtros históricos, permisos, contenido generado por IA simulada y reutilización de la recomendación. El respaldo determinista ante fallo de IA se verificó en Jest. El recorrido se reproduce con EVALUA_VERIFICAR_ANALITICA=si en el script de verificación de Rendición web, con ANALITICA_IA=simulada en el backend. Guarda capturas de historial, recomendación y estadísticas en el directorio de evidencias locales. F6.2 y AC06 con usuarios quedan para la validación integral.

## F6.2 · Evidencia local y pendientes

Activar conjuntamente EVALUA_VERIFICAR_NOTA, EVALUA_VERIFICAR_RANKING y EVALUA_VERIFICAR_ANALITICA con valor si en el verificador de Rendición web, con Compose aislado y ANALITICA_IA=simulada. El verificador usa la API real para preparar cuentas, asignación, preguntas y padrón. En navegador valida ingreso por rol, sincronización tras desconexión, historial, nota, estados de publicación, participación, Excel, recomendación y cierre del ciclo. PostgreSQL, Redis y RabbitMQ participan por los flujos normales. La comprobación posterior al cierre conserva el ranking autorizado. Swagger servido por el backend contiene las seis familias REST.

En Edge local y nginx, dos ejecuciones sin throttling observaron 234–651 ms desde inicio de la navegación a DOMContentLoaded en acceso y 485335 bytes transferidos para los recursos de /assets/ registrados. La selección de un ranking de una fila hasta la tabla visible demoró 187–264 ms y el cuerpo JSON tuvo 157 bytes. Vite informó 415,26 kB de JavaScript y 20,92 kB de CSS sin compresión, 127,75 kB y 5,17 kB respectivamente en gzip estimado. La instrumentación observó la respuesta de ranking ligada a la selección. No se realizó un inventario global de solicitudes redundantes. La paginación local no vuelve a pedir las filas ya recibidas. Estas mediciones puntuales no caracterizan rankings voluminosos ni capacidad.

Las tablas desplazables de Nota, Ranking y Analítica reciben foco de teclado y conservan su semántica tabular. Las capturas y la navegación en escritorio y móvil emulado ayudan a verificar diseño adaptable. Quedan pendientes evaluación con personas, comprobaciones manuales más amplias de contraste y tecnologías de asistencia y resultados de capacidad. Véase [protocolo AC06](usabilidad-ac06.md).

La inspección de cuatro pares de colores de la interfaz base dio contrastes de 6,70:1 (botón primario), 17,06:1 (texto y fondo general), 5,91:1 (mensaje de error) y 14,27:1 (menú lateral). La muestra no cubre todos los estados o componentes.

La cobertura global Jest web pasó de 62,33 % a 64,60 % de líneas y de 51,16 % a 52,94 % de ramas. Se probó el bloqueo del inicio duplicado y el archivado cancelado o rechazado. La regresión aprobó 43 pruebas Jest web y 30 Playwright. Persisten brechas de instrumentación en cola y sincronización, gestión de simulacros y ramas de cargas, aunque parte de estos recorridos tiene evidencia en navegador. El objetivo recomendado de 80 % y 70 % sigue pendiente.

## Ampliación aprobada: credenciales de estudiantes

El login dirige a cambio inicial solo cuando una credencial temporal conserva el indicador obligatorio pendiente, incluidas credenciales provisionales emitidas antes de esta política y restablecimientos administrativos. La contraseña inicial nueva permite entrar directamente al panel. Mi cuenta conserva el cambio voluntario con contraseña actual, nueva y confirmación para todos los perfiles. Gestión de estudiantes muestra historial y estado obligatorio solo a administradores autorizados por sede; un restablecimiento exige confirmar que se verificó la identidad y muestra la contraseña temporal una vez, sin opción de recuperarla.

Los campos de contraseña en login, cambio voluntario y obligatorio permanecen ocultos inicialmente. Un control compartido de ojo permite mostrar u ocultar el valor, con nombre accesible, estado anunciado y soporte de teclado.

Política vigente para estudiantes: la nueva contraseña inicial permite acceso sin cambio forzoso. El cambio desde Mi cuenta es voluntario y requiere la contraseña actual. Solo las contraseñas temporales de un restablecimiento administrativo y las credenciales antiguas que ya tenían un cambio pendiente exigen cambio antes de entrar al panel; las temporales vencen en 24 horas.

## Ampliación aprobada · Fase 1.4 y 1.5: padrón de estudiantes

HU23/HU24, RF27/RF28, AC09 y CA-U15–U18 definen esta ampliación aditiva. La tabla de estudiantes contiene selección, correlativo, nombre, estado y Detalles, con cabecera fija dentro de un área desplazable de altura limitada y paginación visible debajo. La búsqueda y filtros de sede/carrera/ciclo/estado se aplican en PostgreSQL sobre todo el alcance; el orden A–Z por el nombre completo registrado y desempate por ID también se aplican en PostgreSQL antes de paginar. Se ofrecen páginas 10/15/25/50/100, 15 por defecto, navegación directa y rango/total autorizado. El Administrador de sede ve su sede asignada sin selector y el servidor impone ese alcance. Carrera y ciclos se obtienen de datos reales.

Detalles y registro individual usan ventanas accesibles. El detalle muestra ciclos vinculados, condición y datos disponibles; permanece editable solo la condición existente. Desde el detalle se accede al restablecimiento, historial, recuperación por DNI y archivado individual; el archivado masivo se confirma en una ventana aparte. Las acciones no aparecen como controles secundarios por fila. La selección masiva abarca la página visible y no borra filas. La contraseña temporal solo existe en memoria tras respuesta exitosa y se elimina al cerrar; se puede revelar, ocultar y copiar. No se añade edición de datos personales ni se cambian políticas de autenticación.

## Adenda de UX administrativa HU25–HU29

Administradores usan tabla compacta con búsqueda, sede/estado, orden PostgreSQL por nombre e ID y paginación común (15 inicial; 10/15/25/50/100). Registro y detalles usan ventanas accesibles. La tabla identifica sede y estado real y expone solo Detalles; las acciones dentro del diálogo dependen del rol. Avisos anteriores se limpian al cambiar de rol/sección; credenciales temporales se eliminan al cerrar o cambiar de contexto.

La vista de ciclos muestra detalle con fechas, estado, métricas definidas y distribución real por carrera. El botón de ciclo navega al padrón con ciclo y alcance autorizados. Solo AG ve crear/cerrar; AS consulta ciclos y cifras de su propia sede.

La sección Docentes está disponible a AG y AS. Tiene búsqueda de nombre/DNI, filtro por curso, estado y sede (sede solo AG), con curso único de un catálogo oficial ordenado de 17 cursos. AS gestiona exclusivamente el vínculo propio y no obtiene datos de otras sedes. Registro y detalles se presentan en modales sin acciones incrustadas por fila.

El alta o vínculo de estudiante ya no ofrece selector de condición: el ciclo abierto obligatorio establece la matrícula. La interfaz distingue estado de cuenta, condición y ciclo, conserva valores históricos explícitos y no inventa datos.

## Adenda aprobada de UX por observaciones manuales · HU30–HU32

- Detalle de ciclo usa encabezado/cierre y pie de acciones persistentes, con desplazamiento solo en el cuerpo; distribución compacta por sede/carrera conserva los cálculos actuales. AS no ve totales de otras sedes. Navegación conserva filtros aplicados en las rutas existentes.
- La condición del estudiante se presenta como solo lectura. No hay selector de condición en Detalles, registro o recuperación; el alta mantiene ciclo obligatorio.
- Docentes AG/AS usan filtros y tabla compacta conforme a CA-U29. DNI y correo quedan dentro de Detalles. Los controles de vínculo, curso y estado se muestran según CA-U26; el diálogo presenta errores seguros y conserva valores.
- Alta AG requiere curso único y selección de al menos una sede; AS no selecciona sede. El curso del docente en Separatas y Desempeño es informativo y no editable. Solo se ofrecen sedes propias vigentes y simulacros con nombres útiles. El servidor conserva la autorización como autoridad final.
- Para F5.3, la consulta actual de desempeño ya limita el curso/sede en servidor, pero la UI todavía permite elegir curso y escribir el ID del simulacro. La pantalla usará el curso oficial asignado como lectura, las sedes activas de la propia cuenta y opciones de simulacro por nombre filtradas al curso desde Banco.
- La ruta de vínculo de AG debe coincidir exactamente con `/api/usuarios/docentes/{id}/sedes` de Express/OpenAPI. No se agregan rutas alias.

Estas especificaciones no acreditan usabilidad AC06: las pruebas automatizadas con API simulada y datos ficticios se reportan separadas de la validación manual del usuario.

### Evidencia de cierre HU33/RF39
La integración PostgreSQL aislada de la migración 027 aprobó 1/1 prueba real (evidencia del usuario, `evalua_net_test`). Los recorridos E2E focalizados de creación/listado, rendición e historial aprobaron 6/6 con Chrome, 3 en escritorio y 3 en móvil. F2.4 se cierra por cumplir migración, formulario/listado y validaciones automatizadas; las corridas E2E usan API simulada y datos sintéticos, por lo que no reemplazan AC06 ni pruebas manuales del sistema.

## Planificación aprobada de interfaz por sede · no implementada

### Estado del análisis de UI · actualización 2026-12

Se mantiene la navegación autorizada por rol y la guía institucional `docs/frontend/sistema-diseno.md`; esta fase no rediseña pantallas. La experiencia de seguimiento, carga documental, validación, configuración del simulacro y descarga de cuadernillo queda planificada a partir de reglas y OpenAPI definitivos. Los estados de proceso deben reflejar datos reales del backend; controles visibles nunca sustituyen la autorización del servidor.

Las vistas previstas son: seguimiento de entregas por simulacro/curso/docente; preparación y publicación por sede; resultados con filtros por el simulacro exacto; descarga de cuadernillo protegida; y navegación coherente por rol. Cada vista deberá mostrar estado real, carga/vacío/error y errores accionables, sin sustituir autorización de backend. El administrador general ve todas las sedes; el de sede solo la propia.

Se planifica un sistema de diseño institucional sobre React/Tailwind actuales: tipografía legible, jerarquía visual, tablas compactas, formularios claros, diálogos accesibles, reflujo móvil y estados de operación. No se rediseña en esta fase. La impresión/PDF, densidad de preguntas, comportamiento de dos columnas y entrega de una sola versión requieren decisiones antes de UI o dependencia nueva. Playwright es una herramienta de recorrido E2E disponible en el proyecto, no una Skill de diseño.

### F6.4 · legibilidad de analítica

En las tablas agrupadas por curso, tema o pregunta se muestra el nombre oficial del curso del catálogo cuando la vista lo tiene disponible; para un curso histórico no presente en las opciones se conserva el identificador existente. La presentación no altera métricas, snapshots, filtros ni permisos.


El sistema de diseño versionado y su aplicación gradual se definen en [sistema-diseno.md](../../docs/frontend/sistema-diseno.md). Se conservan los tokens y componentes vigentes; la accesibilidad WCAG 2.2 AA es objetivo a verificar, no una declaración de conformidad.

### Adenda de integración Sprint 3 · frontend Docker/Nginx

La imagen Nginx toma `API_BACKEND_URL` en el arranque y mantiene el proxy de `/api/` sin reescritura de ruta, además del fallback SPA y encabezados existentes. El resolver se obtiene de `/etc/resolv.conf` del runtime (con `NGINX_RESOLVER` opcional); HTTPS de upstream activa SNI, nombre esperado, validación del certificado y CA del sistema. El contenedor escucha en `PORT` (80 en Compose local; Render aporta 10000 por defecto). La variable local apunta a `http://backend:3000`; para Render se configura el origen HTTPS del backend. Esta adenda documenta configuración, no despliegue ni prueba contra el servicio público.

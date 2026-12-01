# Requisitos funcionales

## Lista de requisitos

| ID | Requisito funcional |
| --- | --- |
| RF01 | El sistema debe permitir al administrador registrar estudiantes de uno en uno, indicando su nombre, DNI, sede y carrera. El administrador de sede solo puede registrar estudiantes de su sede. |
| RF02 | El sistema debe generar automáticamente las credenciales de acceso de cada postulante (usuario dni@sofia.edu y contraseña inicial igual a su DNI). |
| RF03 | El sistema debe permitir cargar y editar el banco de preguntas por curso. |
| RF04 | El sistema debe permitir rendir el examen completo dentro del sistema. |
| RF05 | El sistema debe permitir registrar las respuestas desde el celular en un examen impreso. |
| RF06 | El sistema debe guardar las respuestas primero en el dispositivo, sincronizarlas con el servidor y controlar el tiempo límite, bloqueando el envío una vez vencido. |
| RF07 | El sistema debe calcular automáticamente el puntaje de cada postulante al cierre del examen, en segundo plano. |
| RF08 | El sistema debe mostrar al postulante su nota individual de forma inmediata al enviar su examen. |
| RF09 | El sistema debe conservar el historial de resultados de cada postulante entre distintos ciclos de preparación. |
| RF10 | El sistema debe generar el ranking general y el ranking por carrera y por sede. |
| RF11 | El sistema debe mostrar el desempeño por curso y la evolución del postulante en el tiempo mediante gráficos. |
| RF12 | El sistema debe identificar las preguntas y temas con mayor tasa de error a nivel grupal. |
| RF13 | El sistema debe identificar los cursos débiles de cada postulante y generar una recomendación personalizada de refuerzo académico. |
| RF14 | El sistema debe permitir exportar los resultados y el cuadro de méritos. |
| RF15 | El sistema debe permitir al docente subir separatas en formato Word, PDF o imagen, rechazando los formatos no admitidos y los archivos que superen el tamaño máximo permitido. |
| RF16 | El sistema debe extraer el texto de cada separata subida en segundo plano, leyéndolo directamente en los archivos Word y PDF con texto, y mediante inteligencia artificial en las imágenes y PDF escaneados. |
| RF17 | El sistema debe generar, con apoyo de la inteligencia artificial, propuestas de preguntas con sus alternativas a partir del texto extraído de la separata. |
| RF18 | El sistema debe permitir al docente revisar, corregir, aprobar o descartar las preguntas propuestas, e incorporar al banco de preguntas únicamente las aprobadas. |
| RF19 | El sistema debe permitir al administrador general registrar docentes y generar automáticamente sus credenciales de acceso (usuario dni@sofia.edu y contraseña inicial igual a su DNI), sin autoregistro. |
| RF20 | El sistema debe permitir a todo usuario iniciar sesión con su correo y contraseña, y restringir cada función según su rol y, en el caso del administrador de sede, según su sede. |
| RF21 | El sistema debe permitir al administrador registrar estudiantes de forma masiva subiendo un archivo Excel con nombre, DNI, sede y carrera, procesarlo en segundo plano, omitir los DNI que ya existen, rechazar las filas inválidas indicando su número y motivo, y mostrar el resultado de la carga. El administrador de sede solo puede cargar estudiantes de su sede. |
| RF22 | El sistema debe asociar a cada estudiante con una sede y una carrera, y permitir agregar nuevas sedes sin afectar el resto del sistema. |
| RF23 | El sistema debe permitir al administrador consultar la lista de usuarios, con filtro por rol y por sede, sin mostrar nunca contraseñas. El administrador de sede solo ve a los estudiantes de su sede. |
| RF24 | El sistema debe permitir al administrador desactivar y reactivar usuarios sin borrarlos, para conservar el historial de exámenes y resultados. El administrador de sede solo puede hacerlo con estudiantes de su sede, y nadie puede desactivarse a sí mismo ni desactivar al único administrador general. |
| RF25 | El sistema debe crear al administrador general al ponerse en marcha, con datos tomados de la configuración, y permitirle crear las cuentas de los administradores de cada sede, definiendo su nombre, correo, contraseña inicial y sede. Existe un solo administrador general. |
| RF26 | El sistema debe permitir a todo usuario cambiar su propia contraseña de forma opcional, y al administrador cambiar su propio correo. |
| RF27 | El sistema debe ofrecer el padrón de estudiantes con paginación desde PostgreSQL, tamaño configurable de 10, 15, 25, 50 o 100 registros (15 por defecto), orden alfabético ascendente por el nombre completo registrado y desempate estable por ID; la búsqueda por nombre, DNI y correo y los filtros combinables por sede, carrera, ciclo y estado, el conteo, las opciones y cada página deben respetar el alcance autenticado. |
| RF28 | El sistema debe permitir a administradores autorizados consultar los datos disponibles y ciclos vinculados de un estudiante y ejecutar solo las acciones existentes permitidas, sin exponer contraseñas ni hashes. |
| RF29 | El listado debe informar el estado real de cuenta de administradores y docentes, sin depender de membresías académicas; para estudiantes mantiene el estado derivado de cuenta, ciclo e historial. |
| RF30 | La gestión de cuentas debe filtrar, paginar y ordenar por nombre ascendente e ID en PostgreSQL, mostrar sede y detalles con acciones autorizadas, y limpiar avisos y secretos temporales al cambiar de contexto. |
| RF31 | Solo el administrador general puede crear y cerrar ciclos. Administradores de sede pueden consultarlos, pero solo obtener cifras y estudiantes de su sede. Los ciclos exponen fechas, estado, matrícula única histórica, cuentas actualmente activas, archivados del ciclo y distribución de carreras sin duplicar membresías. |
| RF32 | El sistema debe compartir un catálogo idempotente de Álgebra, Anatomía, Aritmética, Biología, Cívica, Economía, Física, Geografía, Geometría, Historia del Perú, Historia Universal, Lenguaje, Literatura, Química, Razonamiento Matemático, Razonamiento Verbal y Trigonometría; solo el administrador general puede gestionarlo. |
| RF33 | Una vinculación válida de estudiante a ciclo abierto establece la matrícula. Los registros individual y Excel, recuperaciones y vínculos existentes usan esta regla; nuevos registros no aceptan condición manual. Valores históricos explícitos se conservan y no se infieren en ciclos sin evidencia. |
| RF34 | Un docente tiene una cuenta/DNI y exactamente un curso principal común a todas sus sedes vinculadas. El administrador de sede puede registrar la cuenta seleccionando el curso inicial oficial y gestiona solo el vínculo de su sede; solo el administrador general cambia posteriormente el curso o estado global y administra vínculos de cualquier sede. Reutilizar DNI no duplica cuenta ni credenciales y requiere curso coincidente. La separación de sede no borra historial ni credenciales. |
| RF35 | El detalle de ciclo presentará métricas existentes y distribución compacta por sede/carrera sin duplicar información en la vista de una sede. Encabezado, cierre y acceso al padrón permanecerán accesibles mientras se desplaza el contenido. Abrir el padrón conservará los filtros efectivos: AG usa la pantalla existente de Usuarios/Estudiantes con ciclo y sede; AS usa su padrón limitado a su sede. |
| RF36 | La gestión de docentes permitirá a AG buscar por nombre/DNI/correo y filtrar por sede, curso y estado; AS podrá buscar por esos datos y filtrar curso/estado sin seleccionar otras sedes. Filtros y orden estable por nombre/ID precederán a la paginación. Una cuenta aparecerá una sola vez. La tabla compacta mostrará solo datos resumidos autorizados; datos personales completos y acciones estarán en Detalles con controles según CA-U26. |
| RF37 | El alta de docente por AG requerirá curso oficial único y una o más sedes elegidas; para AS la sede se deriva de la sesión. Validación de curso, DNI, permisos y vínculos se realizará también en backend y las escrituras iniciales serán atómicas. Un DNI existente se vincula solo si coincide el curso, sin duplicar cuenta, rotar credenciales ni crear vínculos repetidos. |
| RF38 | El docente solo podrá operar separatas, desempeño y analítica para su curso principal y sus sedes vigentes. En Separatas y Desempeño, el curso se mostrará de solo lectura; los filtros de sede ofrecerán todas las sedes propias o una sede propia activa. Los simulacros se identificarán con nombres comprensibles, y temas/preguntas se limitarán al curso. Las API volverán a validar cada alcance. |
| RF39 | Cada simulacro deberá tener un nombre descriptivo obligatorio al crearse. El nombre se mostrará en los listados y selectores de simulacros pertinentes para estudiantes, docentes y administradores; el identificador actual permanece como clave interna. Una migración asignará un nombre de transición identificable a simulacros existentes sin cambiar sus IDs, duración, preguntas, intentos, calificaciones ni snapshots. |

## Relación entre historias de usuario y requisitos funcionales

| Historia de usuario | Requisitos funcionales relacionados |
| --- | --- |
| HU01 Registrar estudiantes | RF01, RF22 |
| HU02 Generar credenciales automáticas | RF02 |
| HU03 Gestionar banco de preguntas | RF03 |
| HU04 Rendir simulacro virtual | RF04, RF06, RF07 |
| HU05 Marcado rápido desde el celular | RF05, RF06 |
| HU06 Conocer la nota de forma inmediata | RF07, RF08 |
| HU07 Ver ranking | RF10 |
| HU08 Ver desempeño y evolución | RF09, RF11 |
| HU09 Recibir recomendación de refuerzo | RF13 |
| HU10 Consultar preguntas con mayor error | RF12 |
| HU11 Exportar resultados | RF14 |
| HU12 Subir separatas | RF15, RF16, RF17 |
| HU13 Revisar y aprobar preguntas generadas | RF18, RF03 |
| HU14 Registrar docentes | RF19 |
| HU15 Registrar estudiantes con un archivo Excel | RF21, RF22 |
| HU16 Trabajar solo con los estudiantes de mi sede | RF20, RF01, RF21, RF23, RF24 |
| HU17 Consultar la lista de usuarios | RF23 |
| HU18 Desactivar y reactivar usuarios | RF24 |
| HU19 Crear administradores de sede | RF25 |
| HU20 Iniciar sesión | RF20 |
| HU21 Cambiar mi contraseña | RF26 |
| HU22 Cambiar el correo del administrador | RF26 |
| HU23 Gestionar un padrón estudiantil amplio | RF20, RF23, RF27 |
| HU24 Consultar y gestionar un estudiante | RF20, RF24, RF28 |
| HU25 Gestionar cuentas administrativas | RF20, RF23, RF24, RF29, RF30 |
| HU26 Gestionar ciclos académicos | RF20, RF31 |
| HU27 Derivar matrícula desde ciclo | RF01, RF21, RF22, RF33 |
| HU28 Gestionar catálogo oficial | RF03, RF32 |
| HU29 Gestionar docentes por sede y curso | RF19, RF20, RF23, RF24, RF34 |
| HU30 Consultar ciclos y navegar al padrón | RF31, RF35 |
| HU31 Gestionar docentes con filtros y alta multisedes | RF34, RF36, RF37 |
| HU32 Consultar desempeño y separatas del curso asignado | RF34, RF38 |
| HU33 Identificar simulacros por nombre | RF39 |

Las historias y requisitos HU25–HU29 / RF29–RF34 son adendas aprobadas en noviembre de 2026. Mantienen las decisiones previas como historial, pero sustituyen las reglas incompatibles de alcance docente, propiedad de ciclos y matrícula manual.
## Revisiones aprobadas para la etapa de validación del Sprint 2

- RF02 y RF26. Las nuevas emisiones de credenciales para postulantes mantienen el usuario por DNI, generan una contraseña provisional aleatoria y exigen su cambio tras el primer ingreso. El texto anterior conserva la decisión original y el cambio posterior sigue disponible para todos.
- RF21. Importación normal mantiene la omisión de todos los DNI existentes. La modalidad explícita para nuevo ciclo recupera solo postulantes archivados, previa validación del alcance administrativo y del vínculo con el ciclo. Los DNI activos se omiten en ambos modos.
- RF09 y RF24. El cierre académico archiva las cuentas afectadas e invalida sus sesiones, conservando los registros históricos y los vínculos de ciclo.

### Revisión posterior de credenciales para postulantes

La contraseña inicial nueva se genera aleatoriamente por defecto, no obliga a cambiarla y puede cambiarse voluntariamente desde Mi cuenta. La opción de DNI inicial solo se habilita con configuración explícita en `test` o `development`, apagada por defecto y destinada a datos sintéticos. Un restablecimiento administrativo genera credencial temporal de 24 horas y exige cambio antes de continuar. Las credenciales provisionales pendientes ya emitidas conservan su vigencia y obligación hasta resolverse. Esta revisión modifica para postulantes la ampliación previa de RF02/RF26; docentes y administradores mantienen su política.

## Adenda aprobada de alcance por sede y entrega de preguntas · planificación 2026-12

Esta adenda revisa las reglas compartidas de Banco y configuración descritas anteriormente: el banco pasa a ser lógicamente independiente por sede en PostgreSQL central. No cambia la arquitectura de monolito modular ni convierte estas reglas en implementación ya aprobada.

| ID | Requisito revisado | Trazabilidad |
| --- | --- | --- |
| RF40 | Administrar responsabilidades docentes por vínculo a sede: titular de teoría o seminarios/reforzamiento. Solo puede existir un titular activo por curso y sede; puede haber varios responsables de reforzamiento. El docente conserva una cuenta, DNI y curso principal únicos, con responsabilidades diferentes según sede. | HU29, HU34; CA-U31 |
| RF41 | Mantener bancos de preguntas aislados lógicamente por sede, sin propagación automática entre Central, Hana y Urin. AG tiene alcance global; AS solo su sede; docentes solo el curso y sede autorizados por su vínculo y responsabilidad. El catálogo de 17 cursos sigue compartido. | HU34; CA-BP10 |
| RF42 | Recibir documentos de preguntas para un simulacro/sede, procesarlos de manera asíncrona y mostrar estado real por curso/docente: pendiente, recibido, procesado, validado, incompleto o con error. La versión docente debe representar texto y elementos visuales de enunciado/alternativas (imágenes PNG/JPEG, fórmulas, tablas y diagramas). La extracción es una propuesta; el docente corrige los elementos no reconocidos y valida antes de incluirlos. La ruta es distinta de Separatas y generación desde material de estudio. | HU34; CA-BP11 |
| RF43 | Configurar para cada simulacro una sede, nombre, cursos y cantidades, responsables, plazo de entrega, inicio y fin; programar/publicar según política que debe aprobarse. El servidor determina ventanas y elegibilidad; se conservan intento único, versión congelada, persistencia/sincronización idempotente, cierre automático y privacidad de claves. | HU35; CA-RE09 |
| RF44 | Generar un único cuadernillo imprimible por simulacro y sede, agrupado por curso y con numeración, cinco alternativas y sus elementos visuales versionados; nunca incluir claves, respuestas, documentos originales, soluciones ni explicaciones. El examen virtual consume el mismo contenido autorizado del snapshot congelado y tampoco recibe claves. AG puede consultar cualquier sede y AS solo la propia. | HU36; CA-BP12, CA-RE02 |
| RF45 | Filtrar resultados, ranking, reportes y analítica por sede y simulacro autorizado, conservar historial y escala 0–1000, y no comparar puntajes de exámenes diferentes como si fueran el mismo. Los docentes se limitan a su curso, sedes y permisos vigentes. | HU37; CA-PR09, CA-RR07, CA-AE08 |

No se asignará sede inventada a preguntas, entregas o simulacros históricos. Antes de una migración, se deberá clasificar procedencia con evidencia, conservar IDs, claves, snapshots e historial y dejar fuera de consultas por sede cualquier registro cuya propiedad no pueda determinarse hasta su resolución autorizada. La propuesta de tipo de vínculo docente-sede es un campo de asignación con restricción de un titular activo por (sede, curso); la migración de vínculos históricos necesita clasificación explícita y no puede inferir titulares.

Las adendas RF40–RF45 y criterios asociados quedaron registrados en el historial de planificación; su estado vigente se aclara en la corrección siguiente. No asumir que todos los detalles de RF42–RF44 fueron aprobados.

### Registro histórico de resoluciones atribuidas a RF40–RF45 · sustituido abajo

RF42: únicamente titulares de teoría entregan preguntas; docentes de reforzamiento publican separatas/materiales por el flujo vigente y no entregan preguntas de simulacro. Inicialmente se aceptan DOCX y PDF con imágenes, fórmulas, tablas y gráficos. La clave correcta es obligatoria, la proporciona el docente y este valida la extracción; la IA nunca elige la respuesta. No se transferirá el documento confidencial a Gemini sin autorización específica.

RF43: AS configura las cantidades por curso; solo puede publicarse cuando todas las preguntas requeridas están completas y validadas. El tiempo de rendición termina en la hora final de servidor incluso si el postulante ingresa tarde. Se mantienen las modalidades virtual e impresa, el intento único, respuestas offline/idempotentes, versión congelada y cierre automático.

RF44: se permite descargar el cuadernillo consolidado antes de la publicación, con una sola versión y sin claves, respuestas correctas marcadas, soluciones ni explicaciones. Una pregunta puede reutilizarse únicamente en simulacros futuros de la misma sede.

### Resolución aprobada de reemplazos y preguntas sobrantes · 2026-12-01

Antes de publicar, el administrador puede reemplazar preguntas seleccionadas únicamente con preguntas validadas del mismo curso y sede. Modificar el contenido de una pregunta crea una versión nueva, que requiere validación docente; se conservan versiones anteriores, trazabilidad y preguntas históricas. La publicación congela la versión del simulacro. El docente puede entregar más preguntas que las requeridas; todas pasan por validación docente y el administrador selecciona explícitamente el número configurado. Las preguntas válidas sobrantes quedan disponibles solo en el banco de la sede de origen para futuros simulacros; no se agregan automáticamente ni se comparten entre sedes. No se permiten duplicados dentro del mismo simulacro ni superar la cantidad configurada.

La migración conservará sin inferencia la sede de filas históricas ambiguas. Las reglas anteriores de RF40–45 se consideran aprobadas para análisis y SDD; las pruebas y contratos se incorporan en sus tareas, todavía no implementadas fuera del bloque Usuarios.

### Reglas confirmadas y decisiones pendientes restantes

Esta corrección conserva las anotaciones previas como historial, pero reemplaza cualquier afirmación de que el usuario aprobó detalles que la solicitud actual lista como pendientes.

- **Confirmado:** responsabilidades docente por vínculo a sede (CA-U31/U32), titular/refuerzo y máximo un titular por curso/sede; banco lógicamente aislado por sede en PostgreSQL central, sin propagación automática y con catálogo compartido; AG supervisa globalmente sin seguimiento cotidiano; AS se limita a su sede, supervisa entregas y organiza/programa/publica simulacros; Central no recibe privilegios adicionales.
- **RF42 aprobado:** solo titulares entregan preguntas para simulacros; refuerzo conserva Separatas/materiales y no entrega preguntas. Formatos iniciales Word y PDF, con imágenes, fórmulas y tablas. El docente proporciona las claves correctas y valida extracción; la IA no decide respuestas. No enviar documentos confidenciales a Gemini sin autorización; pruebas con simulación.
- **RF43 aprobado:** el administrador de sede configura cantidades por curso; solo se publica cuando todas las preguntas requeridas estén completas y validadas. El ingreso tardío dispone únicamente del tiempo hasta el fin programado. Se conservan las modalidades y reglas de rendición vigentes.
- **RF44 aprobado:** AG en su ámbito global y AS en su sede pueden descargar el cuadernillo consolidado, incluso antes de publicar. No contiene claves, respuestas correctas marcadas ni soluciones. Preguntas reutilizables en futuros simulacros de la misma sede.
- **RF45 aprobado:** alcance por sede/simulacro, historia y escala 0–1000 preservadas, no comparar IDs distintos como el mismo examen y no asignar sedes arbitrariamente a datos históricos.

RF40–RF45 y CA-U31/U32, CA-BP10–BP12, CA-RE09, CA-PR09, CA-RR07 y CA-AE08 quedan aprobados con las reglas explícitas anteriores. Solo quedan pendientes las reglas operativas específicas para reemplazos y preguntas sobrantes en Banco; no bloquean Usuarios. Esta confirmación autoriza continuar Usuarios, pero no implementar Banco ni Simulacros en este bloque.

### Adenda de contenido visual aprobado por versión · Banco 28

La actualización aprobada para Banco 28 concreta el soporte por pregunta y alternativa: fórmulas como texto matemático, tablas en filas/celdas, diagramas textuales o imágenes raster PNG/JPEG con descripción accesible. Se conserva en el JSON de la versión de pregunta, protegido por inmutabilidad/versionado existente y validación docente; no se crea un registro manual de preguntas separado. Los archivos originales no se adjuntan al cuadernillo. El docente corrige imágenes u otros elementos que el extractor local no relacione correctamente antes de validar. Solo el contenido del simulacro seleccionado, de su sede y en estado VALIDADA, se congela; la proyección virtual y el PDF omiten claves/respuestas/soluciones. Los datos de imagen se limitan por pregunta y se eliminan metadatos de imagen antes de persistir.

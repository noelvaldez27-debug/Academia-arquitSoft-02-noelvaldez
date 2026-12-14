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
| RF39 | Cada simulacro deberá tener un nombre descriptivo obligatorio al crearse por el administrador de sede dentro de su sede autenticada. El nombre se mostrará en los listados y selectores pertinentes para estudiantes, docentes y administradores; el identificador actual permanece como clave interna. El administrador general consulta y supervisa todas las sedes sin modificar borradores. Una migración asignará un nombre de transición identificable a simulacros existentes sin cambiar sus IDs, duración, preguntas, intentos, calificaciones ni snapshots. |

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
| RF43 | Configurar para cada simulacro una sede, nombre, cursos y cantidades, responsables, plazo de entrega e inicio/fin programados. Publicar solo con todas las preguntas solicitadas completas y validadas. El servidor determina ventana y elegibilidad; el ingreso tardío solo recibe el tiempo hasta el fin programado. Se conservan intento único, versión congelada, persistencia/sincronización idempotente, cierre automático y privacidad de claves. | HU35; CA-RE09 |
| RF44 | Generar un único cuadernillo imprimible por simulacro y sede, agrupado por curso y con numeración, cinco alternativas y sus elementos visuales versionados; nunca incluir claves, respuestas, documentos originales, soluciones ni explicaciones. El examen virtual consume el mismo contenido autorizado del snapshot congelado y tampoco recibe claves. AG puede consultar cualquier sede y AS solo la propia. | HU36; CA-BP12, CA-RE02 |
| RF45 | Filtrar resultados, ranking, reportes y analítica por sede y simulacro autorizado, conservar historial y escala 0–1000, y no comparar puntajes de exámenes diferentes como si fueran el mismo. Los docentes se limitan a su curso, sedes y permisos vigentes. | HU37; CA-PR09, CA-RR07, CA-AE08 |

No se asignará sede inventada a preguntas, entregas o simulacros históricos. Antes de una migración, se deberá clasificar procedencia con evidencia, conservar IDs, claves, snapshots e historial y dejar fuera de consultas por sede cualquier registro cuya propiedad no pueda determinarse hasta su resolución autorizada. La propuesta de tipo de vínculo docente-sede es un campo de asignación con restricción de un titular activo por (sede, curso); la migración de vínculos históricos necesita clasificación explícita y no puede inferir titulares.

La nota anterior refleja el análisis previo a las aprobaciones explícitas siguientes y se conserva como historial. La frase que dejaba detalles de RF42–RF44 pendientes quedó sustituida por las decisiones registradas abajo.

### Registro histórico de resoluciones atribuidas a RF40–RF45 · sustituido abajo

RF42: únicamente titulares de teoría entregan preguntas; docentes de reforzamiento publican separatas/materiales por el flujo vigente y no entregan preguntas de simulacro. Inicialmente se aceptan DOCX y PDF con imágenes, fórmulas, tablas y gráficos. La clave correcta es obligatoria, la proporciona el docente y este valida la extracción; la IA nunca elige la respuesta. No se transferirá el documento confidencial a Gemini sin autorización específica.

RF43: AS configura las cantidades por curso; solo puede publicarse cuando todas las preguntas requeridas están completas y validadas. El tiempo de rendición termina en la hora final de servidor incluso si el postulante ingresa tarde. Se mantienen las modalidades virtual e impresa, el intento único, respuestas offline/idempotentes, versión congelada y cierre automático.

RF44: se permite descargar el cuadernillo consolidado antes de la publicación, con una sola versión y sin claves, respuestas correctas marcadas, soluciones ni explicaciones. Una pregunta puede reutilizarse únicamente en simulacros futuros de la misma sede.

### Resolución aprobada de reemplazos y preguntas sobrantes · 2026-12-01

Antes de publicar, el administrador puede reemplazar preguntas seleccionadas únicamente con preguntas validadas del mismo curso y sede. Modificar el contenido de una pregunta crea una versión nueva, que requiere validación docente; se conservan versiones anteriores, trazabilidad y preguntas históricas. La publicación congela la versión del simulacro. El docente puede entregar más preguntas que las requeridas; todas pasan por validación docente y el administrador selecciona explícitamente el número configurado. Las preguntas válidas sobrantes quedan disponibles solo en el banco de la sede de origen para futuros simulacros; no se agregan automáticamente ni se comparten entre sedes. No se permiten duplicados dentro del mismo simulacro ni superar la cantidad configurada.

La migración conservará sin inferencia la sede de filas históricas ambiguas. Las reglas RF40–45 están aprobadas; su implementación y validación se registran en tareas técnicas por módulo.

### Reglas confirmadas y pendientes de implementación

Esta corrección conserva las anotaciones previas como historial y marca como vigente la aprobación explícita posterior de RF40–45.

- **Confirmado:** responsabilidades docente por vínculo a sede (CA-U31/U32), titular/refuerzo y máximo un titular por curso/sede; banco lógicamente aislado por sede en PostgreSQL central, sin propagación automática y con catálogo compartido; AG supervisa globalmente sin seguimiento cotidiano; AS se limita a su sede, supervisa entregas y organiza/programa/publica simulacros; Central no recibe privilegios adicionales.
- **RF42 aprobado:** solo titulares entregan preguntas para simulacros; refuerzo conserva Separatas/materiales y no entrega preguntas. Formatos iniciales Word y PDF, con imágenes, fórmulas y tablas. El docente proporciona las claves correctas y valida extracción; la IA no decide respuestas. No enviar documentos confidenciales a Gemini sin autorización; pruebas con simulación.
- **RF43 aprobado:** el administrador de sede configura cantidades por curso; solo se publica cuando todas las preguntas requeridas estén completas y validadas. El ingreso tardío dispone únicamente del tiempo hasta el fin programado. Se conservan las modalidades y reglas de rendición vigentes.
- **RF44 aprobado:** AG en su ámbito global y AS en su sede pueden descargar el cuadernillo consolidado, incluso antes de publicar. No contiene claves, respuestas correctas marcadas ni soluciones. Preguntas reutilizables en futuros simulacros de la misma sede.
- **RF45 aprobado:** alcance por sede/simulacro, historia y escala 0–1000 preservadas, no comparar IDs distintos como el mismo examen y no asignar sedes arbitrariamente a datos históricos.

RF40–RF45 y CA-U31/U32, CA-BP10–BP12, CA-RE09, CA-PR09, CA-RR07 y CA-AE08 quedan aprobados. Las reglas de reemplazo y excedentes de Banco fueron aprobadas el 2026-12-01 y están especificadas en Banco 19; ya no son decisiones pendientes. Las tareas que quedan corresponden a implementación y validación, no a nuevas aprobaciones de negocio.

### Adenda de contenido visual aprobado por versión · Banco 28

La actualización aprobada para Banco 28 concreta el soporte por pregunta y alternativa: fórmulas como texto matemático, tablas en filas/celdas, diagramas textuales o imágenes raster PNG/JPEG con descripción accesible. Se conserva en el JSON de la versión de pregunta, protegido por inmutabilidad/versionado existente y validación docente; no se crea un registro manual de preguntas separado. Los archivos originales no se adjuntan al cuadernillo. El docente corrige imágenes u otros elementos que el extractor local no relacione correctamente antes de validar. Solo el contenido del simulacro seleccionado, de su sede y en estado VALIDADA, se congela; la proyección virtual y el PDF omiten claves/respuestas/soluciones. Los datos de imagen se limitan por pregunta y se eliminan metadatos de imagen antes de persistir.

## Revisión aprobada del flujo académico semanal · RF46–RF54 · 2026-12-06

Los requisitos siguientes sustituyen reglas incompatibles RF42–RF44 y las historias anteriores de entrega por simulacro. El registro anterior se conserva sin borrar historial. Los seis módulos, Clean Architecture, PostgreSQL compartido, Redis, RabbitMQ, Gemini mediante `ServicioIA`, Node/TypeScript/Express, React/Tailwind, Docker y las herramientas de prueba existentes se mantienen. No se añade servicio ni módulo.

| ID | Requisito funcional vigente | Trazabilidad |
| --- | --- | --- |
| RF46 | AS planifica sede/ciclo/semana/curso/uno o varios temas con el catálogo único de 17 cursos; puede preparar todo el ciclo. AG supervisa todas las sedes en modo consulta; docentes titulares/refuerzo consultan solo su curso y vínculo vigente. | HU38; CA-BP15 |
| RF47 | Titulares y reforzamiento pueden subir uno o varios PDF, DOCX o imágenes JPG/JPEG/PNG como material semanal/complementario. Cada registro se liga al vínculo docente-sede, ciclo, semana, curso, tema/versión y fecha/hora real. No se exige repetir por salón o cada día. | HU39; CA-BP16 |
| RF48 | AS consulta y filtra por ciclo, semana, fecha, curso, docente, tipo de asignación y estado. Separa titulares y reforzamiento; diferencia ausencia, recepción, procesamiento y error usando datos reales; no infiere asistencia, horarios o clases desarrolladas. | HU40; CA-BP17 |
| RF49 | RabbitMQ y el worker documental reutilizados procesan página a página, conservan original, hash, origen/página, visuales y trazabilidad. La extracción propone enunciado/opciones/respuesta marcada si es legible; no inventa contenido ni clave. La clave incierta queda pendiente; materiales teóricos se conservan pero no cuentan como preguntas. | HU39/HU41; CA-BP18 |
| RF50 | AS solicita un borrador semanal de exactamente 100 preguntas para su sede, con cantidades por cada uno de los 17 cursos y actualidad configurables; actualidad forma parte del total. El agente selecciona preguntas existentes de la misma sede y semana, de titulares y refuerzo, por curso/tema, excluye duplicados y no genera nuevas preguntas académicas ni publica. Con déficit informa por curso y entregas pendientes; autorizar continuar nunca permite aprobar/publicar antes de reunir 100 preguntas válidas. AG solo consulta el estado global y no genera el borrador. | HU41; CA-BP18 |
| RF51 | Cada pregunta de Actualidad requiere URL de fuente, fecha de publicación, fecha de consulta registrada por el servidor, clave y sustento aportados y revisados por el administrador de sede. El administrador general supervisa globalmente en modo de lectura. No se acepta conocimiento interno de modelos como fuente y el sistema no consulta proveedores externos. | HU41; CA-BP19 |
| RF52 | AS revisa el borrador completo, claves, sustento, origen y elementos visuales; puede corregir, eliminar, reemplazar o aprobar individualmente. Toda edición crea versión trazable e invalida aprobación anterior. Solo AS aprueba, programa y publica; AG supervisa en modo consulta y no genera, modifica, aprueba, programa ni publica. Tras publicar se congela la versión. La carga administrativa directa de archivos continúa deshabilitada hasta validar su flujo experimental. | HU42; CA-BP20 |
| RF53 | Vista administrativa puede mostrar claves/sustento; cuadernillo y API virtual usan la misma versión aprobada, pero omiten claves, marcas de respuesta y soluciones. El solucionario es representación separada. No enviar originales confidenciales a Gemini u otro proveedor sin autorización específica. | HU42; CA-BP20/CA-RE10 |
| RF54 | Estudiantes consultan únicamente materiales de estudio publicados por su sede, distintos de borradores/selección futura privada. Los materiales publicados pueden mostrar respuestas. El solucionario del simulacro se habilita tras el cierre global de la sede y solo para estudiantes que rindieron; personal administrativo accede según rol y sede. El periodo debe haber concluido y todos los intentos iniciados deben estar finalizados y calificados. Los estudiantes elegibles que no iniciaron se registran como ausentes, sin crear intentos ni calificaciones, y no bloquean el cierre. | HU43; CA-BP21/CA-RE11/CA-PR10 |
| RF55 | AG y AS pueden preparar cargas XLSX de docentes mediante una hoja con DNI, NOMBRE, CURSO, TIPO y, para AG, SEDE. Se admiten los 17 cursos y TITULAR/REFUERZO. La vista previa paginada clasifica altas, vínculos, sin cambios, conflictos y errores; la confirmación revalida y crea un trabajo asíncrono idempotente. AS solo usa su sede autenticada; AG tiene alcance global. Se reutilizan validaciones y registro individual docente, sin crear cuentas duplicadas ni modificar credenciales de existentes. | HU44; CA-U35 |
| RF57 | Docentes titulares y de refuerzo publican automáticamente materiales semanales PDF, DOCX, JPG/JPEG o PNG (máx. 20 MiB), ligados a su vínculo vigente, sede, curso, ciclo, semana y versión del tema. Reemplazar crea versión e historial; retirar/ocultar es lógico. AG supervisa globalmente, AS solo su sede y estudiantes consultan publicados de su sede y ciclo matriculado. Publicar no invoca extracción ni IA. | HU39/HU40/HU43; CA-BP16/17/21 |
| RF58 | Cada nueva versión publicada/reemplazada de material semanal genera una extracción local, asíncrona e idempotente mediante RabbitMQ/worker. Estado de extracción independiente de publicación; candidatos privados por sede/fuente con página, estructura, recursos visuales y clave explícita solo si se identifica; incompletas/ambiguas/sin clave registran observaciones. No inventar, autovalidar ni usar Gemini. AG supervisa globalmente; AS solo su sede; estudiantes no acceden a candidatos, claves ni errores internos. Ocultar/retirar/reemplazar impide almacenar o reutilizar candidatos de versiones no vigentes, preservando historia y original. | HU39/HU40/HU43; CA-BP22 |
| RF59 | AS puede importar un PDF de examen integral existente en un borrador editable de su sede, separado del flujo de materiales semanales y sin atribución docente. El original se conserva mediante `AlmacenArchivos`, con hash, actor real, versiones y estado; se procesa local y asíncronamente mediante el outbox, RabbitMQ, worker y extractores existentes. PDF escaneado puede usar OCR Tesseract local con límites existentes. El AS revisa/corrige enunciados, alternativas, visuales, categoría y clave; la clave solo se acepta si aparece explícitamente en una fuente o la ingresa/confirma el AS. Una sola confirmación agrupada explícita y auditable puede incorporar y seleccionar las preguntas para el borrador, únicamente si son 100 únicas, completas, con cinco alternativas y clave, y cumplen exactamente RF50 (95 académicas, cinco de Actualidad, 18 categorías y posiciones). No genera ni rellena preguntas; incompletas/ambiguas/claves pendientes bloquean la confirmación y publicación. Se puede guardar/reanudar la revisión. AG solo consulta dentro del alcance global vigente; AS únicamente su sede. No invoca ni transmite contenido a Gemini u otro servicio externo. La publicación reutiliza y congela el snapshot vigente. | HU46; CA-BP28 |
| RF60 | Después del cierre global, postulantes participantes y personal autorizado por rol/sede pueden descargar un solucionario PDF A4 generado exclusivamente desde el snapshot congelado. Incluye fecha programada, nombre, las 100 preguntas RF50, alternativas, clave resaltada, sustento/visuales disponibles, páginas y resumen de claves; identifica demostraciones mediante el marcador congelado. No altera ni recalifica datos históricos. | HU47; CA-PR11 |
| RF61 | El postulante consulta resultados y recomendaciones personales derivados de intentos calificados. El desglose por curso presenta conteos y porcentajes observados; temas aparecen solo cuando son verificables en el snapshot. Las recomendaciones distinguen IA de plantilla local y permiten consultar un resultado DEMO mediante ruta separada, sin mezclarlo en estadísticas o recomendaciones ordinarias. | HU48; CA-AE10 |
| RF62 | El AS puede editar o retirar lógicamente simulacros de borrador de su sede solo mientras no exista snapshot publicado, intento, resultado ni procesamiento activo. La edición admite nombre, duración y configuración académica bajo las validaciones existentes. El retiro requiere confirmación, registra actor/fecha y oculta el borrador sin borrar selecciones, auditoría ni referencias. AG mantiene consulta global; otros roles no operan esta función. Simulacros publicados, rendidos o con resultados quedan protegidos. | HU49; CA-BP29 |

### Aclaración aprobada del formato matricial · RF46 · 2026-12-07

### Revisión aprobada del responsable y alcance · RF46 · 2026-12-08
El temario se identifica solo por ciclo académico, semana y curso. El administrador general es responsable de crear, importar, editar y consultar historial. El administrador de sede consulta y configura su fecha límite local; el docente consulta su curso asignado. El Excel matricial representa una sola planificación común por ciclo, conserva vista previa, validaciones, confirmación idempotente e historial. El selector/filtro por sede no aplica al temario.
La plantilla e importación semanal usan una hoja `Planificación`, con encabezados `Curso` y `Semana 1…N`, y el catálogo oficial de 17 cursos alfabético y sin repetición. Cada tema ocupa una línea separada por salto de línea dentro de su celda. El número de semanas se calcula a partir del ciclo (04/01/2027–20/03/2027 produce 11). Sede y ciclo provienen del contexto autorizado, no del XLSX. La vista previa informa curso, semana y celda de origen; las celdas vacías no modifican datos y solo una confirmación explícita agrega temas nuevos. Los cambios a temas existentes requieren edición individual versionada.

### Aclaración aprobada de decisiones del flujo semanal · 2026-12-06
Esta adenda precisa los RF existentes: RF47/RF49 abarcan material validado publicado automáticamente como recurso de estudio y ocultable por AS; una entrega tardía queda marcada y excluida del borrador semanal salvo autorización explícita, sin inclusión automática. RF50–RF52 describen un examen integral semanal por sede, ciclo y semana, programado el sábado, exactamente 100 preguntas distribuidas entre los 17 cursos y Actualidad; cada pregunta tiene cinco alternativas y una clave correcta validada. AS prepara, revisa, aprueba, programa y publica; AG consulta/supervisa globalmente sin mutaciones en este flujo. La última frase de esta adenda sobre personas sin intento fue precisada por la decisión aprobada del 2026-12-11: se registran ausentes y no bloquean el cierre, mientras cada intento iniciado sí debe estar finalizado y calificado.

Reglas no alteradas: sede aislada en backend; curso único y asignaciones docente-sede existentes; preguntas con cinco alternativas y una respuesta correcta validada; examen virtual e impreso; intento único; calificación 0–1000 sin penalizar error/omisión; snapshots e historia preservados. La distribución por curso no se atribuye a UNSCH: se configura. Preguntas sobrantes validadas permanecen solo en su banco de sede.

Pendiente para etapas posteriores: publicación de materiales de estudio y regla para cierre global con intentos iniciados no finalizados y elegibles que nunca iniciaron. Para Actualidad, la decisión vigente es captura manual por AS con URL y sustento; no se integra proveedor externo ni se incurre en costo de consulta. Las reglas de calendario y versionado de temas quedan resueltas en la adenda SDD del 2026-12-06.

### Aclaración de calendario académico aprobada · 2026-12-06
Los ciclos nuevos inician lunes y terminan sábado y se componen de semanas completas lunes–sábado; domingo se excluye. El total de semanas deriva de las fechas del ciclo usando `America/Lima`. Backend y frontend validan. Ciclos históricos no se modifican ni normalizan automáticamente; un ciclo con semana parcial no admite planificación hasta resolución explícita posterior.

### Adenda aprobada · RF56 · exportaciones del padrón
AG y AS pueden exportar a XLSX el conjunto completo de estudiantes o docentes que coincide con los filtros activos, sin limitarlo a la página visible. AG abarca todas las sedes autorizadas; AS solo su sede autenticada. Cada sección presenta Registrar, Importar Excel y Exportar Excel; la plantilla sigue dentro del diálogo de importación. Estudiantes usa `N.º, DNI, NOMBRE, CARRERA, SEDE, CICLO ACADÉMICO, ESTADO`; Docentes usa `N.º, DNI, NOMBRE, CURSO, TIPO DE ASIGNACIÓN, SEDE, ESTADO`, con una fila por vínculo docente-sede. El DNI es texto. Nunca se exportan contraseñas, hashes, tokens ni credenciales.
### Aclaración de RF57 · ciclo de vida de materiales semanales · 2026-12-09

Los listados de materiales exponen únicamente la versión vigente publicada u oculta. Los docentes ven solo materiales propios; estudiantes solo materiales publicados de su sede y ciclo matriculado. El ocultamiento no libera el archivo y solo administración del alcance correspondiente puede volver a publicar, con auditoría y sin alterar fecha de entrega ni condición de puntualidad. El reemplazo conserva metadatos de auditoría de la versión anterior, pero libera su archivo únicamente tras confirmar el nuevo material y comprobar que no hay referencias vigentes. La retirada aplica limpieza recuperable e idempotente; los registros/archivos anteriores a esta decisión no se limpian automáticamente.
# Adenda aprobada · Etapa 4 de materiales académicos (2026-12-09)

La extracción de preguntas y elementos visuales del material semanal se ejecutará asíncronamente después de publicar o reemplazar una versión docente. La publicación y consulta estudiantil no dependen del resultado de extracción. El original y los metadatos siguen bajo el alcance de sede, ciclo, semana y curso del material; las propuestas permanecen internas al Banco y no son preguntas seleccionables ni visibles a estudiantes.

Estados de extracción independientes del estado de publicación: `PENDIENTE`, `PROCESANDO`, `PROCESADO`, `CON_OBSERVACIONES` y `ERROR`. PDF digital usa extracción local; PDF escaneado e imágenes usan Tesseract local; DOCX usa el extractor local existente. Los recursos visuales y página se asocian a la pregunta solo cuando la extracción permite una asociación inequívoca; en caso contrario se conserva el original y se registra advertencia. Una clave explícita del documento puede anotarse como dato extraído, nunca inferirse ni sustituirse; preguntas incompletas, ambiguas o sin clave se clasifican para revisión posterior. No se invoca IA/Gemini ni se publican automáticamente preguntas.

El procesamiento se encola de forma recuperable e idempotente mediante la bandeja de salida PostgreSQL/RabbitMQ y el worker Banco existente. Los reintentos son acotados; una entrega o versión obsoleta no vuelve a habilitar candidatos tras reemplazo, retiro u ocultamiento. AG supervisa globalmente y AS dentro de su sede, con reintento limitado al mismo alcance. Docentes conservan el flujo vigente y estudiantes solo acceden a material publicado, nunca a estado interno, candidatos, claves ni fallos internos. Reglas adicionales: no mezclar sedes, semanas, ciclos, cursos ni fuentes; respetar el indicador tardío existente.


## Requisito aprobado para etapa 4 · materiales semanales (2026-12-09)
El Banco de Preguntas debe extraer local y asíncronamente, por versión publicada del material semanal, preguntas estructuradas y recursos visuales cuando puedan asociarse inequívocamente. La publicación estudiantil no espera extracción. Las propuestas, claves detectadas y fallos internos son privados de AG (global) y AS (su sede), nunca visibles para estudiantes. La extracción no decide ni inventa claves; candidatos incompletos/ambiguos/sin clave se informan como tales. Reemplazo/retiro/ocultamiento bloquea uso de la versión anterior y conserva trazabilidad. No se transmite contenido a Gemini. Esta adenda no habilita selección/publicación de simulacros ni altera RF existentes de evaluación.

### Adenda confirmada a RF50 / HU41 y RN-ACA05 · 2026-12-10
El usuario confirma que la distribución y el orden se verificaron a partir de 13 fotografías del examen de admisión UNSCH del 22-11-2026. La evidencia fotográfica aún no está incorporada al repositorio; la tabla siguiente es la especificación proporcionada por el usuario y se conserva como requisito confirmado, sin atribuir revisión independiente de las imágenes.

| Orden | Curso/categoría | Numeración | Cantidad |
|---:|---|---:|---:|
| 1 | Razonamiento Verbal | 1–6 | 6 |
| 2 | Lenguaje | 7–12 | 6 |
| 3 | Literatura | 13–18 | 6 |
| 4 | Razonamiento Matemático | 19–24 | 6 |
| 5 | Aritmética | 25–30 | 6 |
| 6 | Álgebra | 31–34 | 4 |
| 7 | Geometría | 35–38 | 4 |
| 8 | Trigonometría | 39–42 | 4 |
| 9 | Física | 43–48 | 6 |
| 10 | Química | 49–54 | 6 |
| 11 | Biología | 55–60 | 6 |
| 12 | Anatomía | 61–66 | 6 |
| 13 | Historia Universal | 67–72 | 6 |
| 14 | Historia del Perú | 73–78 | 6 |
| 15 | Geografía | 79–84 | 6 |
| 16 | Economía | 85–90 | 6 |
| 17 | Cívica | 91–95 | 5 |
| 18 | Actualidad (categoría, no curso oficial) | 96–100 | 5 |
| **Total** | **17 cursos + Actualidad** | **1–100** | **100** |

Actualidad se contabiliza dentro de las 100 y no se agrega a los 17 cursos del catálogo oficial. El orden de las categorías y la numeración del snapshot publicado deben coincidir con esta tabla, no con orden alfabético ni con IDs. Cada categoría tiene la cantidad exacta indicada; publicar con otra distribución, numeración, suma o preguntas incompletas queda prohibido.

### Adenda de selección inteligente del simulacro integral · 2026-12-11
Se documenta una modalidad de selección inteligente opcional que reutiliza `ServicioIA` y Gemini para devolver únicamente identificadores de preguntas existentes; el modelo no redacta preguntas, modifica contenido, asigna claves, valida ni publica. Banco vuelve a validar cada ID contra sede/ciclo/semana/tema planificado, cuota y orden RF50, versión validada/habilitada, unicidad, procedencia y estado editable. Se conservan las selecciones manuales y el selector determinista, claramente identificado como tal. No se cubren déficits con contenido inventado.

Actualidad solo puede seleccionarse entre preguntas previamente validadas, con fuente y fechas registradas; la IA no acredita su vigencia ni consulta noticias. RC17/RF53 siguen vigentes: las preguntas de evaluación son confidenciales. No se transmitirá texto ni atributos que permitan identificar contenido a Gemini hasta contar con autorización específica que defina campos mínimos, finalidad y retención. No se envían claves correctas, datos personales ni credenciales; CI utiliza el adaptador simulado.

La extracción semanal no convierte candidatas automáticamente en preguntas del banco. Banco 50/RF58 establece que AS revisa, confirma expresamente la clave y promueve candidatas solo dentro de su sede autenticada; AG consulta/supervisa globalmente sin promover; docentes conservan sus permisos actuales de materiales sin acceder a esta operación; estudiantes no acceden a candidatas ni claves. La promoción requiere contenido completo y no ambiguo, cinco alternativas, material vigente y tema planificado vigente; crea pregunta y versión validada dentro de una transacción idempotente, y conserva procedencia por material/candidata/página, sede, ciclo, semana, curso y tema. Candidatas sin clave detectada pueden promoverse únicamente si AS aporta la clave confirmada; ambiguas, incompletas, de fuente retirada/oculta/reemplazada o fuera de planificación se rechazan. No se envía contenido a proveedores externos.

# Restricciones

| ID | Restricción | Descripción |
| --- | --- | --- |
| RC01 | Aplicación web | El sistema debe desarrollarse como una aplicación accesible mediante un navegador web actualizado, desde computadora o celular. |
| RC02 | Control de versiones | El código fuente y los documentos deben gestionarse con Git y mantenerse en un repositorio compartido en GitHub. |
| RC03 | API REST | La comunicación entre el frontend y los servicios del sistema debe realizarse mediante una API REST. |
| RC04 | Contenedores y orquestación | El sistema debe desplegarse en contenedores Docker, con Kubernetes como orquestador objetivo para permitir el escalado automático en producción. En el despliegue académico del Sprint 3 se utiliza una instancia EC2 con docker-compose, por costo. |
| RC05 | Caché en memoria | Las fichas activas y las respuestas temporales durante el examen deben almacenarse en Redis, para no saturar la base de datos. |
| RC06 | Procesamiento asíncrono | El cálculo de puntajes y del ranking debe realizarse en segundo plano mediante colas de mensajes (RabbitMQ). |
| RC07 | Base de datos relacional | La información definitiva debe almacenarse en PostgreSQL. |
| RC08 | Enfoque offline-first | El cliente debe guardar las respuestas localmente y sincronizarlas con el servidor, tolerando conexión a internet intermitente. |
| RC09 | Autenticación propia | El acceso debe realizarse con credenciales generadas por el sistema, sin autoregistro de ningún usuario. Las cuentas de postulantes y docentes usan usuario dni@sofia.edu y contraseña inicial igual al DNI. Las cuentas de administrador, general y de sede, son una excepción: quien las crea define el correo y la contraseña inicial. Los estudiantes los registra un administrador (el de sede, solo en su sede), los docentes los registra el administrador general y las cuentas de administrador de sede las crea el administrador general. |
| RC10 | Examen único por simulacro | Todos los postulantes de un mismo simulacro deben recibir la misma versión y el mismo orden del examen. |
| RC11 | Sin integración con la transmisión de clases | El sistema no se integra con la transmisión de clases virtuales de la academia (fuera de alcance). |
| RC12 | Validación docente de preguntas generadas | Las preguntas propuestas por la inteligencia artificial a partir de las separatas no deben incorporarse al banco de preguntas sin la revisión y aprobación previa del docente. |
| RC13 | Despliegue en AWS | El sistema debe desplegarse en Amazon Web Services, aprovechando los créditos de la cuenta, con las separatas almacenadas en S3 en el despliegue. |
| RC14 | Servicio de IA de capa gratuita | El servicio de inteligencia artificial se consume mediante una capa gratuita con límites de uso, detrás de una interfaz que permita cambiar de proveedor sin modificar los módulos. |
| RC15 | Alcance por sede | Cada estudiante pertenece a una sede. Un administrador de sede solo puede ver, registrar, cargar y desactivar estudiantes de su sede. Solo el administrador general trabaja con todas las sedes, y es único. |
| RC16 | Usuarios sin borrado | Los usuarios no se borran del sistema: se desactivan, para conservar el historial de exámenes y resultados de cada postulante. |
## Revisión de RC09 para postulantes

Las nuevas emisiones de credenciales de postulante usan una contraseña provisional aleatoria y con vigencia. Exigen cambio inicial y mantienen el correo derivado del DNI. La regla original se conserva arriba para trazabilidad; se mantiene la política de docentes y administradores.

### Revisión posterior de credenciales de estudiantes

Para las nuevas cuentas de postulantes, la contraseña inicial aleatoria es válida sin cambio forzado y el cambio desde Mi cuenta es voluntario. La alternativa basada en DNI solo se permite con configuración explícita para `test`/`development`, deshabilitada por defecto y rechazada en otros entornos. Los cambios obligatorios de credenciales provisionales ya emitidas se preservan. El restablecimiento administrativo emite una contraseña criptográficamente aleatoria de 24 horas, exige cambio e invalida sesiones previas. El docente y los administradores no cambian su flujo.

### Aclaración de alcance por sede y persistencia

Las sedes Hana, Urin y Central utilizan la instancia centralizada compartida de PostgreSQL del sistema. El aislamiento es lógico y obligatorio en API/consultas mediante la identidad autenticada: el Administrador general tiene alcance global y cada Administrador de sede tiene exclusivamente su sede. El nombre «Central» no concede privilegios adicionales. Esta aclaración conserva RC07 y RC15; no crea una base por sede.

## Reglas de negocio aprobadas para gestión y matrícula (HU25–HU29)

- Para administradores generales, administradores de sede y docentes, ACTIVO/INACTIVO refleja `usuarios.activo`; no depende de ciclos. Para estudiantes se conserva el estado derivado de cuenta, membresía e historial. Hana, Urin y Central conceden los mismos privilegios de administrador de sede.
- Solo AG crea/cierra ciclos. AS consulta ciclos y agregados dentro de su sede y registra estudiantes solo en ciclos abiertos mediante las operaciones autorizadas. El cierre conserva verificaciones de simulacros/intentos e historial.
- En detalles de ciclo: total matriculado = membresías únicas del ciclo, incluidas las desvinculadas; activo = cuentas actualmente activas entre esas membresías; archivado = evento de archivo atribuible al vínculo; carreras = carreras distintas presentes y su distribución por membresías únicas. AS se limita por la sede del actor autenticado.
- La membresía válida a ciclo abierto implica MATRICULADO en nuevas altas, recuperaciones y vínculos. Valores explícitos históricos como LIBRE no se sobrescriben. Se distinguen estado de cuenta, condición y ciclo; intentos/reportes conservan instantáneas.
- Las altas individuales y masivas no reciben condición académica manual: se deriva de la membresía al ciclo. Para datos legados, MATRICULADO se muestra solo cuando una membresía válida lo demuestra; una condición histórica explícita se conserva. Rendición congela dimensiones demostrables y nunca reescribe snapshots existentes.
- El catálogo de cursos es común. Los 17 cursos aprobados se normalizan para evitar duplicados por mayúsculas, tildes, espacios y alias conocidos. No se borran cursos, preguntas, temas, separatas ni snapshots.
- Un docente mantiene cuenta/DNI únicos, un curso principal y vínculos a varias sedes. AS no modifica curso, credenciales, estado global ni vínculos ajenos. Sin sede vinculada, no tiene permisos académicos de sede.
- Las migraciones verifican cardinalidades y referencias antes de normalizar relaciones. Ante múltiples cursos por docente o mapeos de catálogo ambiguos, se detienen antes de mutar datos y requieren resolución con evidencia; no eligen/eliminan datos arbitrariamente.

## Reglas de negocio aprobadas para gestión y matrícula (HU25–HU29)

- Para administradores generales, administradores de sede y docentes, ACTIVO/INACTIVO refleja `usuarios.activo`; no depende de ciclos. Para estudiantes se conserva el estado académico derivado de membresía e historial. Una sede Central tiene los mismos permisos locales que Hana o Urin.
- Solo el administrador general crea/cierra ciclos. Administradores de sede consultan ciclos y agregados dentro de su sede, y solo inscriben estudiantes en ciclos abiertos mediante las operaciones ya autorizadas. El cierre conserva las verificaciones de simulacros e intentos y el historial.
- En detalles de ciclo: total matriculado = membresías únicas del ciclo, incluidas las desvinculadas; activo = cuentas actualmente activas entre esas membresías; archivado del ciclo = cierres/archivados registrados para esa membresía, sin asumir el estado actual como estado histórico; carreras = carreras distintas presentes, con distribución por membresías únicas. Los datos se filtran por `sede_id` del actor autenticado.
- La membresía válida en un ciclo abierto implica MATRICULADO para nuevas altas, recuperaciones y vínculos. `LIBRE` u otros valores históricos explícitos no se sobrescriben; ciclo, estado de cuenta y condición se presentan por separado. Intentos y reportes conservan sus instantáneas históricas.
- El catálogo de cursos oficial es compartido. Los 17 nombres aprobados se comparan normalizando mayúsculas, tildes, espacios y abreviaturas conocidas. No se eliminan cursos, preguntas, temas, separatas ni snapshots.
- Un docente mantiene cuenta y DNI únicos, un curso principal y vínculos a múltiples sedes. Al crear la cuenta, AS puede seleccionar el curso inicial del catálogo oficial y el servidor asigna su sede autenticada; después, solo AG puede cambiar el curso principal o el estado global. AS no cambia credenciales ni vínculos ajenos. Al quedar sin sedes, el docente no obtiene permisos académicos hasta vincularse de nuevo y se conserva el historial.
- Toda migración de relaciones docente-curso/sede verifica previamente cardinalidades y conserva claves y referencias. Ante asignaciones múltiples de cursos incompatibles o duplicados de catálogo cuyo mapeo no sea inequívoco, falla antes de modificar datos y requiere resolver el conflicto con evidencia; nunca elige/elimina datos arbitrariamente.

## Aclaraciones de interfaz derivadas de pruebas manuales · HU30–HU32

- La condición académica se deriva exclusivamente de la membresía válida al ciclo; la gestión de Usuarios no ofrece mutaciones manuales para ese dato. Las instantáneas históricas permanecen intactas.
- El alta docente de AG requiere al menos una sede seleccionada; la sede de AS siempre deriva del actor autenticado. Reutilizar DNI valida curso antes de vincular y preserva cuenta, credenciales e historial; altas y vínculos iniciales deben ser atómicos.
- En el ciclo, navegación y conteos conservan alcance: AG puede aplicar filtros de ciclo/sede en la pantalla existente del padrón; AS solo consulta su propia sede. No se crean pantallas paralelas.
- Docentes solo consultan y operan separatas, desempeño y analítica para su curso único y sedes vigentes. Las opciones visibles no sustituyen la validación de permisos en servidor.

## Adenda aprobada sobre nombres de simulacro · HU33/RF39

- El Administrador de sede crea cada simulacro de su sede e ingresa un nombre descriptivo obligatorio. La sede se deriva y valida con la sesión autenticada. El Administrador general consulta y supervisa globalmente, sin crear ni modificar borradores. El nombre no sustituye el ID interno ni altera preguntas, duración, habilitación, rendición, calificación o ranking.
- La migración de compatibilidad asignará a cada simulacro previo un nombre de transición identificable a partir de su ID. Debe conservar IDs, referencias, intentos, resultados y snapshots históricos; no se aplicará sobre la base operativa sin autorización.
- Los listados y selectores existentes mostrarán el nombre y mantendrán el ID disponible donde ayude a distinguir registros. Los permisos de consulta y los filtros de curso/sede vigentes permanecen.

## Revisión de alcance académico por sede · planificación

- **RC15 se conserva y amplía:** el aislamiento lógico también cubre bancos de preguntas, entregas, simulacros, archivos, resultados y descargas. La autoridad es la identidad autenticada y la sede del recurso; Central no obtiene privilegios especiales. PostgreSQL sigue siendo una instancia central compartida.
- **RC17 · Confidencialidad de preguntas:** documentos y claves destinados a evaluaciones son contenido confidencial. No se enviarán a Gemini ni a otro proveedor externo sin una autorización específica compatible con ADR-009–011; la autorización vigente para separatas/materiales de estudio no se extiende automáticamente. No registrar contenido, claves o datos personales en logs. Las pruebas usan solo datos ficticios y el adaptador simulado.
- Se mantienen RC06 (RabbitMQ), RC07 (PostgreSQL), RC08 (offline-first), RC10 (versión de examen única por simulacro), ADR-001/002 y las validaciones de curso, sede e historial. No se propone infraestructura nueva.

### Aclaración aprobada RN-ACA09 · cierre global y ausencias · 2026-12-11
El cierre global solo puede completarse después del fin del periodo programado y cuando todos los intentos iniciados estén finalizados y calificados. Cada estudiante habilitado sin intento se registra como AUSENTE en el padrón del simulacro, sin crear intento ni calificación ficticia; su ausencia no bloquea el cierre. El solucionario utiliza únicamente el snapshot publicado e inmutable. Lo consultan los estudiantes que rindieron y el personal autorizado conforme a rol y sede, nunca antes del cierre global.

## Reglas de negocio aprobadas para el flujo semanal · 2026-12-06

Esta revisión sustituye las reglas previas incompatibles sobre qué docente aporta preguntas a un simulacro. El historial anterior permanece, pero deja de ser la regla vigente.

- **RN-ACA01:** gestión por sede/ciclo/semana/curso/tema. Sin administración de salones, rotaciones, horarios docentes ni asistencia; un tema común a varios salones no crea múltiples planificaciones o entregas.
- **RN-ACA02:** AS define planificación del ciclo; docentes solo la consultan. Excel requiere previsualización, reporte de errores/duplicados y confirmación; importar no sobrescribe silenciosamente.
- **RN-ACA03:** docentes titulares y de reforzamiento aportan materiales semanales/complementarios; fecha/hora la registra el sistema. No se presenta una entrega por simulacro, salón o cada día.
- **RN-ACA04:** originales y versiones se conservan, hash permite detectar duplicados y extracción es una propuesta. No inventar preguntas, opciones, claves ni visuales; clave incierta requiere revisión. Teoría sin preguntas queda como recurso, no como pregunta válida.
- **RN-ACA05:** el simulacro tiene exactamente 100 preguntas; actualidad está incluida. Las académicas se seleccionan de preguntas existentes de la misma sede/semana. Un borrador deficitario exige autorización AS para seguir, pero nunca puede aprobarse/publicarse incompleto.
- **RN-ACA06:** cada pregunta de actualidad precisa fuente, URL, fechas y sustento. Gemini no acredita por sí solo información vigente; no se contrata/activa proveedor adicional sin resolución posterior.
- **RN-ACA07:** AS realiza aprobación final; AG supervisa sin reemplazarla. Cambios generan versión y anulan aprobación previa; selección sin duplicados respeta cantidades, y publicada queda congelada.
- **RN-ACA08:** examen virtual y cuadernillo derivan de una versión única y no exponen claves; el solucionario es separado. Material de estudio publicado sí puede contener respuestas.
- **RN-ACA09:** un intento individual finalizado no libera el solucionario. Se habilita tras el cierre global y la finalización de todos los intentos iniciados; queda por precisar si personas elegibles que nunca iniciaron impiden el cierre.
- **RN-ACA10:** aislamiento por sede y preservación histórica se mantienen; ninguna ubicación o clasificación histórica se inventa. El flujo administrativo de PDF y OCR permanece deshabilitado hasta validación.

La regla explícita para semanas parciales queda confirmada: ciclos nuevos solo contienen semanas completas lunes–sábado, con domingo excluido y fechas calculadas en `America/Lima`. Los ciclos históricos se conservan sin modificación; las semanas parciales legadas no se ajustan automáticamente.

### RN-ACA11 · fecha límite y trazabilidad de planificación · 2026-12-06
AS configura por semana un instante de entrega que cae de lunes a sábado dentro de esa semana y precede al inicio del examen si existe programación. Cambios de tema crean versión histórica y mantienen asociaciones anteriores; materiales asociados a versiones viejas requieren revisión antes de atribuirse a una versión nueva. La importación Excel presenta preview con vencimiento, no sobrescribe silenciosamente y revalida permisos, sede, ciclo y versión en transacción al confirmar.

### Aclaración de alcance por rol · planificación semanal · 2026-12-06
En esta etapa el administrador de sede es el único actor que escribe planificación y solo para su sede autenticada. El administrador general puede consultar globalmente o filtrar por sede, en modo de solo lectura; los docentes consultan su curso y vínculos activos. Esta limitación aplica al flujo académico semanal y al futuro simulacro semanal, sin quitar las facultades generales de administración del sistema. Para el simulacro integral aprobado, cada sede tendrá un examen semanal de exactamente 100 preguntas que incluirá los 17 cursos y actualidad configurable; AS prepara, revisa, aprueba, programa y publica, mientras AG supervisa sin mutaciones.

### Revisión aprobada del temario común · 2026-12-08
Esta revisión sustituye únicamente el alcance anterior de escritura/consulta para la planificación académica: temario común por ciclo/semana/curso; administración general mantiene las mutaciones y la importación; AS consulta y configura límites propios; docentes consultan su curso. Los límites permanecen por sede. Los materiales docentes, el banco semanal, simulacros, rendición y resultados conservan su aislamiento por sede. Ninguna diferencia histórica entre sedes se fusiona por elección arbitraria: la migración aborta sin aplicar cambios y requiere revisión académica.

### Adenda RN-ACA05 · distribución de admisión confirmada · 2026-12-10
La distribución 1–100 proporcionada por el usuario a partir de 13 fotografías del examen UNSCH del 22-11-2026 queda confirmada y se detalla en la adenda de RF50/HU41. Son 17 cursos oficiales más Actualidad como categoría separada; Actualidad no pertenece al catálogo oficial y cuenta cinco preguntas dentro del total de 100. No quedan pendientes las cantidades ni el orden. Las fotografías no están versionadas en el repositorio; el registro de esta regla refleja la evidencia comunicada por el usuario.

### Adenda de selección mediante IA · 2026-12-11
La modalidad inteligente solo devuelve IDs existentes y nunca genera ni valida preguntas. Debe respetar las 100 posiciones RF50, sede/ciclo/semana/tema, preguntas validadas y habilitadas y ausencia de duplicados. RC17 continúa impidiendo enviar contenido de evaluación a Gemini u otro proveedor sin autorización específica; la autorización general para utilizar `ServicioIA` no equivale a permiso de transferencia. La modalidad real queda bloqueada hasta resolver campos, finalidad y retención; pruebas automatizadas exclusivamente con proveedor simulado.

### RF62 / RN-BP29 · ciclo seguro de borradores · 2026-12-13
La gestión de simulacros agrega edición y retiro lógico por el AS de su sede. Solo se permite mientras no exista snapshot publicado, intento, resultado o procesamiento activo. El borrador retirado deja de aparecer en consultas habituales, pero sus filas y relaciones se conservan; la base registra autor y fecha del retiro. Toda ruta vuelve a validar alcance y estado. AG conserva modo de consulta global. No se cambia contenido RF50, clave, selección, publicación ni historia existente por el retiro.

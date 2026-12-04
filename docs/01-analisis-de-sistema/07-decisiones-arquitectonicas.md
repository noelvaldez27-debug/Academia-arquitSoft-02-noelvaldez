# Decisiones arquitectónicas

| ID | Decisión arquitectónica | Driver relacionado | Justificación | Resultado |
|---|---|---|---|---|
| ADR-001 | Monolito modular | DA01 – Escalabilidad; DA10 – Mantenibilidad | Organizar las funcionalidades en módulos independientes dentro de una misma aplicación, facilitando su mantenimiento y escalamiento. | Módulos de Usuarios, Banco de Preguntas, Rendición de Examen, Resultados, Ranking y Analítica. |
| ADR-002 | Clean Architecture | DA10 – Mantenibilidad | Separar las reglas del negocio de las tecnologías externas para facilitar modificaciones y pruebas. | Capas de Dominio, Aplicación, Presentación e Infraestructura. |
| ADR-003 | Almacenamiento temporal con Redis | DA02 – Rendimiento; DA08 – Persistencia | Almacenar temporalmente las respuestas durante los exámenes para reducir la carga sobre PostgreSQL. | Redis para respuestas activas y PostgreSQL para almacenamiento definitivo. |
| ADR-004 | Procesamiento asíncrono con RabbitMQ | DA02 – Rendimiento; DA07 – Procesamiento asíncrono | Procesar el cálculo de resultados y rankings en segundo plano sin bloquear la plataforma. | Cola RabbitMQ y workers para procesamiento de resultados. |
| ADR-005 | Escalamiento automático con Kubernetes | DA01 – Escalabilidad; DA03 – Disponibilidad; DA06 – Eficiencia de costos | Ajustar automáticamente los recursos durante simulacros masivos y reducirlos en periodos de baja demanda. Es la decisión objetivo para producción; el despliegue académico del Sprint 3 usa una alternativa más económica (ver ADR-013). | Contenedores Docker gestionados mediante Kubernetes en producción. |
| ADR-006 | Enfoque offline-first | DA04 – Resiliencia | Evitar la pérdida de respuestas cuando el postulante tenga problemas de conexión a internet. | Almacenamiento local y sincronización automática de respuestas. |
| ADR-007 | Autenticación y control de acceso por roles | DA05 – Seguridad | Proteger los datos personales y académicos restringiendo el acceso según el tipo de usuario y, en el caso del administrador de sede, según su sede. | Autenticación propia con tokens JWT, contraseñas guardadas con hash y autorización por rol y por sede. |
| ADR-008 | Comunicación mediante API REST | DA09 – API REST | Separar la interfaz web de los servicios mediante una comunicación estandarizada. | API REST entre frontend y backend. |
| ADR-009 | Procesamiento de separatas en segundo plano con extracción por tipo de archivo | DA07 – Procesamiento asíncrono; DA10 – Mantenibilidad; DA05 – Seguridad | Leer directamente el texto de los archivos Word y PDF con texto, y usar inteligencia artificial solo para imágenes y PDF escaneados. El procesamiento se hace en segundo plano para no bloquear la plataforma, cada formato tiene su propio extractor para poder agregar formatos sin afectar el resto, y se validan el tipo y el tamaño de los archivos subidos. | Extractores por tipo de archivo, procesamiento mediante RabbitMQ y revisión del docente antes de incorporar las preguntas al banco. La lectura de imágenes se resuelve según ADR-010 y ADR-011. |
| ADR-010 | Servicio de IA detrás de una interfaz, con capa gratuita de Gemini | DA11 – Cambio de proveedor de IA; DA10 – Mantenibilidad | Definir una interfaz ServicioIA en la capa de aplicación y dejar el proveedor concreto como un adaptador de infraestructura, para poder cambiar de proveedor sin modificar los módulos. Se usa una capa gratuita con límites de uso, por costo. | Interfaz ServicioIA, adaptador a Gemini (capa gratuita) y adaptador simulado para pruebas automatizadas y de carga, sin consumir la cuota real. |
| ADR-011 | Lectura de imágenes con modelo multimodal, sin OCR independiente | DA11 – Cambio de proveedor de IA; DA07 – Procesamiento asíncrono | Usar el mismo modelo de IA, que acepta imágenes, para extraer el texto de las separatas escaneadas o fotografiadas, evitando instalar y mantener un servicio de OCR aparte. | Las imágenes y los PDF escaneados se envían al modelo a través de ServicioIA, desde el worker de separatas. |
| ADR-012 | Almacén de archivos detrás de una interfaz | DA12 – Almacenamiento de separatas | Definir una interfaz AlmacenArchivos en la capa de aplicación para guardar las separatas originales, de modo que el almacenamiento pueda cambiar sin modificar los módulos. | Adaptador de disco local para desarrollo y pruebas (Sprint 2) y adaptador de Amazon S3 para el despliegue (Sprint 3). |
| ADR-013 | Despliegue en AWS con una instancia EC2 y docker-compose | DA06 – Eficiencia de costos; DA12 – Almacenamiento de separatas | Desplegar en Amazon Web Services aprovechando los créditos de la cuenta. Una sola instancia con contenedores consume menos crédito que los servicios administrados equivalentes. Los servicios administrados y Kubernetes se mantienen como objetivo de producción. | Instancia EC2 con backend, PostgreSQL, Redis, RabbitMQ y la aplicación web en contenedores; Amazon S3 para las separatas. Objetivo de producción: Amazon RDS, ElastiCache y Amazon MQ. |
| ADR-014 | Aplicación web con React y Tailwind CSS, separada del backend | DA09 – API REST; DA04 – Resiliencia; DA10 – Mantenibilidad | Construir la interfaz como una aplicación independiente que consume la API REST, para poder desarrollarla, probarla y desplegarla por separado, e implementar en ella el guardado local de respuestas. | Carpeta frontend/ en el mismo repositorio, servida mediante un contenedor nginx. |
| ADR-015 | Migraciones SQL versionadas, sin ORM | DA10 – Mantenibilidad; DA08 – Persistencia | Crear y modificar las tablas de PostgreSQL con archivos SQL numerados que un script aplica en orden y registra en una tabla de control, para que cada módulo agregue sus tablas sin afectar a los demás y sin depender de un ORM. | Archivos SQL numerados, script de migración ejecutado con node dentro del contenedor y tabla de control de las migraciones aplicadas. El diseño exacto se define en el módulo Usuarios. |
| ADR-016 | Registro masivo de estudiantes en segundo plano | DA07 – Procesamiento asíncrono; DA02 – Rendimiento | Procesar los archivos Excel de estudiantes en segundo plano y por lotes, sin bloquear la plataforma, reutilizando la misma operación del registro individual, para que cargar miles de estudiantes no afecte a los demás usuarios. | La carga responde de inmediato con un identificador y se procesa mediante la cola de mensajes (RabbitMQ), igual que los demás procesos en segundo plano, con consulta del estado y del resultado de cada carga. |

### Adenda de ADR-003 · Caché de consultas en Sprint 2

La API aplica Cache-Aside sobre una proyección visible inmutable del simulacro y catálogos de temas, nombres de cursos y sedes. PostgreSQL sigue siendo la autoridad. Redis de consultas se ejecuta como proceso independiente, con 32 MiB de memoria para claves, límite de contenedor de 96 MiB y expulsión allkeys-lru. La instancia de respuestas conserva su propia persistencia y ciclo de vida. Las lecturas se recuperan desde PostgreSQL ante ausencia o fallo de la caché. Los catálogos usan generaciones transaccionales para invalidación. Véase la [SDD](../../specs/cache-consultas/spec.md).

## Revisión de arquitectura funcional por sede · planificación 2026-12

No se crea un ADR nuevo ni se altera ADR-001/002/004/007/009–012/014/015/016: permanecen monolito modular, Clean Architecture, PostgreSQL único compartido, APIs públicas entre módulos, RabbitMQ y los adaptadores existentes. Las nuevas responsabilidades son cambios de dominio/alcance, no una propuesta de microservicios o infraestructura nueva. RF41 sustituye la regla anterior de banco compartido por curso; conservar ambas anotaciones históricas y aplicar la revisión solo después de su futura implementación aprobada.

### Modelo de datos candidato, sujeto a SDD detallada

- `docente_sedes`: atributo de responsabilidad (titular de teoría/reforzamiento) por vínculo, con unicidad parcial para titular activo por sede/curso.
- Banco: sede propietaria en preguntas/entregas; el original y sus versiones quedan ligados a la entrega, curso y simulacro. Configuración/simulacro incorpora sede; snapshots e intentos conservan el origen.
- Resultados y agregados conservan identidad exacta de simulacro y sede, sin reconstrucción especulativa del historial.
- Antes de definir migración: auditoría de referencias, unicidad, procedencia y claves foráneas. Sin sede verificable se preserva el registro y se marca pendiente de clasificación en el plan; no se genera sede ficticia ni se impone una restricción que impida conservar historia.

### Decisiones de negocio pendientes en el corte inicial (resueltas en adenda posterior)

1. **Responsabilidad docente:** recomendación: AS designa responsables de su sede; AG puede corregir globalmente. Titular y refuerzo pueden entregar preguntas cuando son responsables del simulacro, con permisos específicos. Confirmar si solo titular entrega y si refuerzo publica separatas.
2. **Documentos y claves:** recomendación inicial: DOCX/PDF con plantilla institucional y clave explícita por pregunta; revisión humana obligatoria de enunciado, cinco opciones y clave; extracción automática nunca aprueba ni publica por sí sola. Confirmar formatos y validación.
3. **Configuración/publicación:** recomendación: cantidades positivas por curso; publicar solo con todas las preguntas pedidas revisadas y aprobadas; horario de servidor prevalece y una entrada tardía no extiende el fin. Confirmar plantilla vs cantidad libre, exigencia de completitud y regla de ingreso/tiempo restante.
4. **Sobrantes y cambios:** recomendación: entregas ligadas a una sede y simulacro, no se reutilizan entre sedes ni simulacros sin selección y aprobación explícitas; conservar versiones reemplazadas. Confirmar sobrantes, reemplazos y reutilización.
5. **Cuadernillo:** recomendación: AG puede descargar cualquiera y AS el propio; una sola versión sin clave, solo desde contenido validado/congelado. Confirmar momento y si virtual e impreso comparten la misma selección/versión.
6. **Historial y migración:** resolver con evidencia la sede propietaria de preguntas, configuraciones y relaciones históricas, así como el tipo de vínculos docentes; recomendación: no clasificar automáticamente y bloquear su publicación/consulta por sede hasta resolución autorizada. Confirmar procedimiento y autoridad.
7. **Confidencialidad/IA:** recomendación: extracción local siempre que sea viable; documentos confidenciales no se envían a Gemini por la autorización de separatas existente. Una eventual transferencia requiere consentimiento separado y alcance trazable. Confirmar política.
8. **Seguimiento:** recomendación: actualización periódica simple/recarga, no WebSockets; fijar intervalo al implementar según volumen. No se agrega infraestructura.

Historial del corte inicial: estas recomendaciones aún no se habían aprobado; la respuesta del usuario y las reglas vigentes se registran en la adenda siguiente. Los contratos OpenAPI y esquemas públicos se actualizan después de su resolución.

## Registro previo de resolución · 2026-12-01 · estado corregido en esta adenda

> **Estado vigente:** las doce reglas RF42–RF45 fueron confirmadas por el usuario. El estado previo de pendiente se conserva como historial y queda supersedido; solo falta detallar reemplazos y preguntas sobrantes.

Esta resolución sustituye las recomendaciones de la sección anterior en los puntos confirmados; se conserva esa sección para trazabilidad. No introduce infraestructura nueva ni autoriza el trabajo de Banco/simulacros en este bloque.

- Solo el docente titular de teoría entrega preguntas para un simulacro. Reforzamiento publica separatas/materiales de estudio en el flujo existente y no entrega preguntas.
- Primera versión de documentos de preguntas: Word/DOCX y PDF, con soporte necesario para imágenes, fórmulas, tablas y gráficos. El docente proporciona la clave correcta y valida la extracción; IA no determina ni aprueba claves. La clave no podrá omitirse en el paquete que se entrega a revisión.
- AS define la cantidad requerida por curso. La publicación requiere que cada pregunta solicitada esté completa y validada.
- El postulante que inicia tarde dispone solo del tiempo hasta la hora final fijada por el servidor; no se extiende el cierre.
- Una pregunta podrá seleccionarse de nuevo en futuros simulacros de la misma sede. No se copia a otra sede por reutilización.
- Administradores pueden generar/descargar el cuadernillo consolidado antes de publicar. Hay una sola versión; omite claves, marca de respuesta correcta, soluciones y explicaciones. Se conservan modalidades virtual e impresa.
- Las relaciones históricas sin procedencia demostrable se preservan y no reciben sede inferida.
- Documento confidencial no se envía a Gemini bajo la autorización de separatas. Toda prueba usa ServicioIA simulado; una futura transferencia real requiere autorización específica.

La propuesta anterior de recuento libre se cierra: el conteo por curso lo configura AS. La sugerencia anterior de exigir solo titulares y el resto de recomendaciones de publicación/horario se resuelven conforme a esta lista. No queda pendiente aclaración funcional para modelar CA-U31 y empezar Usuarios; la semántica exacta de clasificación legada se implementará con estado pendiente y asignación administrativa explícita.

### Propuesta técnica para CA-U31/U32 — esquema de Usuarios

La migración 028 añadirá `tipo_asignacion` a `docentes_sedes`; filas existentes tomarán `PENDIENTE_CLASIFICACION`, sin inferir tipo. Una tabla de ocupación vigente de titular por sede/curso, con clave primaria `(sede_id, curso_id)`, será mantenida transaccionalmente por triggers o una operación SQL atómica. Las escrituras validarán vínculo vigente, cuenta docente y curso oficial. Cambio de curso actualiza las ocupaciones dentro de la misma transacción; si colisiona en alguna sede, falla completo. La restricción única PostgreSQL resuelve carreras concurrentes; aplicación traduce violación a conflicto seguro.

La clasificación explícita de filas legadas será una acción administrativa auditable, limitada por sede. El historial original (ID, timestamps, vinculación/desvinculación) se preserva. Preflight detectará cursos faltantes, asociaciones huérfanas y conflictos; no se cambia esquema operativo. La implementación validará la estrategia en esquema aislado antes de considerar cualquier despliegue.

### Estado de RF42–RF44 tras confirmación del usuario

| Grupo | Estado | Regla vigente | Módulos |
| --- | --- | --- | --- |
| Entrega y roles | Regla aprobada. | Solo titulares entregan preguntas; refuerzo mantiene Separatas/materiales y no entrega preguntas; docente aporta clave y valida extracción; IA no decide respuestas. | Usuarios, Banco, Frontend |
| Formato y clave | Regla aprobada. | Word/PDF con imágenes, fórmulas y tablas; claves correctas proporcionadas por docente. | Banco, Frontend |
| Configuración y publicación | Solo sigue pendiente el procedimiento concreto para reemplazos y preguntas sobrantes. | AS configura cantidades; publicar cuando todo lo requerido esté completo y validado; reutilizar preguntas solo en futuros simulacros de la misma sede. No bloquea Usuarios. | Banco, Rendición |
| Tiempo y modalidad | Regla aprobada. | Ingreso tardío solo dispone del tiempo hasta la finalización programada; conservar modalidad virtual e impresa y verificar duración durante diseño técnico. | Rendición, Resultados |
| Cuadernillo | Regla aprobada. | AG global y AS de su sede descargan antes o después de publicar; archivo consolidado sin claves, respuestas marcadas ni soluciones. | Banco, Rendición, Frontend |
| Historial, IA y seguimiento | Confidencialidad e historia aprobadas; cadencia de actualización es detalle técnico. | No asignar sedes arbitrariamente; no enviar a Gemini sin autorización específica; pruebas simuladas; preferir recarga/sondeo simple antes de añadir WebSockets. | Banco, Rendición, Resultados, Ranking, Analítica, Frontend |

### Resolución final de reemplazos y sobrantes · 2026-12-01

El usuario aprobó que, antes de publicación, las preguntas seleccionadas pueden reemplazarse solo por otras ya validadas del mismo curso y sede. Si cambia el contenido, se crea una versión nueva y requiere validación docente; las anteriores y su trazabilidad permanecen, sin eliminar preguntas históricas. La publicación congela la versión del simulacro. El docente puede presentar más preguntas que las requeridas; todas se validan y el administrador elige exactamente el cupo. Las válidas no seleccionadas permanecen en el banco de origen para futuros simulacros de esa sede, sin selección automática ni cruce entre sedes. No hay duplicados dentro de un simulacro ni se supera el cupo configurado.

La tabla anterior que mostraba estos dos puntos como pendientes se conserva como historial y queda supersedida por esta decisión. Las reglas se implementarán con versiones append-only y selección explícita, sin alterar IDs históricos o publicar cambios en base operativa.

En el alcance autorizado de esta continuación se implementa solo Usuarios 59–62; Banco y Simulacros quedan fuera por restricción de alcance, no por falta de aprobación de las reglas 1–12. Reemplazos y preguntas sobrantes deben quedar definidos antes de implementar esas operaciones de Banco. Los cambios de código de Usuarios preexistentes se conservaron fuera del commit documental anterior.

### ADR adenda — extracción administrativa de PDF (2026-12-04)

**Estado:** autorizado e implementado localmente, pendiente validar PostgreSQL 039 y la imagen Docker. **Decisión:** mantener el monolito modular y reutilizar `AlmacenArchivos`, RabbitMQ y `worker-separatas`; PDF-Parse maneja PDFs digitales y Tesseract de código abierto/idioma español opera localmente en páginas escaneadas. No enviar los documentos administrativos a Gemini. Guardar preguntas como propuestas sin curso ni clave; una persona administradora asigna curso oficial, corrige texto y aporta la clave antes de crear la versión validada. Conservar el original para cotejo. El alcance de AG es global y AS permanece limitado a su sede. Los límites de recursos se documentan, pero capacidad de 100 preguntas/Render Free no está demostrada. Esta adenda no cambia las reglas de negocio ni los contratos de Rendición, Resultados, Ranking o Analítica.

# SDD · Rendición de Examen

## Alcance

Backend para iniciar, sincronizar respuestas y cerrar simulacros (HU04–HU05, RF04–RF07). El cliente web del Sprint 2 conserva las respuestas pendientes y las sincroniza antes de pedir el cierre. Procesamiento de Resultados calificará el intento mediante el evento y la API interna de Rendición (RF07–RF08, C4 N3–N4).

## Criterios de aceptación

| Criterio | Comportamiento verificable | Fuente |
| --- | --- | --- |
| CA-RE01 | Solo un postulante activo puede rendir. La identidad proviene del JWT validado por Usuarios. Dos postulantes no pueden consultar ni modificar intentos ajenos. | RF20, AC04, ADR-008, C4 N3 |
| CA-RE02 | La rendición usa la duración y las preguntas ordenadas de la API pública del Banco. El estudiante nunca recibe las claves. Todos reciben la misma versión y orden por simulacro. | RF04, RC10, C4 N3 |
| CA-RE03 | El backend usa su propio reloj para bloquear el envío vencido y valida que cada pregunta y alternativa correspondan al examen. Las respuestas aceptadas se almacenan temporalmente en Redis y quedan disponibles para consolidación. | RF05–RF06, RC05, AC07 |
| CA-RE04 | El cierre autorizado consolida las respuestas en PostgreSQL. El cierre repetido devuelve el estado existente. Una escritura concurrente no puede alterar respuestas después del cierre. Fallas de Redis o PostgreSQL impiden confirmar un cierre incompleto. | RC07, ADR-015, diseño interno §5, C4 N4 §3.3 |
| CA-RE05 | El cierre deja registrado un evento pendiente de entrega a RabbitMQ incluso si el broker cae. La API interna entrega los datos definitivos de un examen finalizado. La solicitud no espera la calificación. | RF07, RC06, C4 N3–N4 |
| CA-RE06 | OpenAPI documenta el contrato de rendición. Jest y Docker Compose validan autorización, plazos, aislamiento, sincronización, concurrencia, cierre y recuperación ante fallas. Registrar cobertura de líneas y ramas con objetivos de 80 % y 70 %. | Sprint 2, AC04, AC07 |
| CA-RE08 | Las opciones del postulante presentan el nombre descriptivo disponible y conservan el ID interno, estado, ciclo, fecha y filtros de elegibilidad actuales. | HU33, RF39 |

El módulo conserva las cuatro capas de ADR-002. Usa los contratos públicos de Usuarios y Banco, con los adaptadores de persistencia y mensajería descritos en el diseño interno. La medición de la latencia de la calificación depende del Módulo 4. La prueba de carga de hasta 2 000 usuarios virtuales sigue prevista al final del Sprint 2 (AC03).

## Decisiones aprobadas

1. **Plazo y recuperación (CA-RE03, CA-RE04, RF06, AC07).** El servidor fija el inicio y el vencimiento. A partir del vencimiento rechaza cambios, aunque se hayan marcado antes en el dispositivo. El cierre automático consolida únicamente las respuestas válidas sincronizadas. Durante la vigencia, la reconexión recupera las respuestas sincronizadas y el tiempo restante. La desconexión no altera el plazo.
2. **Acceso e intento único (CA-RE01, CA-RE02, RF20).** Los postulantes activos pueden iniciar un simulacro disponible. Cada postulante tiene un solo intento por simulacro. Repetir el inicio recupera el intento vigente. El cierre manual y el vencimiento impiden reiniciarlo. Se aplican las restricciones originales de acceso.
3. **Versión congelada (CA-RE02, RC10).** El primer intento fija una versión común e inmutable, con duración, preguntas, contenido, alternativas, orden y claves. Los inicios concurrentes convergen en esa versión y las ediciones posteriores no la alteran. El Banco conserva las claves y las entrega por un contrato interno separado de la proyección visible.
4. **Modalidad impresa (CA-RE02, CA-RE03, RF05).** Comparte intento, plazo y sincronización con la modalidad virtual. Puede identificar cada pregunta por su número en el orden congelado. La rendición virtual permite consultar el enunciado y las alternativas dentro del sistema.
5. **Cambios y reintentos (CA-RE03, CA-RE04, RF06).** Se permite marcar, sustituir y borrar durante la vigencia. Cada pregunta usa una revisión asignada por el servidor. El cliente envía la revisión base y un identificador de operación. Un reintento no repite el cambio y una actualización con revisión obsoleta no puede sobrescribir otra. El borrado conserva la revisión. Tras el cierre, las respuestas son inmutables.

## Admisión a simulacros habilitados

CA-VS02 y CA-VS03 verifican que la habilitación y los inicios concurrentes respeten el padrón congelado. El cierre de ciclo comprueba intentos y simulacros sin interrumpir el procesamiento de calificaciones. Ver [SDD de validación](../validacion-sprint-2/spec.md).

La publicación normal de un simulacro integral por AS crea el padrón de rendición en la misma transacción PostgreSQL que congela el snapshot. Solo se incluyen postulantes activos, con matrícula vigente en el ciclo del simulacro y cuya sede coincide con la sede persistida; la sede y el ciclo se derivan de la configuración, no del cliente. Si la creación del padrón falla, también se revierte la publicación. No se requiere una aprobación posterior de AG.

El endpoint autenticado de AG para consolidar un padrón existente se conserva como mecanismo de recuperación de simulacros publicados legados que carezcan de padrón. No interviene en la publicación normal nueva. La consulta del estudiante continúa condicionada al padrón, al vínculo vigente al ciclo, la sede y la ventana programada.

**CA-VS04 · publicación y habilitación atómicas:** al publicar un AS de su propia sede, el backend congela el snapshot completo y crea, en la misma transacción, un padrón idempotente con todos los postulantes activos matriculados en ese ciclo y sede. Ninguna matrícula de otra sede se agrega. Un fallo de consulta o persistencia revierte ambas escrituras; el reintento no duplica el snapshot ni los habilitados. AG no debe aprobar adicionalmente la publicación.

### Revisión aprobada de condición derivada del ciclo

Una membresía válida a ciclo abierto determina MATRICULADO para las nuevas altas y recuperaciones. Al congelar un intento, si la condición persistida está nula pero la membresía activa demuestra la inscripción, se congela MATRICULADO. Valores históricos explícitos y snapshots existentes no se reescriben. La pertenencia autorizada sigue siendo obligatoria para rendir.

- **CA-RE07:** alta, recuperación y vínculo idempotente en ciclo abierto producen un único miembro elegible. La instantánea usa MATRICULADO si el vínculo válido lo prueba y `condicion` es nula; conserva LIBRE/MATRICULADO explícitos y nunca cambia un intento iniciado.

La lectura del padrón por ciclo conserva la condición explícita de la cuenta. Si esta es nula, la membresía activa al ciclo que se congela constituye evidencia para snapshot MATRICULADO. La corrección no actualiza snapshots de intentos existentes.

## Consulta de simulacros para el cliente web

GET /api/v1/examenes/simulacros enumera intentos propios y simulacros nuevos cuyo padrón contiene al postulante, con vínculo vigente al ciclo y sin cierre general solicitado. Los simulacros legados sin padrón aparecen cuando hay un intento propio. El listado no inicia el intento, no obtiene preguntas ni claves y no sustituye las verificaciones de POST /iniciar.

### HU33/RF39 — identificación de simulacros

La opción del postulante incorporará el nombre guardado en Banco al listado ya filtrado por padrón e intentos propios. La consulta sigue utilizando el ID interno y conserva la elegibilidad, reanudación y fechas existentes; no consulta las tablas de Banco directamente.

## Revisión aprobada de análisis: programación de simulacros por sede · RF43

Cada simulacro nuevo tiene una sede, ventana de inicio/fin, duración configurada, cantidades por curso y estado de publicación. AS administra únicamente su sede; AG conserva alcance global. Solo postulantes elegibles de la sede pueden iniciar. El servidor controla inicio y cierre. El plazo efectivo individual es el menor entre `inicio_del_intento + duración_configurada` y `fin_programado`; el ingreso tardío no extiende el fin. Si la ventana no abrió o ya terminó, no se crea ni expone un intento.

- **CA-RE09 (aprobado):** la configuración y consulta aplican sede y curso en servidor; intentos de sedes distintas no comparten una misma prueba accidentalmente. La disponibilidad y fin efectivos obedecen a la ventana aprobada, y los invariantes CA-RE01–RE07 no cambian. El tiempo termina a la hora final; publicación requiere entrega completa y validada, y se mantienen ambas modalidades.

### CA-RE09 aprobado · ventana por sede, ingreso tardío y modalidad (RF43)

La hora de inicio y fin pertenece al simulacro/sede y la autoridad temporal es el servidor. El vencimiento efectivo es `min(inicio_del_intento + duración_configurada, fin_programado)`; quien ingresa tarde recibe únicamente el tiempo restante hasta la hora final y no hay extensión. Modalidades virtual e impresa se mantienen sobre la misma versión congelada. Intento único, persistencia offline, sincronización idempotente, cierre automático, clave privada y puntuación permanecen inalterados. La publicación queda bloqueada hasta que Banco confirme todas las preguntas requeridas completas y validadas.

### Estado vigente de RF43 · análisis actualizado

Se aprueba que cada simulacro pertenece a una sede y tiene ventanas controladas por servidor; solo estudiantes elegibles de esa sede pueden iniciar. AS configura cantidades por curso y la publicación requiere que cada pregunta solicitada esté completa y validada. El vencimiento individual se limita al menor entre la duración desde el inicio y el fin programado. Intento único, persistencia/idempotencia, recuperación, cierre, versión congelada y claves protegidas permanecen; modalidades virtual e impresa se conservan. Los simulacros legados sin sede/ventana demostrable se preservan y no se habilitan por inferencia. Los detalles de reemplazos/preguntas sobrantes se definen en Banco.

#### Diseño de persistencia e integración

La programación se almacena en la configuración de simulacro propiedad de Banco, con inicio/fin `timestamptz`; la migración deja ventanas legadas nulas y no las publica automáticamente. Banco aplica alcance de escritura (AG global; AS solo su sede), cantidades/selección y congelamiento. Su puerto público proporciona a Rendición sede y ventana; Rendición no consulta tablas de Banco. Al iniciar, Rendición valida elegibilidad y ventana con reloj de servidor y persiste el vencimiento efectivo en el intento/snapshot. La programación queda inmutable desde que abre la ventana y los intentos iniciados conservan su vencimiento. Contratos de fecha usan ISO 8601.

### Avance de implementación de task14

Se añadió la migración aditiva 035, dejando sede y ventana nulas en configuraciones/snapshots anteriores. Banco ofrece el contrato de programación y la consulta transaccional de la ventana; solo permite programar antes de iniciar/congelar y si todas las preguntas seleccionadas pertenecen a la sede y tienen una versión validada. Rendición limita listados nuevos por ciclo, horario y sede; los intentos existentes se conservan y su vencimiento efectivo se acota al fin programado. Las fechas ISO se validan incluyendo calendario. La caché de la proyección visible conserva sede/ventana y rehidrata fechas serializadas. Validación final: `postgres-programacion-simulacro.integration.test.ts` y `programacion-simulacros.integration.test.ts` aprobaron contra `evalua_net_test` (2 suites/2 pruebas); HTTP Rendición 2/2; contrato OpenAPI Banco 2/2; Playwright Banco 4/4 escritorio/móvil; Jest focalizado y builds backend/frontend aprobados. El primer intento PostgreSQL reveló que los fixtures omitían `sede_id`, existente desde migración 029; se corrigieron para representar el esquema pre-035. El mock HTTP se hizo consistente con sede y ventana programada, conservando aserciones. Task14 queda técnicamente completada; AC06 manual y migración operativa siguen pendientes. No se aplicó migración operativa.

### Adenda CA-RE02 · contenido visual de la versión congelada

La rendición virtual consume los elementos visuales asociados a las preguntas incluidas en el snapshot del simulacro. La selección se congela únicamente desde las versiones exactas validadas de la sede configurada; el payload visible puede contener enunciado, alternativas y representación visual, pero no clave, solución ni documento original. La clave continúa disponible solo por el contrato interno de calificación. Se conserva intento único, orden, duración y sincronización.

### Banco 40 · implementación validada de cierre y ausencias · 2026-12-11
La migración aditiva 051 agrega `ausente_en` al padrón. Rendición genera automáticamente cierres para simulacros con padrón cuyo `fin_programado` venció; solo los completa cuando no hay intentos activos y todo intento iniciado tiene resultado persistido. En la misma sentencia transaccional marca únicamente los habilitados sin intento como ausentes y cierra de forma idempotente. No crea intentos ni resultados ficticios. Results consume el estado/participación mediante el puerto público de Rendición.

### Adenda CA-RE02 · contenido visual de la versión congelada

La rendición virtual consume los elementos visuales asociados a las preguntas incluidas en el snapshot del simulacro. La selección se congela únicamente desde las versiones exactas validadas de la sede configurada; el payload visible puede contener enunciado, alternativas y representación visual, pero no clave, solución ni documento original. La clave continúa disponible solo por el contrato interno de calificación. Se conserva intento único, orden, duración y sincronización.

### Criterio cuantitativo AC01 vigente para campañas · 2026-12-03

La enmienda de proyecto `rendimiento-v2-2026-12-03` establece p95 ≤4 000 ms para REST habitual, ≤3 000 ms para guardar respuesta, ≤10 000 ms desde cierre a nota y ≤5 000 ms para consulta de ranking. Complementa el escenario cualitativo original; no cambia contratos, reglas académicas ni integridad. Los resultados anteriores no se recalculan. La campaña y AC03 siguen pendientes.

### Flujo semanal: snapshot, vistas y cierre global · planificado

**CA-RE10 / RF53:** examen virtual y cuadernillo usarán la misma versión aprobada y congelada de exactamente 100 preguntas; ambos omiten claves, marcas, soluciones y originales. Se mantienen modalidades virtual e impresa, intento único, ventana y reglas offline.

**CA-RE11 / RF54 (redacción inicial, actualizada por decisión 2026-12-11):** el estudiante no accede a borrador, selección futura ni clave. El solucionario solo se consulta tras cierre global, nunca al finalizar un intento individual. La decisión posterior determina que los elegibles sin intento se registran como AUSENTE y no bloquean; todos los intentos iniciados sí deben estar finalizados y calificados.
#### Banco 40 · verificación parcial inicial · 2026-12-11 (histórico)
La proyección del examen continúa usando SimulacroVisible, sin claves; la integración del snapshot de 100 preguntas y del cuadernillo sin claves aprobó. El cierre global existente espera que cada intento iniciado termine y tenga resultado persistido. No contabiliza elegibles sin intento; no se altera ese comportamiento hasta definir si deben bloquear el cierre. No se libera el solucionario.
#### Banco 40 · cierre global y ausencias · regla confirmada 2026-12-11
La solicitud de cierre se acepta solo al terminar fin_programado. La finalización global espera que cada intento iniciado esté cerrado y calificado. Después registra como AUSENTE a cada habilitado sin intento, sin crear intento ni resultado, y marca el cierre global de forma idempotente. Los ausentes no bloquean el cierre. La API de Rendición expone una proyección interna de cierre y participación; Resultados no consulta sus tablas.

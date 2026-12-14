# SDD · Procesamiento de Resultados

## Alcance

Calificar en segundo plano los exámenes finalizados, conservar sus resultados entre ciclos y permitir que el postulante consulte su nota individual (HU06, RF07–RF09). La calificación es determinista. Ranking, exportaciones y analítica se integran después mediante contratos internos del módulo, según C4 N3 y RF10–RF14.

## Contratos verificados

- Rendición publica en la cola durable `examen.finalizado` un evento `ExamenFinalizado` con `examenId`. La bandeja de salida permite reentregarlo y el identificador del mensaje corresponde al examen.
- La API interna de Rendición devuelve identificadores de examen, postulante y simulacro, y respuestas definitivas por número de pregunta, con alternativa nullable y revisión.
- Banco de Preguntas guarda el orden, contenido, curso y clave de cada pregunta en la versión congelada. Su consulta actual de claves devuelve preguntas ordenadas, pero recurre a la configuración vigente si falta la versión congelada. Resultados necesita una lectura interna estricta de la versión congelada que preserve el orden y permita asociar pregunta y curso. Cualquier ajuste será acotado al contrato interno del Banco y llevará regresión.
- No existe un contrato que suministre pesos, reglas académicas, escala ni ciclo al calificador.

## Criterios de aceptación

| Criterio | Comportamiento verificable | Fuente |
| --- | --- | --- |
| CA-PR01 | Un evento válido de cierre genera una calificación determinista solo a partir del examen definitivo, las claves congeladas y la regla aprobada. Un dato incongruente o una versión ausente no producen una nota parcial. | RF07, RC06, RC10, ADR-004, C4 N3–N4 |
| CA-PR02 | La calificación trata aciertos, errores y omisiones conforme a la regla aprobada. Se validan la precisión, la escala y los límites definidos, con casos de prueba representativos. | RF07–RF08, C4 N4 |
| CA-PR03 | Los resultados y su detalle se guardan de forma atómica en PostgreSQL. La unicidad por examen se mantiene con eventos repetidos y consumidores concurrentes. | RF09, RC07, RC16, ADR-015, C4 N4 |
| CA-PR04 | El worker confirma un mensaje procesable después de persistir el resultado o comprobar que ya existe. Las fallas quedan registradas y los mensajes recuperables pueden reintentarse tras una interrupción. | RC06, ADR-004, C4 N4 §3.3 |
| CA-PR05 | La API autenticada permite consultar la nota propia en cuanto queda disponible, distingue un intento propio pendiente de uno ajeno o inexistente y respeta la política aprobada de visibilidad. OpenAPI documenta el contrato. | RF08, RF20, AC01, AC04, ADR-007–008 |
| CA-PR06 | Los contratos internos permiten consultar resultados para clasificaciones e identificar desempeño y errores por pregunta y curso sin compartir tablas ni exponer claves por HTTP. | RF10–RF12, C4 N3 |
| CA-PR07 | Jest y el recorrido Compose verifican calificación, autorización, concurrencia, persistencia y recuperación. Se mide la latencia de la nota conforme a AC01 y se documentan las coberturas de líneas y ramas, con objetivos de 80 % y 70 %. | AC01, AC04, Sprint 2 |
| CA-PR08 | La selección y el detalle de una calificación identifican el simulacro por su nombre descriptivo, conservando el ID, la nota, conteos y snapshots sin recalcularlos. | HU33, RF39 |
| CA-PR11 | El PDF descargable obtiene autorización/cierre/participación igual al solucionario interactivo, usa snapshot congelado, contiene 100 preguntas RF50 y metadatos/visuales/claves, identifica DEMO y no se cachea. | HU47, RF60 |

## Decisiones académicas aprobadas

- **CA-PR01 y CA-PR02.** Una única regla asigna el mismo peso a todas las preguntas. El puntaje es (aciertos / total de preguntas congeladas) × 1000. Se requiere al menos una pregunta. Errores, preguntas sin marca y marcas borradas aportan cero puntos. La escala va de 0 a 1000 y no tiene umbral aprobatorio.
- **CA-PR02.** Se calcula con aritmética exacta y se redondea al centésimo más cercano al final; los empates suben al siguiente centésimo. Se usan centésimos enteros en el dominio y en persistencia. Todos los aciertos equivalen exactamente a 1000 puntos.
- **CA-PR01 y CA-PR03.** La regla se aplica a los eventos de intentos finalizados disponibles en la cola, sin ajustes por simulacro. Se consumen únicamente la versión congelada y las respuestas definitivas. Ediciones posteriores del Banco no alteran una calificación.
- **CA-PR05 y CA-PR06.** El postulante propietario puede ver el puntaje, los totales de aciertos, errores y omisiones y el desglose de estos conteos por curso al terminar el procesamiento. Mientras espera recibe un estado consultable. El detalle por pregunta se conserva para uso interno y las claves correctas permanecen en Banco. Ranking y Analítica se incorporarán en sus propios módulos.

## Evidencia local del Sprint 2

Jest aprobó 395 pruebas en 67 suites. El módulo alcanzó 82,39 % de líneas (117/142) y 94,44 % de ramas (68/72). El proyecto completo reportó 90,47 % de líneas y 84,60 % de ramas.

El recorrido `pruebas/verificar-resultados-compose.cjs` comprobó un puntaje de 333,33 y el desglose por curso tras editar la configuración y las claves vigentes. Ocho entregas repetidas conservaron una sola fila. Durante la interrupción de RabbitMQ, la consulta respondió 202 y el evento permaneció en la bandeja de Rendición. La nota fue consultable tras recuperar el broker. En una ejecución normal sin inyectar duplicados, el tiempo del cierre a la primera consulta exitosa fue 1124 ms, incluido el intervalo de sondeo (AC01). La medición corresponde al entorno aislado de pruebas.

### Adenda HU33/RF39 — nombre visible en resultados

La selección y el detalle de la calificación mostrarán el nombre descriptivo del simulacro. El ID permanece como clave de consulta y en la trazabilidad técnica; nota, conteos y snapshots no se recalculan. El nombre se obtiene por contrato público y no mediante lectura de tablas de Banco desde Resultados.

## Revisión de análisis: resultados de simulacros por sede · RF45

- **CA-PR09 (aprobado):** cada resultado conserva la sede y el identificador/versión del simulacro de origen mediante datos verificables; score 0–1000, fórmula, claves y snapshots anteriores permanecen intactos. No se agrupan como una misma evaluación intentos de IDs de simulacro distintos. La historia antigua sin sede demostrable permanece preservada y no se atribuye arbitrariamente; se presenta como no clasificada y no se atribuye a una sede.

### CA-PR09 aprobado · trazabilidad sede/simulacro

Los resultados mantienen la sede y el ID/versión del simulacro de origen verificables, nota 0–1000, fórmula, clave interna protegida e instantáneas. Solo se agregan/comparan intentos del mismo ID de simulacro. Historial sin procedencia se preserva sin atribuir sede arbitrariamente y se expone como no clasificado/no filtrable por sede hasta una resolución autorizada.

### Estado vigente de RF45 · análisis actualizado

Se confirman escala 0–1000, historial, claves protegidas, alcance autorizado por sede/simulacro y la prohibición de comparar IDs distintos como una misma evaluación. El contrato interno de Rendición aporta el `sedeId` copiado del snapshot del intento; Resultados persiste `sedeId` nullable junto al ID de simulacro. Para legado, solo se completa desde `examenes_rendicion.sede_inicial` con coincidencia exacta por examen y valor explícito; las demás filas permanecen no clasificadas. Las consultas internas permiten filtrar por simulacro y sede sin alterar cálculo ni endpoint de calificación propia. No atribuir sede sin evidencia ni recalcular snapshots.

### Solucionario del flujo semanal · definición inicial (estado histórico)

**CA-PR10 / RF53–54 (estado inicial, actualizado 2026-12-11):** mantener cálculo 0–1000 y snapshots. La representación separada con clave/sustento se sirve solo tras cierre global confirmado por Rendición; no se incluye en el examen. El contrato REST/OpenAPI, permisos y validación focalizada están implementados según la evidencia de esta tarea, registrada abajo.

### Criterio cuantitativo AC01 vigente para campañas · 2026-12-03

La enmienda de proyecto `rendimiento-v2-2026-12-03` establece p95 ≤10 000 ms desde el cierre hasta que la nota esté disponible. No sustituye el requisito cualitativo de AC01, cambia la calificación ni implica aprobación. Las campañas previas conservan su criterio original; AC01/AC03 siguen pendientes de nueva evidencia.
### Banco 40 · estado inicial del solucionario · 2026-12-11 (histórico)
En el registro inicial no había contrato ni endpoint y la regla de ausencias seguía en decisión. La resolución del usuario y la evidencia de implementación que siguen sustituyen ese estado. La clave continúa ausente del contrato de examen/cuadernillo; cálculo, puntaje máximo 1000 e historia se mantienen intactos.
### Banco 40 · consulta del solucionario · regla confirmada 2026-12-11
El endpoint separado sirve solo el snapshot congelado cuando Rendición confirma cierre global. Accede el estudiante con intento del simulacro y administradores AG (global) o AS (solo su sede). Docentes y estudiantes sin intento no reciben el recurso. Respuesta con 100 preguntas ordenadas RF50, enunciado, alternativas, clave correcta, sustento cuando exista y visuales congelados; Cache-Control no-store. El endpoint de nota conserva su payload y cálculo actual.

Implementación validada 2026-12-11: `GET /api/v1/resultados/simulacros/{id}/solucionario`, documentado en OpenAPI, obtiene exclusivamente el snapshot mediante el puerto de Banco. Rendición verifica sede, cierre global y participación mediante su API pública. El adaptador comprueba 100 entradas y categoría RF50; Jest cubre acceso anticipado, participante/ausente, AG/AS/docente y no-cache; la integración verifica clave, sustento y visuales. La calificación 0–1000 y los contratos de resultados existentes no cambiaron.

### Banco 41 · compatibilidad con Ranking y Analítica

La validación de integración confirma que los consumidores conservan sus APIs por `simulacroId` y resultados persistidos. Ranking/Reportes toman las notas de Resultados y los intentos/cierre de Rendición, sin recalificar ni consultar preguntas o claves. Analítica obtiene solo metadatos visibles desde el snapshot exacto mediante la API pública de Banco. No se añadieron migraciones ni se cambió el payload de calificación o solucionario.

### RF60/HU47 · solucionario descargable PDF
`GET /api/v1/resultados/simulacros/{id}/solucionario/pdf` reutiliza exactamente el caso de uso de autorización del solucionario interactivo y el snapshot congelado. `PdfKitSolucionarioAdapter` genera bajo demanda el documento A4 con institución, nombre/fecha, 100 preguntas RF50, alternativas, clave verde, recursos visuales/sustento disponibles, número de página y resumen final de claves. La marca DEMO proviene del snapshot, no del nombre; `Cache-Control: no-store, private`. La validación focalizada se registra en PROGRESO.md; las migraciones 060/061 y la comprobación HTTP real quedan pendientes de un PostgreSQL accesible.

### RF60 / HU47 · evidencia de implementación local · 2026-12-13
El endpoint `GET /api/v1/resultados/simulacros/{id}/solucionario/pdf` usa autorización del solucionario y exclusivamente el snapshot congelado. La marca DEMO se lee del snapshot. Migraciones 060/061 se validaron/aplicaron localmente después de respaldo restaurado y verificado. La ruta está documentada en OpenAPI y la solicitud sin token devolvió 401. La generación PDF tiene pruebas focalizadas y build aprobados. Pendiente una solicitud autenticada positiva y abrir/revisar el artefacto descargado como usuario autorizado; el estado de cierre global determina disponibilidad.

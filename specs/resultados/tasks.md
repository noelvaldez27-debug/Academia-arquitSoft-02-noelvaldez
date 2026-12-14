# Tareas · Procesamiento de Resultados

### Solucionario del flujo semanal · completado · Banco 40
- [x] 13. Implementar proyección separada de solucionario desde el snapshot congelado, con 100 preguntas en orden RF50, claves, sustento cuando exista y elementos visuales. Autorizar estudiantes con intento y personal según rol/sede después del cierre global confirmado por Rendición. Conservar cálculo 0–1000 e historia; actualizar REST/OpenAPI y probar no filtración/acceso anticipado. RF53–54; CA-PR10. `GET /api/v1/resultados/simulacros/{id}/solucionario` obtiene el snapshot Banco y consulta cierre/participación mediante puertos; AG global, AS propia sede, postulante participante. Jest HTTP/uso y PostgreSQL para 100 preguntas, RF50, clave/sustento/visuales PASS; evidencia en PROGRESO.md.
- [x] 14. Añadir descarga PDF A4 desde la misma autorización/snapshot; metadatos, RF50, alternativas, clave verde, visuales, sustento, páginas y cuadro de claves; identificar demostración con marcador congelado. RF60/HU47, CA-PR11. Implementación, Jest/build backend, autorización HTTP y cotejo del artefacto descargado en sesión autenticada aprobados. Evidencia final 2026-12-13: PDF de DEMO 01, A4, 14 páginas, 100 preguntas, 500 alternativas, 100 claves; resumen 100/100 coincide con el snapshot congelado (cero diferencias). El snapshot tiene 18 categorías con distribución RF50, 100 alternativas y claves válidas, cinco sustentos y una fórmula; esta aparece en el PDF. No hay imágenes rasterizadas en el snapshot. El PDF es sintético de demostración, no evidencia de fidelidad académica real.

Validación de integración Banco 41 (2026-12-11): pruebas REST, solucionario, Ranking y Analítica conservan la separación entre calificación, ranking/estadísticas y claves congeladas. Regresión backend y arquitectura aprobadas; ver PROGRESO.md.

- [x] 1. Elaborar el borrador SDD, trazar los criterios y registrar las decisiones académicas pendientes.
- [x] 2. Resolver las reglas pendientes y aprobar la SDD antes de implementar.
- [x] 3. Implementar dominio, fórmula aprobada y pruebas de precisión (CA-PR01–CA-PR02).
- [x] 4. Implementar los puertos y adaptar las consultas de examen definitivo y clave congelada (CA-PR01, CA-PR06).
- [x] 5. Crear migraciones, repositorio transaccional y caso de uso idempotente (CA-PR01–CA-PR03).
- [x] 6. Implementar el worker RabbitMQ, reintentos y recuperación (CA-PR03–CA-PR04).
- [x] 7. Implementar consulta autorizada, OpenAPI y contratos internos (CA-PR05–CA-PR06).
- [x] 8. Validar flujos con Docker Compose, regresión, latencia y cobertura (CA-PR07).
- [x] 9. Cerrar el módulo con evidencias y verificar CI tras autorización de push.
- [x] 10. Presentar el nombre descriptivo del simulacro en selector y detalle de calificación, manteniendo el ID, puntajes y contrato histórico. HU33, RF39; reutilizar los nombres autorizados del flujo de Rendición o el puerto público de Banco. UI lee `simulacroNombre` desde las opciones de Rendición y conserva ID para consulta; Jest focalizado de Resultados aprobado con dato sintético. Integración de migración 027 pendiente.

## Planificación de resultados por sede · HU37
- [x] 11. Trazar sede y simulacro de la evaluación en contratos internos y resultados, preservando notas, escala 0–1000, cálculos y snapshots. Preservar historial sin procedencia como no clasificado; no inferir sede. CA-PR09, RF45. Rendición entrega sede inicial verificada; Resultados persiste sede nullable y ofrece filtro interno por simulacro/sede. Migración 034 rellena solo por coincidencia exacta de examen y sede explícita. Jest focalizado: 24 pruebas aprobadas; integración PostgreSQL aislada pendiente por falta de URL, registrada como tarea 12.
- [x] 12. Ejecutar `postgres-resultados-sede.integration.test.ts` en `evalua_net_test` para validar migración 034, backfill exacto y preservación no clasificada antes de actualizar Docker. Evidencia reportada por el usuario tras la exposición: integración PostgreSQL aislada aprobada; no se repitió en esta continuación. La migración 034 no se aplicó desde Codex a la base operativa.

### Evidencia de Transferencia DEMO 01 · 2026-12-12
- Marca y filtros de demo implementados para consultas propias, cierres, resultados, ranking/reportes, Excel y analítica; los agregados generales excluyen la demo y una consulta explícita de simulacro la identifica. Se añadió la migración 057 sin backfill de datos históricos.
- Suite PostgreSQL aislada: 1/1 PASS, 4.718 s; 6 suites/11 pruebas backend focalizadas PASS; build backend/frontend PASS; 5 suites/29 pruebas frontend PASS; contrato OpenAPI 1/1 PASS; `git diff --check` PASS. No repetir estas validaciones sin cambios relacionados.
- Evidencia manual anterior por usuario: Playwright de promoción 2/2 PASS (15.3 s, código 0), separado de la integración actual. No constituye validación visual del simulacro transferido.
- La migración/transferencia a la base habitual, HTTP real con JWT, despliegue de imágenes nuevas y revisión humana del resultado trasladado continúan pendientes de aprobación. No ejecutar cierre global artificial, ni publicar de nuevo. AC06 debe juzgarse sobre las pantallas/datos del destino cuando la transferencia se autorice.

### Evidencia de tarea 14 · 2026-12-13
Implementación, pruebas Jest, build y migraciones locales 060/061 están aprobados. Swagger expone la ruta y sin JWT devuelve 401. Evidencia adicional 2026-12-13: PDF descargado desde sesión AS abierto localmente; 100 preguntas, cinco alternativas y una clave marcada por pregunta. Las 100 claves consolidadas coinciden exactamente con las 100 claves del snapshot congelado (0 diferencias). El contenido está identificado como demostración y es sintético, por lo que no valida contenido académico real. El archivo descargado antes del arreglo contiene 14 páginas adicionales con solo pie de página. Se corrigió la paginación del adaptador y pasó 1 prueba focalizada más build backend; falta descargar y revisar la versión corregida desde el servicio y validar el recorrido autenticado del postulante. Mantener tarea abierta hasta cubrir esos puntos; no declarar AC-PR11 completo.

### Verificación del PDF corregido · 2026-12-13
El código corregido fue desplegado en Compose local y la prueba regresiva de paginación aprobó. La primera descarga de 28 páginas fue histórica y defectuosa (14 páginas adicionales solo con pie); no se usa como artefacto final. La descarga autenticada posterior y el cotejo final constan en la evidencia actualizada de la tarea 14.

### Verificación autenticada final · 2026-12-13
El postulante autorizado consultó DEMO 01 después del cierre global y descargó el PDF autenticado. El artefacto local `solucionario-d153af24-b60f-4569-a163-14593cadec7e (2).pdf` tiene 14 páginas A4; extracción de texto y render visual de las páginas 1 y 14 confirmaron contenido y resumen sin páginas vacías. La comparación de solo lectura con PostgreSQL verificó 100/100 claves iguales al snapshot; el snapshot conserva RF50, cinco alternativas por pregunta, cinco sustentos y una fórmula textual exportada. No contiene imágenes, por lo que no se esperaba imagen embebida. Esta es evidencia de demostración sintética, no de AC10 ni de calidad académica.

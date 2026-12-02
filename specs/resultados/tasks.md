# Tareas · Procesamiento de Resultados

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

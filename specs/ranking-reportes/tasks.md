# Tareas · Ranking y Reportes

### Simulacro semanal · integración futura
- [x] 14. Consumir solo resultados de simulacro semanal publicado/congelado; preservar filtros sede/simulacro, permisos, exportación, comparabilidad por ID y snapshots. El seguimiento semanal pertenece a Banco. RF50/53; CA-RR08. Validado: Ranking obtiene intentos desde Rendición y calificaciones desde Resultados; la proyección descarta divergencias de simulacro/sede, determina definitividad con el cierre global y no lee ni expone claves, preguntas o borradores. Pruebas focalizadas y regresión completa PASS; evidencia en PROGRESO.md.

- [x] 1. Elaborar el borrador SDD, trazar los criterios y registrar las decisiones pendientes.
- [x] 2. Registrar y aprobar las reglas de negocio de la SDD, con las dependencias sin fuente documentadas.
- [x] 3. Implementar clasificación, ámbitos y desempates aprobados con pruebas de dominio (CA-RR01).
- [x] 4. Adaptar los contratos públicos de integración y crear las migraciones y el repositorio de ranking (CA-RR01–02).
  - [x] 4a. Incorporar condición en Usuarios, altas individuales y masivas, gestión administrativa e instantánea en Rendición.
  - [x] 4b. Incorporar cierre general y coordinación concurrente con nuevos intentos.
  - [x] 4c. Incorporar asignaciones docentes y consulta pública interna.
  - [x] 4d. Implementar repositorio de ranking y adaptar las fuentes históricas y de resultados.
- [x] 5. Integrar el worker RabbitMQ, reintentos, concurrencia e idempotencia. Validar caché si se incorpora (CA-RR02).
- [x] 6. Implementar consulta autorizada y OpenAPI (CA-RR03).
- [x] 7. Implementar reportes, exportación, autorización y OpenAPI (CA-RR04).
- [x] 8. Validar flujos con Jest, Docker Compose, regresión, tiempos y cobertura (CA-RR05).
- [x] 9. Cerrar el módulo con evidencias y verificar [GitHub Actions para `5458167`](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45663589106).
- [x] 10. Limitar reportes docentes al único curso principal y sedes actualmente vinculadas; asegurar que desvinculación corte acceso futuro y snapshots históricos permanezcan intactos. Añadir pruebas de autorización y OpenAPI si cambia el contrato. RF34, RC15. También exige cuenta docente activa. Pruebas focalizadas incluidas en la regresión backend 65/65; build backend aprobado. HTTP local no verificable por `connect EACCES 127.0.0.1`.

Regresión consolidada posterior: Jest backend completo aprobó 119 suites y 569 pruebas; incluye rutas HTTP. La arquitectura quedó verificada sin importaciones desde el caso de uso de reportes hacia el módulo Usuarios; el caso de uso conserva su proyección de alcance estructural y el puerto real se inyecta en la composición.

### Adenda por pruebas manuales (pendiente)
- [x] 11. Simplificar la consulta docente de desempeño: curso principal único, filtro todas/una de sus sedes activas, simulacros legibles y límites de tema/pregunta por curso; conservar autorización y snapshots. HU32, RF38. La UI usa opciones de Banco filtradas por curso, curso propio de solo lectura y sedes vigentes de Usuarios; no admite curso arbitrario. Se conserva la ruta Ranking que valida curso/sede y snapshots. Prueba focalizada de UI y Jest backend de consultas aprobados; integración PostgreSQL de migración 027 pendiente bajo Banco 17.
  - Análisis de continuidad: la API `docente` ya exige cuenta activa, curso principal y sede activa, valida la sede solicitada y calcula desde snapshots sin reescribirlos. La interfaz aún permite elegir cualquier curso y escribir manualmente el ID del simulacro; no presenta filtro de sede.
  - Contratos aditivos: Usuarios ofrece solo nombres/IDs de sedes activas propias; Banco ofrece simulacros identificados por nombre y filtrados al curso docente. Ranking conserva la validación backend existente de curso/sede y snapshots.
  - Mostrar el nombre descriptivo en selectores de docente y administradores; conservar el ID interno para la consulta. La migración de nombres se define en la tarea Banco 17.
  - Estado revisado: el código y la prueba focalizada ya cumplen el alcance descrito; la frase anterior sobre controles todavía pendientes se conserva como historial de análisis, no como estado actual. AC06 humano e integración PostgreSQL de migración continúan pendientes.

## Planificación de ranking e informes por sede · HU37
- [x] 12. Adaptar filtros/agregados a simulacro y sede, comparar solo participantes de la misma evaluación y conservar permisos/exports. La proyección verifica simulacro y sede contra el intento histórico; las filas antiguas sin sede verificable no se atribuyen. CA-RR07, RF45. Pruebas focalizadas de dominio, módulo y rutas aprobadas (incluidas en 24 pruebas backend).

- [ ] 13. Diagnosticar las interrupciones RabbitMQ reportadas con alarma de memoria. La alarma `system_memory_high_watermark` indica presión de memoria y activa control de flujo del broker, pero no confirma por sí sola que origine los errores de conexión ni los fallos al actualizar ranking. El código actual reconecta consumidores tras cierre, usa colas durables y reconstruye trabajos desde pendientes persistidos; verificar con logs/códigos Rabbit y métricas del contenedor en Docker local. Docker daemon no disponible en la sesión, así que la causa de ejecución queda pendiente.

### Trazabilidad DEMO 01 · 2026-12-12
Se propagó `esDemostracion` para filtrar/rotular resultados. Consultas generales y exportaciones omiten el simulacro demo, mientras consultas explícitas lo incluyen y etiquetan; en Excel se muestra `DEMOSTRACIÓN`. Validación aislada en la tarea `specs/transferencia-demostracion/tasks.md`: ranking/participación/merit y exportación en el alcance Central; sin cambios al padrón habitual. Pendiente HTTP/JWT en destino Compose y despliegue tras autorización operativa.

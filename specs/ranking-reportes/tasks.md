# Tareas · Ranking y Reportes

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
- [ ] 11. Simplificar la consulta docente de desempeño: curso principal único, filtro todas/una de sus sedes activas, simulacros legibles y límites de tema/pregunta por curso; conservar autorización y snapshots. HU32, RF38.

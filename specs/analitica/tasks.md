# Tareas · Analítica del Estudiante

- [x] 1. Elaborar el borrador SDD, trazar criterios de aceptación y registrar fuentes y decisiones pendientes.
- [x] 2. Aprobar la SDD y registrar el alcance de RF12, la estrategia de actualización y las reglas académicas.
- [x] 3. Implementar y probar los contratos públicos indispensables para el historial y los metadatos aprobados (CA-AE01–02).
- [x] 4. Implementar y probar historial, evolución y desempeño individual por curso (CA-AE01–02).
- [x] 5. Implementar y probar la detección de debilidades y recomendaciones con ServicioIA (CA-AE03).
- [x] 6. Implementar las rutas autorizadas y sus esquemas OpenAPI (CA-AE04).
- [x] 7. Resolver RF12 en el módulo aprobado y verificar los alcances docentes (CA-AE05).
- [x] 8. Validar con Jest, cobertura, regresión y Docker Compose. Registrar evidencias y cerrar el módulo (CA-AE06). [CI de la implementación](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45702048073)
- [x] 9. Limitar agregados docentes al curso principal único y sedes actualmente vinculadas; bloquear consultas tras desvinculación, mantener datos históricos y respetar el alcance de administrador de sede. Añadir casos de autorización/API. RF34, RC15. También requiere cuenta activa. Pruebas focalizadas incluidas en la regresión backend 65/65; build backend aprobado. HTTP local no verificable por `connect EACCES 127.0.0.1`.

Regresión consolidada posterior: Jest backend completo aprobó 119 suites y 569 pruebas; incluye rutas HTTP. La arquitectura quedó verificada sin importaciones desde el caso de uso de Analítica hacia el módulo Usuarios; el caso de uso conserva su proyección de alcance estructural y el puerto real se inyecta en la composición.

### Adenda por pruebas manuales (pendiente)
- [ ] 10. Ajustar la interfaz de Analítica docente a curso principal único, simulacros autorizados y sedes vinculadas; mantener estadísticas y clasificación histórica por pregunta/tema, con vacíos claros. HU32, RF38.

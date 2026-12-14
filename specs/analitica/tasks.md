# Tareas · Analítica del Estudiante

### Simulacro semanal · integración futura
- [x] 12. Mantener analítica sobre resultados publicados y snapshot exacto del examen semanal; no consultar borradores, originales o claves; preservar historia, privacidad y filtros por curso/sede. RF50/53–54; CA-AE09. La API de Banco proyecta de `versiones_simulacro` únicamente metadatos visibles y una huella sin claves; la consulta histórica no lee el banco editable. Pruebas unitarias, PostgreSQL aislado, arquitectura y regresión completa PASS; evidencia en PROGRESO.md.
- [ ] 13. Mostrar porcentajes por curso y habilitar una recomendación DEMO explícita, owner-only y aislada; persistir el proveedor real sin inferirlo para registros anteriores. RF61/HU48, CA-AE10. Implementación, Jest, regresión y migración 061 aprobados; HTTP sin token al endpoint DEMO devuelve 401 y OpenAPI expone la ruta. Pendiente validar respuesta autorizada del titular DEMO 01 y revisar sus recomendaciones frente a evidencias académicas reales disponibles, sin generar datos ni llamar a Gemini.

- [x] 1. Elaborar el borrador SDD, trazar criterios de aceptación y registrar fuentes y decisiones pendientes.
- [x] 2. Aprobar la SDD y registrar el alcance de RF12, la estrategia de actualización y las reglas académicas.
- [x] 3. Implementar y probar los contratos públicos indispensables para el historial y los metadatos aprobados (CA-AE01–02).
- [x] 4. Implementar y probar historial, evolución y desempeño individual por curso (CA-AE01–02).
- [x] 5. Implementar y probar la detección de debilidades y recomendaciones con ServicioIA (CA-AE03).
- [x] 6. Implementar las rutas autorizadas y sus esquemas OpenAPI (CA-AE04).
- [x] 7. Resolver RF12 en el módulo aprobado y verificar los alcances docentes (CA-AE05).
- [x] 8. Validar con Jest, cobertura, regresión y Docker Compose. Registrar evidencias y cerrar el módulo (CA-AE06). [CI de la implementación](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45702048073)
- [x] 9. Limitar agregados docentes al curso principal único y sedes actualmente vinculadas; bloquear consultas tras desvinculación, mantener datos históricos y respetar el alcance de administrador de sede. Añadir casos de autorización/API. RF34, RC15. También requiere cuenta activa. Pruebas focalizadas incluidas en la regresión backend 65/65; build backend aprobado. HTTP local no verificable por `connect EACCES 127.0.0.1`.
- [x] 10. Mostrar nombres descriptivos de simulacro en historial, filtros y referencias analíticas cuando estén disponibles, sin reescribir snapshots ni cambiar métricas; respetar los permisos por perfil. HU33, RF39. Historial se enriquece mediante puerto de Banco; OpenAPI expone el campo opcional y snapshots/métricas permanecen sin cambios. Jest focalizado de caso de uso aprobado; build backend aprobado. Integración de migración 027 pendiente.

Regresión consolidada posterior: Jest backend completo aprobó 119 suites y 569 pruebas; incluye rutas HTTP. La arquitectura quedó verificada sin importaciones desde el caso de uso de Analítica hacia el módulo Usuarios; el caso de uso conserva su proyección de alcance estructural y el puerto real se inyecta en la composición.

### Adenda por pruebas manuales (pendiente)
- [x] 10. Ajustar la interfaz de Analítica docente a curso principal único, simulacros autorizados con nombre descriptivo y sedes vinculadas; presentar nombres en filtros/historial y mantener estadísticas, clasificación histórica y vacíos claros. HU32/HU33, RF38/RF39. Se probaron filtros docente por curso derivado, nombre/ID de simulacro, tema, pregunta y sedes propias; administrador general conserva sus filtros permitidos. Jest frontend focalizado aprobado y E2E de historial con nombres sintéticos aprobado en escritorio/móvil (2/2). AC06 humano sigue pendiente.

## Planificación de analítica por sede · HU37
- [x] 11. Aplicar filtros/agregados históricos por sede, curso y simulacro dentro del alcance autorizado; preservar snapshots, recomendaciones, escala y registros no clasificables. Validar cada resultado contra el intento exacto y no mezclar simulacros. CA-AE08, RF45. Jest focalizado de caso de uso y composición aprobados (incluidos en 24 pruebas backend).

### Trazabilidad DEMO 01 · 2026-12-12
El historial rotula los resultados demo pero no los agrega a las tendencias generales por curso ni a insumos de recomendaciones; la consulta explícita por simulacro conserva el acceso marcado. Cobertura de módulo y PostgreSQL aislado anotados en `specs/transferencia-demostracion/tasks.md`. La base Compose habitual no fue modificada; pendiente migración/transferencia autorizada y HTTP/JWT real.

### Evidencia de tarea 13 · 2026-12-13
Implementación, pruebas y compilación están aprobadas; migración 061 aplicada en Compose local después de respaldo verificado. OpenAPI expone el endpoint y sin token responde 401. Tarea aún abierta para comprobar la respuesta autenticada del titular del simulacro DEMO y revisar pertinencia/procedencia; no hubo llamadas a Gemini real.

Evidencia parcial 2026-12-13: en la sesión AS se confirmó que el informe de DEMO 01 lleva marcador de demostración y el registro mantiene 220 puntos, 22 correctas, 78 incorrectas y 0 omitidas. La recomendación personalizada no se consultó como titular estudiante; permanece pendiente esa validación autenticada y la verificación del mecanismo/procedencia mostrado. Gemini real no fue habilitado.

### Verificación final con sesión del postulante pendiente · 2026-12-13
La validación autenticada del estudiante no se pudo realizar porque la sesión indicada por el usuario no apareció en las ventanas EVALUA-NET accesibles a esta ejecución. No se consultaron fortalezas/debilidades ni la recomendación como titular; tampoco se verificó su proveedor/procedencia. No se habilitó Gemini real. La tarea continúa abierta.
La configuración local está en `ANALITICA_IA=simulada`, que compone `ServicioIASimulado`; por lo tanto, no corresponde a Gemini real. Esta inspección de configuración no sustituye la comprobación de la respuesta autenticada ni sus recomendaciones para el postulante DEMO.

# Tareas · Rendición de Examen

- [x] 1. Elaborar el borrador SDD, criterios trazables e inventario de preguntas de negocio.
- [x] 2. Resolver las reglas pendientes y aprobar la SDD antes de codificar.
- [x] 3. Implementar entidades, reloj y contratos internos con pruebas (CA-RE01–CA-RE04).
- [x] 4. Implementar migraciones y repositorio PostgreSQL de intentos y respuestas definitivas (CA-RE02, CA-RE04).
- [x] 5. Implementar inicio y consulta de intento con los contratos de Usuarios y Banco (CA-RE01–CA-RE02).
- [x] 6. Implementar registro y sincronización temporal en Redis con control de tiempo y concurrencia (CA-RE03–CA-RE04).
- [x] 7. Implementar cierre, publicación recuperable en RabbitMQ y API interna de exámenes finalizados (CA-RE04–CA-RE05).
- [x] 8. Integrar rutas autenticadas, composición y OpenAPI (CA-RE01–CA-RE06).
- [x] 9. Validar recorridos y fallas con Docker Compose y ejecutar Jest con cobertura (CA-RE06).
- [x] 10. Cerrar el módulo con evidencias y registrar el estado de CI según autorización de push.
- [x] 11. Derivar condición MATRICULADO al congelar padrón cuando la membresía al ciclo abierto la prueba y el campo histórico es nulo; mantener valores explícitos y snapshots existentes. Validar alta, recuperación, vínculos, autorización por sede y cierre de ciclo. CA-RE07, RF33. Jest de ciclo/Usuarios 38/38 en cinco suites y Rendición `iniciar-examen.use-case.test.ts` 4/4; no se reescriben intentos existentes. PostgreSQL real queda pendiente por limitación de entorno.
- [x] 12. Incluir el nombre descriptivo en las opciones de simulacro del postulante, manteniendo ID, elegibilidad, estados y relaciones actuales. HU33, RF39; consumir el contrato público de Banco sin consultar sus tablas. El caso de uso recibe los nombres por puerto, después de conservar el filtrado de ciclos/intentados; OpenAPI y la opción tipada incluyen `simulacroNombre`. Jest focalizado del caso de uso y de UI aprobados; build backend/frontend aprobado. Migración 027 aún requiere integración aislada.

## Planificación de simulacros por sede · HU35
- [x] 13. Diseñar programación/disponibilidad por sede y curso; AS configura cantidades y no se publica hasta que todas las preguntas requeridas estén completas y validadas. Ingreso tardío solo dispone del tiempo restante hasta el fin programado. Documentar compatibilidad de duración con ventana, matrícula, intento único, congelamiento, recuperación, cierre y claves; conservar modalidades virtual e impresa. Diseño aprobado: vencimiento efectivo `min(inicio + duración, fin_programado)`, legados sin ventana/sede no habilitados por inferencia, alcance AG global/AS propio, metadatos por puerto Banco→Rendición, horario inmutable desde apertura. Implementación pendiente en task14; no se ejecutaron pruebas ni migraciones por tratarse del diseño.
- [ ] 14. Implementar la programación por sede y disponibilidad desde el servidor; persistir ventanas sin backfill arbitrario, aplicar el vencimiento efectivo acotado, conservar padrón/intento/snapshot, exponer contrato Banco→Rendición y actualizar OpenAPI. Añadir pruebas focalizadas de roles, límites horarios, ingreso tardío, publicación completa y preservación de intentos. No aplicar migración operativa.

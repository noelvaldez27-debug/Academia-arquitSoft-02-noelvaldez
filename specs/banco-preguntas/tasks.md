# Tareas — Banco de Preguntas

> Especificación en spec.md. Implementar en orden, con pruebas Jest para cada tarea de código.

- [x] 1. Elaborar la SDD a partir del análisis, ADR, C4 y diseño interno. Registrar las reglas pendientes de confirmación.
- [x] 2. Confirmar el alcance funcional y los criterios pendientes. Alinear los permisos de gestión con el análisis y C4. Resolver los requisitos de configuración que necesita Rendición.
- [x] 3. Crear las cuatro capas, la raíz de composición, las entidades y los puertos de repositorio. Probar reglas y transiciones.
- [x] 4. Crear migraciones SQL y repositorios PostgreSQL de preguntas, separatas y propuestas. Validar que aprobar e incorporar al banco sea una operación atómica.
- [x] 5. Implementar la gestión directa del banco por curso, con JWT, roles de Usuarios, endpoints y OpenAPI.
- [x] 6. Implementar la subida de separatas con validación, almacenamiento local mediante AlmacenArchivos y publicación confiable de SeparataSubida. Documentar el endpoint.
- [x] 7. Implementar extractores por formato y extender ServicioIA de forma compatible para lectura multimodal. Incorporar el adaptador Gemini y actualizar el simulado para las pruebas.
- [x] 8. Implementar el worker RabbitMQ con reintentos y persistencia idempotente de propuestas. Verificar estados y errores de extracción.
- [x] 9. Implementar consulta de estado, revisión, corrección, aprobación y descarte. Documentar endpoints y validar acceso.
- [x] 10. Exponer la API pública de Banco de Preguntas para Rendición y Resultados, con el alcance confirmado en la tarea 2.
- [x] 11. Validar el flujo completo con Docker Compose, PostgreSQL y RabbitMQ reales e IA simulada. Contrastar las respuestas con OpenAPI.
- [x] 12. Ejecutar Jest con cobertura, registrar evidencias y verificar GitHub Actions tras la publicación autorizada.

## Adenda aprobada de noviembre de 2026 · HU28/HU29

- [x] 13. Incorporar e inicializar idempotentemente el catálogo oficial de 17 cursos, cotejándolo con IDs y referencias existentes; normalizar nombres canónicos inequívocos y abortar ante alias/conflictos no resueltos sin perder preguntas, temas, separatas o snapshots. Exponer consulta a todos los perfiles autorizados y gestión solo AG. CA-BP07, RF32. Migración 025, consulta oficial paginada, contrato y pruebas unitarias implementados. Evidencia PostgreSQL real aportada por el usuario en `evalua_net_test`: `catalogo-oficial-cursos.integration.test.ts` PASS; la ejecución combinada de migraciones 025/026 aprobó 2/2 suites y 5/5 pruebas en 7.854 s. Se verificó preservación de IDs/referencias sintéticos y rollback ante referencia sin mapeo. Sin cambios en base operativa.
- [x] 14. Ajustar las asignaciones docentes para un solo curso principal y vínculos docentes-sede múltiples; permitir que AS administre únicamente su sede, y que AG gestione el curso y todos los vínculos. No resolver datos múltiples de forma arbitraria. CA-BP08, RF34. La gestión reside en Usuarios; Banco consulta el puerto público. Backend focalizado incluido en 65/65 pruebas.
- [x] 15. Aplicar autorización por curso/sede al Banco y sus lecturas/escrituras docentes, conservar el banco compartido y actualizar OpenAPI/tests de integración. CA-BP08, RF34, RC15. Código y pruebas sintéticas verifican que solo un docente activo con curso y vínculo vigente obtiene acceso; sin vínculo o inactivo se deniega. `contrato-openapi.test.ts` aprobó 2/2 pruebas HTTP, incluyendo distinción de permisos AG/AS/docente y rutas protegidas; el fixture inyecta `ServicioConsultaUsuarios` y alcance activo. Build backend aprobado.

Antes de la tarea que corresponda, registrar decisiones sobre el contrato de adjuntos, los extractores, la fiabilidad del consumidor y cualquier dependencia o variable de entorno nueva. No incluir claves o datos reales en las pruebas ni usar Gemini en CI.

### Adenda por pruebas manuales (pendiente)
- [x] 16. Mostrar el curso único del docente como lectura en Separatas, ocultar selector general y rechazar en backend un curso manipulado, sin afectar la gestión del catálogo por AG. RF38, CA-BP08. Banco expone `GET /api/banco-preguntas/mi-curso` solo al docente autenticado; consulta el puerto público de Usuarios y el catálogo oficial. La interfaz limita el historial al curso asignado y oculta selector/búsqueda de catálogo al docente; AG conserva catálogo completo. Casos de uso 13/13 en 2 suites, UI 2/2, contrato HTTP/OpenAPI 2/2 y compilaciones backend/frontend aprobadas. Pruebas con actores y datos sintéticos; no se aplicaron migraciones ni se usó PostgreSQL/Docker.
  - Contrato acordado: `GET /api/banco-preguntas/mi-curso`, solo docente autenticado; obtiene alcance por el puerto público Usuarios y nombre oficial por el catálogo de Banco. Sin parámetros de curso, tablas nuevas ni dependencias.
- [x] 17. Añadir un nombre descriptivo obligatorio a la configuración de simulacro y una migración compatible que asigne nombres de transición a los registros previos, preservando IDs, preguntas, intentos y resultados. Actualizar el formulario/listado AG y OpenAPI; no alterar el flujo de examen. HU33, RF39. Migración 027 e integración aislada sintética aprobadas por el usuario en `evalua_net_test`: `nombres-simulacro.integration.test.ts` PASS, CA-BP09, 1/1 suite y 1/1 prueba (182 ms; total 3.221 s), PostgreSQL healthy y variables temporales eliminadas. Se preservaron IDs y contenido de configuración/snapshot; no se aplicó a la base operativa. Jest backend previo 35/35 en 11 suites, contrato Banco/OpenAPI 2/2 y build aprobados.
- [x] 18. Ofrecer al docente autenticado opciones paginadas de simulacros por curso principal, mostrando nombre, duración y cantidad de preguntas del curso; no exponer preguntas ajenas ni IDs internos innecesarios. Conservar el catálogo general AG. HU32, RF38/RF39. Casos de uso y repositorio incluidos en la regresión focalizada; la consulta proyecta únicamente metadatos del curso docente. La verificación PostgreSQL depende de task17 y queda agrupada con su integración.

## Planificación de revisión funcional por sede · HU34/HU36
- [ ] 19. Diseñar aislamiento lógico del banco por sede y una ruta separada para entregas confidenciales de preguntas; modelar original/versiones, estados y revisión con trazabilidad. Preservar catálogo compartido, datos históricos y procesamiento asíncrono existente. CA-BP10/BP11. La extracción externa, formatos/claves y permiso de revisión requieren las decisiones registradas en análisis.
- [ ] 20. Diseñar cuadernillo único imprimible sin claves, con permisos por sede, preservación de contenido gráfico y evaluación de una opción de generación compatible con dependencias existentes. CA-BP12. No añadir dependencia antes de aprobar formato y viabilidad.

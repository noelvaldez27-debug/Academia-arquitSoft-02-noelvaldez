# Tareas del frontend

## Planificación

- [x] P1. Auditar repositorio, análisis, C4, ADR, SDD y contratos. Entregar especificación, inventario y propuesta para aprobación.

## Fase 0 · Fundamentos

- [x] F0.1. Registrar aprobación de la especificación y resolver el alcance de las referencias conocidas. Preparar SPA React/TypeScript/Tailwind, rutas base, estructura y compilación reproducible.
- [x] F0.2. Preparar marco accesible, componentes de formulario, carga/error/vacío, cliente REST, fixtures y ejecución local Compose/nginx. Verificar navegación directa, proxy y prueba de humo sin IA real.
- [x] F0.3. Parametrizar el proxy Nginx del frontend para Render: backend HTTPS por variable, DNS del runtime, SNI/Host y verificación de certificado; conservar `/api/`, SPA y Compose local. Evidencia (2026-12-04): imagen Docker construida, `nginx -t` aprobado con config local y Render, Compose config válido y proxy HTTP en red efímera con backend sintético preservó `/api/prueba?limite=2`. Despliegue/HTTP al backend público siguen pendientes.

## Fase 1 · Gestión de Usuarios (depende de F0)

- [x] F1.1. Implementar login, cambio inicial, cuenta, expiración y guardas por rol y sede. Verificar sesión revocada y acceso directo.
- [x] F1.2. Implementar sedes, altas, padrón de usuarios, condición, archivo, reactivación y ciclos. Verificar los permisos de ambos administradores.
- [x] F1.3. Implementar Excel normal y de nuevo ciclo, estados por fila y entregas temporales. Verificar test de un uso y recuperación de ID e historial.

- [x] F1.C. Consolidar búsqueda PostgreSQL y pruebas web, revisar historial saliente e incorporar frontend a CI. Publicar y verificar CI antes de la Fase 2.
- [x] F1.4. Compactar y paginar el padrón de estudiantes desde PostgreSQL con filtros combinables y alcance de sede; 25 por defecto y tamaños 10/25/50/100. Trazabilidad: HU23, RF27, CA-U15/16.
- [x] F1.5. Usar diálogos accesibles para detalles, registro, restablecimiento, historial y archivo; conservar el conjunto actual de acciones y reglas. Trazabilidad: HU24, RF28, CA-U16–U18.

### Adenda aprobada HU25–HU29

- [x] F1.6. Completar gestión de administradores con tabla, búsqueda/estado/paginación, sede, alta y detalles en ventanas; acciones solo autorizadas y paridad por sede. RF29/RF30, CA-U19/U21. Implementada como task46 de Usuarios. Evidencia ya registrada: backend 34/34 en 2 suites; frontend `gestion.test.tsx` 3/3; builds backend/frontend aprobados; fixtures sintéticos verificaron Hana/Urin/Central, filtros, alta y cambio de estado autorizado. No se ejecutaron E2E, PostgreSQL real ni pruebas manuales para task46.
- [x] F1.7. Completar interfaz de ciclo con detalle accesible, definiciones de métricas, estadísticas reales y filtradas, navegación al padrón conservando ciclo/sede; controles de crear/cerrar solo AG y diálogos responsivos. RF31, CA-U20/U22/U23. Validación enfocada: Jest de gestión y aplicación 21/21; compilación TypeScript/Vite aprobada. Sin E2E ni validación manual en esta tarea.
- [x] F1.8. Añadir Gestión de Docentes al menú AG/AS, formularios y detalles con curso oficial inicial, consulta/edición posterior de curso solo AG, sedes autorizadas y acciones de vínculo por permisos; aislamiento AS aplicado por el servicio, búsqueda y tabla compacta. Reutilizar el curso al vincular un DNI existente sin rotar credenciales. RF32/RF34, CA-U25/U26. Validación focalizada previa: `gestion.test.tsx` 8/8 y build aprobado. La regresión backend consolidada posterior aprobó las suites HTTP; Playwright consolidado verificó el destino Docentes para AG/AS en escritorio y móvil.
- [x] F1.9. Quitar condición manual en altas y presentar estado de cuenta, matrícula y ciclo como conceptos distintos; mostrar MATRICULADO solo con evidencia de membresía, limpiar mensajes y secretos al abandonar contexto. RF30/RF33, CA-U20/U24. Jest de gestión 6/6; compilación TypeScript/Vite aprobada.

- [x] F1.4a. Adenda al padrón: página inicial 15, tamaños 10/15/25/50/100, orden PostgreSQL A–Z por nombre completo con ID secundario; tabla de altura limitada con scroll interno, cabecera fija, paginación debajo y uso amplio/responsivo del ancho. Conservar filtros y acciones aprobados. Trazabilidad: HU23, RF27, AC09, CA-U15/U16.

Regresión posterior de F1.4/F1.5: Jest frontend completo 50/50 en 12 suites y compilación aprobada en esta sesión. Las pruebas de Playwright contienen simulaciones/selectores actualizados para opciones autorizadas, parámetros de paginación y diálogos; no se ejecutaron.

Seguimiento E2E: el usuario informó 28/32 pruebas Playwright, con cuatro fallos (dos recorridos en escritorio y móvil). Se corrigieron los recorridos de credenciales e inscripción para cerrar la ventana modal de historial, verificar foco, abrir y limitar selectores al diálogo de alta y completar el ciclo requerido. La ejecución focalizada en esta sesión no emitió reporte tras iniciar el servidor de vista previa y se interrumpió; la validación E2E sigue pendiente, no aprobada.

Seguimiento focalizado posterior: el usuario reportó 0/4; el historial se cerraba, pero `Ventana` no devolvía explícitamente el foco a su botón abridor. Se implementó restauración al cerrar y se añadió prueba Jest. El ciclo era visible y estaba presente en el mock de opciones autorizado; se corrigió el localizador del E2E para usar el combobox por nombre accesible. Jest frontend 51/51 y build aprobados localmente. El intento Playwright Chrome no avanzó del inicio del servidor de vista previa en 50 segundos y fue interrumpido; resultado E2E permanece pendiente.

Revisión siguiente tras 0/4 del usuario: la causa de foco persistente estaba en que carga y resultado del historial desmontaban/montaban distintas instancias modales. La interfaz conserva ahora una sola instancia durante toda la petición; una prueba de integración con promesa diferida verifica identidad del `<dialog>` y retorno de foco. Los selectores de confirmación de condición y archivado usan nombre exacto. La revisión añadida de ambos recorridos cubre condición visible, archivado/recuperación y restablecimiento con entrega única. Validaciones posteriores a estos cambios quedan por ejecutar; E2E no está aprobado.

## Fase 2 · Banco de Preguntas (depende de F1)

- [x] F2.1. Implementar cursos, temas, asignaciones, preguntas y configuración de simulacros. Verificar permisos, orden y edición.
- [x] F2.2. Implementar separatas, autorización, estado y revisión. Verificar formatos, procesamiento simulado, error y aprobación por propietario.

- [x] F2.C. Consolidar las pruebas de preguntas y propuestas, revisar el historial y publicar con CI antes de Rendición.
- [x] F2.4. Añadir nombre descriptivo obligatorio a la configuración de simulacro, migrar registros existentes de forma compatible y mostrar nombres en el formulario y listado AG. HU33, RF39. Formulario/listado, validación requerida y OpenAPI implementados; Jest de simulacros 2/2, integración PostgreSQL real de 027 1/1 (evidencia del usuario), compilaciones backend/frontend aprobadas y E2E de creación/listado con nombre 2/2 (escritorio/móvil, parte del total E2E 6/6).

## Fase 3 · Rendición (depende de F1 y F2)

- [x] F3.1. Implementar habilitación, acceso, reanudación y ambas modalidades. Verificar elegibilidad, versión congelada y cronómetro.
- [x] F3.2. Implementar persistencia local y sincronización por revisiones, finalizar y mostrar estados del cierre general. Verificar AC07 en conexión intermitente, caducidad, recarga y sesión expirada.
- [x] F3.3. Mostrar el nombre descriptivo del simulacro en el listado/selector del postulante, preservando el ID para iniciar o reanudar el intento. HU33, RF39. Prueba focalizada de Rendición comprueba nombre legible y envío del ID interno al iniciar; build aprobado. E2E de Rendición pasó en escritorio y móvil (2/2).

## Fase 4 · Procesamiento de Resultados (depende de F3)

- [x] F4.1. Implementar nota propia y sondeo controlado. Verificar pendiente, puntaje cero, desglose, autorización y tiempo visible local.
- [x] F4.2. Mostrar el nombre del simulacro en el selector y detalle de calificación del postulante sin cambiar resultados ni cálculo. HU33, RF39. Jest focalizado comprueba nombre en selector y detalle y conserva ID/consulta y puntaje; build aprobado.

## Fase 5 · Ranking y Reportes (depende de F2–F4)

- [x] F5.1. Implementar posición propia y ranking administrativo. Verificar publicación, filtros y privacidad.
- [x] F5.2. Implementar reportes por perfil y exportaciones. Verificar padrón desconocido, tasa cero, restricciones y descargas.

## Fase 6 · Analítica (depende de F2 y F4; reutiliza filtros y tablas de F5)

- [x] F6.1. Implementar historial, gráficos, agregados y recomendación. Verificar accesibilidad, datos históricos, permiso docente y casos sin evidencia.
- [ ] F6.2. Ejecutar recorridos de los seis módulos, evaluación AC06 y pruebas de navegador, diseño adaptable y accesibilidad. Registrar evidencias, brechas y preparación para la integración final. La tarea 8 de validación de backend mantiene su planificación separada.
  - [x] F6.2a. Validar el ciclo sintético integral, navegación por rol, OpenAPI y regresión local.
  - [x] F6.2b. Registrar cobertura, mediciones preliminares, brechas y protocolo AC06.
  - [ ] F6.2c. Incorporar los resultados reales de AC06 y verificar su criterio de aceptación.

### Validación consolidada de mejoras de Usuarios/Docentes

Playwright afectado (`usuarios.spec.ts`, `navegacion.spec.ts`, `banco.spec.ts`): primer resultado 14/18, con cuatro fallos por un conteo de menú obsoleto tras añadir Docentes a AG/AS. Actualizada la lista de destinos para incluir y recorrer Docentes; repetición aprobada 18/18 en 32.4 s (escritorio y móvil). Los tres recorridos de usuarios y ambos de Banco aprobaron en ambos perfiles de viewport. El historial de fallos permanece arriba.

Evidencia E2E previa aportada por el usuario se conserva: 32/32 Playwright, 16 escritorio y 16 móvil. Las pruebas usan API simulada/datos sintéticos. AC06 humana y AC03 de capacidad siguen pendientes.

## Mantenimiento de pruebas E2E

- [x] E2E.1. Hacer exactos los selectores de etiqueta de contraseña para evitar colisión con el botón accesible de mostrar/ocultar; conservar cobertura Playwright de escritorio y móvil.

Validación posterior a la corrección del ciclo de vida: Jest frontend completo 51/51 en 12 suites, build aprobado y pruebas focalizadas de gestión/controles 3/3. Playwright se intentó una vez, pero el proceso quedó sin informar el inicio de Chrome ni resultados y se interrumpió tras 30 segundos; sigue pendiente.

Seguimiento de aceptación informado: Playwright focalizado 0/4. Se corrigió el localizador ambiguo del valor temporal, manteniendo su estado inicial oculto, y se cubrieron mostrar/ocultar, borrado y solicitud única. Se corrigió la regresión de condición causada por `Selector` controlado sin `onChange`; el valor elegido ahora se conserva y se prueba el cuerpo exacto tras confirmar. Jest focalizado de gestión/controles 3/3, Jest frontend 51/51 y build aprobados. E2E sigue pendiente; no se ejecutó en esta revisión.

Validación E2E final confirmada por el usuario desde PowerShell con Chrome: focalizada 4/4 (12.1 s), completa 32/32 (39.1 s), escritorio 16/16 y móvil 16/16. El subconjunto focalizado está contenido en las 32 pruebas. La pendiente E2E para F1.4/F1.5 queda resuelta. Las pruebas automatizadas usan fixture sintético y API simulada; no son pruebas manuales del sistema real. AC06 y AC03 siguen pendientes. El historial de corridas fallidas y sus correcciones se conserva arriba.

Nota de integración UI/API: `gestion.tsx` solicita sedes, ciclos y `/estudiantes/opciones` en `Promise.all`; el 500 de esta última impide completar la carga de opciones y el cliente compartido muestra el mensaje genérico. La causa se corrigió en SQL backend. No se cambió la interfaz. El flujo frontend se debe verificar manualmente después de validar PostgreSQL; esa validación aún está pendiente.

Validación de F1.4a: Jest focalizado 17/17 en 2 suites y compilación TypeScript/Vite aprobada. Se verifican tamaño inicial y opciones, altura/scroll/cabecera fija y paginación fuera del contenedor desplazable. No se ejecutó Playwright para esta adenda.

### Adenda · observaciones manuales de docentes/ciclos (pendiente de implementación)
- [x] F1.10. Ajustar detalle del ciclo, navegación al padrón y condición de estudiante de solo lectura, aplicando filtros reales y permisos. HU30, CA-U27/U28, RF33/RF35.
  - Evidencia por Usuarios 53/54: Jest focalizado de gestión 9/9 y builds frontend/backend; condición de lectura y endpoint heredado sin UPDATE, OpenAPI deprecated. La cobertura de filtros y navegación se registró en task53. No sustituye la validación humana AC06.
- [x] F1.11. Completar filtros y tabla compacta de docentes; corregir la ruta de vínculo; alta AG multisedes; errores seguros dentro de diálogos y acciones conforme al perfil. HU31, CA-U29/U30, RF34/RF36/RF37.
  - [x] Subparte de Usuarios 55: filtros de curso/estado, resumen de curso/sedes, privacidad de fila, acciones en Detalles y rutas `/docentes` verificadas con Jest focalizado y compilaciones.
  - [x] Usuarios 56: alta AG con selección múltiple, AS con sede derivada, errores dentro del diálogo y retención del formulario; Jest gestión/cliente REST 17/17, builds aprobados. El Supertest focalizado de registro docente pasó 2/2.
- [x] F1.12. Administrar el tipo de cada vínculo docente-sede: captura en alta/vinculación, filtro, visualización, clasificación explícita de legados y cambio autorizado. RF40, CA-U31/U32.
  - [x] Evidencia: formulario general captura tipo por sede y AS asigna solo la propia; la tabla filtra por tipo; Detalles permite clasificar vínculos pendientes y cambiar tipos existentes, limitado al alcance recibido del backend. Jest focalizado de gestión 11/11 y regresión de clasificación 1/1; build frontend aprobado. Sin E2E ni prueba manual. Migración 028 y su integración PostgreSQL siguen pendientes de validación aislada.
  - Validación PostgreSQL real de persistencia multisedes aún pendiente por falta de `USUARIOS_TEST_DATABASE_URL`; no se registra como aprobada. AC06 humano continúa pendiente.
- [x] F2.3. Restringir la UI docente de Separatas al curso principal, de solo lectura, conservando el flujo completo de AG. HU32, RF38, CA-BP08. UI focalizada 2/2; el contrato de acceso y el rechazo de curso manipulado están verificados en Banco 16.
- [x] F5.3. Simplificar Desempeño del grupo con curso único, simulacros seleccionados por nombre y filtro todas/una de las sedes propias; aplicar nombres en reportes administrativos donde haya selector, conservando filtros backend. HU32/HU33, RF38/RF39. Jest focalizado cubre selector descriptivo, curso fijado, sedes y ruta de filtro. AC06 humano permanece pendiente.
- [x] F6.3. Alinear Analítica docente a curso, sedes y simulacros autorizados; mostrar nombres de simulacro en filtros e historial y conservar datos históricos/vacíos visibles. AC06 queda pendiente de evaluación humana. HU32/HU33, RF38/RF39. Jest focalizado cubre permisos/opciones y parámetros de curso, simulacro, tema, pregunta y sede; E2E del historial con nombres ficticios aprobó en escritorio y móvil (2/2); no altera datos históricos. AC06 humano permanece pendiente.

## Planificación de cambios aprobados por sede · ejecución posterior a decisiones
- [x] F2.5. Implementar interfaz responsive de entregas/revisión docente y gestión de selección por curso/simulacro, con estados reales, alcance AG/AS y sin asumir correcta la extracción. RF40–42, CA-BP10–12. Incluye clave correcta ingresada por el docente, revisión/rechazo, descarga del original autorizada, selección explícita exacta, publicación confirmada y seguimiento asíncrono. Jest focalizado 2/2, compilación frontend aprobada; datos sintéticos y API simulada. Playwright y revisión humana pendientes.
- [x] F3.4. Diseñar configuración/programación/publicación por sede, respetando permisos, ventana horaria y estados validados por backend. RF43. AG asigna sede al crear; AG/AS programan en su alcance; cuota y selección validada permanecen en Entregas. Evidencia: Jest UI 3/3, Playwright `e2e/banco.spec.ts` 4/4 (13.9 s; escritorio 2/2, móvil 2/2; API simulada), PostgreSQL aislado de programación/snapshot 2/2, HTTP Rendición 2/2, contrato OpenAPI 2/2 y compilaciones backend/frontend aprobadas. Se actualizaron fixtures para reflejar `sede_id` preexistente y mocks con sede/ventana coherentes. AC06 humana y aplicación operativa de migración siguen pendientes.
- [x] F5.4. Completar descarga/presentación del cuadernillo por sede y resultados/ranking con filtros autorizados; verificar ausencia de claves y alcance. La UI expone descarga PDF para AG/AS y reportes filtrados. Evidencia: `ranking.test.tsx` 5/5; Playwright Banco, cuatro escenarios ya aprobados y nuevo recorrido de descarga de administrador de sede 2/2 (escritorio/móvil), con API sintética; la UI solicita el endpoint del simulacro y descarga `cuadernillo.pdf`. Las pruebas existentes de repositorio verifican consulta acotada por sede y ausencia de claves; `pdfkit-generador-cuadernillo.test.ts` valida PDF real sintético sin clave/solución. El primer recorrido nuevo falló por localizador E2E obsoleto (`getByLabel`), corregido a rol/nombre accesible; repetición focalizada 2/2 PASS. No sustituye la evaluación humana AC06 de usabilidad/visual.
- [x] F6.4. Alinear analítica y navegación con la sede y simulacro autorizados, preservando historial y estados vacíos. RF45. La tabla por curso, tema y pregunta presenta el nombre oficial del catálogo cuando está disponible y conserva el ID como respaldo para datos históricos/no catalogados. Se reutilizan opciones existentes por perfil; no cambian filtros, métricas ni permisos. Jest focalizado de analítica 6/6 aprobado; E2E de navegación e historial con nombres estaba aprobado previamente; AC06 humana sigue pendiente.
- [x] F7.1. Documentar el sistema de diseño institucional reutilizable en `docs/frontend/sistema-diseno.md` y crear Skill personal `evalua-net-ui`; reutiliza tokens/componentes existentes y conserva WCAG 2.2 AA como objetivo, sin afirmar conformidad ni sustituir AC06. Catálogo Skill no refrescable en esta sesión; guía versionada disponible como alternativa.
- [x] F2.6. Mostrar en la revisión docente las advertencias seguras de elementos visuales que no se pudieron asociar durante la extracción; permitir consultar el original y usar los controles de corrección existentes. `entregas.test.tsx`: 2/2 PASS y compilación frontend aprobada. No se modificó navegación ni se rediseñaron pantallas; AC06 humana sigue pendiente. La revisión E2E de navegación por cuatro roles no obtuvo resultado porque Chrome no inició/emitió salida en el entorno; no se declara aprobada.

F2.5 fue autorizada e implementada tras aprobarse las reglas de Banco 19 y los contratos OpenAPI. F3.4 y F5.4 están verificadas técnicamente; F6.4 está implementada. F6.2c/AC06 requiere evaluación humana y no se sustituye con pruebas automatizadas. Los controles de UI nunca reemplazan la autorización del servidor.

- [x] E2E.2. Actualizar los recorridos de navegación de los cuatro roles conforme a rutas reales y permisos, y el flujo AS de registro, matrícula derivada, consulta y archivado lógico. Las simulaciones devuelven contratos reales y conservan el alcance por sede. Playwright Chrome focalizado: 12/12 PASS (4 roles + credenciales/restablecimiento + ciclo/matrícula/archivado, escritorio y móvil).

### Incidencias Sprint 3 observadas
- [x] F7.2. Mostrar en Detalles de administrador los errores seguros de desactivación/reactivación, reflejar el resultado y recargar el padrón; habilitar accesos del panel Estudiantes a registro/importación/historial mediante rutas existentes. CA-U33/U34; respetar sistema de diseño y límites AS. Jest focalizado `gestion.test.tsx` y compilación frontend aprobados; backend incrementa `version_sesion` ante cambio real de estado.
- [x] F7.3. Verificar el uso del endpoint protegido de simulacros docentes y ofrecer estado vacío/error distinguible, manteniendo sede titular y curso asignado. CA-BP14. La ruta ya era correcta; la consulta solo muestra simulacros no publicados con cupo para el curso. Jest focalizado `entregas.test.tsx` y compilación frontend aprobados. No se confirmó por qué la configuración reportada no aparecía en Render.
- [x] F7.4. UI administrativa para elegir banco/PDF, cargar/seguir, revisar y corregir propuestas, asignar curso/clave, abrir original y previsualizar antes de programar/publicar. Jest `entregas.test.tsx` 5/5 y build frontend PASS. Añadido E2E focalizado para validación, descarga, selección y publicación; `playwright --list` reconoce escritorio/móvil. La ejecución de navegador no produjo resultado en esta sesión; validación manual AC06 permanece pendiente.


La versión estable oculta por defecto el modo administrativo PDF hasta completar sus validaciones. El componente conserva el flujo bajo opt-in para pruebas; la publicación estándar desde el banco continúa visible. No declarar OCR ni flujo PDF administrativo completo como aprobado.

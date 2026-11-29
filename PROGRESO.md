# PROGRESO.md

## Estado actual
- Fase 1 (documentación): terminada. Análisis de sistema actualizado con las decisiones del Sprint 2 y 3 y con el alcance por sede del módulo 1
- Fase 2 (desarrollo): base y seis módulos del backend implementados y validados funcionalmente. La validación integral de la arquitectura, los atributos de calidad y las pruebas de carga del Sprint 2 siguen pendientes.
- Sprint 2 abierto: implementar y validar los 6 módulos del backend y desarrollar y verificar localmente la aplicación web (ver `docs/sprint-2.md`)
- Sprint 3: integración final y despliegue en AWS (ver `docs/sprint-3.md`). En pausa

## Módulos
| # | Módulo | Estado |
| --- | --- | --- |
| 0 | Base del proyecto (Dockerfile, docker-compose, .env.example, CI con Jest) | terminado |
| 1 | Gestión de Usuarios | en curso (tareas 37–49 implementadas; quedan 50–52; Sprint 2 abierto) |
| 2 | Banco de Preguntas | terminado (12 de 12 tareas) |
| 3 | Rendición de Examen | terminado (10 de 10 tareas) |
| 4 | Procesamiento de Resultados | terminado (9 de 9 tareas) |
| 5 | Ranking y Reportes | terminado (9 de 9 tareas) |
| 6 | Analítica del Estudiante | terminado (8 de 8 tareas) |
| - | Validación de carga k6 | 3 VU conformes, 50 VU con incumplimiento; tarea 8 abierta |
| - | Aplicación web (`frontend/`, React + Tailwind) | F1.4/F1.5 implementadas y validadas localmente; Sprint 2 abierto |

## Decisiones ya tomadas (no reabrir sin avisar al usuario)
- Nadie se registra solo: las cuentas las crea siempre un administrador (RC09)
- Hay tres roles: postulante, docente y administrador. El administrador tiene dos niveles: el Administrador general (uno solo, con todas las sedes) y los Administradores de sede (varios por sede, que trabajan solo con su sede)
- Las sedes son Hana, Urin y Central. Cada sede tiene sus propios estudiantes y administradores. Las sedes se guardan en una tabla, no en el código (AC05)
- Cada estudiante se registra con nombre, DNI, sede y carrera (RF10 pide rankings por carrera y por sede)
- Postulantes y docentes usan el usuario dni@sofia.edu y su DNI como contraseña inicial, guardada con hash (RF02, RF19, RC09). Los administradores tienen correo y contraseña inicial definidos por quien crea la cuenta (excepción a la regla del DNI)
- Los docentes los registra solo el Administrador general (HU14, RF19, RC09)
- El Administrador general (único) se crea con un script de arranque (seed), usando variables de entorno sin valores de respaldo
- Los usuarios no se borran: se desactivan y se pueden reactivar
- El cambio de contraseña es opcional para todos; los administradores pueden cambiar su correo
- El registro de estudiantes puede ser de uno en uno o con una carga masiva desde Excel (.xlsx), que se procesa en segundo plano (ADR-016). Las tablas se crean con migraciones SQL, sin ORM (ADR-015)
- IA: capa gratuita de Gemini detrás de la interfaz `ServicioIA`; las imágenes se leen con el mismo modelo, sin OCR aparte (ADR-010, ADR-011)
- Archivos: interfaz `AlmacenArchivos`; disco local en el Sprint 2 y Amazon S3 en el despliegue (ADR-012)
- Despliegue en AWS con una instancia EC2 y docker-compose; Kubernetes y los servicios administrados quedan como objetivo de producción (ADR-013)
- Aplicación web con React + Tailwind, en `frontend/`, fuera de `src/modules/` (ADR-014)
- En pruebas automatizadas y de carga se usa el adaptador simulado de `ServicioIA`, nunca la IA real
- Versiones fijadas de servicios de infraestructura en Docker Compose: PostgreSQL 16 (`postgres:16-alpine`), Redis 7 (`redis:7-alpine`), RabbitMQ 3.13 con interfaz de gestión (`rabbitmq:3.13-management-alpine`).
- IA y adjuntos: `ServicioIA` se definió con entrada de texto (`proponer(texto, curso)`); el soporte de adjuntos binarios para imágenes y PDF escaneados (ADR-011) queda pendiente para la especificación del módulo Banco de Preguntas.
- Por ahora solo se trabaja el Sprint 2. El Sprint 3 (integración final, despliegue en AWS, adaptador de S3, actualización de C4) queda en pausa hasta que el usuario lo confirme. No iniciar nada de eso por iniciativa propia.
- El administrador de sede puede desactivar y reactivar postulantes de su sede (CA-U11, confirmado por el usuario).
- El administrador general puede crear sedes nuevas sin cambiar código (CA-U14, AC05, confirmado por el usuario).
- Cambios aprobados en noviembre de 2026: (1) el estado de cuenta de AG/AS/docentes no deriva de ciclos; (2) AG es el único administrador mutador de ciclos; (3) matrícula deriva de membresía válida y altas no permiten elegir LIBRE; (4) catálogo común de 17 cursos; (5) docente tiene una cuenta, un curso y varios vínculos de sede, con permisos separados. Véase HU25–HU29 y RF29–RF34.

## Pendiente de confirmar (módulo 1)
Supuestos escritos en `specs/usuarios/spec.md` y `specs/usuarios/tasks.md` que el usuario aún no confirmó. Si una tarea depende de alguno, preguntar antes de implementarla.
- Los docentes los registra solo el Administrador general y no pertenecen a una sede (tarea 7)
- La carrera es texto normalizado, no una lista cerrada (tareas 4 y 6)
- El nombre se guarda en un solo campo (tareas 3 y 4)
- No hay restablecer contraseña olvidada

## Registro histórico de tareas documentadas previamente
Tareas 28 y 29 de Usuarios completadas y validadas en commits `a377097` y `19ac077`. El importador por ciclo clasifica altas, recuperaciones elegibles, vínculos de cuentas activas sin ciclo, existentes y rechazos; escritura transaccional, serialización por DNI, permisos y revalidación del ciclo por fila. El registro individual requiere ciclo y el frontend muestra resumen/historial con ciclo; OpenAPI actualizado. Migraciones 021 y 022 agregan el contador y la operación de auditoría de vínculo sin afectar cargas históricas. El XLSX sintético `pruebas/fixtures/estudiantes-ciclo-sinteticos.xlsx` cubre NOMBRES/DNI/CARRERA/CEDE, fila física 3 de encabezados, numeración, columna adicional y DNI de texto/número. Corrección CI: `npm run build` y `npm run test:cov` pasaron (101 suites, 481 pruebas). La primera falla estaba en expectativas desactualizadas del repositorio de cargas; tras corregirlas, el job backend remoto pasó. El job E2E encontró fixtures UI obsoletas para el ciclo individual y selector Excel; `frontend/e2e/usuarios.spec.ts` se actualizó y sus 4 casos enfocados pasaron en escritorio/móvil. No se consultó ni modificó PostgreSQL, ni se ejecutó Compose o pruebas de carga.
F0.2: acceso, marco por rol, JWT en memoria, rutas protegidas, cliente REST y nginx local. Compilación local y en Node 20 aprobadas. Frontend: 6 pruebas Jest, 92,00 % de líneas y 60,75 % de ramas, y 4 recorridos Playwright. Proxy validado contra login y sedes reales en Compose aislado. Caché de consultas CC1–CC4 validada antes de Fase 0.
Planificación del frontend P1: auditoría, inventario, especificación y tareas. React, Tailwind y nginx corresponden al ADR-014. Las propuestas de herramienta, sesión, almacenamiento local, identidad, referencias de navegación y evaluación AC06 esperan aprobación. Jest aprobó 453 pruebas en 95 suites en esta sesión con acceso a puertos locales de Supertest. También se verificaron los enlaces de la SDD y git diff --check.
Módulo 6, tarea 8 completada. TypeScript compiló y Jest aprobó 428 pruebas en 87 suites. Analítica obtuvo 98,35 % de líneas y 85,71 % de ramas. El proyecto obtuvo 89,69 % de líneas y 83,03 % de ramas. Los recorridos Compose con IA simulada y plantillas locales pasaron, incluida la compatibilidad de las migraciones 015 y 016, el congelamiento histórico, permisos, concurrencia y renovación.

Módulo 6, tarea 7 completada. RF12 expone agregados por curso, pregunta y tema filtrados por permisos e historia. TypeScript compiló y pasaron ocho pruebas específicas en cinco suites.

Módulo 6, tarea 6 completada. Historial y recomendación propios protegidos con JWT y documentados en OpenAPI. TypeScript compiló y pasó la prueba HTTP de aislamiento.

Módulo 6, tarea 5 completada. Prioridades deterministas, recomendaciones por huella y versión de reglas, bloqueo transaccional y alternativa local. La vigencia se deriva de la huella actual. TypeScript compiló y pasaron siete pruebas específicas.

Módulo 6, tarea 4 completada. Historial cronológico y porcentajes ponderados con datos definitivos. Pasaron las dos pruebas específicas. La tarea 3 pasó 419 pruebas en 81 suites tras compilar.

Módulo 6, tarea 2 completada. Aprobadas las reglas de desempeño, RF12, RF13, permisos, actualización y persistencia de recomendaciones.

Módulo 6, tarea 1 completada. El borrador en specs/analitica/spec.md traza RF09, RF11, RF12 y RF13 y registra fuentes, criterios de aceptación y decisiones pendientes. La regresión local pasó con 413 pruebas en 77 suites al ejecutar Jest con acceso a sockets locales. No se cambió el backend.

Módulo 5, tarea 9 completada. GitHub Actions compiló con Node.js 20 y ejecutó Jest con cobertura para `5458167`. La validación local registró 413 pruebas en 77 suites, 91,86 % de líneas y 78,74 % de ramas del módulo, y 89,19 % de líneas y 83,22 % de ramas globales. La [SDD](specs/ranking-reportes/spec.md) conserva las decisiones aprobadas, los ajustes en los módulos anteriores, la limitación de inscripciones y la evidencia reproducible de Compose. [Ejecución 45663589106](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45663589106)

Módulo 5, tarea 8 completada. TypeScript y Jest aprobaron 413 pruebas en 77 suites. Cobertura del módulo de 91,86 % de líneas y 78,74 % de ramas, global de 89,19 % y 83,22 %. Docker Compose verificó el cierre concurrente, el ranking y Excel, la migración de datos existentes y la recuperación de RabbitMQ. Las evidencias y mediciones están en `specs/ranking-reportes/spec.md` y el recorrido está en `pruebas/verificar-ranking-compose.cjs`.

Módulo 5, tarea 7 completada. Reportes administrativos de participación, resultados y méritos en JSON y Excel. El docente consulta agregados de cursos asignados. Se comprobaron filtros, separación por sede y equivalencia de filas en Excel. Pasaron 411 pruebas en 75 suites.

Módulo 5, tarea 6 completada. Las rutas de ranking propio y administrativo consultan la proyección y aplican la restricción por sede. OpenAPI documenta ambas. TypeScript compiló y pasaron 410 pruebas en 74 suites.

Módulo 5, tarea 5 completada en código y Jest. El worker compara el estado persistido con la proyección, publica en RabbitMQ y reconstruye en segundo plano con confirmación posterior a persistencia. Pasaron 409 pruebas en 73 suites. El motor Linux de Docker Desktop siguió sin arrancar tras el intento por CLI.

Módulo 5, tarea 4 completada en código y Jest. La proyección se persiste por simulacro con reemplazo transaccional y bloqueo por simulacro. Consume contratos paginados y conserva el puntaje definitivo y las dimensiones históricas. Pasaron 408 pruebas en 72 suites, con 88,29 % de líneas y 83,83 % de ramas globales.

Módulo 5, subtarea 4c completada. Banco permite asignar o retirar docentes por curso como administrador general y expone la consulta interna de cursos asignados. TypeScript compiló y Jest aprobó 407 pruebas en 71 suites.

Módulo 5, subtarea 4b completada en código y Jest. Rendición registra el cierre general, coordina nuevos intentos mediante bloqueos transaccionales de PostgreSQL, conserva las reanudaciones y confirma el cierre tras verificar las calificaciones por contrato público. Pasaron 406 pruebas en 70 suites, con 89,06 % de líneas y 83,98 % de ramas globales. Falta verificar la concurrencia en PostgreSQL real.

Módulo 5, subtarea 4a completada. Usuarios exige condición en altas individuales y masivas y permite cambiarla por rol y sede. Rendición conserva la instantánea al iniciar el intento. TypeScript compiló y Jest aprobó 404 pruebas en 69 suites, con 90,12 % de líneas y 84,65 % de ramas globales.

Módulo 5, tarea 3 completada. Se implementaron puestos de competición, orden estable y filtros de carrera y sede. Jest aprobó 400 pruebas en 68 suites, con 100 % de líneas y ramas en el dominio incorporado (9/9 y 11/11), y 90,51 % de líneas y 84,74 % de ramas en el proyecto.

Módulo 5, tarea 2 completada. Se registraron las reglas aprobadas y las fuentes ausentes en la SDD.

Módulo 5, tarea 1 completada. Se documentaron el alcance trazable, los contratos de integración, los criterios de aceptación y las decisiones pendientes en `specs/ranking-reportes/spec.md`.

Regresión local del borrador con `npm.cmd run test:cov -- --runInBand`: 395 pruebas en 67 suites, 90,47 % de líneas y 84,60 % de ramas. Se ejecutó con acceso a localhost para Supertest. La validación de Ranking y Reportes con Docker Compose corresponde a la tarea 8.

Módulo 4, tarea 9 completada. GitHub Actions compiló con Node.js 20 y ejecutó Jest con cobertura para `2ebedd2`. La validación local aprobó 395 pruebas en 67 suites, incluidas 13 pruebas de Resultados. El módulo alcanzó 82,39 % de líneas (117/142) y 94,44 % de ramas (68/72). Jest reportó 90,47 % de líneas y 84,60 % de ramas para el proyecto completo. [Ejecución 45541070460](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45541070460)

En Docker Compose aislado, el recorrido normal registró 1,124 segundos desde el cierre hasta la primera lectura exitosa por sondeo, con PostgreSQL, Redis y RabbitMQ y sin inyectar duplicados durante esa medición. Fue una medición local de un solo flujo. El recorrido separado de duplicados conservó una sola calificación. La API protegió resultados ajenos y devolvió estado pendiente durante la caída de RabbitMQ. Al restaurar el broker, el evento pendiente llegó al worker y se obtuvo la calificación esperada. Las evidencias y el recorrido están en `specs/resultados/spec.md` y `pruebas/verificar-resultados-compose.cjs`.

Módulo 3, tarea 10 completada. GitHub Actions compiló con Node.js 20 y ejecutó Jest con cobertura para `ca81dfe`. En la validación local pasaron 381 pruebas en 62 suites, incluidas 18 de Rendición y 48 de Banco de Preguntas. Rendición alcanzó 93,26 % de líneas (249/267) y 91,67 % de ramas (77/84). Jest reportó 91,34 % de líneas y 83,94 % de ramas para el proyecto completo. [Ejecución 45536622028](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45536622028)

La integración de CA-RE01 a CA-RE06 pasó con PostgreSQL, Redis y RabbitMQ. Durante la caída de RabbitMQ, dos cierres conservaron sus eventos en la bandeja de salida. Tras restablecer el broker, ambos mensajes llegaron a la cola y la bandeja se vació. El recorrido reproducible está en `pruebas/verificar-rendicion-compose.cjs` y sus comandos en `docs/despliegue.md`.

Módulo 2, tarea 12: GitHub Actions compiló con Node.js 20 y ejecutó Jest con cobertura correctamente para e3210ec ([ejecución 45532258705](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45532258705)). La validación local registró 48 pruebas específicas en 13 suites y 363 pruebas generales en 56 suites, con código de salida 0. Cobertura local del módulo: 91,93 % de líneas y 85,78 % de ramas. Cobertura global local: 91,84 % de líneas y 84,09 % de ramas. El recorrido con PostgreSQL, RabbitMQ e IA simulada está en pruebas/verificar-banco-compose.cjs.

Tarea 25: GitHub Actions completó la compilación y Jest con cobertura para el commit 9103120 ([ejecución 45526873308](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45526873308)). En local pasaron 314 pruebas en 42 suites, con código de salida 0. Cobertura global local: 92,34 % de sentencias, 85,29 % de ramas, 94,06 % de funciones y 92,87 % de líneas. Jest y CI no tienen mínimos numéricos configurados. El recorrido con Docker está en pruebas/verificar-usuarios-compose.cjs.

## Tarea en curso / pendiente a medias
No hay tareas de este cambio pendientes. El Sprint 2 permanece abierto; el Sprint 3 continúa en pausa.

## Auditoría del Sprint 2
La revisión de a5cddf0 quedó documentada en docs/sprint-2.md. Las actividades 1, 3, 6 y 7 tienen evidencia suficiente para el alcance revisado. Las actividades 2, 4, 5 y 8 quedan parcialmente acreditadas. Se reutilizaron las evidencias de Jest, CI y Compose. Las tareas V1–V6 y el plan de carga están pendientes de aprobación.

## Siguiente paso exacto
El usuario puede reconstruir y probar manualmente con `docker compose up --build -d` y `pruebas/fixtures/estudiantes-ciclo-sinteticos.xlsx`. Los commits locales están listos para publicar; el Sprint 2 sigue abierto y el Sprint 3 en pausa.
Esperar aprobación de las cuatro decisiones de [specs/frontend/spec.md](specs/frontend/spec.md#decisiones-para-aprobar-juntas) y después iniciar F0.1 en [tasks.md](specs/frontend/tasks.md). El registro histórico siguiente corresponde a la validación del backend.
La auditoría y los criterios técnicos fueron aprobados. La SDD de impacto y la preparación estática del guion k6 están completadas. El guion pasó el chequeo de sintaxis de Node.js. No hay una ejecución k6 registrada. Consultar specs/validacion-sprint-2/tasks.md. Las decisiones de ciclo, padrón, excepción de Excel y credenciales provisionales están aprobadas. Tarea 3 completada. Tarea 4 en curso. Migraciones 017–019. Implementadas credenciales provisionales de 24 horas con cambio obligatorio y descarga Excel restringida de un solo uso, archivado individual y por lote con auditoría y coordinación con Rendición. Altas por API y Excel con condición opcional. Jest aprobó 432 pruebas en 87 suites, con cobertura global de 87,34 % de líneas y 79,74 % de ramas. Usuarios alcanzó 85,46 % y 77,55 %. El recorrido de credenciales y archivado pasó en Compose aislado. Tarea 4 completada. La migración 020 registra ciclos, membresías y altas por Excel para nuevo ciclo. La recuperación individual y masiva conserva el ID, rota credenciales y registra el evento. Compose verificó reintento concurrente, JWT revocado y contraste con el modo normal. Tarea 5 completada. La migración 021 preserva simulacros antiguos sin padrón y exige habilitación explícita para los nuevos. Compose verificó habilitación concurrente, métricas históricas de HU11 y cierre de ciclo. Jest aprobó 439 pruebas en 89 suites. Tarea 6 completada: ExcelJS detrás de LectorExcel, guardia de dependencias y prueba REST/OpenAPI de los seis módulos. Regresión de 441 pruebas en 91 suites. Tarea 7 completada para el alcance local: PostgreSQL conservó datos tras reinicio, Redis recuperó la marca confirmada tras el 503 y se actualizó AC01–AC08. Jest aprobó 446 pruebas en 94 suites; líneas 84,40 % y ramas 75,02 %. El guion k6 ya incluye ciclo, padrón y conciliación del cierre. Humo k6 aprobado con 3 VU, 35 solicitudes y cero errores técnicos. Jest 451 pruebas en 95 suites, cobertura 85,16 % líneas y 76,00 % ramas. Campaña autorizada detenida a 50 VU por p95 REST habitual 3 643,08 ms y cierre a nota 5 910,30 ms. HU11 íntegro y cero errores técnicos. Diagnóstico, optimización y revalidación completados. Humo optimizado conforme. A 50 VU aprobó el p95 de nota, con incumplimientos de REST habitual y registro. 453 pruebas en 95 suites; global 85,20 % líneas y 76,05 % ramas. Tarea 8 abierta. Esperar decisión sobre una nueva intervención y autorización separada del push. El Sprint 2 permanece abierto. La campaña k6 aún requiere autorización de ejecución.

## Notas para el siguiente editor
- Tarea 18 completada: `src/modules/usuarios/index.ts` encapsula las capas internas y expone únicamente puertos y contratos públicos: autorización de rutas (`MiddlewareAutenticacion`), tipos de dominio autorizables (`RolUsuario`, `AlcanceAdministrador`), contrato de consulta (`ServicioConsultaUsuarios`, `UsuarioPublicoDTO`, `ConsultarUsuarioUseCase`) y raíz de composición (`UsuariosModule`, `ConfigModuloUsuarios`). Ningún otro módulo puede importar repositorios ni tablas del módulo de usuarios.
- Tarea 17 completada: Casos de uso `ListarSedesUseCase` y `CrearSedeUseCase` con endpoints `GET /api/usuarios/sedes` y `POST /api/usuarios/sedes`. La creación de sedes valida unicidad de nombre en la tabla `sedes` y está restringida exclusivamente al Administrador General (`AlcanceAdministrador.General`).
- Tarea 16 completada: Caso de uso `RegistrarAdministradorSedeUseCase` y endpoint `POST /api/usuarios/administradores-sede`. Crea cuentas con rol `Administrador` y alcance `Sede`. Excepción a la regla del DNI de RC09. Se valida que el correo no esté duplicado y que la sede exista previamente en la tabla de sedes. Solo el administrador general puede invocarlo.
- Tarea 15 completada: Casos de uso `DesactivarUsuarioUseCase` y `ReactivarUsuarioUseCase`. Los endpoints `PATCH /api/usuarios/:id/desactivar` y `PATCH /api/usuarios/:id/reactivar` actualizan el campo `activo` a través de `UsuarioRepository.actualizar`. Como el `MiddlewareAutenticacion` consulta la BD en cada petición, cualquier usuario desactivado pierde el acceso de inmediato (401).
- Tarea 14 completada: Caso de uso `ListarUsuariosUseCase` y endpoint `GET /api/usuarios` paginado (`pagina`, `limite`, `total`). Consultas SQL parametrizadas con LIMIT y OFFSET sobre `PostgresUsuarioRepository.listar`. Si un administrador de sede intenta listar usuarios de otra sede o un rol distinto a Postulante, responde 403 (`ErrorAccesoDenegado`). No expone hashes ni contraseñas. Documentado en OpenAPI con esquema de respuesta paginado.
- Decisiones confirmadas: el administrador de sede puede desactivar y reactivar postulantes de su sede, y el administrador general puede crear sedes nuevas sin cambiar código.
- Tarea 11 completada: Controlador `UsuarioController` en `src/modules/usuarios/presentacion/usuario.controller.ts` y rutas `crearRutasUsuario` en `src/modules/usuarios/presentacion/usuario.routes.ts`. Se documentaron los esquemas y endpoints en `src/compartido/infraestructura/especificacion-openapi.ts` con seguridad `bearerAuth`. El endpoint `/login` responde 401 genérico ante cualquier error y nunca revela credenciales ni hashes (AC04, CA-U05). Se conectó `UsuariosModule` en `src/index.ts` y `src/compartido/infraestructura/servidor.ts`.
- Tarea 10 completada: Clase `MiddlewareAutenticacion` en `src/modules/usuarios/presentacion/autenticacion.middleware.ts` con métodos `autenticar`, `requerirRol` y `requerirAlcanceSede`. Extiende `Express.Request` con `req.usuario` tipado con datos de BD. Si el usuario fue desactivado, responde 401 aunque el JWT no haya expirado; si es administrador de sede, impide gestionar estudiantes de otra sede con 403.
- Tarea 9 completada: Librería JWT elegida: `jsonwebtoken` (^9.0.3) con `@types/jsonwebtoken` (^9.0.10). Motivo de elección: estándar consolidado para APIs Express en Node.js, implementación nativa en JavaScript sin dependencias compiladas C++ (plena compatibilidad con `node:20-alpine`), sin vulnerabilidades altas ni críticas en `npm audit`. Se desacopló mediante el puerto `ServicioToken` en `src/modules/usuarios/aplicacion/servicio-token.port.ts` y se implementó `JsonWebTokenAdapter` en `src/modules/usuarios/infraestructura/jsonwebtoken-token.adapter.ts`. Nueva variable no secreta agregada con valor documentado por defecto: `JWT_DURACION=8h`. Se implementó validación de seguridad para rechazar `JWT_SECRET` faltante o iniciado con `cambiar_` cuando `NODE_ENV=production`.
- Tarea 8 completada: Servicio `SembradorAdministradorGeneral` en `src/modules/usuarios/aplicacion/sembrar-administrador-general.ts` y script de entrada `src/scripts/seed-admin.ts`. Se configuraron las variables de entorno sin respaldo `ADMIN_GENERAL_NOMBRE`, `ADMIN_GENERAL_CORREO` y `ADMIN_GENERAL_PASSWORD` en `.env.example` y en `docker-compose.yml`. Se agregó el comando `npm run seed:admin` en `package.json`. Si alguna variable falta, arroja error explicativo; si ya existe un administrador general, no realiza duplicaciones ni modificaciones (CA-U04).
- Tarea 7 completada: Caso de uso `RegistrarDocenteUseCase` en `src/modules/usuarios/aplicacion/registrar-docente.use-case.ts`. Se valida que el ejecutor sea Administrador General (`AlcanceAdministrador.General`). Si es Administrador de Sede, Docente o Postulante, lanza `ErrorAccesoDenegado`. Los docentes no poseen sede ni carrera según el modelo de dominio. Reutiliza `GeneradorCredenciales` para crear credenciales con hash.
- Tarea 6 completada: Caso de uso `RegistrarEstudianteUseCase` en `src/modules/usuarios/aplicacion/registrar-estudiante.use-case.ts`. Se definieron errores de dominio (`ErrorValidacion`, `ErrorConflicto`, `ErrorAccesoDenegado`, `ErrorNoAutenticado`, `ErrorAutenticacion`, `ErrorNoEncontrado`) en `src/modules/usuarios/dominio/errores.ts`. Se valida que el ejecutor sea Administrador, y en caso de Administrador de Sede se restringe estrictamente a su propia sede (por ID o nombre). La búsqueda de sede es flexible por ID o por nombre. La carrera se normaliza en mayúsculas automáticamente mediante la entidad `Usuario`. Quedó estructurado como operación reutilizable para registro manual y para la carga masiva (tarea 21).
- Tarea 5 completada: Generación automática de credenciales. Librería elegida: `bcryptjs` (^3.0.3) y `@types/bcryptjs` (^2.4.6). Motivo de elección: implementación en JavaScript puro sin dependencias nativas C++ ni binarios dependientes de glibc/musl, garantizando ejecución sin compiladores adicionales en la imagen `node:20-alpine`; cuenta con cero dependencias en producción y cero vulnerabilidades altas o críticas en `npm audit`. Se desacopló mediante el puerto `ServicioHash` en `src/modules/usuarios/aplicacion/servicio-hash.port.ts` y se implementó `BcryptjsHashAdapter` en `src/modules/usuarios/infraestructura/bcryptjs-hash.adapter.ts`.
- Tarea 4 completada: Migraciones `001_crear_tabla_sedes.sql` (siembra de sedes 'Hana', 'Urin' y 'Central') y `002_crear_tabla_usuarios.sql` (restricciones de check para reglas de roles, índice único en DNI no nulo e índice único parcial para garantizar un único administrador general). Implementados `PostgresSedeRepository` y `PostgresUsuarioRepository` con pool simulado sin Docker.
- Tarea 3 completada: Entidades `Usuario` y `Sede`, roles `RolUsuario` (`Postulante`, `Docente`, `Administrador`) y `AlcanceAdministrador` (`General`, `Sede`), y puertos `UsuarioRepository` y `SedeRepository`. Se definieron validaciones de dominio: DNI de 8 dígitos para postulantes y docentes, carrera en mayúsculas normalizada para postulantes, sede obligatoria para postulantes y administradores de sede, docente y administrador general sin sede, cambio de correo exclusivo para administradores, y métodos `desactivar()` y `reactivar()`.
- Tarea 2 completada: Mecanismo de migraciones SQL sin dependencias adicionales (utiliza el cliente `pg` existente). Archivos `.sql` se ubican en `migraciones/`. El runner ejecuta cada migración pendiente dentro de una transacción `BEGIN ... COMMIT` con rollback automático ante errores y registro en `migraciones_control`. Se documentó en `docs/despliegue.md` y se añadió el script `npm run migrar` en `package.json`.
- Tarea 1 completada: Estructura base de `src/modules/usuarios/` con sus cuatro capas (`dominio`, `aplicacion`, `infraestructura`, `presentacion`), la raíz de composición `usuarios.module.ts` y la API pública `index.ts`.
- Banco de Preguntas (ADR-011): ServicioIA incorpora leerAdjunto para JPEG, PNG y PDF. Gemini requiere activación expresa y autorización persistida por separata. Las pruebas usan el proveedor y el transporte simulados.
- Comportamiento de PORT en Docker Compose: Si se cambia PORT en .env a un valor distinto de 3000, el contenedor backend deja de responder peticiones desde el host, ya que docker-compose.yml publica `${PORT}:3000` mientras que Express escucha internamente en `PORT` (`${PORT}`). Mantener `PORT=3000` para el entorno local con Docker Compose. No corregir esto sin consultar al usuario.
- Alcance de `/health`: El endpoint `/health` solo confirma que el servidor HTTP Express levantó y responde; no consulta activamente PostgreSQL, Redis ni RabbitMQ. La salud de la infraestructura la garantizan los healthchecks de Docker Compose definidos en docker-compose.yml. La primera conexión real del backend a PostgreSQL es la tarea 23 de `specs/usuarios/tasks.md`.
- Imagen de Docker: solo contiene `dist/` y las dependencias de producción. `tsc` no copia archivos `.sql` y `ts-node` no está en la imagen, así que las migraciones y el script de arranque se ejecutan con `node` sobre `dist/`.
- Si una tarea contradice `specs/usuarios/spec.md`, detenerse y preguntar al usuario; no modificar la especificación por cuenta propia.
- Workflow de CI (`.github/workflows/ci.yml`):
  - Utiliza Node.js 20 (alineado con la imagen `node:20-alpine` del Dockerfile y `"node": ">=20"` de `package.json`).
  - Utiliza versiones fijas de acciones (`actions/checkout@v4`, `actions/setup-node@v4`).
  - La verificación real se realiza en la pestaña Actions de GitHub tras el push.
- Librerías instaladas:
  - En `dependencies`: `pg` (^8.23.1), `ioredis` (^6.0.0), `amqplib` (^2.4.0), `express` (^5.3.0), `swagger-ui-express` (^5.0.1).
  - En `devDependencies`: `@types/pg` (^8.23.1), `@types/amqplib` (^0.10.8), `@types/express` (^5.0.6), `@types/swagger-ui-express` (^4.1.8), `supertest` (^7.3.2), `@types/supertest` (^7.2.1), `jest`, `ts-jest`, `typescript` (^5.9.3).
- Arquitectura de puertos y adaptadores compartidos (`src/compartido/`):
  - `src/compartido/aplicacion/almacen-archivos.ts` (`AlmacenArchivos`).
  - `src/compartido/aplicacion/servicio-ia.ts` (`ServicioIA`, `PreguntaPropuesta`).
  - `src/compartido/infraestructura/almacen-archivos-local.ts` (`AlmacenArchivosLocal`, `obtenerRutaAlmacenLocalDesdeEnv`).
  - `src/compartido/infraestructura/servicio-ia-simulado.ts` (`ServicioIASimulado`).
- En Codex para Windows, Supertest usa un socket local. Fue necesario ejecutar la suite completa fuera del sandbox para validar las rutas HTTP.
- El `git add` y el `git commit` requieren `BypassSandbox: true` en Antigravity (el sandbox bloquea la escritura en `.git/`). Los demás comandos de lectura funcionan en sandbox normal.
- El proyecto está en `main`, rama activa. `npx tsc --noEmit`, `npm test` y `npm run test:cov` pasan sin errores.
- TypeScript se mantiene en la serie 5 (`^5.9.3`). No actualizar a TypeScript 7+ ya que `ts-jest@29` no lo soporta.
- Nunca crear ni comitear `.env` en el repositorio; cada desarrollador debe crearlo localmente copiando `.env.example`.

### Revalidación oficial del Sprint 2

Se completaron las subtareas 8g y 8h. La última tarea completa sigue siendo la 7. Se conservó la publicación por lotes y se seleccionó el pool API de 10 por su margen en el registro de respuestas durante la comparación instrumentada. TypeScript y Jest pasaron con 453 pruebas en 95 suites y cobertura global de 85,20 % de líneas y 76,05 % de ramas. El humo sin perfil aprobó con 3 VU. La revalidación de 50 VU conservó HU11 y las 50 notas esperadas, con cero errores técnicos, y falló REST habitual y registro. La matriz vigente y las evidencias se encuentran en [docs/sprint-2.md](docs/sprint-2.md#revalidación-oficial-con-pool-10).

Quedan 7 de 8 tareas completas. La actividad 8 y el Sprint 2 siguen abiertos. El siguiente paso, sujeto a autorización, es retomar la subtarea 8i en [tasks.md](specs/validacion-sprint-2/tasks.md) y volver a aplicar el criterio de parada antes de escalar.

Los 21 commits pendientes y la protección del exportador k6 se publicaron por avance directo hasta `aed5518`. Se conservan los seis módulos y las 73 tareas funcionales originales. El saneamiento protegió nueve resúmenes sin alterar sus métricas. La compilación, Jest con cobertura y la comprobación sintética del exportador aprobaron en [GitHub Actions](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45752880302).

### Gestión de Usuarios web

F1.3 completada con importación normal y por ciclo, historial paginado por alcance, estados reales y descargas de un solo uso. Backend: 458 pruebas, 84,98 % de líneas y 75,58 % de ramas. Frontend: 9 pruebas Jest, 66,32 % de líneas y 39,16 % de ramas globales, y 8 recorridos Playwright con respuestas simuladas. El recorrido real de nginx confirmó acceso, historial y detalle de carga, alta y cierre de ciclo y salida. La cobertura frontend queda por debajo del objetivo recomendado. Siguiente paso exacto: esperar autorización e iniciar F2.1 en specs/frontend/tasks.md.

### Consolidación de Fase 1

F1.C verificada localmente: búsqueda literal parametrizada por nombre, DNI y correo, filtros autorizados y paginación PostgreSQL; espera de 300 ms en la web. Jest backend 459 pruebas, frontend 13 y Playwright 8. CI 45823085433 aprobada y main se sincronizó en 4d474c5 antes de iniciar F2.1.

La consolidación se publicó por avance directo hasta 4d474c5. CI 45823085433 aprobó backend y frontend. F2.1 completada: catálogos autorizados y paginados, gestión de preguntas, temas, asignaciones y configuración de simulacros. Se comprobaron permisos y orden sin claves contra Compose aislado. F2.2 añadió listado histórico y revisión de separatas.

Validación final de Fase 2: backend 461 pruebas, 84,59 % de líneas y 74,86 % de ramas. Frontend 15 pruebas, 63,14 % de líneas y 50,99 % de ramas globales. Playwright 12 recorridos simulados. Compose comprobó PDF e imagen mediante IA simulada y nginx mostró Banco y Separatas con datos sintéticos. Siguiente paso exacto: esperar autorización e iniciar F3.1 en specs/frontend/tasks.md.

F2.C consolidada localmente. Siguiente paso: publicar Fase 2 y comprobar ambos trabajos de CI antes de F3.1.

Fase 2 publicada hasta 0e7c8e0. La primera CI falló en el selector Playwright al cambiar de vista, se acotó al editor y CI 45872738322 aprobó ambos trabajos. F3.1 lista elegibilidad y permite iniciar/reanudar en ambas modalidades. F3.2 completó IndexedDB, sincronización por revisión, cierre y validación real.

Fase 3 validada con 462 pruebas backend, 84,65 % de líneas y 74,93 % de ramas. Frontend 21 pruebas, 51,56 % de líneas y 42,14 % de ramas globales, y 20 recorridos Playwright de regresión. En Compose se comprobó reanudación tras conservar las respuestas sin red y cierre con marcas definitivas. Los commits `f7ee052` y `ea2420c` se publicaron por avance directo después de revisar el contenido y repetir los ocho recorridos críticos. Los dos trabajos de [GitHub Actions 45880719042](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45880719042) aprobaron y main coincidió con origin/main en `ea2420c` antes de Fase 4.

### Fase 4 · Procesamiento de Resultados web

F4.1 completada localmente. Mi nota permite seleccionar un intento finalizado o llegar desde el cierre. Muestra el resultado definitivo, la fecha y el desglose por curso. El sondeo respeta Retry-After y se pausa a los 60 segundos. La regresión aprobó 462 pruebas backend, 28 frontend y 20 recorridos Playwright. En Compose aislado se comprobó el cero definitivo, fecha, desglose y permisos, con 2855 ms de cierre a nota visible en una ejecución. Véase la [SDD](specs/frontend/spec.md#fase-4--mi-nota).

Siguiente paso exacto tras autorización del usuario. Publicar la Fase 4 si se autoriza el push y empezar F5.1 en `specs/frontend/tasks.md` si se autoriza Ranking y Reportes. La consolidación general de cobertura queda para después de Fase 6.
F4.C incorpora el nombre del curso desde el catálogo autorizado de Banco. El botón de reconsulta tras la pausa se verificó con el caso Jest existente.

Fase 4 publicada por avance directo hasta ff16882 tras nueve pruebas específicas. Aprobaron backend y frontend en [GitHub Actions](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45882614157).

F5.1 completada con posición propia y ranking administrativo, filtros combinados, estados y paginación local. Tres pruebas específicas aprobaron. Siguiente tarea F5.2 en specs/frontend/tasks.md.

F5.2 completada localmente con participación HU11, resultados, cuadro de mérito, descarga Excel y agregados docentes. Regresión aprobada con 462 pruebas backend, 34 frontend y 20 recorridos Playwright. Compose sintético verificó publicación, privacidad, padrón y Excel. La Fase 5 queda local. Siguiente paso exacto tras autorización del usuario: publicar la Fase 5 si autoriza el push e iniciar F6.1 en specs/frontend/tasks.md si aprueba Analítica del Estudiante.

Fase 5 publicada por avance directo hasta 0457f00. Backend y frontend aprobaron en [GitHub Actions](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45886284707). La limitación de paginación local quedó registrada para la validación integral.

F6.1 completada localmente con historial, recomendación y estadísticas RF12 por rol. Aprobaron 462 pruebas backend, 41 frontend y 22 recorridos Playwright. En Compose aislado se verificaron historial, filtros, permisos y reutilización con IA simulada. Siguiente paso exacto tras autorización del usuario: retomar F6.2 en specs/frontend/tasks.md para los recorridos integrales y AC06, consolidar cobertura y continuar las tareas pendientes del Sprint 2 según su planificación.

Fase 6 publicada en b6717b0 por avance directo. Backend y frontend aprobaron [GitHub Actions](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45908718874). F6.2a y F6.2b verificadas localmente. Pasaron las compilaciones, 462 pruebas backend, 43 frontend, 30 Playwright, OpenAPI y Compose integral. Cobertura web: 64,60 % líneas y 52,94 % ramas. El Sprint 2 sigue abierto. Siguiente paso exacto: recibir los resultados reales y registrar F6.2c en specs/frontend/tasks.md. Retomar 8i en specs/validacion-sprint-2/tasks.md solo tras autorización.

Publicada la consolidación web hasta e0b4416 por avance directo. Ambos trabajos aprobaron en [GitHub Actions](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45910133664). Revalidación 8i acotada: humo de 3 VU conforme. A 50 VU REST habitual p95 3451,14 ms excedió 2000 ms. Registro, nota, ranking y errores cumplieron. Las 50 notas esperadas y el drenado de colas se verificaron. No se identificó una corrección de producción aislada. El Sprint 2 sigue abierto.

Siguiente paso exacto tras autorización: aislar la demora de inicio de simulacro bajo solapamiento con autenticación en 8i, conservando los umbrales y el criterio de parada. Mantener AC06 y F6.2c pendientes hasta recibir resultados reales. No escalar mientras REST habitual siga fuera del límite.

### Traspaso de las evaluaciones del Sprint 2

El responsable del proyecto aprobó el desarrollo funcional del backend y del frontend de los seis módulos. Las evaluaciones de rendimiento, escalabilidad y usabilidad serán realizadas manualmente por el responsable. La actividad 8 y la tarea 8i siguen abiertas. AC06 y F6.2c esperan resultados reales de los voluntarios. Se conservan los incumplimientos históricos y los criterios de aceptación vigentes. El Sprint 2 queda abierto y el Sprint 3 pendiente.

Siguiente paso: el responsable ejecutará las evaluaciones autorizadas y aportará las evidencias para revisar AC01–AC08 y decidir el cierre del Sprint 2. Los guiones están en pruebas/carga/ y el protocolo de usabilidad en specs/frontend/usabilidad-ac06.md.
Los commits 117234a y 54801af se publicaron por avance directo. Backend y frontend aprobaron [GitHub Actions](https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez/actions/runs/45911430031). Se verificó que main y origin/main coincidían en 54801af antes del registro local de este traspaso.

### Módulo 1 · credenciales de estudiantes

Completadas y registradas en SDD las tareas 30–34: política de contraseña inicial aleatoria (DNI solo con opt-in en test/development), preservación de credencial al recuperar cuentas archivadas, auditoría prospectiva sin secretos, restablecimiento administrativo temporal con validación de rol/sede en PostgreSQL, consulta segura paginada y gestión desde la interfaz. Se añadieron migraciones 023 y 024; no se aplicaron a la base local. El Sprint 2 permanece abierto.

Validación: backend `npm run test:cov -- --runInBand` aprobó 106 suites y 500 tests; frontend `npm test -- --runInBand --coverage` aprobó 11 suites y 48 tests; build TypeScript/Vite aprobado; Playwright focalizado aprobó escritorio y móvil. No se corrieron pruebas de carga ni campañas integrales. La especificación no determina umbral/ventana/almacenamiento para limitar intentos de login; no se inventó una política.

Commits locales por tarea: `66b8dba`, `ba0ac02`, `0c5dbaf`, `da3c205` y `d7b47c4`. Siguiente paso exacto: publicar los commits ya autorizados, verificar ambos trabajos de GitHub Actions y luego dejar la comprobación manual de migración y flujos al responsable, sin aplicar migraciones a su BD local.

### Ajuste de acceso y visibilidad de contraseñas

La política inicial vigente genera contraseñas aleatorias por defecto. `USUARIOS_PASSWORD_INICIAL_DNI` solo afecta altas nuevas con `NODE_ENV=development` o `test`; en Compose se toma del `.env` y el valor predeterminado es `false`. Los usuarios antiguos no se migran a DNI: 023 conserva `password_hash` y vencimientos, marca cambio obligatorio solo si existía `password_provisional_hasta`; 024 crea auditoría vacía y no altera cuentas. El hash legado del generador anterior era el DNI; el hash provisional aleatorio sigue necesitando su credencial emitida mientras no venza.

Completada tarea SDD 35: campo de contraseña compartido con ojo accesible en login, cambio voluntario y obligatorio; oculto por defecto, alternable por teclado. Tests focalizados frontend (3 casos en `aplicacion.test.tsx` y 1 en `controles.test.tsx`) y `npm run build` aprobados. Commit `fcc9139`. No se modificó la BD local ni se restablecieron cuentas.

Siguiente paso exacto: publicar `fcc9139`, verificar CI; manualmente, intentar la contraseña históricamente asignada (para altas del generador legado, el DNI) y, si era una provisional vencida o desconocida, usar Gestión de estudiantes → Restablecer contraseña para esa cuenta tras verificar identidad. La contraseña nueva aleatoria solo se activa para altas futuras configurando `.env` con `NODE_ENV=development` y `USUARIOS_PASSWORD_INICIAL_DNI=true`; no cambia cuentas previas.

CI #62 falló únicamente en Playwright frontend: `getByLabel('Contraseña')` coincidía con el input y el botón accesible de alternancia. La tarea E2E.1 hace exactos los selectores E2E correspondientes y deja intacto el control. `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` pasó los 32 casos (escritorio y móvil); el Chromium administrado por Playwright no está instalado localmente. Siguiente paso exacto: publicar este ajuste en `main` y verificar GitHub Actions.

### Nueva ampliación aprobada · padrón de estudiantes

La revisión focalizada confirmó que F1.C ya busca en PostgreSQL y ordena por ID, pero el panel de estudiantes ofrece tamaño 20, filtros incompletos y acciones/formularios dentro de cada fila o al final de la página. El ciclo está en `postulantes_ciclo`, la condición en usuarios y el archivado ya tiene auditoría; una sola instancia PostgreSQL central sirve todas las sedes. No existe edición aprobada para identidad; se conservará solo la edición actual de condición. No se tocaron datos locales.

Registradas sin alterar requisitos originales las adiciones HU23/HU24, RF27/RF28, AC09 y CA-U15–U18. Tarea SDD 36/F1 documental completada. F1.4/F1.5 y tareas de Usuarios 37–41 pendientes en `specs/frontend/tasks.md` y `specs/usuarios/tasks.md`. Siguiente paso exacto: implementar tarea 37 con filtros/paginación/restricción y conteo en PostgreSQL, metadatos reales autorizados, OpenAPI y prueba funcional sintética de 2,000 estudiantes; no tocar la BD local.

### Tareas SDD 37–41 y F1.4/F1.5

Implementados listado PostgreSQL con búsqueda, carrera, ciclo, sede, estado derivado de membresías/auditoría, total y página estable; opciones de filtro autorizadas en `GET /api/usuarios/estudiantes/opciones`; OpenAPI actualizado. El alcance de AS se fuerza desde la identidad autenticada; AG mantiene alcance global. La interfaz usa tabla compacta, tamaño 10/25/50/100, filtros, navegación y ventanas para detalle, registro, credenciales, historial y archivado. Actualizados el inventario y las especificaciones: modalidades Excel históricas frente a la selección de ciclo actual; política de contraseña inicial, voluntaria y temporal obligatoria; notas Sprint 2.

Validaciones locales de implementación: primera ejecución focalizada backend, 27 pruebas; segunda, luego de añadir verificaciones de sede y estado, 32 pruebas en 4 suites; ambas aprobadas y las dos compilaciones aprobadas. No son cifras de una misma invocación. Verificación posterior informada por el usuario desde PowerShell: backend Jest 512/512 pruebas en 108 suites, contratos REST/OpenAPI y compilación aprobados; frontend Jest 47/50 y compilación aprobada. En esta sesión se corrigieron los 3 fallos frontend reportados y se ejecutó frontend Jest completo: 50/50 en 12 suites aprobado, junto con `npm run build` frontend. Playwright se revisó estáticamente y sus recorridos/selectores obsoletos se actualizaron, pero no se ejecutó. No se modificaron .env ni bases de datos, no hubo pruebas de carga ni uso de IA real.

Tareas SDD 37–41 y F1.4/F1.5 ya estaban completadas y confirmadas por el usuario en commits `942c927`, `9d5208e` y `13350ef`; esta corrección solo ajustó la carga de opciones del padrón en la pantalla correcta y las verificaciones automatizadas. No hubo cambios de backend. Al cierre de esa sesión, cuatro commits estaban sin push; el usuario confirmó luego el commit local `8d1fbe9`, dejando `main` cinco commits delante de `origin/main`. No hubo push. Sprint 2 sigue abierto; no se inició Sprint 3. Próximo paso exacto de aquella sesión: commit manual de sus cambios, sin push no autorizado.

### Corrección de recorridos Playwright de estudiantes

El usuario informó Playwright 28/32, con cuatro fallos en los recorridos de credenciales y gestión de sede (dos recorridos, escritorio/móvil). Revisando `frontend/e2e/usuarios.spec.ts`, el test de credenciales dejaba abierta la ventana modal de historial antes de pulsar Restablecer; el recorrido de sede rellenaba los campos de registro sin abrir la ventana de alta. Se añadieron cierre explícito del historial con verificación de foco restaurado, apertura y scope de la ventana de registro, selección del ciclo requerido y selectores de diálogos para las operaciones posteriores.

En esta sesión se intentó `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- e2e/usuarios.spec.ts --workers=1 --project=escritorio --grep "consulta credenciales|el administrador de sede"`. El servidor de vista previa inició, pero el ejecutor no publicó inicio de navegador ni resultado y quedó sin respuesta; se interrumpió. Playwright permanece **sin verificar** para estos cambios. No se modificó código funcional ni backend; no correspondía repetir Jest/compilación. Estado recibido al inicio: `main` cinco commits por delante de `origin/main`; sin push. Los cambios de esta sesión siguen locales y pendientes de commit manual.

### Corrección focalizada de ventanas accesibles y selector de ciclo

El usuario informó desde PowerShell 0/4 en dos recorridos (escritorio y móvil): el foco no regresaba al botón que abre Historial y el localizador por etiqueta del ciclo agotaba el tiempo. Los contextos y capturas `frontend/test-results/` confirman que el botón Historial permanece en el diálogo Detalles, mientras el ciclo académico está renderizado dentro del diálogo de registro con la opción sintética. El mock contiene el ciclo en `/estudiantes/opciones`; no hay evidencia de regresión de permisos, ciclo faltante ni aislamiento. La segunda falla es del localizador: se cambió a rol `combobox` con nombre accesible exacto.

Se corrigió `Ventana` para guardar el elemento enfocado al abrirse y devolverle el foco al cerrar; se añadió una prueba unitaria de esta conducta y se mantuvo la aserción E2E. En esta sesión: `controles.test.tsx` 2/2; Jest frontend 51/51 en 12 suites; `npm run build` aprobado. El intento local focalizado con Chrome inició la vista previa pero no mostró arranque de Playwright ni Chrome durante 50 segundos; se interrumpió y E2E queda sin verificar. El usuario reportó 0/4 en su ejecución anterior; no se debe registrar aprobación E2E hasta una ejecución completa posterior. Se conservaron los cinco archivos pendientes recibidos; ahora también están modificados los controles compartidos y su prueba. No se tocaron backend, BD, `.env`, ni Docker; no hubo commit ni push. Próximo paso: reejecutar en PowerShell `$env:PLAYWRIGHT_CHANNEL='chrome'; npm run test:e2e -- e2e/usuarios.spec.ts --grep "consulta credenciales|el administrador de sede"` y revisar las cuatro combinaciones antes de decidir el commit manual.

### Seguimiento E2E de diálogos superpuestos

El usuario volvió a informar 0/4: persistió el foco inactivo y apareció ambigüedad entre el botón funcional y el botón Cerrar de «Confirmar cambio de condición». La revisión del código identificó el defecto de ciclo de vida: el estado de carga del historial usaba una instancia condicional de `Ventana` y el resultado otra; al resolverse la petición, React desmontaba el diálogo modal de carga y montaba el final. La referencia de restauración era por instancia, así que la instancia final no podía conservar de forma fiable el botón que abrió el historial. La prueba unitaria anterior solo cubría una instancia estable.

Se unificó carga y resultado en una sola ventana. La prueba de integración de gestión ahora demora la respuesta, verifica que se conserva el mismo elemento `<dialog>` y comprueba el foco al cerrar. Se fijaron con `exact: true` los selectores de confirmación de condición y archivado. También se revisaron los demás pasos de registro/ciclo, condición, actualización, archivado lógico, recuperación y restablecimiento/entrega única; se añadieron aserciones para el único restablecimiento, borrado del secreto al cerrar, condición actualizada y estado archivado. La última ejecución de PowerShell reportada sigue siendo 0/4; las correcciones nuevas requieren E2E. No hubo commit ni push; se conservaron los cinco commits locales y los siete archivos previamente modificados.

Validación posterior de esta revisión: Jest frontend completo 51/51 en 12 suites y `npm run build` aprobado; pruebas focalizadas de gestión/controles 3/3. El intento Playwright Chrome inició el servidor de vista previa, pero no mostró el inicio del ejecutor/Chrome ni resultados durante 30 segundos; fue interrumpido. No hay resultado Playwright nuevo y E2E permanece pendiente. Se añadieron dos archivos de aplicación/prueba; nueve archivos están modificados ahora, sin commit ni push.

### Seguimiento Playwright: clave temporal y condición académica

El usuario informó una nueva corrida focalizada de Playwright con 0/4. El contexto confirma que el `output` de contraseña temporal estaba correctamente enmascarado (••••••••); falló porque `getByLabel` también coincidía con el botón Cerrar. El E2E ahora localiza el `output` por rol `status` y nombre exacto, comprueba máscara inicial, mostrar, valor sintético revelado, ocultar, borrado al cerrar y una sola solicitud. No se modificó la política de seguridad.

El segundo error sí era funcional: el selector de condición estaba controlado por `verDetalles.condicion`, pero no recibía `onChange`; el fixture de alta no incluía condición, por lo que quedaba en `''` y el formulario enviaba esa cadena al confirmar. El control ahora usa el valor inicial del registro para que el formulario conserve la selección. La prueba de gestión selecciona `LIBRE`, comprueba el valor antes de confirmar y exige el cuerpo REST exacto `{ condicion: 'LIBRE' }`. No se modificó el mock para aceptar valores vacíos.

Validación local posterior: Jest focalizado de gestión/controles 3/3; Jest frontend 51/51 en 12 suites; build aprobado. No se ejecutó Playwright según instrucción; permanece pendiente y la corrida 0/4 reportada precede estas correcciones. Sin cambios de backend, BD, `.env` o Docker; sin commits ni push.

### Resultado definitivo de regresión automatizada del padrón

El usuario confirmó desde PowerShell con Chrome: Playwright focalizado 4/4 en 12.1 s; Playwright completo 32/32 en 39.1 s (escritorio 16/16, móvil 16/16). Las cuatro focalizadas están incluidas en las 32 completas. Junto con backend Jest 512/512 (108 suites) y frontend Jest 51/51 (12 suites), son 595 pruebas completas aprobadas, sin sumar dos veces las focalizadas. Compilaciones backend y frontend aprobadas.

La ejecución automatizada utilizó datos ficticios y API simulada para los recorridos E2E; no equivale a validación manual del sistema real. Se conservan como historial los resultados previos 28/32 y 0/4, seguidos por sus causas y correcciones: recorrido sin abrir/cerrar los diálogos; reemplazo de instancia modal durante carga del historial que perdía el foco; selector accesible del ciclo; nombres ambiguos de confirmación; `output` temporal enmascarado localizado por etiqueta ambigua; y condición controlada sin `onChange` que enviaba cadena vacía. Las correcciones mantienen foco, ciclo obligatorio, confirmación de identidad, visibilidad protegida y cuerpo REST de condición.

La validación E2E automática queda aprobada para estos recorridos. Siguen pendientes las pruebas humanas de usabilidad AC06 y la validación de capacidad AC03; no se afirma que el sistema soporte 2,000 usuarios concurrentes. Sprint 2 permanece abierto y Sprint 3 no inicia.

### Incidencia: HTTP 500 en opciones del padrón de estudiantes

El administrador general veía el error genérico porque el frontend carga sedes, ciclos y opciones del padrón con `Promise.all`; al fallar `/estudiantes/opciones`, el bloque completo cae en el manejador REST compartido. La causa raíz está en la consulta de ciclos: seleccionaba `DISTINCT ca.id::text` y ordenaba por `ca.id`. PostgreSQL requiere que la expresión de ordenamiento de una consulta DISTINCT figure en la selección; la expresión UUID original no coincide con su cast a texto (SQLSTATE 42P10). Los tipos y joins sí concuerdan con las migraciones: IDs de usuario/sede integer, ciclo UUID y claves de `postulantes_ciclo` integer/UUID.

Se cambió el desempate a `ca.id::text`, se mantuvo el parámetro entero de sede y ambos filtros siguen aplicándose a estudiantes postulantes. La ruta registra solo nombre de clase y SQLSTATE sanitizado; la respuesta cliente permanece genérica. No se requiere migración y no se modificó el frontend.

Pruebas focalizadas finales: 3 suites pasaron, 7 pruebas aprobadas; 1 prueba de integración PostgreSQL quedó omitida por no existir `USUARIOS_TEST_DATABASE_URL`. Build backend aprobado. El test de integración reproduce la consulta anterior esperando `42P10` y ejecuta el repositorio corregido con usuarios/ciclos ficticios en tablas temporales dentro de una transacción con rollback. En este entorno Docker responde permiso denegado y `localhost:5433` no está accesible; no se consultó ni modificó la base local. Validación PostgreSQL aislada y prueba manual del endpoint continúan pendientes.

Para ejecutar la integración en una instancia PostgreSQL aislada ya disponible, PowerShell debe establecer `USUARIOS_TEST_DATABASE_URL` a esa base de pruebas y ejecutar `npm test -- --runInBand src/modules/usuarios/infraestructura/postgres-opciones-estudiantes.integration.test.ts`. El test crea únicamente tablas temporales y revierte la transacción.

### Evidencia confirmada: incidencia de opciones de estudiantes

El usuario confirmó que la integración PostgreSQL real de la tarea 42 pasó 1/1 suite y 1/1 prueba en 4.102 s. También reconstruyó Docker manualmente; los ocho servicios quedaron operativos, `GET /health` devolvió `status: ok` y el frontend mostró correctamente los 22 estudiantes sin el HTTP 500. Se marca cerrada la validación de la tarea 42. La prueba de Codex contra PG continúa omitida por falta de acceso local; la evidencia aprobatoria fue aportada por el usuario. No se modificaron datos.

### Adenda aprobada al padrón estudiantil

Actualizados HU23, RF27, AC09, CA-U15/U16, SDD frontend y tareas sin reescribir la historia de F1.4/F1.5. Queda aprobada página inicial 15 y tamaños 10/15/25/50/100; orden A–Z por nombre completo en PostgreSQL con ID secundario, antes de LIMIT/OFFSET; altura máxima y scroll interno de tabla con cabecera fija, paginación visible debajo y mejor uso horizontal responsivo. La implementación se registra en las tareas 43/F1.4a, ya verificadas en esta sesión (pruebas focalizadas y compilaciones; evidencia abajo).

Adenda 43/F1.4a implementada: PostgreSQL ordena estudiantes por nombre normalizado y luego ID antes de LIMIT/OFFSET, manteniendo el orden previo de otros roles. El frontend inicia en 15, ofrece 10/15/25/50/100, limita el área de tabla con scroll y cabecera fija, deja la paginación debajo y adapta la grilla/tabla a anchos responsivos. Se actualizaron pruebas focalizadas y fixtures. Validación de Codex: Jest backend 28/28 en 2 suites; Jest frontend 17/17 en 2 suites; builds backend (tsc) y frontend (tsc --noEmit, Vite) aprobados. No se ejecutaron E2E, integración PostgreSQL, Docker ni pruebas generales. La evidencia anterior de tarea 42 (PG real 1/1 en 4.102 s y validación manual de 22 estudiantes) fue reportada por el usuario y no se repitió. Tareas 43/F1.4a completadas; AC06 humana y AC03 capacidad siguen pendientes, Sprint 2 abierto.

### Intervención aprobada: correcciones posteriores a pruebas manuales

Se revisó solo el código y SDD relacionados. Causa de estado administrador: la consulta de `postgres-usuario-repository` usaba membresía de ciclo para calcular estado de todos los roles, aunque admins/docentes no pertenecen a ciclos; además el filtro `estado` estaba diseñado para postulantes. Confirmado en el SQL, aún no corregido. La vista de ciclos ya protege POST y cierre en backend mediante `AlcanceAdministrador.General`; el defecto confirmado es que el formulario de creación se renderiza también al administrador de sede. El cambio de rol reutiliza el componente, por lo que mensajes globales no se reinician y puede quedar un secreto temporal en memoria hasta salir de toda la sección.

El catálogo vigente usa `cursos_banco`; la migración 005 no siembra los 17 cursos y Banco acepta asignaciones muchos-a-muchos (`asignaciones_docentes_banco`). `usuarios` impide sede para docentes y no existe relación docente-sede. Auditoría aportada por el usuario: PostgreSQL operativo `evalua_net` inspeccionado en transacción `BEGIN TRANSACTION READ ONLY`/`ROLLBACK`; 31 tablas, cursos y referencias 0 filas, docentes con asignación múltiple 0. `evalua_net_test` no contiene tablas permanentes. No se modificaron datos ni estructuras. La auditoría no informa docentes sin asignación; esa condición se comprobará antes de obligar exactamente un curso. No se aplicará ninguna migración a `evalua_net`.

Las adendas HU25–HU29/RF29–RF34, reglas, tareas 44–52 y F1.6–F1.9 se registraron en análisis y SDD relevantes, sin cambiar tareas completadas; commit documental `a207073`. Se añadió al `AGENTS.md` la metodología permanente de análisis → requisitos/SDD/tareas → implementación → pruebas → evidencias → commits, con push solo autorizado. La parte de tareas 42–43 conserva su evidencia previa. Task44 implementado: SQL y caso de uso separan el estado de cuenta de administradores/docentes del estado académico estudiantil; OpenAPI actualizado. Jest focalizado backend 32/32 en 2 suites y build backend aprobados. No se ejecutó PostgreSQL real por falta de servicio local; validación manual pendiente. En el corte de ese registro, las tareas 45–52/F1.6–F1.9 seguían pendientes; las tareas 45 y 46 se cerraron después según las notas siguientes. No cerrar Sprint 2 ni iniciar Sprint 3.

Task45 implementado y confirmado en `965ad59`: al cambiar el tipo de usuario se limpian mensajes, diálogo/valor de contraseña temporal, entrega temporal, historial, detalles y confirmaciones abiertos. El cierre normal sigue eliminando el secreto. Jest frontend focalizado `gestion.test.tsx` pasó 1/1 y compilación frontend pasó. No se ejecutó Playwright ni prueba manual.

Task46 implementado: el administrador general obtiene tabla de administradores ordenada por nombre/ID desde PostgreSQL, con 15 inicial, opciones 10/15/25/50/100, búsqueda y filtros de sede/estado. Sede y estado se muestran por fila. Alta y detalles se presentan en ventanas; la activación/desactivación queda en Detalles y solo se ofrece para cuentas de sede distintas de la cuenta general. La contraseña se gestiona desde Mi cuenta. Se actualizó el default de backend y OpenAPI; no se modificaron reglas de alcance. Pruebas focalizadas: backend 34/34 en 2 suites y frontend 3/3 en 1 suite; builds backend/frontend aprobados. La prueba sintética comprobó filtros para Hana, Urin y Central, además de alta y cambio de estado. No se ejecutaron E2E, PostgreSQL real ni pruebas manuales. Task46 completada; tarea siguiente 47. Los commits `a207073`, `4c1725d` y `965ad59` son locales no publicados; no se hizo push. Sprint 2 continúa abierto; Sprint 3 no iniciado.

Task47 implementa `GET /api/usuarios/ciclos/{id}/detalle`, agregado global o por sede para AG y alcance de AS derivado del actor autenticado. Cuenta membresías únicas; atribuye archivo por evento dentro del vínculo y evita multiplicación usando `EXISTS`; agrupa por sede y carrera, según la aclaración aprobada por el usuario y RF31/CA-U23. Las rutas existentes mantienen POST/cierre exclusivos de AG. Jest focalizado local: 11 pruebas en 3 suites; el build backend aprobó. La aserción OpenAPI de detalle pasó 1 prueba. Una ejecución completa de Supertest falló por `connect EACCES 127.0.0.1`; las pruebas directas de ruta, la aserción de inventario de rutas y la documentación OpenAPI validan el contrato sin loopback. Posteriormente el usuario ejecutó la integración PostgreSQL real en `evalua_net_test`: 1/1 suite y 1/1 prueba aprobadas, 239 ms de prueba y 5.549 s total; variables temporales eliminadas. Con esta evidencia se cierra task47. No se repitió la integración ni se tocó base operativa, Docker o `.env`.

## Traspaso actual

- Últimas tareas completadas: SDD 47 (implementación `d8187da`, evidencia PostgreSQL confirmada por el usuario), SDD 48/F1.7 (`a4eddcf`) y SDD 49/RF33 con Rendición 11/F1.9 (avance local).
- SDD 48 presenta el detalle del ciclo en ventana accesible y adaptable; explica métricas, permite a AG filtrar por sede, limita AS a su sede autenticada y navega al padrón preservando ciclo/sede autorizada. Crear/cerrar permanece AG-only; distribución por carrera según RF31/CA-U23.
- Task49 deriva MATRICULADO de membresía; bloquea condición manual nueva en UI/REST/XLSX; recuperación y vínculos preservan valores explícitos como LIBRE, y la interfaz solo deriva cuando evidencia membresía. Rendición congela la derivación en padrones nuevos sin tocar intentos previos. Ranking/Analítica siguen consumiendo snapshots.
- Validación de esta sesión: backend 38/38 en cinco suites; OpenAPI estático 1/1; Rendición 4/4; frontend 6/6; builds backend/frontend aprobados. Supertest no pudo enlazar loopback (`connect EACCES 127.0.0.1`); no se ejecutó PostgreSQL real, Docker, E2E ni validación manual. No se repitió PG de task47.
- Siguiente paso exacto: implementar SDD50 como catálogo oficial idempotente y selector consumiendo el contrato público de Banco, preservando las filas existentes y abortando en alias ambiguos.
- Evidencia nueva para SDD50–52, aportada por el usuario: la auditoría fue una transacción `BEGIN TRANSACTION READ ONLY`/`ROLLBACK` en la base operativa `evalua_net`. La base de pruebas `evalua_net_test` no tiene tablas permanentes. En `evalua_net` hay 31 tablas; `cursos_banco` y sus referencias reportaron 0 filas; docentes con múltiples cursos asignados, 0. No se modificaron datos ni estructuras. Esta evidencia no sustituye una integración aislada ni habilita aplicar una migración operativa.
- Pendiente separado para task51: la evidencia recibida no indica cuántas cuentas `usuarios.rol='DOCENTE'` carecen de asignación. La migración añadirá un preflight que aborta antes de DDL si existe un docente sin curso; esta consulta read-only se agrupa con las validaciones finales.
- Validación técnica agrupada para PowerShell: probar migraciones 025/026 en PostgreSQL aislado con esquema existente y fixtures sintéticos; cubrir catálogo vacío, nombres normalizados, alias ambiguo, IDs/referencias previos, docentes sin/múltiples cursos y preservación de sedes/credenciales. No aplicar en `evalua_net` ni reconstruir Docker.
- Decisión confirmada por el usuario: distribución por carrera según RF31/CA-U23, sin agregar métricas de cursos de otros módulos.
- Limitación de validación conservada: la suite HTTP de Supertest no pudo enlazar `127.0.0.1` (`connect EACCES`); pruebas directas de ruta y contrato/inventario OpenAPI sí aprobaron. La integración PostgreSQL real ya fue ejecutada por el usuario y no debe repetirse.

Avance SDD50/Banco13: migración local 025 para catálogo oficial de 17 cursos, lectura paginada por orden canónico y permisos para AG/AS/docentes. Mapea coincidencias normalizadas sin cambiar IDs; preserva referencias y aborta ante duplicidades, colisiones o cursos referenciados sin mapeo aprobado. Jest focalizado 5/5 en 3 suites y compilación backend aprobados. Dos pruebas de integración PostgreSQL están preparadas, ambas omitidas por falta de URL aislada; no se aplicó migración a ninguna base. Task13 y task50 no se marcan completas hasta validar migración, rollback y vínculo de selección/validación en el flujo docente. La evidencia recibida no da el recuento de docentes sin curso; verificarlo read-only antes de restricciones. No se modificó Docker ni la base operativa; Sprint 2 permanece abierto.

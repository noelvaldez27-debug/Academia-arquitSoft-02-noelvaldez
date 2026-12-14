# Especificación — Módulo Gestión de Usuarios

> Historias: HU01, HU02, HU14 a HU29 | Requisitos: RF01, RF02, RF19 a RF34 | Restricciones: RC09, RC15, RC16 | Atributos: AC04, AC05, AC06 | Decisiones: ADR-007, ADR-008, ADR-015, ADR-016
> Las tareas técnicas de este módulo están en `specs/usuarios/tasks.md`.
> Cuando este documento fija un valor que `docs/` no define (duraciones, largos, límites), es una propuesta del equipo y figura en «Pendiente de confirmar».

## Alcance
El módulo registra y administra usuarios (postulantes, docentes y administradores), emite credenciales, autentica con JWT y controla el acceso por rol, sede y curso. No hay autoregistro de ningún usuario (RC09). Los postulantes se registran individualmente o desde Excel con ciclo destino. Docentes tienen una cuenta, un curso principal y membresías en una o varias sedes. Las cuentas, ciclos, catálogo y acciones administrativas conservan límites por rol y sede.

## Roles
- **Postulante.**
- **Docente.**
- **Administrador general:** uno solo, con alcance sobre todas las sedes. Gestiona administradores/docentes, cursos, ciclos, sedes, estudiantes, consultas y cambios de cuenta autorizados, y su propio correo y contraseña.
- **Administrador de sede:** varios por sede, con alcance solo sobre su sede. Gestiona estudiantes y vínculos de docentes de su sede; consulta ciclos e información académica propia; no crea/cierra ciclos ni administra catálogo, curso principal o cuentas globales. Hana, Urin y Central tienen los mismos privilegios locales; Central no es administrador general.

## Datos del usuario
- Postulantes: nombre, DNI (8 dígitos numéricos), sede y carrera. El correo se genera a partir del DNI. La política vigente de contraseña inicial se especifica en la ampliación de credenciales de estudiantes.
- Docentes: apellidos y nombres, DNI único, curso principal y una o varias sedes autorizadas. Correo/credencial inicial siguen la política vigente de docentes. No se crea una cuenta por sede.
- Administradores: nombre, correo y contraseña inicial definidos por quien crea la cuenta. El administrador de sede tiene además una sede; el administrador general no tiene sede.
- Carrera: texto que el sistema normaliza (sin espacios sobrantes y en mayúsculas), para que «Medicina» y «medicina» sean la misma carrera.
- Sede: Hana, Urin y Central, guardadas en una tabla y no escritas en el código.

## Criterios de aceptación
Formato: Dado / Cuando / Entonces.

### CA-U01 Registrar estudiante (HU01, RF01, RF22)
- Dado un administrador general autenticado, cuando registra un estudiante con nombre, DNI, sede y carrera válidos, entonces se crea un usuario con rol Postulante en esa sede.
- Dado un administrador de sede autenticado, cuando registra un estudiante de su sede, entonces se crea el usuario; y si indica otra sede, entonces el sistema responde con acceso denegado.
- Dado un DNI que ya existe, cuando se intenta registrar de nuevo, entonces el sistema rechaza el registro con un error de conflicto, sin revelar a qué sede pertenece.
- Dado un DNI que no tiene 8 dígitos numéricos, un nombre vacío, una carrera vacía o una sede que no existe, cuando se intenta registrar, entonces el sistema rechaza la solicitud con un error de validación.
- Dado un Postulante o un Docente, cuando intenta registrar un estudiante, entonces el sistema responde con acceso denegado.
- Dado un usuario sin sesión, cuando intenta registrar un estudiante, entonces el sistema responde con acceso no autorizado.

### CA-U02 Generación automática de credenciales (HU02, RF02)
- Dado un estudiante o docente recién registrado, cuando se crea su cuenta, entonces su usuario es `dni@sofia.edu` y su contraseña inicial es su DNI.
- Dada una cuenta creada, cuando se consulta la base de datos, entonces la contraseña está guardada con hash y nunca en texto plano (AC04).
- Dada cualquier respuesta de la API o registro de logs, entonces no contiene la contraseña ni su hash.

### CA-U03 Registrar docente (HU14, RF19)
- Dado un administrador general autenticado, cuando registra un docente con nombre y DNI válidos, entonces se crea un usuario con rol Docente y credenciales generadas con la misma regla que los postulantes.
- Dado un administrador de sede, un Docente o un Postulante, cuando intenta registrar un docente, entonces el sistema responde con acceso denegado.
- Dado un DNI ya registrado, cuando se intenta registrar un docente con ese DNI, entonces el sistema rechaza el registro con un error de conflicto.

### CA-U04 Administrador general inicial (RF25)
- Dado un sistema recién desplegado sin usuarios, cuando se ejecuta el script de arranque, entonces se crea el administrador general con el nombre, el correo y la contraseña tomados de variables de entorno, y sin sede.
- Dado un sistema que ya tiene un administrador general, cuando se vuelve a ejecutar el script, entonces no crea otro, aunque el existente haya cambiado su correo.
- Si falta alguna de las variables, el script falla con un mensaje claro y no usa valores de respaldo.
- Los datos del administrador general no deben estar escritos en el código ni en el repositorio.
- Esta cuenta es una excepción a la regla del DNI de RC09.
- Ningún endpoint permite crear un segundo administrador general.

### CA-U05 Iniciar sesión (HU20, RF20, ADR-007)
- Dadas credenciales correctas de un usuario activo, cuando inicia sesión, entonces recibe un JWT que incluye su identificador, su rol y su sede, con una duración configurable.
- Dadas credenciales incorrectas, o las de un usuario desactivado, cuando intenta iniciar sesión, entonces recibe un error de autenticación que no revela si falló el usuario o la contraseña, ni si la cuenta está desactivada.
- Dado un JWT vencido o alterado, cuando se usa en una petición protegida, entonces el sistema responde con acceso no autorizado.

### CA-U06 Control de acceso por rol y por sede (AC04, RC15)
- Dado un endpoint restringido a un rol, cuando lo invoca un usuario con otro rol, entonces el sistema responde con acceso denegado.
- Dado un endpoint protegido, cuando se invoca sin JWT, entonces el sistema responde con acceso no autorizado.
- Dado un administrador de sede, cuando intenta ver, registrar, cargar o desactivar a un estudiante de otra sede, entonces el sistema responde con acceso denegado.
- El rol y la sede que cuentan son los que figuran en la base de datos en ese momento, no los que traía el JWT.

### CA-U07 API pública del módulo
- Los otros módulos solo acceden a datos de usuarios mediante los puertos expuestos en `index.ts`, nunca a la tabla ni al repositorio directamente.
- Esos puertos permiten autenticar y autorizar por rol y sede, y consultar un usuario por su identificador con su sede y su carrera, sin contraseñas ni hashes.
- Todos los endpoints del módulo están documentados en OpenAPI/Swagger (ADR-008).

### CA-U08 Cambiar la propia contraseña (HU21, RF26)
- Dado un usuario autenticado de cualquier rol, cuando envía su contraseña actual correcta y una contraseña nueva válida, entonces la contraseña se actualiza y se guarda con hash.
- Dada una contraseña actual incorrecta, cuando se intenta el cambio, entonces el sistema rechaza la solicitud con un error de autenticación.
- Dada una contraseña nueva que no cumple el largo mínimo, cuando se intenta el cambio, entonces el sistema rechaza la solicitud con un error de validación.
- Dado un usuario sin sesión, cuando intenta cambiar una contraseña, entonces el sistema responde con acceso no autorizado.
- El cambio de contraseña es opcional: ningún usuario está obligado a hacerlo.
- La contraseña nunca aparece en respuestas ni en registros (AC04).

### CA-U09 Cambiar el correo del administrador (HU22, RF26)
- Dado un administrador autenticado, general o de sede, cuando envía un correo válido que no está en uso y su contraseña actual, entonces su correo se actualiza y se usa para iniciar sesión.
- Dado un correo que ya existe, cuando se intenta el cambio, entonces el sistema rechaza la solicitud con un error de conflicto.
- Dado un Postulante o un Docente, cuando intenta cambiar su correo, entonces el sistema responde con acceso denegado.

### CA-U10 Listar usuarios (HU17, RF23)
- Dado un administrador general autenticado, cuando consulta la lista de usuarios con filtro por rol o por sede, entonces ve nombre, DNI, correo, rol, sede, carrera y estado, y nunca la contraseña ni su hash.
- Dado un administrador de sede autenticado, cuando consulta la lista, entonces solo ve los postulantes de su sede.
- Dado un Postulante o un Docente, cuando intenta consultar la lista, entonces el sistema responde con acceso denegado.

### CA-U11 Desactivar y reactivar usuario (HU18, HU16, RF24, RC16)
- Dado un administrador general autenticado, cuando desactiva a un usuario, entonces el usuario queda inactivo, conserva sus datos y no puede iniciar sesión.
- Dado un administrador de sede autenticado, cuando desactiva o reactiva a un postulante de su sede, entonces se aplica el cambio; y si el postulante es de otra sede o es otro tipo de usuario, entonces el sistema responde con acceso denegado.
- Dado un usuario inactivo con un JWT aún vigente, cuando lo usa en una petición protegida, entonces el sistema responde con acceso no autorizado, porque comprueba que el usuario siga activo en cada petición.
- Dado un administrador que intenta desactivarse a sí mismo, o desactivar al administrador general, cuando lo intenta, entonces el sistema rechaza la solicitud.
- Dado un administrador autorizado, cuando reactiva a un usuario inactivo, entonces vuelve a estar activo y puede iniciar sesión con sus credenciales actuales.
- Dado un Postulante o un Docente, cuando intenta desactivar o reactivar a alguien, entonces el sistema responde con acceso denegado.
- Los usuarios no se borran: se conservan para mantener el historial de exámenes y resultados.

### CA-U12 Crear administradores de sede (HU19, RF25)
- Dado un administrador general autenticado, cuando crea una cuenta de administrador de sede con nombre, correo, contraseña inicial y una sede existente, entonces se crea el usuario con ese rol y esa sede, y la contraseña se guarda con hash.
- Dado un correo que ya existe, cuando se intenta crear la cuenta, entonces el sistema rechaza la solicitud con un error de conflicto.
- Dado un administrador de sede, un Docente o un Postulante, cuando intenta crear una cuenta de administrador, entonces el sistema responde con acceso denegado.
- Estas cuentas no usan la regla del DNI: quien las crea define el correo y una contraseña inicial segura.
- No se puede crear una cuenta de administrador general.

### CA-U13 Registro masivo desde Excel (HU15, RF21, ADR-016)
- Dado un administrador autenticado, cuando sube un archivo .xlsx con las columnas Nombre, DNI, Sede y Carrera, entonces el sistema lo acepta, responde de inmediato con un identificador de carga y procesa las filas en segundo plano.
- Dada una carga en proceso o terminada, cuando se consulta con su identificador, entonces muestra el estado, el total de filas, cuántas se crearon, cuántas ya existían y cuántas se rechazaron, con el número de fila y el motivo de cada rechazo. Un administrador de sede solo ve las cargas de su sede.
- Dado un DNI que ya existe, cuando aparece en el archivo, entonces la fila se omite y se cuenta como ya existente, sin error y sin cambios en esa cuenta, y sin revelar a qué sede pertenece. Si la cuenta está desactivada, tampoco se reactiva. Si el nombre difiere, se añade un aviso con el número de fila sin revelar datos de la cuenta registrada.
- Dada una fila con DNI inválido, nombre o carrera vacíos, sede inexistente o DNI repetido dentro del archivo, cuando se procesa, entonces esa fila se rechaza con su número y motivo, sin impedir que se creen las demás.
- Dado un administrador de sede, cuando su archivo trae una fila de otra sede, entonces esa fila se rechaza con su motivo.
- Dado un archivo que no es .xlsx, que supera el tamaño o el número máximo de filas, o que no tiene las columnas esperadas, cuando se sube, entonces el sistema lo rechaza sin crear ningún usuario.
- Dada una carga interrumpida, cuando se vuelve a subir el mismo archivo, entonces se crean solo las cuentas que faltan.
- Dado un Postulante o un Docente, cuando intenta subir el archivo, entonces el sistema responde con acceso denegado.
- El resultado de una carga nunca incluye contraseñas ni hashes (AC04).
- Los límites de tamaño y de filas se configuran con variables de entorno (valores iniciales propuestos: 10 MB y 10,000 filas).

### CA-U14 Sedes (RF22, AC05)
- Dado cualquier administrador autenticado, cuando consulta las sedes, entonces ve la lista de sedes existentes.
- Dado un administrador general autenticado, cuando crea una sede nueva con un nombre que no existe, entonces la sede queda disponible para registrar estudiantes, sin cambiar código.
- Dado un nombre de sede que ya existe, cuando se intenta crear, entonces el sistema rechaza la solicitud con un error de conflicto.
- Dado un administrador de sede, un Docente o un Postulante, cuando intenta crear una sede, entonces el sistema responde con acceso denegado.

## Base de datos y caché
- PostgreSQL, tabla de sedes: identificador y nombre único. Se siembra con Hana, Urin y Central.
- PostgreSQL, tabla de usuarios: nombre, DNI (obligatorio y único para postulantes y docentes), correo único, hash de contraseña, rol, estado activo, sede (obligatoria para postulantes y administradores de sede) y carrera (para postulantes). Un índice único parcial garantiza un solo administrador general.
- PostgreSQL, tabla de cargas masivas: identificador, usuario y sede que la subió, estado, total de filas, creadas, ya existentes, rechazadas, errores por fila y fechas.
- Las tablas se crean mediante migraciones SQL versionadas (ADR-015).
- Redis: no se usa en este módulo.

## Limitaciones conocidas
- El registro individual y la carga masiva se rigen por los requisitos documentados, que no establecen un tope de estudiantes por sede.
- Historial: la especificación original de la contraseña inicial igual al DNI se conserva en RF02/CA-U02. La ampliación aprobada de credenciales determina la política vigente para postulantes; la regla de docentes se mantiene. El cambio voluntario sigue disponible desde Mi cuenta.
- Cambiar la contraseña no cierra las sesiones ya abiertas: un JWT vigente sigue funcionando hasta que venza. Solo la desactivación del usuario se aplica de inmediato.
- No hay recuperación de contraseña olvidada.
- Comprobar en cada petición que el usuario siga activo implica una consulta a PostgreSQL por petición. Si afecta a las pruebas de carga, se puede guardar ese dato en Redis por un tiempo corto.

## Pendiente de confirmar
- Carrera como texto normalizado (lo asumido) o como lista cerrada de carreras mantenida por el administrador general.
- (Resuelto y sustituido por HU29/RF34) Si los docentes pertenecen a una sede; una cuenta puede vincularse a varias sedes.
- Si el administrador de sede puede desactivar y reactivar postulantes de su sede (hoy sí).
- Si el nombre se guarda como un solo campo o separado en nombres y apellidos.
- Tiempo de vida del JWT (propuesta: 8 horas, configurable) y largo mínimo de la contraseña (propuesta: 8 caracteres).
- Si el administrador podrá restablecer la contraseña de un usuario que la olvidó (no incluido por ahora).

## Revisión aprobada de Gestión de Usuarios · HU25–HU29

Esta revisión posterior sustituye explícitamente propuestas anteriores que indicaban que los docentes no pertenecen a sedes, que solo AG los registra, que una cuenta puede tener varios cursos y que la condición se selecciona manualmente en cada alta. Se conserva la historia de decisiones originales.

- **Estado y administración:** AG, AS y docentes muestran el estado de cuenta (`usuarios.activo`), independiente de ciclos. La membresía de ciclo solo determina estado académico del estudiante. AG administra cuentas de sede globalmente; Central no concede alcance general. Tabla compacta por nombre normalizado e ID en PostgreSQL, 15 inicial y límites 10/15/25/50/100; sede, detalles y acciones autorizadas. Avisos/errores se limpian al cambiar de contexto; secretos temporales se eliminan al cerrar y nunca se persisten.
- **Ciclos:** AG crea/cierra; AG y AS consultan. Total = membresías únicas históricas; activo = cuenta actualmente activa entre esas membresías; archivado = evento de archivo asociado al vínculo; carreras = conteo por membresía única. AS consulta solo su sede tomada del actor autenticado. Detalle enlaza al padrón con ciclo/sede. El cierre existente conserva las protecciones de simulacros e intentos.
- **Matrícula:** toda alta, recuperación o vinculación a ciclo abierto produce MATRICULADO. No se solicita condición al crear. Una membresía en el mismo ciclo no se duplica. Se conservan valores explícitos históricos como LIBRE; un dato nulo solo se presenta como MATRICULADO cuando una membresía demuestra la inscripción. No se inventan ciclos.
- **Docentes/cursos:** cuenta y DNI únicos; un curso principal común a todas sus sedes; múltiples vínculos de sede sin duplicar usuario/credencial. AS registra/vincula y desvincula solo en su sede, sin cambiar curso o estado global; AG administra globalmente. Sin sede vinculada no hay permiso académico de sede. Catálogo oficial compartido de 17 cursos con inicialización idempotente.
- **Alta de docente:** el Administrador General selecciona el curso principal desde `GET /api/banco-preguntas/cursos`; Usuarios lo valida mediante el puerto público de Banco y lo persiste junto con la cuenta. No acepta nombre libre ni curso fuera del catálogo.
- **Migraciones:** inspeccionar una base de pruebas y registrar por separado cualquier auditoría operativa de solo lectura; nunca aplicar migraciones a la base operativa sin autorización. El catálogo conserva IDs/referencias existentes, solo canonicaliza nombres inequívocos (mayúsculas, tildes y espacios), y aborta sin cambios ante alias no aprobados, identidades duplicadas, asignaciones docentes múltiples o docentes sin curso. No se escogen o borran datos a ciegas.
- **Compatibilidad del vínculo heredado:** `asignaciones_docentes_banco.docente_id` es `text`, mientras `usuarios.id` es entero; el preflight y el mapeo de curso principal comparan con `u.id::text`. La migración 026 agrega `curso_principal_id` y el historial `docentes_sedes` sin borrar asignaciones previas, credenciales ni IDs.
- **Contrato de gestión de docentes (tarea 52):** la consulta `GET /api/usuarios?rol=DOCENTE` devuelve a AG el alcance global y a AS solo docentes con vínculo activo en su sede autenticada; incluye curso principal y sedes activas. Vincular/desvincular se realiza bajo `/api/usuarios/docentes/{id}/sedes`; AG especifica la sede y AS solo puede afectar la suya, derivada de su sesión. El cambio posterior del curso principal usa `PATCH /api/usuarios/docentes/{id}/curso-principal`, solo AG, y valida el ID contra el catálogo público de Banco. Al registrar inicialmente un docente desde AS, el administrador puede elegir un curso del catálogo; al reutilizar DNI se exige que el curso coincida y solo se crea el vínculo local, sin cambiar curso ni credenciales. La desactivación/reactivación global del docente continúa reservada a AG. Los vínculos terminados conservan fechas históricas y una nueva vinculación crea un evento nuevo.
- **Autorización de consumidores:** el puerto público de Usuarios expone el curso principal y sedes activas, sin credenciales ni datos personales adicionales. Banco admite operaciones docentes solo con curso principal y al menos una sede activa; el banco permanece compartido por curso. Ranking y Analítica filtran por sedes activas vinculadas, aunque el docente no indique sede; una sede solicitada fuera del conjunto activo se deniega. Rendición y Resultados mantienen sus rutas actuales restringidas a postulantes para operaciones de examen/calificación; no se agregan operaciones docentes.
- Trazabilidad agregada: CA-U19–CA-U26 y tareas 44–52; compatibilidad de rendición, ranking/analítica y Banco se especifica en cada SDD afectada.

### Criterios de aceptación de HU25–HU29

- **CA-U19 Estado por rol:** docentes y administradores activos se listan ACTIVO aunque no pertenezcan a ciclos; sus cuentas desactivadas se listan INACTIVO cuando el actor tiene permiso. Estudiante conserva clasificación académica actual.
- **CA-U20 Cambio de contexto:** cambiar rol o salir de una sección no muestra mensajes de una operación anterior; cerrar/cambiar contexto borra del estado en memoria la contraseña temporal revelada. No aparece en almacenamiento persistente ni logs.
- **CA-U21 Gestión administrativa:** AG busca, filtra por sede/estado, pagina con 15 registros iniciales y tamaños 10/15/25/50/100, y ordena A–Z por nombre con ID estable en PostgreSQL; la sede se muestra en la tabla. AS solo ve información de su sede. Alta y Detalles son ventanas; cambio de estado va en Detalles y respeta self-protection, rol y sede. Central y cualquier sede local tienen mismos permisos.
- **CA-U22 Gobierno de ciclos:** AG crea y cierra, con protección actual del cierre. La creación no depende de que ya exista un ciclo abierto. AS obtiene 403 para mutaciones; ambas clases de administrador pueden consultar ciclo.
- **CA-U23 Detalle de ciclo:** `GET /api/usuarios/ciclos/{id}/detalle` devuelve fechas/cierre y métricas agregadas en un diálogo accesible y adaptable, con definiciones visibles de cada métrica. AG ve consolidado o filtra una sede; AS solo la sede obtenida de su sesión. Total cuenta membresías únicas; activo usa `usuarios.activo` al consultar; archivado usa eventos atribuibles al intervalo del vínculo y no infiere con estado actual; carreras cuentan membresías distintas. La agregación no multiplica por auditorías. Navegar a estudiantes abre el padrón con ciclo y, para AG, sede seleccionada; la autorización se revalida en servidor.
- **CA-U24 Matrícula derivada:** alta individual, Excel, recuperación elegible o vínculo a ciclo abierto produce matrícula; DNI repetido en ese ciclo no duplica. El formulario y la carga Excel no aceptan condición manual: una nueva cuenta vinculada recibe MATRICULADO por evidencia del ciclo. Para una cuenta legada, NULL solo se presenta como MATRICULADO si una membresía válida lo demuestra; una condición explícita histórica, incluido LIBRE, se conserva. Rendición congela condición conforme a membresía y no reescribe snapshots existentes.
- **CA-U25 Catálogo:** existen los 17 cursos listados en RF32; consulta es compartida, gestión solo AG, inicialización idempotente. En instalaciones con catálogo previo se preservan IDs y referencias: equivalencias se aceptan solo con canonicalización aprobada o mapeo revisado; alias no resueltos/collisions abortan antes de mutar.
- **CA-U26 Docentes:** un DNI corresponde a una cuenta, una cuenta tiene un curso principal y puede tener varias sedes. El registro AG/AS crea una sola cuenta con curso oficial; AS asigna automáticamente su propia sede y puede elegir solo el curso inicial. Al reutilizar DNI, el curso debe coincidir y no se rotan credenciales. Los cambios posteriores de curso y estado global son exclusivos de AG. Vincular/desvincular AS afecta solo su sede autenticada; AG puede gestionar todas las sedes. Sin sedes activas no hay acceso académico docente. Relaciones históricas sobreviven; una migración ambigua aborta antes de mutar.

Implementación task52: `DocenteRepository` inserta cuenta y vínculo inicial en una sola sentencia; los vínculos retirados conservan su fila y una restricción parcial evita duplicados activos. El listado de docentes por AS limita tanto filas como sedes serializadas a su sede autenticada. `ServicioConsultaUsuarios` expone curso principal, estado activo y sedes activas, sin datos sensibles.

Adenda para Banco task24: el método público `listarSedesActivasDocente` incluye también `tipoAsignacion` por vínculo (`TITULAR_TEORIA`, `SEMINARIO_REFUERZO` o `PENDIENTE_CLASIFICACION`). Es una proyección aditiva de la relación ya vigente, sin credenciales ni acceso externo a tablas. Banco la usa para denegar entregas de preguntas a refuerzo y a vínculos legados sin clasificar.

Corrección de compatibilidad PostgreSQL (CA-U26): el listado de docentes por curso usa `SELECT u.id::text ... ORDER BY u.id` sin `DISTINCT`. La subconsulta `EXISTS` de vínculos activos garantiza que cada usuario aparezca una vez; quitar `DISTINCT` evita que PostgreSQL rechace el ORDER BY por no ser la misma expresión que la proyección casteada. La consulta agregada de sedes usa `array_agg(... ORDER BY ...)`, no el patrón `SELECT DISTINCT` afectado.

Recuperación transaccional de alta docente: `registrarNuevo` usa `ON CONFLICT DO NOTHING` en el `INSERT` de cuenta y traduce una inserción sin fila a `ErrorConflicto`. Así un DNI/correo concurrente no genera la excepción SQL `23505` que dejaría abortada una transacción exterior; la CTE de vínculo inicial tampoco inserta cuando no existe fila nueva. La cuenta y el vínculo siguen siendo una sola sentencia atómica. Errores SQL distintos de unicidad continúan propagándose para que el límite transaccional los revierta.

Verificación final CA-U26 (tarea 52): el usuario confirmó la integración contra PostgreSQL aislado `evalua_net_test` después de `91253ca`: 1/1 suite y 1/1 prueba aprobadas, caso 340 ms y total 5.745 s. Cubre persistencia de alcance, vínculo histórico y curso único, además del rechazo de DNI duplicado y consulta posterior del historial. El contrato HTTP de Usuarios se confirmó previamente con 80/80 pruebas en dos suites. No se repitieron esas ejecuciones ni se modificó la base operativa.

## Ampliación aprobada para ciclos

Historial de decisión: CA-U13 había distinguido importación normal (omite todo DNI existente) y nuevo ciclo explícito (omite activos y puede recuperar archivados autorizados). La ampliación posterior de ciclo de esta especificación sustituyó ese selector para nuevas solicitudes: ahora toda importación elige un ciclo destino y clasifica de forma automática. Se conserva la semántica almacenada de cargas antiguas. CA-U11 requiere invalidación permanente de JWT anteriores al archivado. La entrega masiva se reserva al administrador responsable mediante Excel temporal de un solo uso. Los criterios detallados CA-VS01–04 se encuentran en la [SDD de validación](../validacion-sprint-2/spec.md).

## Ampliación aprobada: tolerancia de formato para Excel

La carga masiva reconoce estos encabezados equivalentes, con independencia de mayúsculas, tildes y espacios repetidos: Nombre (`NOMBRE`, `NOMBRES`, `NOMBRE COMPLETO`, `NOMBRES COMPLETOS`, `APELLIDOS Y NOMBRES`); DNI (`DNI`, `D.N.I.`, `DOCUMENTO DE IDENTIDAD`); Carrera (`CARRERA`, `CARRERA PROFESIONAL`); Sede (`SEDE`, `CEDE`). Se conservan encabezados opcionales existentes. La fila de encabezados se busca entre las primeras 20 filas; filas vacías, columnas numeradas/sin encabezado y columnas adicionales se ignoran. Si dos columnas representan un mismo campo reconocido, se informa la ambigüedad y se rechaza el archivo.

El DNI se acepta como texto o número únicamente si representa exactamente ocho dígitos; nunca se completan ceros ni se inventan dígitos. Los nombres personales no se corrigen automáticamente. Se recortan y compactan espacios en valores; la sede se consulta en el catálogo existente sin distinguir mayúsculas/minúsculas. El administrador general requiere columna Sede. El administrador de sede puede omitirla y se asigna exclusivamente su sede autenticada; si especifica otra, se rechaza la fila. Se conservan permisos, duplicados, ciclos, límites y procesamiento asíncrono.

Una columna opcional Condición puede permanecer en archivos heredados; sus valores no se importan. Si una fila especifica condición, se rechaza con motivo por fila porque la matrícula se deriva del ciclo.

Ante errores HTTP de validación al subir Excel, la interfaz puede presentar el mensaje seguro de validación enviado por el servidor. No se muestran detalles internos, secretos, credenciales ni trazas, y no cambia el manejo de errores de otras funciones REST.

## Ampliación aprobada: importación automática por ciclo

Toda nueva importación requiere un ciclo académico abierto y autorizado, persistido en la carga y revalidado al procesar cada lote. El administrador elige un destino; el archivo no necesita una columna de ciclo. DNI nuevo crea la cuenta y su membresía en una operación atómica. Un postulante archivado elegible de un ciclo anterior se recupera con nueva credencial provisional solo si el nombre coincide con la identidad registrada y la sede/permisos coinciden. Un postulante activo sin membresía se vincula sin modificar la cuenta ni credenciales, con identidad/sede verificadas. Ya vinculado al ciclo se cuenta aparte y no se modifica. La membresía activa en otro ciclo, cuenta bloqueada/suspendida por otra causa o discrepancia de identidad se rechaza o advierte sin recuperación/vinculación automática. Los DNI existentes mantienen la privacidad de sede.

Los resultados por fila se clasifican como creados, recuperados, vinculados, ya existentes en el ciclo o rechazados; cada fila pertenece a una sola categoría, con advertencias separadas. El alta individual de estudiantes también requiere ciclo abierto y enlaza su membresía. Cargas históricas cuyo `ciclo_id` es nulo conservan su procesamiento anterior y no reciben un ciclo inferido.

Esta ampliación sustituye para las nuevas solicitudes la selección entre “solo altas” y “nuevo ciclo” descrita por CA-U13: toda importación ahora selecciona un ciclo destino y usa la clasificación automática anterior. Los mensajes y resultados de cargas ya existentes conservan el comportamiento y valores persistidos; no se infiere ciclo para ellas.

## Ampliación aprobada: credenciales de estudiantes

Esta decisión posterior modifica para postulantes la regla provisional de cambio obligatorio inicial de CA-U02/CA-U08 y la recuperación que emitía credenciales nuevas descrita en CA-VS01–04; las reglas de docentes y administradores permanecen vigentes. La contraseña inicial de estudiantes será aleatoria criptográfica y almacenada con bcrypt por defecto; una variable explícita permite usar el DNI solo con `NODE_ENV=test` o `development`, nunca en otros entornos. La opción está apagada por defecto y se usa exclusivamente con datos sintéticos. El DNI no se completa ni modifica. Una nueva contraseña inicial no exige cambio ni caduca; su entrega administrativa de un solo uso mantiene el plazo vigente de 24 horas. El cambio desde Mi cuenta es voluntario y requiere la contraseña actual. Tras el restablecimiento administrativo, la contraseña temporal vence a las 24 horas y el cambio es obligatorio antes de entrar al panel. Las credenciales provisionales antiguas con cambio obligatorio pendiente conservan esa condición hasta resolverla.

Política vigente: el estudiante cambia voluntariamente su contraseña desde Mi cuenta con su contraseña actual; esta acción no implica caducidad ni bloqueo de acceso. Después de un restablecimiento administrativo, la contraseña temporal vence en 24 horas y el sistema exige cambiarla al iniciar sesión. Las credenciales provisionales antiguas con cambio obligatorio pendiente conservan ese requisito hasta resolverse. Una nueva contraseña inicial emitida con el alta no obliga a cambiarla.

La migración añade un estado independiente de cambio obligatorio y marca como pendientes las credenciales que ya tenían `password_provisional_hasta`, conservando su expiración. No se limpian esos pendientes por defecto ni se inventan eventos de auditoría anteriores. Una recuperación académica elegible conserva el hash, la expiración y el estado obligatorio existentes, revoca sesiones antiguas y no asigna otra contraseña. Si perdió acceso, el administrador puede restablecerla.

El restablecimiento de un postulante genera una contraseña temporal aleatoria mediante generador criptográfico, guarda solo bcrypt, vence en 24 horas, incrementa la versión de sesión e impone cambio antes de cualquier otra operación autenticada. El texto se devuelve únicamente en la respuesta privada de esa operación, con `Cache-Control: no-store`, para mostrarse una vez al administrador tras confirmar que verificó la identidad y entregará la credencial en privado. No hay endpoint para volver a consultarla.

La auditoría nueva registra solo eventos posteriores a la migración: `ASIGNACION_INICIAL`, `CAMBIO_VOLUNTARIO`, `CAMBIO_OBLIGATORIO` y `RESTABLECIMIENTO_ADMINISTRATIVO`. Cada fila registra estudiante, actor, fecha y evento; nunca contraseña, hash ni valor temporal. El alta inicial y los cambios se guardan atómicamente con su evento. La recuperación académica conserva contraseña y estado sin crear un evento de credenciales. `GET /api/usuarios/estudiantes/{id}/credenciales/historial` expone solo estado seguro, actor, fecha y evento, con paginación de máximo 50; si no hay eventos, presenta `eventos: []` y total 0. Solo el Administrador general y el Administrador de sede dentro de su sede pueden consultar o restablecer.

La implementación actual no cuenta con limitación de intentos de login y las especificaciones no fijan umbral, ventana ni almacenamiento compartido para ese control; esta revisión no introduce un valor arbitrario.

## Ampliación aprobada: padrón y gestión accesible de estudiantes

Trazabilidad aditiva: HU23/HU24 → RF27/RF28 y AC09 → CA-U15–CA-U18 → tareas 36–43 en este SDD y F1.4/F1.5/F1.4a en el SDD frontend. Las tareas 42–43 son adendas posteriores; no reescriben los requisitos ni tareas originales completadas.

### CA-U15 Padrón paginado y filtros (HU23, RF20, RF23, RF27, RC15, AC09)
- El GET paginado de usuarios aplica en PostgreSQL q (nombre, DNI o correo), sede, carrera, ciclo y estado antes de contar y paginar; para estudiantes ordena A–Z por el nombre completo registrado y usa el ID como criterio secundario estable. La respuesta no excede el límite solicitado e informa página, límite, total exacto y datos solamente del alcance autenticado.
- La interfaz ofrece 10, 15, 25, 50 y 100, con 15 por defecto para estudiantes, navegación primera/anterior/números cercanos/siguiente/última y salto a página. Muestra rango visible y total; filtros o tamaño modificados vuelven a página 1, limpian selección y no disparan consultas redundantes. Si baja el total, la página se corrige a la última válida.
- El Administrador general puede filtrar sede; el Administrador de sede no recibe selector de sede, ve su sede asignada y el servidor impone su sede autenticada en resultados, conteos, búsqueda, opciones y cualquier parámetro manipulado.
- Estado se deriva de la cuenta, membresías y auditoría existentes: ACTIVO cuando la cuenta está activa y tiene una membresía vigente; ARCHIVADO cuando está desactivada y su última operación pertinente es ARCHIVADO, sin recuperación o vínculo posterior; INACTIVO para los demás casos sin membresía vigente. Carrera y ciclo proceden de registros existentes. La búsqueda y filtros son combinables y limpiables.
- En una prueba funcional con 2,000 estudiantes sintéticos, consultas paginadas devuelven solo la página pedida y conteos correctos por filtros y alcance. Esto no es una prueba de carga ni una afirmación de concurrencia.

### CA-U16 Tabla compacta y detalle (HU24, RF27/RF28, RC15, AC09)
- La tabla muestra selección, correlativo, nombre completo, estado y acción Detalles; no incrusta formularios ni acciones secundarias. Su altura está limitada con desplazamiento interno, cabecera fija y paginación visible debajo; aprovecha el ancho disponible y conserva el diseño adaptable y los estados de carga/error/vacío.
- Detalles presenta nombre, DNI, correo, sede, carrera, todos los ciclos vinculados, estado y condición. Los datos provienen del servicio autorizado y nunca incluyen contraseñas/hash. Solo condición conserva edición porque es la única edición de perfil existente; no se añade edición de identidad.
- Las ventanas son accesibles por teclado, mantienen/restauran foco, permiten Escape, gestionan foco visible y admiten desplazamiento interno en móvil.

### CA-U17 Alta, contraseña e historial en ventanas (HU01/HU02/HU21/HU24, RF01/RF26/RF28)
- Registrar estudiante abre una ventana y conserva ciclo abierto obligatorio, validación DNI/duplicados, recuperación, sede asignada, política de credenciales e informe de éxito. La tabla se actualiza al registrar.
- Restablecer contraseña identifica al estudiante, conserva confirmación de identidad, procesamiento único y reglas existentes; muestra la credencial temporal solo ante éxito, permite verla/ocultarla/copiarla, explica expiración de 24 horas y cambio obligatorio, y no ofrece consultar contraseñas pasadas.
- Al cerrar la ventana de entrega se limpia el secreto del estado en memoria. Nunca se guarda en almacenamiento web, logs o evidencias.
- El historial muestra fecha, evento y responsable, respeta el tamaño máximo de 50 y los permisos por sede; nunca incluye secretos ni hashes.

### CA-U18 Archivado de estudiantes (HU16/HU18/HU24, RF20/RF24/RF28, RC15/RC16)
- Archivado individual desde Detalles y masivo requieren confirmación. La selección masiva se limita a la página visible, indica el número, y se limpia al cambiar página o filtros. Reglas de ciclo/intent activo, permisos y archivado lógico existentes permanecen; no se hace borrado físico.

### Resultado de implementación de tareas 37–41 y F1.4/F1.5
- El alcance de Administrador de sede se deriva solo del principal autenticado; falta de alcance o sede asignada se deniega. Administrador general conserva la consulta global. Búsqueda, total, conteo y opciones comparten el ámbito de sede en PostgreSQL central.
- Registro histórico de implementación inicial (antes de la adenda de tarea 43): la pantalla ofrecía selección, correlativo, nombre, estado y Detalles; tamaños 10/25/50/100, 25 por defecto, filtros y navegación. La adenda vigente CA-U15/U16 especifica 15 por defecto, tamaños 10/15/25/50/100, orden alfabético en PostgreSQL y tabla de altura limitada.
- Datos de prueba son sintéticos; la prueba de 2,000 filas es un fixture funcional de repositorio, no una carga. Las verificaciones HTTP/OpenAPI que necesitan abrir socket no fueron ejecutables en el entorno local por EACCES.

El diseño conserva la base central PostgreSQL y las restricciones del backend autenticado. Las opciones dinámicas se derivan del catálogo/estudiantes existentes; no se introduce catálogo de carreras ni una edición nueva de datos personales.

### Validación de la adenda del padrón
La adenda HU23/RF27/AC09/CA-U15/U16 quedó implementada y validada con Jest focalizado de backend 28/28 y frontend 17/17, y compilaciones de ambos proyectos aprobadas. El usuario confirmó por separado la validación PostgreSQL real y manual de la tarea 42 (22 estudiantes); no se repitió en esta adenda.

## Adenda aprobada por observaciones manuales · HU30/HU31

Esta revisión conserva CA-U15–CA-U26 y agrega criterios de presentación y validación, sin cambiar el catálogo de 17 cursos ni el modelo de cuenta/curso/sedes.

### Adenda de continuidad Sprint 3 · administración, simulacros y cargas

- **CA-U33 Desactivación administrativa:** AG puede desactivar/reactivar administradores de sede ajenos a su cuenta. La interfaz comunica fallos dentro del diálogo y, ante éxito, actualiza el detalle y vuelve a consultar el listado. Un cambio de estado incrementa `version_sesion`; las peticiones protegidas siguen comprobando cuenta activa y versión, por lo que desactivar bloquea de inmediato y reactivar no reactiva tokens anteriores. No se alteran historial, credenciales ni alcance.
- **CA-U34 Acceso directo a carga de estudiantes:** la sección Estudiantes de AS ofrece accesos al registro individual, importación Excel e historial de cargas existentes. Importación e historial reutilizan las pantallas y APIs actuales; el backend mantiene ciclo obligatorio, procesamiento asíncrono, asignación de sede autenticada y errores por fila. No se agrega una ruta alternativa de datos ni se permite seleccionar otra sede.

- **CA-U27 Ciclo y navegación:** detalle muestra métricas vigentes y distribuciones compactas por sede y carrera (matrículas, cuentas activas, archivados), sin duplicar sede en una consulta ya limitada. La explicación inicia contraída. Cabecera/cierre y acción de navegación quedan visibles con desplazamiento central. AG navega a `/panel/general/usuarios` con rol Estudiantes y filtros efectivos de ciclo/sede; AS al padrón propio con ciclo y sede forzada. La API vuelve a aplicar permisos.
- **CA-U28 Condición derivada:** condición del estudiante es solo lectura en detalles, registro y recuperación. No existe endpoint mutador de condición manual; membresía válida deriva matrícula, y datos históricos/snapshots no cambian.
- **CA-U29 Gestión de docentes:** búsqueda por nombre/DNI/correo. AG filtra sede, curso y estado; AS filtra curso y estado sin selector de sedes ajenas. PostgreSQL filtra y ordena antes de paginar; cada cuenta aparece una vez. Tabla resumida omite DNI/correo y conduce a Detalles.
- **CA-U30 Alta y acciones docentes:** AG registra con uno o más vínculos de sede; AS registra con sede derivada. Cuenta nueva y vínculos son atómicos. DNI existente requiere curso coincidente y vínculo no duplicado. Errores seguros se muestran en el diálogo, conservando el formulario abierto y sus valores. Las acciones mantienen permisos CA-U26.

La evidencia de código y pruebas para esta adenda se incorporará por tarea; AC06 humana, PostgreSQL real cuando aplique y pruebas manuales de usuario permanecerán diferenciadas.

### Evidencia PostgreSQL de CA-U30 / Usuarios 56
El usuario ejecutó `postgres-docente-repository.integration.test.ts` en la base aislada `evalua_net_test`: PASS, 1/1 suite, 1/1 prueba, 533 ms de caso y 7.542 s total. El nombre del test cita CA-U26 por las verificaciones de alcance/curso/historial, pero el cuerpo también comprueba CA-U30: crea un docente con dos sedes, vuelve a solicitar vínculos ya activos, verifica respuesta idempotente y confirma que no se duplican filas. También comprueba que al desvincular una sede se conserva su fila histórica. El escenario de reuso por DNI y conservación de credenciales se cubre por las pruebas focalizadas de aplicación. No se modificó la base operativa ni se aplicaron migraciones; PostgreSQL estaba healthy y las variables temporales se eliminaron.

### Contrato de consulta de sedes propias (HU32/RF38)

El docente autenticado puede consultar únicamente las sedes activas vinculadas a su propia cuenta mediante `GET /api/usuarios/docentes/mis-sedes`. El endpoint no admite un identificador de usuario y no reemplaza ni amplía el catálogo administrativo `GET /api/usuarios/sedes`.

## Adenda de planificación · responsabilidades docentes por sede · RF40

- **CA-U31 (propuesto para validación):** el tipo de responsabilidad pertenece al vínculo docente-sede, no a la cuenta ni al curso principal. Los tipos planteados son TITULAR_TEORIA y SEMINARIO_REFUERZO. Para cada sede/curso se permite como máximo un vínculo titular activo y varios vínculos de reforzamiento. AG supervisa globalmente y AS administra vínculos de su sede; el detalle de quién asigna/cambia el tipo requiere decisión pendiente. Cuenta, DNI, curso, credenciales e historial continúan únicos y preservados.
- Migración propuesta: preflight de duplicados/conflictos y conservación de filas/IDs. Los vínculos legados no se clasifican automáticamente como titulares; requieren inventario y resolución autorizada. No aplicar restricción hasta resolver la clasificación histórica.

### CA-U31 aprobado · responsabilidades por vínculo docente-sede (RF40)

Cada fila de `docentes_sedes` tiene tipo TITULAR_TEORIA o SEMINARIO_REFUERZO. Un docente conserva una cuenta/DNI y un curso principal único, pero puede tener tipos distintos en sedes diferentes. Solo existe un titular activo por sede y curso; se permiten varios docentes de reforzamiento. AG puede gestionar todas las sedes; AS solo sus vínculos en la sede autenticada. Los cambios de curso principal y la desactivación/reactivación global siguen siendo exclusivos de AG. Toda operación valida rol y alcance en servidor.

Las filas vigentes anteriores a la migración se conservarán como PENDIENTE_CLASIFICACION (sin conceder privilegios de titular ni eliminar su acceso previo conforme al control vigente). AG puede clasificarlas globalmente; AS puede clasificar solo vínculos de su sede. Se requiere una acción explícita con confirmación y auditoría. La clasificación valida el curso único y la unicidad de titularidad concurrentemente; conflictos se rechazan sin alterar la asignación existente. La restricción de PostgreSQL es autoridad final.

### CA-U32 aprobado · alta/vínculo y cambio de tipo

Al registrar un docente se proporciona exactamente una asignación por cada sede solicitada: AG declara sede y tipo para cada una; AS solo puede declarar su sede, cuyo ID deriva de la sesión. Al vincular un docente existente se requiere tipo explícito, el DNI/curso/cuenta existentes se conservan y la operación es idempotente solo si la misma sede ya tiene el mismo tipo. Tipo diferente requiere cambio explícito autorizado. Cualquier segundo titular del mismo curso/sede devuelve conflicto seguro (409) y conserva identidad, credenciales, vínculos e historial. Cambio global de curso se revierte si incumple la unicidad en cualquier sede.

La migración 028 planificada conserva IDs, fechas y relaciones históricas; clasifica filas previas como PENDIENTE_CLASIFICACION sin asignar tipos automáticamente. Una clave única PostgreSQL de ocupación vigente `(sede_id, curso_id)` impide titulares concurrentes. Una operación atómica mantiene tipo, vínculo y ocupación consistentes; cambio de curso en cualquier sede que colisione se revierte completo. El preflight detecta datos incompatibles y la clasificación es administrativa/auditable. No se aplica a base operativa.

### CA-U35 · importación masiva de docentes por Excel · 2026-12-08
AG y AS descargan una plantilla `.xlsx` de una hoja. Sus columnas son DNI, NOMBRE, CURSO y TIPO; AG incluye SEDE y AS no la selecciona, pues se toma exclusivamente de la sesión. CURSO resuelve uno de los 17 cursos oficiales y TIPO admite TITULAR o REFUERZO, que se mapean a las responsabilidades vigentes por sede. El registro individual permanece disponible.

La vista previa es paginada y muestra cada fila original con categoría NUEVO, VINCULACION, EXISTENTE_SIN_CAMBIOS, CONFLICTO o ERROR y motivo seguro. Rechaza DNI inválido, encabezados/datos inválidos, curso/tipo/sede desconocidos, duplicados internos de misma pareja DNI/sede, curso principal distinto, tipo discordante o conflicto de titularidad. El mismo DNI puede aparecer para sedes diferentes en la carga AG, conservando un único usuario/curso. Antes de confirmar se vuelve a comprobar todo contra el estado actual; confirmaciones repetidas no duplican trabajos ni registros.

El trabajo se procesa de forma asíncrona con seguimiento por estado y resumen por categoría. Cada fila pasa por `RegistrarDocenteUseCase`: altas nuevas siguen exactamente la política vigente de credenciales; las existentes conservan cuenta, clave/hash, curso, vínculos e historial y solo se agrega el vínculo permitido cuando corresponda. AS solo puede preparar, consultar y procesar relaciones de su propia sede; AG conserva alcance global. Las cargas de estudiantes mantienen sus tablas, endpoints y validaciones independientes.

Aceptación: (1) la plantilla tiene una hoja y columnas del rol; (2) solo se asignan cursos oficiales y tipos permitidos; (3) no se acepta sede alterna para AS; (4) la vista previa es paginada e informa todas las categorías y número real de fila; (5) DNI/curso/tipo/sede/titularidad y pares duplicados se validan antes y se revalidan al confirmar; (6) el trabajo devuelve ID/estado y resumen de progreso por fila; (7) una confirmación repetida no crea un segundo trabajo; (8) repetir carga crea solo las vinculaciones idempotentes previstas, sin cuenta duplicada ni cambio de credenciales; (9) los conflictos de unicidad se reportan sin desactivar ni reescribir vínculos; (10) AG consulta global y AS solo su sede; (11) APIs están en OpenAPI y se prueban permisos, errores, outbox/worker y aislamiento PostgreSQL.

### Adenda técnica de autenticación · implementación de ServicioHash (2026-12-02)

El adaptador de infraestructura usa bcrypt nativo asíncrono detrás del puerto `ServicioHash`, conservando el costo de producción 10 y sin modificar rutas, contratos, JWT, permisos, credenciales ni flujos de autenticación. La representación bcrypt existente se verifica sin migrar ni reescribir hashes; las pruebas verifican interoperabilidad con hashes históricos generados por bcryptjs y entradas Unicode UTF-8. No se almacena contraseña en claro. Se conserva el rechazo de entradas vacías y la comparación segura de entradas inválidas.

La razón del cambio es evaluar si trasladar el cálculo fuera del hilo principal de JavaScript reduce la contención observada: el perfil sintético aportado el 2026-12-02 midió 684.54 ms para 10 comparaciones consecutivas a costo 10, mientras la campaña de 100 VU registró p95 de autenticación de 7,323.5 ms y p95 habitual de 5,847.3–6,250.5 ms, sin errores técnicos. Esto es una hipótesis de cuello de botella, no una atribución causal ni una mejora probada.

La comparación de `UV_THREADPOOL_SIZE=4` y `8` se limita al Compose aislado `evalua-campana-k6-demo`; no cambia el valor operativo predeterminado. No modificar AC03 ni sus umbrales: AC03 solo podrá cerrarse con resultados reproducibles de la campaña autorizada. bcrypt 6 declara soporte para Node >=18, Windows x64/arm64 y Linux musl; los binarios precompilados se distribuyen bajo disponibilidad de mejor esfuerzo, por lo que Windows y node:20-alpine deben validarse separadamente antes de actualizar Docker operativo. Referencia del mantenedor: https://github.com/kelektiv/node.bcrypt.js/blob/master/README.md.

#### Proyección de autenticación por petición · cambio aprobado 2026-12-02

Cada petición protegida seguirá consultando PostgreSQL y comprobando la cuenta activa, versión de sesión, vigencia y obligación de cambio de credencial, además del rol, alcance y sede actuales. El adaptador de Usuarios devolverá para este fin una proyección mínima sin DNI ni hash de contraseña. No se almacena en caché ni se confía en el rol/sede del JWT; rutas, códigos HTTP y reglas de autorización no cambian.

Implementación de task65: el adaptador `PostgresUsuarioRepository.buscarParaAutenticacion` selecciona únicamente ID, nombre, correo, rol/estado, versión, credencial temporal y datos de rol/sede necesarios; MiddlewareAutenticacion la prefiere y conserva consulta por petición. `buscarPorId` sigue disponible para casos de uso que necesitan la entidad completa. La proyección no tiene DNI ni hash, no usa caché y no cambia JWT ni respuestas REST.

## Integración futura con planificación semanal · sin implementación

Usuarios mantiene la autoridad de ciclos, sedes, catálogo de cursos y asignaciones docente-sede (titular/refuerzo). Banco consume contratos públicos; no consulta tablas del módulo. Solo se ampliará la API si el análisis focalizado demuestra que faltan fechas del ciclo, vínculo/tipo activo u opciones permitidas. AS permanece limitado a su sede y AG conserva alcance global; no se crean salones ni cursos duplicados.

### Estado de integración de Etapa 2 · 2026-12-06
La consulta pública de ciclos incorpora la información necesaria para planificación semanal y Banco no accede al repositorio/tablas de Usuarios. La pantalla de ciclos de AS es de solo lectura; AS mantiene Estudiantes y Docentes, pero no dispone de Sedes. El alta de estudiante se ofrece solo en la sección Estudiantes. La validación actual de Gestión de Usuarios está registrada en `specs/usuarios/tasks.md` y `PROGRESO.md`; la integración PostgreSQL 040 posterior al cambio SQL y la E2E/validación visual permanecen pendientes.

### Ampliación aprobada: interoperabilidad de carga Excel
Los tres procesos de importación (estudiantes, docentes y planificación) admiten libros XLSX/OOXML y XLS/BIFF. La detección del formato se basa en la firma del contenido; no se confía en el MIME del cliente. Se conservan validaciones de filas, permisos, sedes, ciclos, duplicados, previsualización/procesamiento asíncrono y plantillas XLSX.

### CA-U36 · exportación segura de padrones · 2026-12-09
- En Estudiantes y Docentes se presentan tres acciones principales: registrar, importar Excel y exportar Excel. Descargar plantilla permanece disponible solo dentro del diálogo de importación.
- La exportación devuelve un XLSX de una hoja, con columnas y orden especificados por RF56; incluye todas las coincidencias de filtros, no solo la página consultada.
- AG solo exporta sedes autorizadas y AS solo su sede autenticada. Las consultas y filtros se aplican en backend; no se aceptan cambios de alcance solicitados por cliente.
- Docentes se representan por vínculo sede-asignación, con una fila por vínculo; estudiantes usan ciclo académico derivado de los datos persistidos. DNI se escribe como texto y no se incluyen credenciales ni secretos.
- Sin coincidencias, la interfaz informa que no hay registros; los errores de descarga muestran un mensaje seguro y comprensible.
- Evidencia técnica 2026-12-09: generador XLSX, caso de uso y consulta SQL focalizados 30/30; rutas HTTP protegidas 4/4; contrato OpenAPI 46/46. Frontend Gestión de usuarios y cliente REST 27/27; compilaciones backend y frontend aprobadas. Pruebas con datos ficticios. La carga manual de docentes de Central (16 altas sin errores/conflictos) es evidencia separada y no sustituye la validación automatizada RabbitMQ de CA-U35.

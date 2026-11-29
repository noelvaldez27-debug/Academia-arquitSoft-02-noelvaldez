# Tareas — Módulo Gestión de Usuarios

> Basado en: HU01, HU02, HU14 a HU22 | RF01, RF02, RF19 a RF26 | RC09, RC15, RC16 | AC04, AC05 | ADR-007, ADR-008, ADR-015, ADR-016 | Criterios CA-U01 a CA-U14 de `specs/usuarios/spec.md`. Ruta del módulo: `src/modules/usuarios/`
> Requiere: `specs/base/tasks.md` completo (proyecto Node.js + TypeScript, Docker, PostgreSQL y CI ya funcionando).
>
> Reglas de este módulo:
> - Cada tarea que agrega código incluye sus pruebas con Jest. Las pruebas unitarias no usan base de datos, red ni la IA real.
> - Toda variable de entorno nueva se propone con su nombre antes de agregarla, se documenta en `.env.example` y se pasa al servicio `backend` de `docker-compose.yml`, con valores de ejemplo falsos.
> - Toda librería nueva (hash de contraseñas, JWT, subida de archivos, lectura de Excel) se propone y se justifica antes de instalarla, con `npm view` y `npm audit`. No se usa ningún ORM.
> - La imagen final de Docker solo contiene `dist/` y las dependencias de producción. Todo lo que el módulo necesite en ejecución (archivos .sql de migraciones, scripts de migración y de arranque) debe llegar a la imagen y ejecutarse con `node` sobre `dist/`, no con `ts-node`.
> - Si una tarea contradice `specs/usuarios/spec.md` o algo de `docs/01-analisis-de-sistema/`, el agente se detiene y pregunta: no modifica la especificación por su cuenta.
> - Las tareas 19 a 22 (carga masiva) pueden dejarse para el final del módulo si los módulos 2 a 6 necesitan avanzar antes.

- [x] 1. Crear la estructura del módulo usuarios: dominio, aplicacion, infraestructura, presentacion, usuarios.module.ts e index.ts
- [x] 2. Mecanismo simple de migraciones SQL, compartido con los demás módulos (ADR-015): archivos .sql numerados que un script aplica en orden y registra en una tabla de control, sin ORM ni librerías nuevas. El diseño se propone antes de escribir (dónde van los archivos y cómo se ejecuta con docker compose). Como el Dockerfile hoy solo copia `dist/`, esta tarea puede modificarlo únicamente para que los archivos .sql lleguen a la imagen, y el script se ejecuta con `node` dentro del contenedor. Se documenta en `docs/despliegue.md`
- [x] 3. Dominio: entidad Usuario (nombre, DNI, correo, rol, activo, sede, carrera), roles (Postulante, Docente, Administrador), alcance del Administrador (general, sin sede, o de sede, con una sede), entidad Sede, y puertos usuario-repository.ts y sede-repository.ts
- [x] 4. Infraestructura: migraciones y repositorios de sedes y de usuarios (RC07, RC15). La tabla de sedes se siembra con Hana, Urin y Central. La tabla de usuarios exige DNI único para postulantes y docentes, correo único, estado activo, sede para postulantes y administradores de sede, y carrera para postulantes. Un índice único parcial garantiza que exista un solo administrador general. Las pruebas del repositorio usan un pool simulado, sin Docker
- [x] 5. Generación automática de credenciales para postulantes y docentes (RF02, RF19, HU02, CA-U02): usuario dni@sofia.edu y contraseña inicial igual al DNI, guardada con hash (AC04). La librería de hash se propone y se justifica antes de instalarla
- [x] 6. Caso de uso: registrar estudiante con nombre, DNI, sede y carrera (RF01, RF22, HU01, CA-U01). Lo ejecuta el administrador general (cualquier sede) o el administrador de sede (solo su sede); no existe autoregistro (RC09). La carrera se normaliza (sin espacios sobrantes y en mayúsculas). Debe quedar como una operación interna reutilizable, que también usará la carga masiva (tarea 21)
- [x] 7. Caso de uso: registrar docente con nombre y DNI (RF19, HU14, CA-U03). Lo ejecuta solo el administrador general y reutiliza la generación de credenciales de la tarea 5
- [x] 8. Script de arranque (seed) que crea el administrador general con nombre, correo y contraseña tomados de variables de entorno, sin valor de respaldo: si falta alguna, falla con un mensaje claro. No crea otro si ya existe un administrador general (CA-U04). Se compila a `dist/`, se ejecuta con `node` (por ejemplo con `docker compose exec backend`) y se documenta en `docs/despliegue.md`
- [x] 9. Caso de uso: iniciar sesión y emitir JWT con identificador, rol y sede, y duración configurable por variable de entorno; un usuario desactivado recibe el mismo error genérico que unas credenciales incorrectas (ADR-007, CA-U05). Si JWT_SECRET falta, o empieza por `cambiar_` cuando NODE_ENV es production, falla con un mensaje claro (hay dos valores de ejemplo: el de `.env.example` y el de respaldo del compose). La librería de JWT se propone y se justifica antes de instalarla
- [x] 10. Middleware de autenticación y autorización por rol y por sede, que además comprueba en cada petición que el usuario siga activo y toma su rol y su sede actuales de la base de datos (AC04, ADR-007, RC15, CA-U06)
- [x] 11. Presentación: usuario.controller.ts y usuario.routes.ts con los endpoints de registrar estudiante, registrar docente e iniciar sesión, documentados en OpenAPI/Swagger (ADR-008)
- [x] 12. Caso de uso: cambiar la propia contraseña, con contraseña actual y largo mínimo; es opcional para todos los roles (RF26, CA-U08). Incluye su endpoint y su documentación OpenAPI
- [x] 13. Caso de uso: cambiar el propio correo del administrador, con su contraseña actual (RF26, CA-U09). Incluye su endpoint y su documentación OpenAPI
- [x] 14. Caso de uso: listar usuarios con filtro por rol y por sede; el administrador general ve todos y el administrador de sede solo los postulantes de su sede; nunca contraseñas ni hashes (RF23, CA-U10). Incluye su endpoint y su documentación OpenAPI
- [x] 15. Caso de uso: desactivar y reactivar usuario sin borrarlo (RF24, RC16, CA-U11); el administrador de sede solo puede hacerlo con postulantes de su sede; no se permite desactivarse a sí mismo ni al administrador general. Incluye sus endpoints y su documentación OpenAPI
- [x] 16. Caso de uso: crear cuentas de administrador de sede, con nombre, correo, contraseña inicial y sede definidos por el administrador general; excepción a la regla del DNI de RC09 (RF25, HU19, CA-U12). No se puede crear otro administrador general. Incluye su endpoint y su documentación OpenAPI
- [x] 17. Caso de uso: listar sedes y crear una sede nueva, esta última solo para el administrador general, sin cambiar código (RF22, AC05, CA-U14). Incluye sus endpoints y su documentación OpenAPI
- [x] 18. Exponer la API pública del módulo en index.ts, solo mediante puertos: autenticar y autorizar por rol y sede (para que los otros módulos protejan sus rutas) y consultar un usuario por su identificador, con su sede y su carrera y sin contraseñas ni hashes (CA-U07)
- [x] 19. Infraestructura: migración de la tabla de cargas masivas (estado, sede, totales, errores por fila) y su repositorio (CA-U13)
- [x] 20. Lectura y validación del archivo .xlsx con las columnas Nombre, DNI, Sede y Carrera: tipo de archivo, tamaño y número máximo de filas configurables por variables de entorno (CA-U13). La librería para leer Excel y la que recibe archivos subidos se proponen y se justifican antes de instalarlas
- [x] 21. Caso de uso: procesar la carga masiva en segundo plano y por lotes mediante la cola de mensajes, según ADR-016 (el diseño de la cola y de quien la consume se propone antes de escribir), reutilizando la operación de la tarea 6; los DNI existentes se omiten (también los desactivados, que no se reactivan), las filas inválidas o de otra sede se rechazan con su número y motivo, y una carga interrumpida se reanuda subiendo de nuevo el archivo (RF21, HU15, CA-U13)
- [x] 22. Endpoints de la carga masiva: subir el archivo (responde de inmediato con un identificador) y consultar el estado y el resultado de la carga, con su documentación OpenAPI (CA-U13)
- [x] 23. Verificar el módulo de punta a punta con docker compose up: aplicar las migraciones y crear el administrador general dentro del contenedor, crear un administrador de sede, iniciar sesión con ambos, registrar un estudiante en cada sede, comprobar que el administrador de sede no puede ver ni registrar estudiantes de otra sede, y probar los endpoints desde Swagger. Es la primera conexión real del backend con PostgreSQL
- [x] 24. Verificar que todos los endpoints del módulo aparecen en OpenAPI/Swagger y coinciden con lo que responde el servidor (CA-U07, ADR-008), y completar las pruebas unitarias con Jest de los casos de uso que no estén cubiertas
- [x] 25. Verificar el reporte de cobertura de Jest y que las pruebas pasen en GitHub Actions

## Decisiones cerradas
- Hay tres roles (postulante, docente y administrador). El administrador tiene dos niveles: el general, único y con todas las sedes, y el de sede, varios por sede y con una sola sede (RC15)
- Los docentes los registra el administrador general, con el mismo formato de credenciales que los postulantes (HU14, RF19, RC09)
- El administrador general se crea con el script de la tarea 8, que no crea otro mientras exista uno. Las cuentas de administrador de sede las crea el administrador general, con correo y contraseña inicial definidos por él (excepción a la regla del DNI de RC09)
- Cada estudiante tiene sede y carrera. Las sedes viven en una tabla, no en el código (AC05)
- Los usuarios no se borran: se desactivan (RC16)
- El cambio de contraseña es opcional para todos; solo los administradores cambian su correo
- La carga masiva acepta solo .xlsx con Nombre, DNI, Sede y Carrera, se procesa en segundo plano, y se puede repetir sin errores por cuentas ya existentes

## Pendiente de confirmar
- Carrera como texto normalizado (lo asumido) o como lista cerrada de carreras mantenida por el administrador general
- Si los docentes pertenecen a una sede (hoy no)
- Si el administrador de sede puede desactivar y reactivar postulantes de su sede (hoy sí)
- Nombre en un solo campo o en nombres y apellidos
- Duración del JWT (propuesta: 8 horas, configurable) y largo mínimo de contraseña (propuesta: 8 caracteres)
- Si el administrador podrá restablecer la contraseña de quien la olvide (hoy no está incluido)

## Mejoras aprobadas de importación (adición; no reemplaza tareas cerradas)
- [x] 26. Lectura flexible XLSX: aliases aprobados, búsqueda en las primeras 20 filas, columnas extra ignoradas, normalización segura de DNI/sede y conservación de fila Excel; pruebas sintéticas y reglas/límites intactos.
- [x] 27. Mostrar mensajes estructurados seguros solo en la subida Excel, sin alterar el cliente REST para otras funcionalidades; pruebas específicas y actualización OpenAPI/SDD.
- [x] 28. Importación automática con ciclo destino obligatorio: alta, recuperación archivada elegible, vínculo de activo sin ciclo sin cambiar cuenta/credenciales, ya existente y conflictos; persistencia transaccional, idempotencia, identidad, permisos y revalidación del ciclo en worker.
- [x] 29. Exigir ciclo abierto para el registro individual y la importación; eliminar selección de modalidades, reflejar ciclo y nuevos contadores en historial y OpenAPI, preservando cargas históricas sin ciclo y pendientes RabbitMQ.
- [x] 30. Separar contraseña inicial de cambio obligatorio: aleatoria segura por defecto para postulantes, opción DNI solo para pruebas locales sintéticas mediante configuración explícita (apagada por defecto y rechazada en producción), sin obligar a cambiar la credencial inicial nueva. Migración incremental que conserve como obligatorios y vigentes los cambios pendientes de credenciales provisionales ya emitidas. Pruebas de configuración, login y middleware.
- [x] 31. Preservar hash y estado de contraseña durante la recuperación académica de cuentas archivadas. Registrar en auditoría las asignaciones iniciales y cambios voluntarios/obligatorios en la misma transacción, sin guardar secretos ni crear eventos históricos; pruebas de consistencia e idempotencia.
- [x] 32. Restablecimiento administrativo transaccional de contraseña: secreto temporal criptográfico, hash bcrypt, expiración de 24 horas, cambio obligatorio, revocación de sesiones y auditoría; validar rol y sede del actor contra PostgreSQL. Pruebas de permisos, expiración, revocación y filtración.
- [x] 33. Consulta protegida del estado e historial de credenciales y operación REST documentada en OpenAPI; solo administradores pueden consultar estudiantes dentro de su alcance. Sin registro histórico muestra estado vacío. Pruebas de autorización, paginación y privacidad.
- [x] 34. Interfaz Mi cuenta y gestión de estudiantes: cambio voluntario con validación/confirmación, confirmación de identidad previa al restablecimiento, entrega de contraseña temporal una sola vez y consulta de último cambio, responsable, estado e historial. Pruebas Jest y Playwright focalizadas.
- [x] 35. Visibilidad accesible de campos de contraseña en login, cambio voluntario y obligatorio: ocultos por defecto, control compartido y teclado; pruebas Jest focalizadas.
- [x] 36. Alinear el análisis aditivo HU23/HU24, RF27/RF28, AC09, CA-U15–U18 y la decisión vigente de PostgreSQL centralizada con las tareas F1.4/F1.5, sin reescribir requisitos ni tareas cerradas.
- [x] 37. Extender la consulta de usuarios en PostgreSQL con página configurable, búsqueda y filtros combinables por sede, carrera, ciclo y estado, respuesta estable y conteo bajo alcance; exponer opciones reales autorizadas y documentar OpenAPI. Incluir pruebas de aislamiento y fixture funcional sintético de 2,000 estudiantes.
- [x] 38. Rediseñar solo el padrón de estudiantes como tabla compacta con paginación de servidor, opciones 10/25/50/100 (25 por defecto), búsqueda global, filtros combinables, navegación y selección limitada a página; cubrir estados y cambios de filtros.
- [x] 39. Crear diálogo accesible compartido y trasladar el detalle del estudiante y el registro individual a ventanas; mostrar ciclos y datos seguros y conservar como única edición de perfil la condición actual.
- [x] 40. Trasladar restablecimiento y consulta de historial a ventanas accesibles; mantener permisos y vigencia, permitir mostrar/ocultar/copiar solo la credencial recién emitida y limpiar su estado al cerrar. Añadir pruebas focalizadas.
- [x] 41. Trasladar archivado individual y masivo a confirmaciones accesibles; impedir selección fuera de página, limpiar selección al paginar/filtrar y conservar archivado lógico. Añadir pruebas focalizadas.

Seguimiento de regresión frontend posterior: los resultados informados por el usuario para la corrida completa inicial fueron 47/50; tras corregir mocks/expectativas obsoletos y limitar la consulta de opciones al padrón, la suite focalizada `src/app/aplicacion.test.tsx` pasó 16/16 y la suite frontend completa pasó 50/50 en 12 suites en esta sesión. Compilación frontend aprobada. No se ejecutó Playwright; sus selectores fueron revisados y actualizados.

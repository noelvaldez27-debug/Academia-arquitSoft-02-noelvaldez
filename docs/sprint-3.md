# Sprint 3: Integración y despliegue

Fuente: enunciado del docente (curso IS-488 Arquitectura de Software).

En este sprint, el estudiante realizará la integración y el despliegue de su proyecto en un entorno accesible, verificando el funcionamiento de la solución y la correcta comunicación entre sus componentes.

## Entregables

1. **Proyecto integrado y desplegado:** software funcional y accesible mediante una URL pública o un mecanismo de instalación y ejecución, según el tipo de aplicación.
2. **Plataforma de despliegue:** indicar el proveedor y servicio utilizado (AWS, Azure, Google Cloud, Render, Railway, Vercel, entre otros), así como los componentes desplegados.
3. **Documentación técnica actualizada:** arquitectura implementada, diagramas C4, configuración y procedimiento de integración y despliegue.
4. **Repositorio Git actualizado:** código fuente, documentación, archivos de configuración y scripts necesarios para reproducir la solución.

## Presentación (máximo 5 minutos)

El estudiante deberá realizar una demostración breve que incluya:

- **Proyecto en funcionamiento:** mostrar el software desplegado o instalado.
- **Despliegue:** indicar dónde se encuentra alojado y qué plataforma utilizó.
- **Integración:** demostrar un flujo funcional y la comunicación entre sus principales componentes.
- **Evidencias:** mostrar brevemente el repositorio Git.
- **Recordar compartir el repositorio al docente**, en caso de tener acceso privado, compartirlo con el correo: Lizbeth.jaico@unsch.edu.pe

## Importante

El proyecto debe encontrarse desplegado y operativo al momento de la presentación. No será suficiente presentar únicamente capturas de pantalla, diagramas o código fuente.

## Notas del proyecto (no forman parte del enunciado)

- La docente confirmó que la demo debe mostrar una interfaz de usuario, no solo la API con Swagger. La aplicación web (React + Tailwind, carpeta `frontend/`, ADR-014) llega desde el Sprint 2 para la integración final, el despliegue y la demostración.
- Plataforma de despliegue: AWS, con una instancia EC2 y docker-compose, y Amazon S3 para las separatas (ver ADR-013 y ADR-012).
- Los diagramas C4 (`docs/04-modelo-c4/`) deben actualizarse al inicio de este sprint: contenedores con la aplicación web, el despliegue en AWS y Gemini como sistema externo; componentes con `ServicioIA` y `AlmacenArchivos`.
- Debe existir `docs/despliegue.md` con el procedimiento paso a paso, y el repositorio debe arrancar con `docker compose up` y variables de entorno documentadas en `.env.example`.
- El flujo de la demo debe cruzar los componentes: la aplicación web llama a la API, esta guarda en Redis, publica en RabbitMQ, el worker procesa y escribe en PostgreSQL, y el postulante ve su resultado.
- Antes de la presentación, verificar que la instancia esté encendida y activar alertas de presupuesto en AWS.

### Adaptación de conexiones para el despliegue en curso

El usuario indicó que el despliegue del Sprint 3 se realizará con Render y PostgreSQL/Redis externos más CloudAMQP. Las conexiones compartidas admiten `DB_SSL`, `REDIS_TLS` y `RABBITMQ_TLS`, con validación de certificados activa; Docker Compose conserva estos valores apagados por defecto. La configuración y variables están descritas en `docs/despliegue.md`. Esto prepara el transporte seguro, pero no acredita que los servicios hayan sido creados, conectados o desplegados. La topología final y su conciliación con ADR-013 quedan pendientes de documentar al cerrar la decisión de plataforma.

Para el frontend Docker/Nginx se documenta el servicio Render con `Root Directory=frontend`, `PORT` de Render (10000 por defecto) y `API_BACKEND_URL=https://evalua-net-backend.onrender.com`. Nginx resuelve el DNS desde `/etc/resolv.conf` al iniciar, preserva `/api/`, envía Host/SNI del upstream y verifica el certificado usando las CAs del sistema. Validación local (2026-12-04): imagen Docker construida; `nginx -t` aprobó con variables local y Render; el proxy local con backend sintético conservó ruta/query; Compose config aprobó. No se hizo petición al backend público ni se creó o desplegó el frontend Render.

Corrección posterior del entrypoint (2026-12-04): el Dockerfile marca ejecutable `/docker-entrypoint.d/15-resolver.envsh` inmediatamente después de copiarlo. El script fuente conserva finales LF. La imagen reconstruida localmente ejecutó el entrypoint, obtuvo el resolver y pasó `nginx -t` con `PORT=10000` y el backend Render configurado. No se contactó el backend ni se desplegó.

### Perfil Render con API y workers en un contenedor · 2026-12-04

Se añadió un supervisor Node que arranca API, worker-separatas y worker-resultados como procesos hijos, activado por el comando Render `node dist/scripts/iniciar-render.js`. Ante una salida inesperada detiene los hermanos; ante `SIGTERM`/`SIGINT` propaga la señal, espera 10 s y luego escala a `SIGKILL`. Dockerfile y Docker Compose conservan su `CMD`/servicios locales. Evidencia local: Jest focalizado 4/4, `npm run build`, `docker compose config --quiet` y `git diff --check` aprobados; el servicio Render no se modificó ni se contactó.

Límites revisados: los tres procesos tienen pools PostgreSQL propios (configuración sugerida 2+1+1), comparten `/app/uploads` solo dentro de la instancia y consumen el mismo presupuesto de memoria/CPU. En el plan Free Render indica 0.1 CPU/512 MB; suspensión después de 15 min sin tráfico y filesystem efímero afectan continuidad de workers y disponibilidad de originales. Se recomienda omitir `REDIS_CACHE_HOST` para no mezclar la caché descartable con el Redis activo de exámenes. El perfil no convierte almacenamiento local en duradero ni demuestra capacidad/estabilidad de producción.

Incidencia funcional frontend (2026-12-04): en `/panel/general/ciclos` el botón de guardar se deshabilitaba cuando no había ciclos abiertos. La guarda compartida aplicaba por error el requisito de ciclo de los registros de estudiantes debido al rol inicial POSTULANTE, aunque la pantalla era de ciclos. Se acotó la condición a la sección/rol estudiantil. `gestion.test.tsx`: 13/13 pruebas aprobadas, incluida creación con nombre y fechas ISO sin ciclos previos; build frontend y `git diff --check` aprobados. No se modificó backend ni se realizaron pruebas manuales en Render.

### Incidencias de panel y simulacros reportadas · 2026-12-04

Se añadieron criterios CA-U33/U34, CA-BP13/BP14 y tareas técnicas antes de la implementación. La revisión confirmó que la consulta docente ya usa la ruta protegida correcta `/api/banco-preguntas/mi-curso/simulacros?sedeId=...`; el repositorio filtra por sede/curso, excluye publicados y solo devuelve simulacros con cantidad del curso configurada. La causa concreta de la ausencia reportada en Render no se confirma sin consultar ese servicio. Los errores de mutación de administrador se renderizaban globalmente fuera de la ventana; además, el cambio de `activo` no aumentaba `version_sesion`, por lo que reactivar podía aceptar un JWT anterior. La sección de cargas ya implementa Excel asíncrono e historial; se añadieron accesos en Estudiantes sin duplicar flujos.

Resultado: cambios de estado ahora incrementan `version_sesion` condicionalmente, la ventana muestra errores y éxito, se actualiza el detalle y se consulta otra vez el padrón. El formulario docente exige sede, curso, simulacro y archivo válido para activar envío; la lista vacía explica que el administrador debe configurar el cupo y el error ofrece reintento. Evidencia focalizada más reciente: backend 35/35 en 2 suites PASS; frontend `gestion.test.tsx` 14/14, `entregas.test.tsx` 4/4 y `cargas.test.tsx` 1/1 (19 pruebas en 3 suites, ejecuciones dirigidas). La primera prueba nueva de reintento falló por seleccionar antes de cargar la sede del fixture; sincronizada con la opción visible, la suite final de entregas aprobó. Builds backend/frontend y `git diff --check` PASS. No hubo validación contra Render, PostgreSQL real ni Playwright.

El flujo directo PDF mult curso es una ampliación aprobada y permanece pendiente. El esquema actual fija una entrega a un docente/curso, por lo que requiere un modo/modelo de documento administrativo que relacione las propuestas con curso asignable durante revisión. En Render se propone evaluar `AlmacenArchivos` respaldado por almacenamiento duradero compartido (objeto compatible S3 u opción de disco persistente de una instancia), y OCR/layout local empaquetado en el worker para páginas escaneadas, con corpus sintético y corrección humana. La opción de almacenamiento puede tener coste y el disco de una instancia limita escalado; OCR de fórmulas tampoco garantiza lectura correcta. No se agregaron dependencias, servicios ni migraciones; no se envían documentos a Gemini. Se necesita aprobar una opción de almacenamiento durable antes de habilitar cargas asíncronas en Render. No se contactaron servicios remotos ni se aplicaron migraciones.

#### Validación del almacén PostgreSQL BYTEA · evidencia aportada por el usuario

El usuario ejecutó `npm test -- --runInBand --testPathPatterns="almacen-archivos-postgres"`: suites `almacen-archivos-postgres.integration.test.ts` y `almacen-archivos-postgres.test.ts`, PASS 2/2 suites y 5/5 pruebas, 4.649 s. El usuario confirma compilación backend PASS. La integración validó migración 036 y las operaciones BYTEA dentro de PostgreSQL de pruebas aislado, con el alcance cubierto por ese archivo. No valida aislamiento HTTP entre sedes ni aplicación en Render; ambos siguen pendientes. No se repitió la integración y no se tocó la base operativa.
# Entrega administrativa PDF — API y validación

La API protegida admite recepción idempotente de PDF para simulacros aún no publicados. AG puede indicar cualquier sede; AS usa exclusivamente la sede de su sesión. El estado se consulta dentro del mismo alcance. Las respuestas no exponen ruta de almacenamiento ni hash. Se añadió limpieza del archivo temporal ante errores de persistencia y solicitudes duplicadas. La migración 037 conserva la compatibilidad con el tipo `text` del identificador del simulacro.

Validación real: Jest focalizado de caso de uso, rutas y OpenAPI, 3 suites/18 pruebas aprobadas; compilación backend aprobada. La prueba HTTP aprobó al ejecutarse con permiso para loopback después de un primer `EACCES` del sandbox. La integración PostgreSQL quedó omitida porque esta sesión no tenía `USUARIOS_TEST_DATABASE_URL`; el test crea un esquema efímero en `evalua_net_test`, aplica 037 y verifica repositorio, idempotencia y sede. No se aplicó ninguna migración operativa. RabbitMQ, extracción PDF/OCR y frontend siguen fuera de esta etapa.

El usuario ejecutó posteriormente la integración PostgreSQL real en `evalua_net_test`: PASS, CA-BP13, 1/1 suite, 1/1 prueba, 4.793 s. La tarea 37 queda cerrada en el alcance validado; no se aplicó 037 a producción. Se inicia la etapa de outbox y consumo Rabbit: la recuperación e integridad del archivo terminará en `PENDIENTE_EXTRACCION` hasta que se implemente extracción real; no se marcará como procesado/revisable sin preguntas extraídas. La validación PostgreSQL de la nueva migración de outbox seguirá separada.

Task38 completada localmente: alta y outbox transaccionales, cola Rabbit durable exclusiva, procesamiento en el worker existente, recuperación/integridad SHA-256 por sede, serialización por entrega y reintentos limitados. El estado válido de esta etapa es `PENDIENTE_EXTRACCION`, no revisión ni extracción completada. Migración 038 incluye backfill idempotente de entregas antiguas `RECIBIDA`. Jest focalizado: 6 suites/26 pruebas PASS; compilación backend PASS. La integración para 038 quedó preparada pero no ejecutada sin conexión configurada a `evalua_net_test`; task39 queda pendiente. No se contactó Rabbit real ni se aplicó migración operativa.

### Entrega administrativa PDF con extracción y revisión (2026-12-04)

Task39: el usuario reportó la integración PostgreSQL 037/038 PASS en `evalua_net_test` (CA-BP13, 1 suite/1 prueba, 4.314 s); queda cerrada sin repetirla.

Se implementa extracción local del PDF administrativo por página con PDF-Parse; el worker solicita OCR Tesseract español en páginas escaneadas, usando segmentación automática para columnas. La migración 039 persiste propuestas pendientes, sin curso ni clave. Nuevas rutas devuelven propuestas sin claves, descargan el original y validan pregunta/cinco alternativas, curso del catálogo y clave proporcionada por AG/AS con control de sede y simulacro no publicado. La UI agrega modalidad PDF, carga, estado, corrección, asignación de curso, clave y previsualización. El banco y el flujo docente existentes permanecen.

Límites: OCR secuencial y acotado, pero aún no ejecutado con el binario en Docker; no se ha medido fidelidad ni rendimiento para 100 preguntas/Render Free. La validación PostgreSQL de migración 039 está pendiente; no se aplicó en Render. Pruebas HTTP/OpenAPI dependen de loopback permitido y se informarán aparte. Sin Gemini, despliegue, commit, push ni campañas k6.

### Entrega administrativa PDF — validación focalizada final (2026-12-04)

La integración 037/038 fue reportada por el usuario como PASS para CA-BP13 en `evalua_net_test` (1/1 suite/prueba, 4.314 s), sin repetición. PDF-Parse, propuestas sin clave, revisión y API protegidas, y UI administrativa quedaron implementadas. Backend focalizado 4 suites/16 pruebas PASS (con `NODE_OPTIONS=--experimental-vm-modules`), HTTP/OpenAPI 2 suites/8 PASS, build backend PASS; frontend `entregas.test.tsx` 1 suite/5 PASS y build PASS; `git diff --check` PASS.

La integración PostgreSQL 039 no se ejecutó: falta `USUARIOS_TEST_DATABASE_URL`. Docker daemon no disponible; imagen y Tesseract real pendientes. El test escaneado usa OCR simulado; no prueba calidad ni capacidad. Quedan corpus representativo (dos columnas y 100 preguntas), validación de Docker/OCR, PostgreSQL 039 y Playwright/usabilidad. No se declara AC03/AC06/AC10 aprobado ni se aplicó migración en Render.
Adenda de validación: también se ejecutaron `entrega-administrativa-pdf.worker.test.ts` y `subir-entrega-administrativa-pdf.test.ts`: 2 suites/16 pruebas PASS. Sumadas a las 4 suites/16 pruebas previas, la regresión backend focalizada de aplicación/extracción/repositorio/worker es 6 suites/32 pruebas PASS; las 2 suites/8 pruebas HTTP/OpenAPI se registran aparte.
### Evidencias nuevas y pendientes locales (2026-12-04)

El usuario confirmó que la imagen `worker-separatas` se construyó con éxito en 80,5 s y que contiene Tesseract 5.5.1 con `spa`. Esto acredita construcción/instalación, pero no el reconocimiento real ni la capacidad de 100 preguntas. La integración de migración 039 reportó ENOENT porque el test omitía ceros a la izquierda; corregido para formar `037_`, `038_` y `039_` mediante `padStart(3, '0')`. No se pudo repetir aquí porque `USUARIOS_TEST_DATABASE_URL` no está configurada.

Añadido `scripts/prueba-ocr-administrativo-docker.cjs`: crea en memoria un PDF digital sintético de cinco páginas y dos columnas con 100 preguntas, lo rasteriza para formar el escaneo, procesa con Tesseract real de la imagen y exige 100 propuestas, cinco alternativas cada una, cero claves inventadas y avisos visuales/OCR; reporta duración, RSS y tamaño original. El script pasó `node --check`, pero no se ejecutó aquí porque Docker daemon no está disponible.

Añadido un Playwright de carga PDF → revisión/clave → descarga del original → selección → publicación. `npx playwright test e2e/banco.spec.ts --list --grep "el administrador crea desde PDF"` encontró escritorio y móvil (2 escenarios). El intento de ejecución real quedó sin salida; se interrumpió y no se declara aprobado. Ejecutar PostgreSQL 039, OCR Docker y Playwright con el bloque PowerShell final compartido al usuario. Sin migraciones operativas, commit ni push.
### Corrección focalizada OCR/Playwright y evidencia PostgreSQL (2026-12-04)

El usuario confirmó migración 039 aprobada: `propuestas-entrega-administrativa.integration.test.ts`, 1/1 prueba, 4.468 s; evidencia registrada sin repetir la integración. En el código se localizó la causa del cero de propuestas en el límite OCR→parser: la segmentación exigía puntuación después del número, aunque OCR puede omitir el punto o separarlo en una línea. Se amplió conservadoramente para aceptar `N Pregunta/Enunciado` y un número aislado seguido del enunciado; se añadió regresión. PDF-Parse devuelve PNG `Uint8Array` en Node, por lo que no se cambió la rasterización. El script ahora imprime líneas OCR iniciales si vuelve a fallar, permitiendo verificar la salida real.

`procesar-entrega-preguntas.use-case.test.ts` y `extractor-pdf-administrativo.adapter.test.ts`: 2 suites/9 pruebas PASS; build backend PASS. Playwright cambió el selector del elemento visual a `getByLabel('Fórmula')`; `--list` reconoce escritorio y móvil. La ejecución real de navegador no se volvió a hacer en esta intervención. Quedan pendientes OCR Docker después de reconstruir la imagen y E2E real en VS Code. Sin commit/push.
### Preparación de versión estable Render — carga PDF administrativa desactivada

La carga administrativa directa de PDF queda apagada por defecto en frontend, API y worker. En Render fijar `ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=false`; la UI estable tampoco muestra la modalidad PDF (el código permanece disponible para reactivación posterior). Las rutas administrativas responden 404 y el worker no consume/publica esa cola. El flujo docente, la gestión normal del banco, las correcciones de usuarios/Excel y el almacén BYTEA quedan habilitados.

Para Render PostgreSQL persistente: `ALMACEN_PROVEEDOR=postgres`, `ALMACEN_MAX_ARCHIVO_BYTES=20971520`, `ALMACEN_MAX_TOTAL_BYTES=268435456`; mantener `DB_SSL=true`. Antes del despliegue respaldar la base. Según la última trazabilidad, confirmar si 035 sigue pendiente; el migrador aplica solo migraciones nuevas en orden. Ejecutar `npm run migrar` desde Shell del servicio backend antes de habilitar la aplicación. La 036 es necesaria para BYTEA; 037–039 añaden las tablas del flujo PDF, que permanece deshabilitado. La integración 039 fue aprobada por el usuario (1/1, 4.468 s); no se afirma aplicación en Render.

Limitaciones que siguen abiertas: OCR real del corpus de 100 preguntas y E2E/validación integral de carga administrativa PDF. No convertir resultados fallidos o no ejecutados en aprobaciones.
Validación de la preparación estable: backend build PASS; rutas HTTP administrativas aisladas PASS, 1 suite/7 pruebas (incluye 404 al deshabilitar); frontend build PASS; `entregas.test.tsx` PASS, 1 suite/6 pruebas, incluyendo el modo PDF solo con prop opt-in y la UI estable oculta por defecto. Esta ejecución emitió advertencias React `act(...)` durante consultas asíncronas, sin fallos de test. No se ejecutó Playwright real ni CI en esta preparación.
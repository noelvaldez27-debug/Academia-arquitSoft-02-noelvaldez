# Despliegue local con Docker Compose

## Preparación AWS (14-12-2026): lista para revisión, no desplegada

Se prepararon `infra/aws/cloudformation.yml`, `docker-compose.aws.yml`, `.env.aws.example`, scripts operativos seguros y `.github/workflows/deploy-aws.yml`. No se creó infraestructura, no se autenticó AWS CLI ni se migraron datos. Es necesario recibir aprobación explícita del costo antes de crear el stack. Diseño y estimación: [especificación de despliegue AWS](../specs/despliegue-aws/spec.md); pendientes en [tareas AWS](../specs/despliegue-aws/tasks.md).

### Decisión de infraestructura

Región `us-east-1`; primera instancia candidata `t3.small` (2 vCPU/2 GiB), EBS gp3 cifrado de 30 GiB, IPv4 dinámica, puertos públicos 80/443 solamente y administración por SSM (sin SSH). Compose tiene ocho procesos duraderos: frontend, backend, PostgreSQL, RabbitMQ, Redis, Redis Cache y dos workers; migraciones son un servicio one-shot. Los datos viven en volúmenes Docker del EBS. ADR-012 queda temporalmente exceptuado para archivos activos; los respaldos/releases van a un bucket S3 privado con cifrado, versionado y ciclo de vida. El disco permanece facturable si EC2 está detenida.

La única medición local disponible es un punto de RSS cercano a 475 MiB sumando ocho contenedores, sin carga representativa; no demuestra capacidad pico de `t3.small`. Se probará con monitorización y se ampliará a `c7i-flex.large` (2 vCPU/4 GiB) solo si métricas justifican; su estimación a tiempo completo incumple la meta de USD 10. A tarifa orientativa de us-east-1, `t3.small` a 730 h cuesta ~USD 15.26, IPv4 ~USD 3.65 y 30 GiB gp3 ~USD 2.40 antes de créditos/Free Tier, snapshots, tráfico e impuestos. Para aspirar a <USD 10 fuera de créditos, el tiempo encendido debe ser limitado (aprox. 293 h/mes antes de extras). Confirmar elegibilidad y precio vigente en la cuenta; AWS Budgets alerta, no limita el gasto.

### HTTPS sin dominio

Se preparó Nginx + Certbot 5.4+ para certificado ACME de corta duración (aprox. 160 h) con el perfil `shortlived` y validación HTTP-01. El script primero puede usar CA staging y ahora usa un nombre de certificado separado para que la prueba no reemplace el certificado real. La renovación automática se programa dos veces al día. Certbot no instala automáticamente el certificado IP: el script configura Nginx. Al detener/iniciar EC2 la IPv4 dinámica puede cambiar; se debe reemitir el certificado y comunicar la nueva URL. Emisión, renovación y reconexión no han sido probadas en AWS.

### Autenticación CLI temporal

AWS CLI 2.44.0 está instalado en `C:\Users\ABEL\AppData\Local\Programs\Amazon\AWSCLIV2\aws.exe`; la terminal actual puede requerir ruta completa o abrir una nueva PowerShell. No hay perfil ni credenciales configuradas. Cuando el usuario esté listo para autenticar, usar IAM Identity Center (sin crear access keys): `aws configure sso --profile evalua-net`, completar el Start URL, región SSO, cuenta y permission set aprobados en el flujo de navegador, luego `aws sso login --profile evalua-net` y verificar `aws sts get-caller-identity --profile evalua-net` y `aws configure get region --profile evalua-net`. No compartir contraseñas ni códigos. Si la cuenta no tiene IAM Identity Center, un administrador debe proporcionar un rol temporal/STS de mínimo privilegio; no crear usuario IAM ni claves largas. La sesión no debe tener permiso de crear recursos hasta que el propietario dé la aprobación final.

### Control de gasto y apagado

CloudFormation contempla un presupuesto mensual de USD 10 con alertas por correo (80% real, 100% pronosticado), no una cuota dura. `scripts/aws/prevalidar-apagado-seguro.sh` bloquea el apagado si encuentra ventana activa, intento sin cerrar, outbox, trabajo pendiente, cola ready o unacknowledged. `scripts/aws/controlar-ec2.ps1` permite Stop solo si el preflight devuelve `SAFE_TO_STOP`; verificar manualmente que el simulacro activo terminó y que hay respaldo antes de detener. No ejecutar Start/Stop hasta despliegue autorizado.

La topología no ha sido validada por AWS CloudFormation ni cfn-lint porque todavía no se autenticó la CLI. Solo pasó una validación local `docker compose config --quiet` con secretos ficticios temporales, que se eliminaron. La plantilla requiere SecureString SSM existente antes de bootstrap. No se ha aplicado migración, levantado contenedor AWS, transferido información ni probado CI/CD OIDC.

**Estado:** preparación pendiente de autenticación temporal, validación cloud de plantillas/costos y aprobación final de creación. No representa un despliegue.

#### Estado de migración del sistema local · lectura 2026-12-14

La cuenta AWS CLI no tiene perfil SSO ni identidad accesible. Docker local está activo. Una inspección de solo lectura encontró una ventana programada activa y un intento sin cerrar; por ello no se inició la copia final ni el corte. Tamaños observados: PostgreSQL ~14 MB y archivos `/app/uploads` ~7.5 MB; RabbitMQ no tenía mensajes ready/unacknowledged y los outbox consultados estaban en cero. Compose declara Redis AOF en un volumen persistente; la consulta autenticada de estado Redis no se completó, así que verificar archivo AOF/RDB y consistencia en la ventana final. Antes de migrar: esperar cierre del intento, poner el frontend/API en mantenimiento o solo lectura, detener admisión de nuevas rendiciones, drenar trabajos, verificar cero intentos/outbox/colas, hacer `pg_dump` + Redis y archivos con checksums, restaurar en staging y ejecutar reconciliación de conteos. Mantener localhost intacto, sin aceptar escrituras paralelas tras el corte; solo cambiar el acceso público después de aprobar la verificación AWS.

> **Evidencia histórica:** La tarea 11 verificó el arranque de una versión anterior de cuatro servicios. El Compose vigente define ocho contenedores de ejecución permanente y un contenedor temporal de migraciones; la auditoría documental del 30 de noviembre de 2026 no reinició ni reconstruyó los servicios.

Guía paso a paso para levantar y ejecutar el entorno de desarrollo local de EVALUA-NET en la computadora del desarrollador utilizando Docker Compose.

---

## 1. Requisitos previos

Antes de comenzar, asegúrate de tener instalado en tu computadora:

- **Docker Desktop**: Debe estar instalado y en ejecución (el motor de Docker debe estar activo).
- **Git**: Para clonar el repositorio y gestionar versiones de código.
- **Node.js 20 o superior** (opcional): Solo es necesario si vas a ejecutar las pruebas o compilar el código directamente en tu sistema operativo fuera de Docker.

---

## 2. Cómo obtener el proyecto

Clona el repositorio desde GitHub y navega al directorio del proyecto:

```bash
git clone https://github.com/noelvaldez27-debug/Academia-arquitSoft-02-noelvaldez.git
cd Academia-arquitSoft-02-noelvaldez
```

---

## 3. Configuración de variables de entorno

El proyecto arranca aunque no exista un archivo `.env`, porque el compose trae valores de respaldo de ejemplo. Aun así conviene crear uno propio, para no usar las contraseñas de ejemplo.

### Crear el archivo `.env` en Windows (PowerShell)

Ejecuta el siguiente comando en la consola de PowerShell:

```powershell
Copy-Item -Path .env.example -Destination .env
```

### Modificar las contraseñas de ejemplo

Abre el archivo `.env` recién creado con tu editor de texto y cambia las contraseñas y claves de prueba por valores seguros propios para tu entorno local:

- `POSTGRES_PASSWORD`: Contraseña para el usuario de PostgreSQL (definido en  `POSTGRES_USER`).
- `REDIS_PASSWORD`: Contraseña para la autenticación en Redis.
- `RABBITMQ_PASSWORD`: Contraseña para el usuario de RabbitMQ (definido en  `RABBITMQ_USER`).
- `JWT_SECRET`: Clave secreta utilizada para firmar los tokens de autenticación JWT.

> **Advertencia de seguridad obligatoria:**
> - El archivo `.env` contiene credenciales locales y **nunca debe subirse al repositorio Git** (está registrado en `.gitignore`).
> - Los valores que vienen en `.env.example` son solo de ejemplo demostrativo y deben cambiarse antes del primer uso.

---

## 4. Levantar los servicios con Docker Compose

Para compilar la imagen del backend y levantar todos los contenedores juntos, ejecuta:

```bash
docker compose up --build
```

Si prefieres levantarlos en segundo plano (modo desatendido), usa:

```bash
docker compose up -d --build
```

Docker Compose coordina **nueve servicios definidos**: ocho contenedores permanentes y un contenedor de migraciones de ejecución puntual. Los seis módulos de negocio viven dentro de una sola API monolítica; los workers son procesos auxiliares del mismo código, no microservicios independientes.

| Servicio | Ciclo de ejecución | Responsabilidad |
|---|---|---|
| `frontend` | Permanente | Sirve la SPA React mediante nginx y se comunica con la API. |
| `backend` | Permanente | API REST y composición de los seis módulos del monolito modular. |
| `postgres` | Permanente | Base de datos PostgreSQL central compartida por los seis módulos. |
| `rabbitmq` | Permanente | Broker para los trabajos asíncronos. |
| `redis` | Permanente | Almacenamiento temporal de Rendición con AOF. |
| `redis-cache` | Permanente | Caché descartable independiente con límite de memoria y política LRU. |
| `worker-resultados` | Permanente | Consume trabajos de procesamiento de resultados desde RabbitMQ. |
| `worker-separatas` | Permanente | Consume trabajos de documentos y comparte el almacenamiento de originales. |
| `migraciones` | Puntual | Aplica, en orden, las migraciones pendientes; backend y workers esperan su salida exitosa. |

El backend y ambos workers se construyen desde el mismo Dockerfile Node.js/TypeScript y cada uno ejecuta su punto de entrada. La separación de workers permite ejecutar tareas en segundo plano fuera del proceso HTTP, sin convertir los módulos en servicios desplegables independientes. Redis y Redis Cache son procesos separados para aislar persistencia, memoria y expulsión. Los módulos comparten PostgreSQL como almacén operativo, manteniendo los límites de acceso por APIs/puertos internos.

---

## 5. Comprobar que el sistema funciona

### Recorrido de Analítica del Estudiante

Usa el archivo de entorno local con credenciales sintéticas del administrador general. El recorrido crea datos de prueba en el proyecto Compose aislado y comprueba las rutas de temas, los resultados definitivos, RF12 y la reutilización concurrente de recomendaciones RF13.

```powershell
$env:ANALITICA_IA = 'simulada'
docker compose -p evalua-analitica up -d --build --wait
docker compose -p evalua-analitica exec -T backend node dist/scripts/seed-admin.js
$recorrido = Get-Content -Encoding utf8 -Raw pruebas/verificar-analitica-compose.cjs
$recorrido | docker compose -p evalua-analitica exec -T backend node -
$env:ANALITICA_IA = 'local'
docker compose -p evalua-analitica up -d --no-deps --wait backend
$recorrido | docker compose -p evalua-analitica exec -T backend node -
```

En el primer recorrido, `origen: ia` corresponde al proveedor simulado. En el segundo, `origen: local` corresponde a las plantillas deterministas. Ambos recorridos usan los workers normales de Rendición y Resultados con datos sintéticos.

Una vez levantados los contenedores, verifica su funcionamiento abriendo tu navegador web o usando un cliente HTTP en las siguientes direcciones:

- **Verificación de salud del backend:**
  [http://localhost:3000/health](http://localhost:3000/health)
  Debe responder con estado HTTP 200 y un JSON indicando el estado del servicio:
  ```json
  {"status":"ok","timestamp":"..."}
  ```
  > **Limitación importante:** El endpoint `/health` actual solo confirma que el servidor HTTP Express levantó y está respondiendo solicitudes. No realiza consultas activas ni verifica la conectividad interna con PostgreSQL, Redis ni RabbitMQ (dicha verificación de infraestructura la gestionan individualmente los *healthchecks* de Docker Compose mediante `depends_on`).

- **Documentación Swagger / OpenAPI:**
  [http://localhost:3000/api-docs/](http://localhost:3000/api-docs/)
  Muestra la interfaz interactiva con todos los endpoints disponibles del backend (en clientes HTTP programáticos o scripts, asegúrate de incluir la barra final `/api-docs/` para acceder directamente a la documentación sin redirecciones).

- **Consola de administración de RabbitMQ:**
  [http://localhost:15672](http://localhost:15672)
  Panel visual de RabbitMQ (inicia sesión con el usuario `RABBITMQ_USER` y contraseña `RABBITMQ_PASSWORD` definidos en tu archivo `.env`).

---

## 6. Ver los registros (logs) de los servicios

Para observar la salida de texto y posibles mensajes de error en tiempo real:

- Ver los registros de **todos** los servicios:
  ```bash
  docker compose logs -f
  ```

- Ver los registros únicamente del **backend**:
  ```bash
  docker compose logs -f backend
  ```

- Ver los registros de un servicio de infraestructura específico:
  ```bash
  docker compose logs -f postgres
  docker compose logs -f redis
  docker compose logs -f rabbitmq
  ```

---

## 7. Ejecución de migraciones de base de datos

Las migraciones de PostgreSQL se gestionan mediante scripts SQL versionados en la carpeta `migraciones/` (ADR-015), sin ORM ni librerías adicionales.

### Migraciones dentro de Docker Compose
En el arranque normal, el servicio puntual `migraciones` ejecuta `node dist/scripts/migrar.js`. Backend y workers esperan a que termine con éxito; no hace falta iniciar un segundo comando de migración después de `docker compose up`.

```bash
docker compose logs migraciones
```

El contenedor de migraciones puede quedar en estado `Exited (0)` tras completarse; es el ciclo esperado, no un servicio permanente detenido por error.

### Ejecutar migraciones localmente (desarrollo fuera de Docker)
Configura las variables de conexión a PostgreSQL (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`) en tu entorno o archivo `.env` y ejecuta:

```bash
npm run migrar
```


Para salir de la vista de registros presiona `Ctrl + C`.

---

## 7. Detener los servicios sin borrar datos

Cuando termines tu sesión de trabajo, detén los contenedores de forma segura con:

```bash
docker compose down
```

Este comando apaga y remueve los contenedores y la red virtual, pero **conserva intactos los datos** de la base de datos PostgreSQL, Redis y RabbitMQ en los volúmenes locales de Docker (`postgres_data`, `redis_data`, `rabbitmq_data`).

> **Advertencia crítica sobre volúmenes:**
> **No utilices** el comando `docker compose down -v` salvo que desees intencionalmente borrar toda la base de datos y comenzar desde cero absoluto, ya que el parámetro `-v` elimina de forma irreversible todos los volúmenes y sus datos asociados.

---

## 8. Ejecución de pruebas fuera de Docker

Si deseas ejecutar las pruebas unitarias y de integración en tu computadora sin necesidad de levantar contenedores Docker, necesitas tener instalado Node.js 20:

1. Instalar las dependencias exactas del proyecto:
   ```bash
   npm ci
   ```

2. Ejecutar la suite de pruebas automatizadas con Jest:
   ```bash
   npm test
   ```

3. Ejecutar las pruebas y generar el reporte detallado de cobertura de código:
   ```bash
   npm run test:cov
   ```

---

## 9. Problemas frecuentes y soluciones

- **Docker Desktop no está en ejecución:**
  Si recibes el error `error during connect: ... open //./pipe/docker_engine: The system cannot find the file specified`, abre la aplicación Docker Desktop y espera a que indique que el motor está activo.

- **Inconsistencia al modificar `PORT` en `.env` (puerto interno vs externo):**
  Actualmente, `docker-compose.yml` mapea `${PORT:-3000}:3000`. Si se cambia `PORT` en `.env` a un valor distinto (por ejemplo `PORT=3001`), el servidor Express dentro del contenedor escuchará en el puerto 3001, pero Docker seguirá redirigiendo el tráfico del host al puerto 3000 interno del contenedor, provocando que el contenedor deje de responder en el host. Por ello, en el entorno Docker Compose actual se debe mantener `PORT=3000` en `.env`.

- **Conflicto de puertos en el host (puerto 3000 o 15672 en uso):**
  Si otra aplicación en tu computadora está ocupando el puerto 3000 o 15672, detén la aplicación en conflicto antes de iniciar los contenedores. No modifiques la variable `PORT` en `.env` sin ajustar la configuración del compose.

- **No existe el archivo `.env`:**
  El compose usa valores de respaldo de ejemplo y arranca igual. Para usar tus propias contraseñas, crea el archivo con `Copy-Item -Path .env.example -Destination .env` en la raíz del proyecto.

- **El backend tarda en arrancar:**
  El servicio `backend` depende de que `postgres`, `redis` y `rabbitmq` pasen sus pruebas de salud (`condition: service_healthy`). Es normal que tarde entre 15 y 30 segundos en iniciar en el primer arranque mientras se inicializan los tres motores.

---

## 10. Conexiones seguras para el despliegue en Render

La configuración de conexiones cifradas queda preparada para el despliegue solicitado con Render y servicios administrados externos. Esta sección documenta las variables, pero no significa que se haya creado o desplegado ningún servicio. Las migraciones externas deben ejecutarse solo mediante un procedimiento aprobado por el usuario.

Configura en el entorno de Render las variables de conexión entregadas por cada proveedor; no copies credenciales reales al repositorio:

| Servicio | Variables requeridas | Cifrado |
| --- | --- | --- |
| PostgreSQL administrado | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | `DB_SSL=true` |
| Redis administrado | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | `REDIS_TLS=true` cuando el endpoint provisto use TLS |
| CloudAMQP | `RABBITMQ_HOST`, `RABBITMQ_PORT`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD`, `RABBITMQ_VHOST` | `RABBITMQ_TLS=true` para usar AMQPS; usa el puerto TLS que indique CloudAMQP |

Las tres banderas aceptan solamente `true` o `false`; si se omiten, el valor es `false`. PostgreSQL y Redis se configuran con `rejectUnauthorized: true`; AMQPS usa la validación TLS predeterminada de Node.js. No desactives la validación del certificado. En Render configura las variables en el servicio API y en cada worker, migrador o tarea de seed que se conecte directamente a esos servicios. El proceso usa los mismos adaptadores compartidos, por lo que los scripts de migración/seed y los workers reciben la misma configuración.

En Docker Compose local, las tres banderas se pasan con valor predeterminado `false`, conservando las conexiones locales existentes. Para proveedores TLS con una autoridad certificadora privada, configura el certificado de confianza siguiendo el mecanismo documentado por el proveedor y Render; no sustituyas la validación por una opción insegura.

La plataforma inicialmente planificada en ADR-013 era AWS/EC2. El despliegue que el usuario está iniciando ahora usa Render y servicios externos; esta adaptación de transporte no modifica la arquitectura del monolito ni actualiza por sí sola el ADR. La decisión y el estado del despliegue deberán reconciliarse en la documentación de Sprint 3 cuando se confirme la topología final.

### API y workers en un único servicio backend de Render

El perfil exclusivo de Render se activa con el comando de inicio `node dist/scripts/iniciar-render.js`, que inicia como procesos Node separados la API (`dist/index.js`), el worker de separatas y el worker de resultados. Si un hijo termina inesperadamente, el supervisor registra el proceso afectado, envía `SIGTERM` a los hermanos y, al vencer 10 segundos, escala a `SIGKILL`; también reenvía `SIGTERM`/`SIGINT` recibidos del servicio. Un `SIGTERM` normal permite que los hijos cierren su proceso: el broker recupera mensajes no confirmados del worker de resultados. No se ha medido una ventana de drenaje para peticiones HTTP en curso.

El `CMD` del Dockerfile permanece en `node dist/index.js`; Docker Compose no se modifica y conserva `backend`, `worker-separatas` y `worker-resultados` en sus contenedores y comandos independientes. En el servicio backend Render selecciona Docker runtime y define explícitamente el comando indicado arriba. La configuración de Compose puede validarse sin levantar servicios con `docker compose config --quiet`.

Configura el servicio backend existente en Render como **Web Service / Docker**: `Root Directory` en la raíz del repositorio, `Dockerfile Path`=`Dockerfile`, `Docker Context`=`.` y **Docker Command**=`node dist/scripts/iniciar-render.js`. Configura el puerto HTTP según el servicio; Render usa `PORT=10000` por defecto y la API escucha el valor de esa variable.

Variables adicionales/relevantes en el mismo servicio:

| Variable | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `10000` (o el puerto configurado para el servicio) |
| `ALMACEN_LOCAL_PATH` | `/app/uploads` |
| `ALMACEN_PROVEEDOR` | `local` (predeterminado); `postgres` requiere migración 036 en la misma base de aplicación |
| `ALMACEN_MAX_ARCHIVO_BYTES` | `20971520` (20 MiB, solo proveedor PostgreSQL) |
| `ALMACEN_MAX_TOTAL_BYTES` | `268435456` (256 MiB, cuota compartida del proveedor PostgreSQL) |
| `DB_POOL_MAX_API` | `2` como punto de partida para este perfil compartido |
| `DB_POOL_MAX_WORKER` | `1` (lo usan separatas y resultados; máximo teórico combinado: 4 conexiones) |
| `REDIS_CACHE_HOST` | vacío/omitido para deshabilitar la caché de consultas opcional |
| `SEPARATAS_IA_PROVEEDOR` | `simulado` salvo autorización distinta para usar IA real |
| `DB_SSL`, `REDIS_TLS`, `RABBITMQ_TLS` | `true` para los endpoints externos que requieren TLS |

Mantén las variables ya configuradas de PostgreSQL, Redis activo y CloudAMQP (`DB_HOST/PORT/NAME/USER/PASSWORD`, `REDIS_HOST/PORT/PASSWORD`, `RABBITMQ_HOST/PORT/USER/PASSWORD/VHOST`) con los datos provistos por cada servicio. No copies secretos en archivos ni los compartas en documentación. La recomendación de pool reserva hasta 4 conexiones simultáneas al sumar API y los dos workers; verifica ese total contra el límite contratado de PostgreSQL. Cada proceso tiene su propio pool, no comparten un pool Node.

No configures `REDIS_CACHE_HOST` con el host del Redis activo de Upstash: la caché de consultas es opcional y distinta del Redis que conserva estado temporal de exámenes. Al dejar el host vacío, el adaptador de caché no crea una conexión; la API continúa consultando sus fuentes definitivas. Solo habilita una instancia de caché separada si se configura y valida aparte.

Los tres procesos del mismo contenedor comparten `/app/uploads`, así que el backend y el worker de separatas ven el mismo archivo mientras esa instancia existe. El sistema de archivos de Render es efímero: redeploy, reinicio o suspensión pueden borrar separatas originales. Además, los servicios web gratuitos se suspenden tras 15 minutos sin tráfico entrante y pueden tardar cerca de un minuto en despertar; esto suspende también los workers del contenedor y retrasa el consumo de RabbitMQ. Una tarea en cola puede perder acceso a su archivo local después de reiniciar. El almacenamiento local no es adecuado para conservar originales en este perfil: la solución duradera requiere almacenamiento de objetos compartido (ADR-012) o disco persistente en un plan compatible, fuera de esta implementación.

Los procesos comparten también el límite de CPU y memoria del servicio. En el plan Free, la ficha actual indica 0.1 CPU y 512 MB de RAM; tres runtimes Node pueden superar ese presupuesto según la carga y provocar reinicios por memoria. Esta configuración no se ha perfilado en Render y no garantiza disponibilidad continua ni capacidad productiva. Render Free no ofrece escalado a varias instancias; incluso con un plan escalable, archivos locales no serían compartidos entre instancias. Supervisar métricas y logs tras el despliegue; separar los workers en servicios propios o usar un plan con recursos/durabilidad adecuados si el uso lo requiere.

### Frontend Docker/Nginx en Render

Para el servicio frontend, selecciona **Web Service** con runtime Docker, `Root Directory: frontend`, `Dockerfile Path: Dockerfile` y `Docker Context: .`; deja el comando de inicio sin sobrescribir para que use el `CMD` de Nginx. Render asigna `PORT=10000` por defecto y la configuración escucha ese valor; si cambias el puerto del servicio, la misma variable debe coincidir.

En Environment configura:

| Variable | Valor |
| --- | --- |
| `API_BACKEND_URL` | `https://evalua-net-backend.onrender.com` |

No agregues `/api`, una ruta final ni una barra final: Nginx conserva la URI `/api/...` original. `PORT` normalmente lo entrega Render (`10000`); solo defínelo manualmente si cambiaste el puerto esperado. `NGINX_RESOLVER` no se requiere: el contenedor toma las IPs DNS de `/etc/resolv.conf`; el override solo se usa si la plataforma requiere un resolver distinto.

La imagen instala el paquete de autoridades certificadoras, resuelve el hostname en el runtime, envía `Host` y SNI con el host del backend y verifica su certificado. Render termina TLS de las solicitudes entrantes; el tramo Nginx→API usa HTTPS según `API_BACKEND_URL`. La ruta `/api/`, las rutas SPA, `X-Content-Type-Options` y `Referrer-Policy` se conservan. Estas instrucciones no han sido aplicadas en el Dashboard ni desplegadas desde Codex.

## 11. Verificación local de Banco de Preguntas

El servicio `worker-separatas` comparte el volumen de originales con el backend.
Usa `SEPARATAS_IA_PROVEEDOR=simulado` en pruebas. Activar Gemini requiere
autorización específica de operación, un modelo y una clave en variables de
entorno. El administrador general registra aparte la autorización de cada
separata y el alcance de la transferencia.

Ejecutar la integración con una base nueva y datos sintéticos. El script aplica
las migraciones y crea las cuentas de prueba dentro del contenedor.

```powershell
$env:SEPARATAS_IA_PROVEEDOR = 'simulado'
docker compose -p evalua-banco up -d --build --wait
Get-Content pruebas/verificar-banco-compose.cjs -Raw | docker compose -p evalua-banco exec -T backend node
```

## Validación de Rendición de Examen

El servicio `migraciones` de Docker Compose aplica los SQL pendientes antes de arrancar la API y el worker de separatas. Para ejecutar el recorrido reproducible, usa un proyecto Compose de pruebas con PostgreSQL, Redis y RabbitMQ. Configura las tres variables `ADMIN_GENERAL_*` con valores de prueba y el proveedor de IA simulado.

```powershell
docker compose up -d --build --wait
docker compose exec -T backend node dist/scripts/seed-admin.js
Get-Content -Raw pruebas/verificar-rendicion-compose.cjs | docker compose exec -T backend node -
npm.cmd run test:cov -- --runInBand
```

El recorrido crea datos sintéticos y comprueba JWT, aislamiento, orden y claves congeladas, reconexión, conflictos de revisión, cierres concurrentes, vencimiento, Swagger y entrega de eventos. Para comprobar la bandeja de salida durante una interrupción, detén la aplicación RabbitMQ dentro del proyecto aislado con `rabbitmqctl stop_app`, ejecuta el mismo recorrido pasando `-e RENDICION_BROKER_CAIDO=1` a `docker compose exec`, y restablece el broker con `rabbitmqctl start_app`. La API debe conservar los cierres y el publicador debe recuperarlos al volver el broker.

## Validación de Procesamiento de Resultados

Compose inicia `worker-resultados` después de aplicar las migraciones. El worker consume `examen.finalizado` con confirmación manual y publica reintentos persistentes antes de confirmar la entrega anterior. Tras tres reintentos o ante un evento inválido, conserva el mensaje en `examen.finalizado.fallos` para revisión y eventual republicación del evento corregido, sin el encabezado de intento. Una desconexión del consumidor deja los mensajes no confirmados disponibles para nueva entrega.

En un proyecto Compose de pruebas con las variables `ADMIN_GENERAL_*` configuradas, ejecuta:

```powershell
docker compose up -d --build --wait
docker compose exec -T backend node dist/scripts/seed-admin.js
$recorrido = Get-Content -Raw pruebas/verificar-resultados-compose.cjs
$recorrido | docker compose exec -T backend node -
$recorrido | docker compose exec -T -e RESULTADOS_FASE=duplicados backend node -
docker compose exec -T rabbitmq rabbitmqctl stop_app
try {
  $recorrido | docker compose exec -T -e RESULTADOS_FASE=caido backend node -
} finally {
  docker compose exec -T rabbitmq rabbitmqctl start_app
}
$recorrido | docker compose exec -T -e RESULTADOS_FASE=recuperado backend node -
npm.cmd run test:cov -- --runInBand
```

El primer recorrido mide desde el cierre hasta la primera lectura exitosa por sondeo. Los recorridos siguientes verifican que eventos repetidos no creen otra nota y que una interrupción del broker permita consultar el estado pendiente y recuperar la calificación al volver el servicio. Para repetir el recorrido histórico de Rendición que lee directamente de la cola de cierre, detén temporalmente `worker-resultados` en su proyecto de pruebas aislado.

## Validación de Ranking y Reportes

En un proyecto Compose de pruebas con credenciales administrativas sintéticas e IA simulada, ejecuta el recorrido desde el contenedor backend. Para aislar el proyecto cuando los puertos del host ya estén en uso, puedes usar un override de Compose con `ports: !reset []` en los servicios `backend` y `rabbitmq`.

```powershell
$proyecto = 'evalua-ranking-validacion'
docker compose -p $proyecto up -d --build --wait
docker exec "$proyecto-backend-1" node dist/scripts/seed-admin.js
$recorrido = Get-Content -Encoding utf8 -Raw pruebas/verificar-ranking-compose.cjs
$recorrido | docker exec -i "$proyecto-backend-1" node -
$recorrido | docker exec -i -e RANKING_FASE=compatibilidad "$proyecto-backend-1" node -
docker exec "$proyecto-rabbitmq-1" rabbitmqctl stop_app
try {
  $recorrido | docker exec -i -e RANKING_FASE=caido "$proyecto-backend-1" node -
} finally {
  docker exec "$proyecto-rabbitmq-1" rabbitmqctl start_app
}
$recorrido | docker exec -i -e RANKING_FASE=recuperado "$proyecto-backend-1" node -
```

El recorrido normal verifica el cierre concurrente, la clasificación, los permisos docentes y la exportación. La fase de compatibilidad aplica las migraciones en un esquema sintético dentro de una transacción que revierte al finalizar. Las fases de caída y recuperación comprueban que el ranking espere la calificación pendiente.

### Credenciales provisionales y archivado

Las migraciones 018 y 019 agregan vigencia de credenciales, entregas restringidas y auditoría administrativa. Las nuevas cuentas creadas por API o importación normal reciben una credencial provisional de 24 horas. Usuarios guarda el hash de la contraseña y, para la entrega, una referencia aleatoria diferente por cuenta. La contraseña se deriva mediante HMAC con separación de propósito a partir del secreto de despliegue y la referencia. El servidor arma el Excel en memoria, dentro de la transacción que consume la referencia. La rotación del secreto de despliegue deja inválidas las entregas pendientes generadas con el secreto anterior.

El administrador responsable consume una entrega individual con `POST /api/usuarios/estudiantes/{id}/credenciales` o la del lote terminado con `POST /api/usuarios/cargas-masivas/{id}/credenciales`. El token provisional solo habilita `PATCH /api/usuarios/password`. Después se requiere un nuevo inicio de sesión. La versión de sesión bloquea tokens anteriores.

El archivado individual reutiliza la ruta de desactivación para postulantes. `POST /api/usuarios/estudiantes/archivar` archiva un lote de manera atómica y `GET /api/usuarios?archivados=true` muestra postulantes archivados dentro del alcance autorizado. El inicio de Rendición toma un bloqueo compartido sobre la cuenta y el archivado un bloqueo exclusivo antes de consultar intentos activos mediante el contrato público de Rendición. El archivado espera a que los intentos estén cerrados y permanece independiente del consumo de calificaciones pendientes.

Para verificar en un proyecto Compose aislado, con datos sintéticos e IA simulada, cargar el administrador de prueba y ejecutar:

```powershell
$recorrido = Get-Content -Raw -Encoding UTF8 pruebas/verificar-credenciales-compose.cjs
$recorrido | docker compose exec -T -e VERIFICAR_ARCHIVO=si backend node -
```

Los recorridos antiguos que iniciaban sesión con el DNI en altas nuevas deben obtener la entrega provisional y cambiar la contraseña antes de usar las rutas académicas. Sus resultados históricos se conservan vinculados al código anterior.

## Aplicación web local · Fase 0

Con la configuración local descrita en esta guía, ejecutar `docker compose up --build` y abrir `http://localhost:8080`. El puerto de nginx se configura con FRONTEND_PORT. nginx sirve la SPA y reenvía /api/ a backend:3000. Para probar un inicio de sesión se requiere un administrador inicial ya sembrado mediante el comando de esta guía, o una cuenta local de prueba vigente. Usar credenciales sintéticas y ANALITICA_IA=simulada para validación.

Para desarrollar la SPA con el backend local en el puerto 3000, ejecutar `npm ci --prefix frontend` y `npm --prefix frontend run dev`. Vite reenvía /api/ al backend. Se puede definir FRONTEND_API_LOCAL para un destino local alternativo. Para una compilación, ejecutar `npm --prefix frontend run build`. Las pruebas de componentes se ejecutan con `npm --prefix frontend test -- --runInBand --coverage`. Tras compilar, ejecutar `npm --prefix frontend exec -- playwright install chromium` y `npm --prefix frontend run test:e2e`, o definir PLAYWRIGHT_CHANNEL=msedge si Edge está instalado.

El acceso mantiene el JWT en memoria y una recarga devuelve al inicio de sesión. La interfaz reserva destinos por rol y deriva las contraseñas provisionales a una pantalla restringida. Los formularios de gestión de usuarios, incluido el cambio inicial, pertenecen a la Fase 1.

### OCR local para PDF administrativo

La imagen backend/worker incorpora Tesseract CLI y datos `spa`; no se añade un servicio externo ni dependencia npm. `worker-separatas` utiliza PDF-Parse para texto digital y rasteriza únicamente las páginas escaneadas a 1000 px con la librería ya instalada. El OCR se serializa por página, fija `OMP_THREAD_LIMIT=1`, limita cada imagen a 1,5 MB, cada salida a 1 MB, cada página a 20 s, cada documento a 300 páginas/5 minutos, y visuales extraídos a 4 MB por PDF. Máximo de propuestas: 500. No se requieren nuevas variables de entorno; se reutiliza `SEPARATA_MAX_MB` y el proveedor existente `ALMACEN_PROVEEDOR`.

El despliegue todavía requiere reconstruir la imagen para incluir el ejecutable y el idioma español, y ejecutar migración 039 en un entorno de pruebas antes de cualquier cambio operativo. El archivo efímero de Render no constituye almacenamiento persistente; configurar `ALMACEN_PROVEEDOR=postgres` requiere la migración BYTEA 036 ya validada en local, pero no verificada en Render en esta etapa. No se declara compatibilidad de memoria, tiempo o fidelidad OCR con el plan gratuito; se requiere medirlo con corpus sintético representativo. Originales y páginas se consultan con autenticación y aislamiento por sede.


La imagen declara Tesseract CLI y datos spa, pero su construcción y ejecución no se verificaron porque Docker no conectó con el daemon. Antes de desplegar, construir y comprobar el worker en un entorno aislado; no se ha probado Tesseract real ni migración 039 en Render. El procesamiento limita OCR a 1,5 MB por imagen, 1 MB de salida, 20 s/página, 300 páginas/5 min por documento y 4 MB de visuales. Estos topes no prueban compatibilidad con Render gratuito ni extracción fiel de 100 preguntas.

Evidencia adicional del usuario: construcción de `worker-separatas` exitosa en 80,5 s; Tesseract 5.5.1 y `spa` disponibles. Aún falta ejecutar el script sintético de OCR real para validar extracción y recursos. El script `scripts/prueba-ocr-administrativo-docker.cjs` se ejecuta en el contenedor existente con un bind mount, sin arrancar workers ni conectar servicios. No se afirma compatibilidad de Render Free ni rendimiento para 100 preguntas.
### Preparación de versión estable Render — carga PDF administrativa desactivada

La carga administrativa directa de PDF queda apagada por defecto en frontend, API y worker. En Compose local, un opt-in temporal `ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=true` agrega Banco > Entregas para AG/AS y habilita las rutas/consumidor; la misma variable llega al frontend como argumento de build. Tras la validación local, reconstruir normalmente con false. En Render mantener explícitamente `ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=false`; no trasladar el opt-in local. Cuando está apagada, la pestaña no aparece, las rutas administrativas responden 404 y el worker no consume esa cola. El flujo docente de materiales, el banco vigente, usuarios/Excel y BYTEA permanecen disponibles.

Para Render PostgreSQL persistente: `ALMACEN_PROVEEDOR=postgres`, `ALMACEN_MAX_ARCHIVO_BYTES=20971520`, `ALMACEN_MAX_TOTAL_BYTES=268435456`; mantener `DB_SSL=true`. Antes del despliegue respaldar la base. Según la última trazabilidad, confirmar si 035 sigue pendiente; el migrador aplica solo migraciones nuevas en orden. Ejecutar `npm run migrar` desde Shell del servicio backend antes de habilitar la aplicación. La 036 es necesaria para BYTEA; 037–039 añaden las tablas del flujo PDF, que permanece deshabilitado. La integración 039 fue aprobada por el usuario (1/1, 4.468 s); no se afirma aplicación en Render.

Limitaciones que siguen abiertas: OCR real del corpus de 100 preguntas y E2E/validación integral de carga administrativa PDF. No convertir resultados fallidos o no ejecutados en aprobaciones.
Validación de la preparación estable: backend build PASS; rutas HTTP administrativas aisladas PASS, 1 suite/7 pruebas (incluye 404 al deshabilitar); frontend build PASS; `entregas.test.tsx` PASS, 1 suite/6 pruebas, incluyendo el modo PDF solo con prop opt-in y la UI estable oculta por defecto. Esta ejecución emitió advertencias React `act(...)` durante consultas asíncronas, sin fallos de test. No se ejecutó Playwright real ni CI en esta preparación.
# Importación masiva de docentes

Usuarios expone una plantilla Excel por rol, vista previa paginada y confirmación asíncrona. La carga docente usa tablas y cola RabbitMQ propias; no comparte el formato ni las reglas de registro de estudiantes. Configuración opcional: `CARGA_DOCENTES_EXCEL_MAX_MB` (10 MiB) y `CARGA_DOCENTES_EXCEL_MAX_FILAS` (5000). Para operar la función, aplicar primero la migración incremental 042 en el entorno objetivo según el procedimiento de migración habitual. No se ejecutó en producción durante esta intervención.

**Migración 043 pendiente:** antes de cualquier despliegue, respaldar y validar primero en una base PostgreSQL aislada evalua_net_test. No ejecutar desde este documento contra producción automáticamente. La migración añade metadatos y auditoría de materiales semanales; se aplica en un despliegue posterior solo con autorización y evidencia de compatibilidad.

### Estado de preparación Compose local · 2026-12-13
La versión local habitual se reconstruyó y verificó después de un backup PostgreSQL con restauración aislada comprobada. Migraciones locales aplicadas: 060 y 061; ledger 63, última 061. Servicios: ocho activos; backend health, Swagger y frontend responden HTTP 200. `DEMO_ACADEMICO_HABILITADO=false` y `ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=false`. No se realizó despliegue AWS/Render ni se habilitó Gemini.

Para un despliegue externo, no asumir que estas operaciones locales constituyen autorización o runbook suficiente: verificar en el entorno destino su ledger, backup/restauración, variables y revisión de cambios de datos; 060/061 deben aplicarse mediante el migrador del destino solo tras aprobación operativa. El respaldo local está en `C:\Users\ABEL\Documents\EVALUA-NET\Respaldos\migraciones-060-061\2026-12-13-final\evalua-net-pre-060-061.dump`, SHA-256 `19CED3564BD35606D3A9A48B1E06BA117A2BD3A4524952C812F7F6E1FD4F0BCB`.

La preparación no cierra CA-BP28: siguen pendientes login AS real para validar importación y cotejo humano AC10. La ruta de solucionario PDF y recomendación analítica DEMO cuentan con pruebas de código y protección anónima (401), pero requieren validación HTTP autenticada; el PDF también requiere inspección. No declarar el despliegue externo ni estas validaciones como completos.

### Comprobación autenticada predespliegue · 2026-12-13

- En Compose local, administrador de sede Central (AS Central) autenticó en `localhost:8080`. El menú Banco mostró «Importar examen PDF» bajo `ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=true`; no se cargó un archivo. DEMO 01 mostró su marca de demostración y 220 puntos (22 correctas, 78 incorrectas, 0 omitidas). El solucionario JSON autorizado devolvió 100 preguntas del snapshot congelado en orden RF50 y se descargó el PDF autenticado (188 KB, estado «Hecho» en Chrome). Falta abrirlo y revisar el contenido del archivo; la descarga sola no cierra CA-PR11.
- Para no perder la sesión, los servicios no se reconstruyeron después del inicio de sesión. El opt-in de PDF está temporalmente activo en esta sesión; Compose y `.env.example` conservan `false` como valor predeterminado. Tras terminar las verificaciones AS y estudiante, volver a `false`, recrear solo los servicios de aplicación que reciben esa bandera y comprobar health/UI. No transportar este opt-in a Render/producción.
- Los cinco specs E2E afectados (`acceso`, `analitica`, `banco`, `navegacion`, `importacion-examen`) aprobaron 24/24 en Chrome escritorio/móvil, un worker, API simulada, exit 0. Esto no es HTTP real ni una regresión completa de toda la carpeta. La ejecución amplia previa se interrumpió sin resumen final; por tanto, no se declara aprobada globalmente.
- Revisión de archivos indexados: `.env.example` es el único archivo `.env*` versionado; no se hallaron en el índice backups, archivos de credenciales, llaves privadas ni certificados. Los respaldos de PostgreSQL están fuera del repositorio. Hay fixtures sintéticos `.xlsx`/`.docx`; no son documentos operativos. `.env` local permanece fuera del índice/ignorado y no se divulgan sus valores.
- Estado de despliegue: Compose local está funcional (ocho servicios; health, Swagger y frontend HTTP 200; 63 migraciones, última 061) según la última verificación registrada. No hay despliegue externo. No declarar producción lista: la configuración de secretos externos, topología final de infraestructura, restauración de backup en destino, ejecución de CI final y criterios académicos AC10 siguen siendo controles separados.

### Cierre de validación local del postulante/PDF · 2026-12-13
- Se revisó en disco el solucionario PDF descargado anteriormente: 28 páginas; 100 preguntas numeradas con cinco alternativas y una clave marcada cada una; cuadro de claves completo y comparación exacta con el snapshot (100/100, cero diferencias). El render muestra 14 páginas de contenido/resumen seguidas por 14 páginas que solo contienen el pie. Este defecto se corrigió en el adaptador PDF; la prueba focalizada y compilación backend pasaron. El PDF corregido aún debe descargarse desde una sesión autorizada y revisarse, por lo que la descarga anterior no cierra CA-PR11.
- La sesión de postulante indicada por el usuario no fue visible para esta ejecución; quedan pendientes HTTP/UI autenticados para nota, rendimiento, fortalezas/debilidades, recomendación y PDF corregido. La recomendación DEMO no se debe presentar como IA generativa: Gemini real permanece apagado. La separación estadística DEMO cuenta con evidencia previa, pero no fue reevaluada autenticada en esta comprobación.
- Ambos opt-ins temporales están actualmente en `false` en `.env` y se verificaron `false` en backend y los dos workers. Se reconstruyeron backend, frontend y workers y se recrearon únicamente esos servicios, sin migraciones ni tocar datos/volúmenes. Los ocho servicios están activos; health, Swagger y frontend respondieron HTTP 200. `npm run build` y Jest focalizado del PDF aprobaron; `git diff --check` pasó. La compilación frontend conserva advertencia existente de chunk >500 kB.
- Esto confirma el estado local para pruebas; no constituye despliegue ni certificación de producción. Continúan pendientes la validación autenticada del postulante, la descarga del PDF regenerado, AC10/cotejo académico humano y la revisión final de CI/topología/secretos del destino externo.

### Verificación local del titular DEMO 01 y artefacto PDF · 2026-12-13
- La sesión autorizada mostró 220 puntos, 22 correctas, 78 incorrectas, 0 omitidas y desglose de 18 categorías. La tarjeta identifica el resultado como demostración. El refuerzo muestra `IA simulada`, separado del historial ordinario; su texto conserva el placeholder `Curso prioritario 3`, así que no se considera una recomendación personalizada validada.
- PDF descargado de forma autenticada y revisado en el sistema de archivos: `C:\Users\ABEL\Downloads\solucionario-d153af24-b60f-4569-a163-14593cadec7e (2).pdf`; A4, 14 páginas, 100 preguntas, 500 alternativas, resumen de claves y fórmula presente. La verificación read-only contra el snapshot de DEMO 01 encontró 100/100 claves iguales. No había imágenes rasterizadas en el snapshot. El contenido es sintético de demostración.
- Se reconstruyó y recreó solo el frontend Compose para incluir la simplificación del solucionario ya compilada; no se reiniciaron backend/workers ni se tocaron PostgreSQL, RabbitMQ, Redis, migraciones, volúmenes ni DEMO 01/02. Los opt-ins de demostración y PDF siguen `false` en `.env`, backend y workers; recomendación IA continúa simulada. Health/API/Swagger y frontend responden HTTP 200.
- La recreación del frontend terminó la sesión autenticada en memoria. Por ello se mantiene pendiente una comprobación visual con reautenticación y un Playwright focalizado con salida 0. La descarga y cotejo del PDF y la lectura del resultado se completaron antes de perder la sesión.
- Preparación: entorno Compose local verificado; no es despliegue externo ni certificación de producción. Siguen pendientes la mejora del texto de recomendación personalizada, el cierre E2E visual, CI final para el estado local y cotejo AC10 de contenido académico real. Sin commit, push ni despliegue externo.

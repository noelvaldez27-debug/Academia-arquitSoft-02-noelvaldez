# EVALUA-NET en AWS: alcance de preparación

Fecha de revisión: 2026-12-14 (America/Lima).

## Objetivo y límites

Preparar una primera instalación de prueba de EVALUA-NET como monolito modular en una instancia EC2 con Docker Compose. No se crean recursos ni se transfieren datos hasta recibir aprobación final explícita del propietario. El despliegue inicial usa PostgreSQL, Redis, Redis Cache, RabbitMQ, API, dos workers y frontend Nginx como ocho servicios de ejecución; las migraciones son un proceso de una sola ejecución.

## Decisiones confirmadas

- Región inicial `us-east-1`; EC2 preferida `t3.small` (2 vCPU, 2 GiB), gp3 cifrado de 30 GiB y dirección IPv4 pública dinámica. No se reserva Elastic IP.
- La plantilla de arranque se limita a `us-east-1` mediante una aserción CloudFormation, `t3.small` como único tipo permitido y `/evalua-net/prod/env` como único parámetro SSM de entorno. La AMI se resuelve desde el parámetro público oficial de Canonical para Ubuntu Server 24.04 amd64/gp3; no se acepta un ID de AMI arbitrario.
- El primer stack omite por completo el rol GitHub OIDC. CI/CD federado queda deshabilitado hasta una autorización y configuración separadas.
- La estimación con RSS observado de los ocho contenedores locales fue aproximadamente 475 MiB en una sola muestra. Esto acredita una huella de reposo observada, no el pico bajo concurrencia ni la suficiencia de 2 GiB. Se inicia con `t3.small` solo como candidata para prueba controlada; monitorizar memoria, swap, OOM, CPU y latencia. Si hay presión sostenida, evaluar `c7i-flex.large` (2 vCPU/4 GiB), cuya tarifa puede superar el objetivo mensual.
- Tope deseado: menos de USD 10/mes de créditos consumidos. No es garantizable con EC2 encendida permanentemente: usar el modo bajo demanda por periodos y apagar solo si el preflight acredita que no hay simulacro/ventana activa, intentos abiertos ni trabajo pendiente. EBS y servicios almacenados continúan facturándose cuando EC2 está detenida.
- Almacenamiento de producción inicial: volúmenes persistentes locales en EBS. Excepción temporal a ADR-012, que prescribe S3 para `AlmacenArchivos`; limitar a una instancia y revaluar S3 antes de escalar o exigir alta disponibilidad. S3 privado se reserva para artefactos y copias de respaldo, cifrado y ciclo de vida acotado.
- HTTPS sin dominio comprado: evaluar certificado ACME de corta duración para IPv4 pública, con Certbot 5.4+ y renovación dos veces al día. Cada stop/start puede asignar otra IP, invalidar el SAN y URL; en ese caso se debe reemitir certificado y comunicar nueva URL. No se considera validado hasta probar HTTP-01, emisión, renovación y navegador en una instancia aprobada.
- El bootstrap no sirve la aplicación por HTTP: HTTP queda limitado al desafío ACME y responde 503 hasta obtener TLS; después redirige a HTTPS con TLS 1.2/1.3 y HSTS. Si no se obtiene el certificado, la app permanece indisponible en vez de exponer credenciales en claro.
- No exponer puertos de backend, PostgreSQL, Redis ni RabbitMQ. Nginx/SG exponen 80 y 443; SSH cerrado, administración por SSM. Secretos se proveen en SecureString de SSM, jamás en Git, imagen o userdata.
- Gemini real y carga administrativa PDF permanecen deshabilitados por defecto. Las credenciales/servicios externos existentes no se migran automáticamente.

## Costos orientativos (us-east-1)

| Recurso | Supuesto | Orden de magnitud mensual |
|---|---:|---:|
| `t3.small` Linux bajo demanda | USD 0.0209/h x 730 h | USD 15.26 si permanece encendida |
| IPv4 pública dinámica | USD 0.005/h mientras asignada | hasta USD 3.65 por 730 h |
| 30 GiB gp3 | USD 0.08/GiB-mes, sujeto a elegibilidad de crédito | USD 2.40 |
| Total base fuera de créditos | instancia + IPv4 + EBS | aprox. USD 21.31/mes, sin tráfico, snapshots, S3, impuestos ni extras |

Para limitar el gasto sin crédito gratuito, USD 10 menos USD 2.40 de EBS permiten aproximadamente 293 horas de instancia+IPv4 por mes, antes de snapshots/transferencia. Con 30 GiB cubiertos por la elegibilidad particular de Free Tier/credits, el saldo cambia; confirmar la pantalla de Free Tier y Cost Explorer de la cuenta tras autenticar. Los créditos y elegibilidad dependen de fecha y cuenta. Una alerta AWS Budgets informa; no impone un límite duro ni apaga recursos automáticamente. `c7i-flex.large` (2 vCPU/4 GiB) tiene una tarifa indicativa aproximada de USD 0.0848/h más IPv4/EBS; cerca de USD 67.95/mes a 730 h, de modo que no cumple el objetivo si se deja encendida. Usar precio vigente de AWS Price List al momento de aprobación.

S3 para una copia lógica de 5 GiB en Standard costaría del orden de USD 0.12/mes antes de solicitudes y transferencia (la clase, región y acceso cambian el precio). El bucket planeado cifra SSE-S3, bloquea acceso público, versiona y aplica expiración a releases en 30 días y respaldos en 90 días. Probar restauración periódicamente; la expiración no reemplaza la política de retención aprobada.

## Seguridad y operación

- CloudFormation crea VPC/subred pública mínima, SG 80/443, rol EC2 SSM y acceso S3/SSM acotado, EBS cifrado y bucket privado. No contiene contraseñas.
- Antes del primer stack, crear SecureString `/evalua-net/prod/env` con secretos generados fuera de Git y revisar permisos/costos. El UserData requiere ese parámetro y aún no se ha ejecutado.
- Compose de producción requiere valores no vacíos para secretos, fuerza `NODE_ENV=production`, mantiene `ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=false`, `DEMO_ACADEMICO_HABILITADO=false` y Gemini real vacío/deshabilitado. Logs con rotación.
- Migrar datos locales es una tarea aparte, no incluida en la primera creación. Requiere respaldo validado, ventana, revisión de datos personales, estrategia de restauración y autorización específica.
- Un apagado seguro requiere los ocho servicios sanos y consultas de solo lectura que descarten ventanas activas, intentos, outbox, colas y trabajos. Si el preflight falla o no puede leer esquema, no apagar. Mientras un simulacro esté publicado dentro de su horario o haya intento/proceso pendiente, EC2 permanece encendida.
- En instancia detenida se conserva EBS, pero se pagan EBS y snapshots; la IP cambia al iniciar. Revisar Cost Explorer y budget diariamente durante pruebas.

## Estado de evidencia

La validación final de solo lectura de CloudFormation aceptó la plantilla y devolvió `CAPABILITY_NAMED_IAM`. El perfil CLI se autentica como IAM user no-root en la cuenta `037394276247`; no se ejecutó `CreateStack`. El SecureString Standard `/evalua-net/prod/env` fue creado como versión 1 con secretos nuevos; su lectura de metadatos no está permitida al perfil. La plantilla de bootstrap restringe región/tipo/volumen/AMI, omite OIDC y no sirve la aplicación por HTTP antes de TLS.

La política/trust del rol `evalua-net-cfn-execution-us-east-1` no se pudo inspeccionar: el IAM user no tiene `iam:GetRole` ni `iam:ListRolePolicies`. Su compatibilidad efectiva, incluido `ssm:GetParameters` para el parámetro Canonical y el patrón de nombre IAM/PassRole, requiere confirmación del administrador en consola. `GetParameter` del AMI fue denegado al IAM user, así que el ID/owner concreto de la AMI no se resolvió desde esta sesión; la ruta configurada es la ruta pública oficial documentada por Canonical. Certbot/ACME, HTTPS y renovación todavía no se probaron en una instancia. No hay infraestructura ni URL AWS y la migración de datos/corte siguen sin ejecutarse.

Revisión local de solo lectura el 2026-12-14: los ocho servicios Compose están activos; PostgreSQL ocupa aprox. 14 MB y `/app/uploads` aprox. 7.5 MB. El conteo devolvió una ventana de simulacro activa y un intento sin cerrar; no se inició backup/cutover ni se pausó servicio. Todos los mensajes ready/unacknowledged de RabbitMQ estaban en cero y las tablas outbox consultadas en cero. Redis usa volumen y Compose configura AOF; su inspección autenticada quedó sin confirmar porque el comando de inspección no tenía la contraseña disponible, aunque no se alteró el servicio. El sistema sigue admitiendo operaciones y el cutover debe esperar una ventana segura, vaciar/confirmar persistencia Redis y volver a medir colas/outbox.

### Estado de restauración · 2026-12-15
AWS opera como copia de consulta con escrituras bloqueadas en Nginx salvo login y trabajos programados deshabilitados. Local sigue siendo autoritativo; no existe replicación continua. La habilitación de escritura y programación en AWS requiere un corte coordinado que evite duplicación de intentos, tareas y notificaciones. La restauración y el conteo de tablas se verificaron; las sesiones reales por rol y el acceso desde otra red siguen pendientes.

## Autoridad de producción y corte · 2026-12-15

AWS es la única fuente autoritativa de escrituras y trabajos programados. Localhost conserva una copia independiente para desarrollo y recuperación, con planificación deshabilitada por defecto. La recuperación exige reconciliar las escrituras posteriores al corte antes de promover otra copia. Se mantienen la infraestructura existente y los respaldos protegidos. Las pruebas autenticadas por rol se realizaron sobre una base temporal aislada con el artefacto desplegado. Las sesiones reales de cada titular quedan sujetas a su autenticación.

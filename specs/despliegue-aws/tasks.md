# Tareas de preparación del despliegue AWS

### Corrección de validación CloudFormation · 2026-12-14
- [x] Corregir propiedades inválidas de `AWS::EC2::Instance`: `Placement.AvailabilityZone` → `AvailabilityZone`, `Tenancy: default` y `CreditSpecification.CPUCredits: standard`.
- [x] Validar con AWS `ValidateTemplate` y cotejar los 14 recursos y sus propiedades con `CloudFormationResourceSpecification` us-east-1 v275.0.0. SHA-256 local: `743aea10341ac073acb81cb2549f2c34c98785fdb8ef1c00ed4e7e85f630bc85`.
- [ ] Autorizar `s3:PutObject` solo para una nueva versión de `cloudformation.yml` en el bucket privado versionado; verificar hash y registrar el `VersionId` devuelto.
- [ ] Actualizar `cloudformation:TemplateUrl` en la política de despliegue con la URL versionada exacta y obtener aprobación del usuario sobre esa versión antes de cualquier `CreateStack`.
- [ ] Tras autorización, volver a verificar que `evalua-net-prod` no tenga recursos, eliminar solo el registro vacío en `ROLLBACK_COMPLETE` y crear el stack con la versión aprobada.

### Segundo rollback: regla SG y bucket retenido · 2026-12-14
- [x] Diagnosticar el rollback: `HTTPS público` viola el conjunto ASCII permitido en la descripción de la regla EC2; las fallas de ruta/rol fueron cancelaciones de rollback.
- [x] Corregir localmente la descripción a `HTTPS public` y adaptar la plantilla para reutilizar el bucket ya retenido `evalua-net-prod-almacenartefactos-29f1icnceigx`, evitando que una nueva pila cree un bucket duplicado.
- [x] `ValidateTemplate` AWS y cotejo de esquema oficial us-east-1 v275.0.0 aprobaron 13 recursos; SHA-256 local `93ae1d53068212c87c6e6f394de1e6c83ba249686f6e81f80351a749112b6fc9`.
- [ ] IAM user carece de `s3:PutObject` para publicar esta nueva plantilla; cargar nueva versión, comprobar hash/VersionId y actualizar `cloudformation:TemplateUrl` antes de solicitar aprobación de la versión.
- [ ] El perfil CLI no tiene `cloudformation:DeleteStack`; retirar el registro fallido desde una identidad autorizada tras confirmar recursos `DELETE_COMPLETE`/`DELETE_SKIPPED`, sin borrar el bucket retenido.
- [ ] Tras publicación y aprobación de la nueva versión, crear una única vez con la URL versionada autorizada.
- [ ] Datos: esperar que cierre el simulacro/intent abierto, coordinar snapshot coherente PostgreSQL+Redis+archivos y drenar outboxes/colas antes de transferir; no detener servicios mientras haya actividad.

- [x] Confirmar topología objetivo de ocho servicios de ejecución y tarea de migraciones, sin recursos externos.
- [x] Medir una muestra de RSS local y documentar que no equivale a carga pico; priorizar `t3.small` con criterio de escalamiento a 4 GiB.
- [x] Preparar Compose de producción con secretos obligatorios, puertos internos cerrados, persistencia, flags seguros y rotación de logs.
- [x] Preparar CloudFormation para EC2, red mínima, SSM, EBS gp3 30 GiB, S3 privado para respaldos/releases y alertas de presupuesto.
- [x] Preparar scripts de HTTPS por IPv4 dinámica, backup/verificación, preflight de apagado y control Start/Stop.
- [x] Preparar workflow manual GitHub OIDC, acotado a `main` y environment `production`; sin claves largas.
- [x] Agregar exclusiones del contexto Docker para fixtures y documentos privados.
- [x] Instalar AWS CLI 2.44.0 sin configurar credenciales.
- [x] Verificar identidad STS del perfil `evalua-net-deploy`, cuenta no-root, región `us-east-1`, elegibilidad observada de `t3.small`, saldo de créditos y cuota EC2; el tipo/duración temporal de las credenciales CLI no quedó verificado.
- [x] Validar la plantilla con AWS y contrastar la tarifa publicada estimada sin crear stack.
- [ ] Consultar el costo real de la cuenta cuando Cost Explorer esté accesible.
- [ ] Esperar ventana de corte: PostgreSQL informó 1 ventana programada activa y 1 intento abierto; no tomar una copia de migración/cutover hasta que ambos sean cero.
- [x] Crear `/evalua-net/prod/env` como SecureString Standard sin sobrescribir un valor previo; versión 1 recibida. Secretos productivos nuevos, opt-ins apagados, `.env` local sin cambios y temporal protegido eliminado. Lectura de metadatos/descifrado no disponible para el usuario CLI; verificar acceso del rol EC2 tras el despliegue.
- [x] Endurecer la plantilla inicial a `us-east-1`, solo `t3.small`, gp3 cifrado de 30 GiB, AMI Canonical Ubuntu 24.04 por ruta pública fija, parámetro de entorno SSM fijo, TLS por IP en bootstrap y OIDC ausente. `ValidateTemplate` devolvió `CAPABILITY_NAMED_IAM`.
- [ ] Corregir/confirmar en IAM la trust policy del rol `evalua-net-cfn-execution-us-east-1` (actualmente no restringe SourceAccount/SourceArn), el alcance de `CreateRole`/`CreateInstanceProfile`/`PassRole` (los patrones autorizados no coinciden con los nombres explícitos de la plantilla) y agregar `budgets:CreateBudget` para el presupuesto declarado.
- [x] Resolver el AMI ID de Canonical desde el parámetro público en `us-east-1`: `ami-0a084a1652a5603a3`, owner `099720109477`, `available`, `x86_64`, HVM/EBS gp3.
- [ ] Simular el permiso del usuario para `cloudformation:CreateStack` y `iam:PassRole` y probar la URL fijada del template. La política preflight permite inspección del rol, pero `SimulatePrincipalPolicy` sobre el usuario y el listado de sus políticas siguen denegados; no se llamó a CreateStack.
- [ ] Elegir bucket privado versionado existente, subir allí esta plantilla revisada y fijar URL/version antes de habilitar `CreateStack`; no se creó bucket.
- [ ] Probar ACME HTTP-01, emisión, HTTPS y renovación IP dinámica en una instancia aprobada. El bootstrap ahora bloquea la app en HTTP hasta obtener certificado.
- [ ] Obtener autorización final para crear recursos con costo; solo después desplegar CloudFormation.
- [ ] Validar SSM, backup/restauración, TLS IP/renovación, Compose, migraciones en entorno nuevo, health y módulos funcionales.
- [ ] Autorizar por separado cualquier migración de datos locales; no interrumpir intentos activos.
- [ ] Evaluar uso de S3 como `AlmacenArchivos` duradero antes de escalar o declarar producción.

No marcar como desplegado ni cerrar las tareas pendientes de validación AWS hasta obtener evidencia en cuenta real.

### Preflight de despliegue aislado · 2026-12-14

- [x] Confirmar identidad del perfil, versión S3 autorizada, SHA-256 y validación CloudFormation: IAM user `evalua-net-deploy`, cuenta `037394276247`; la plantilla descargada desde S3 coincide con la copia local (`51aa46a05b99208b64031cab7b7dc9fda1dcf5ff55eb7a1a71a23aa7ec49ffb8`) y `ValidateTemplate` requiere `CAPABILITY_NAMED_IAM`.
- [x] Simular `cloudformation:CreateStack` para el nombre/URL versionada/rol/región/etiqueta previstos y `iam:PassRole` al rol de ejecución: permitido en la simulación contextual. La confianza CloudFormation usa el principal de servicio estándar.
- [x] Resolver la AMI pública Canonical Ubuntu 24.04 amd64/gp3 en `us-east-1`: `ami-0a084a1652a5603a3`.
- [x] Verificar ausencia del stack `evalua-net-prod` mediante `DescribeStacks`; no se creó ninguna pila en esta ejecución. La consulta de instancias quedó bloqueada porque el usuario no tiene `ec2:DescribeInstances`.
- [x] Verificar que el presupuesto no requiere `aws-portal:ModifyBilling` para la llamada API de AWS Budgets en la configuración granular: `budgets:ModifyBudget` y `budgets:TagResource` están permitidos por el rol de ejecución. No se creó el presupuesto.
- [ ] Añadir al usuario de despliegue permiso regional de solo lectura `ec2:DescribeInstances` para verificar la instancia, y `budgets:ViewBudget` limitado a `arn:aws:budgets::037394276247:budget/evalua-net-monthly-credit-watch`.
- [ ] Autorizar la publicación del release y su operación remota: `s3:PutObject` (y `s3:AbortMultipartUpload` para cargas multipart) limitado a `arn:aws:s3:::evalua-net-prod-almacenartefactos-*/releases/*`; `ssm:SendCommand` limitado al documento `AWS-RunShellScript` y a instancias etiquetadas `Project=EVALUA-NET`; `ssm:GetCommandInvocation`/`ssm:ListCommandInvocations` para verificar el resultado. Las simulaciones actuales no encontraron permisos Allow para estas acciones.
- [ ] Proporcionar un correo operativo de alertas para `BudgetAlertEmail`. Es un parámetro requerido y la plantilla también lo incluye en UserData para Certbot; no se pasará una dirección personal desde configuración local sin una decisión explícita.
- [ ] Crear la pila y desplegar la aplicación solo después de resolver permisos y correo; sin release en S3/SSM la instancia sirve 503 deliberadamente y acumularía costo sin la aplicación.
- [ ] Mantener pendiente la transferencia de datos reales: la última consulta de solo lectura detectó una ventana activa y un intento abierto en `SIMULACRO - 1`. El sistema local sigue siendo el original.

### Despliegue autorizado aislado · 2026-12-15
- [x] Confirmar identidad no-root, verificar VersionId/SHA-256 remoto y validar la plantilla desde su URL S3 exacta.
- [x] Eliminar únicamente la pila fallida con sus recursos ya borrados; conservar/reutilizar el bucket retenido.
- [x] Crear la pila `evalua-net-prod` con `t3.small`, gp3 cifrado de 30 GiB; confirmar `CREATE_COMPLETE`, EC2 `running/ok/ok`, SSM `Online` y sin recursos duplicados.
- [x] Diagnosticar y recuperar bootstrap de la EC2: `awscli` sin candidato APT; después la extracción Python no preservaba ejecutabilidad del AWS CLI. Bootstrap recuperado con CLI v2 oficial y permisos de archivo corregidos.
- [x] Validar Nginx y certificado Let's Encrypt IP; TLS verificado. La ruta pública aún devuelve 502 porque la aplicación no está iniciada.
- [x] Preparar/subir/descargar y verificar por hash el artefacto selectivo del commit `58c56c1`; código preparado en EBS, no ejecutado.
- [ ] Corregir la reproducibilidad del bootstrap en una versión de plantilla posterior: quitar el paquete APT `awscli` y chmod del binario tras extracción; no actualizar la plantilla desplegada sin autorización de esa versión nueva.
- [ ] No iniciar aplicación/restauración de datos mientras haya una ventana de rendición local activa. Al 2026-12-15 hay 0 intentos abiertos y colas/envíos sin pendientes, pero 1 ventana sigue hasta 2026-12-16 13:30 America/Lima.
- [ ] Después del cierre, confirmar inactividad, tomar respaldo coherente PostgreSQL + `almacen_data` en mantenimiento breve reversible, verificar SHA/restauración aislada y cargar a S3 privado.
- [ ] Restaurar antes de iniciar migrador/backend; verificar ledger, servicios, HTTP health, Swagger, HTTPS y módulos usando datos reales.
- [ ] No declarar despliegue terminado ni entregar enlace operativo mientras HTTPS devuelve 502. No comprometer ni hacer push.

### Restauración y corte · 2026-12-15
- [x] Comprobar inactividad de intentos, Redis, RabbitMQ y outbox; respaldar con pausa reversible y reanudar servicios locales.
- [x] Verificar respaldos, transferir cifrado, restaurar PostgreSQL y archivos en AWS; comparar 76 conteos y ejecutar migrador.
- [x] Verificar ocho servicios, TLS y respuestas HTTP desde EC2; comprobar rechazo sin token.
- [x] Mantener AWS en consulta con bloqueo de escrituras y trabajos programados deshabilitados.
- [x] Verificar acceso desde el navegador externo a la pantalla de inicio de sesión.
- [ ] Verificar sesiones autorizadas por rol.
- [ ] Coordinar corte y sincronización final antes de habilitar escrituras y trabajos AWS; mantener un solo entorno autoritativo.
- [ ] Incorporar al bootstrap versionado las correcciones de AWS CLI, empaquetado, LF y proxy observadas.

### Corte autorizado a AWS · 2026-12-15
- [x] Verificar inactividad y respaldar base y archivos con pausa local reversible.
- [x] Restaurar en destino separado, cotejar 76 conteos y 66 migraciones, habilitar escrituras y trabajos en AWS.
- [x] Mantener desarrollo local con trabajos deshabilitados por defecto y workers bajo perfil explícito.
- [x] Verificar ocho servicios, TLS, health, Swagger, rechazo sin token y autorizaciones HTTP con JWT en base temporal aislada.
- [x] Corregir el temporizador de renovación TLS y verificar ejecución exitosa del servicio.
- [ ] Incorporar las correcciones de bootstrap a una futura plantilla versionada y verificar su recreación.
- [ ] Verificar sesiones reales por rol desde el navegador con sus titulares y vigilar la próxima renovación efectiva del certificado.

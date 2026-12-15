# Tareas de preparación del despliegue AWS

- [x] Confirmar topología objetivo de ocho servicios de ejecución y tarea de migraciones, sin recursos externos.
- [x] Medir una muestra de RSS local y documentar que no equivale a carga pico; priorizar `t3.small` con criterio de escalamiento a 4 GiB.
- [x] Preparar Compose de producción con secretos obligatorios, puertos internos cerrados, persistencia, flags seguros y rotación de logs.
- [x] Preparar CloudFormation para EC2, red mínima, SSM, EBS gp3 30 GiB, S3 privado para respaldos/releases y alertas de presupuesto.
- [x] Preparar scripts de HTTPS por IPv4 dinámica, backup/verificación, preflight de apagado y control Start/Stop.
- [x] Preparar workflow manual GitHub OIDC, acotado a `main` y environment `production`; sin claves largas.
- [x] Agregar exclusiones del contexto Docker para fixtures y documentos privados.
- [x] Instalar AWS CLI 2.44.0 sin configurar credenciales.
- [ ] Autenticar mediante IAM Identity Center/STS temporal y verificar cuenta, región, elegibilidad Free Tier/credits y límites de servicio.
- [ ] Validar CloudFormation con AWS (`validate-template`/lint) y auditar estimación de precio vigente, sin crear stack.
- [ ] Esperar ventana de corte: PostgreSQL informó 1 ventana programada activa y 1 intento abierto; no tomar una copia de migración/cutover hasta que ambos sean cero.
- [ ] Crear SecureString del entorno después de aprobación, enmascarando secretos y revisando flags de producción.
- [ ] Obtener autorización final para crear recursos con costo; solo después desplegar CloudFormation.
- [ ] Validar SSM, backup/restauración, TLS IP/renovación, Compose, migraciones en entorno nuevo, health y módulos funcionales.
- [ ] Autorizar por separado cualquier migración de datos locales; no interrumpir intentos activos.
- [ ] Evaluar uso de S3 como `AlmacenArchivos` duradero antes de escalar o declarar producción.

No marcar como desplegado ni cerrar las tareas pendientes de validación AWS hasta obtener evidencia en cuenta real.

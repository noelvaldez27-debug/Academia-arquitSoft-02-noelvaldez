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

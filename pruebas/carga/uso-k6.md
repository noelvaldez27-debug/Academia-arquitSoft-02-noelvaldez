# Ejecución individual k6

Ejecutar desde la raíz del repositorio en PowerShell. El proyecto requerido es
`evalua-campana-k6-demo`, con red interna y sin puertos publicados. El lanzador
comprueba dos API `api-perf`, dos workers de resultados, pools API/worker de 4,
hilos de 4, IA simulada y administrador general sintético. El backend adicional
es el planificador único. Se utiliza la imagen local `grafana/k6:1.0.0`.

El proyecto aislado debe estar iniciado con
`docker-compose.yml` + `pruebas/carga/compose.aislado.yml` +
`pruebas/carga/compose.escalable.yml` y dos réplicas de `api-perf`.
No iniciar el Compose habitual ni publicar puertos para esta campaña.
El lanzador se detiene si la topología no coincide. Para comprobar el estado

~~~powershell
docker ps --filter "label=com.docker.compose.project=evalua-campana-k6-demo" --format "{{.Names}} | {{.Status}}"
docker network inspect evalua-campana-k6-demo_default --format '{{.Internal}}'
~~~

Cada orden ejecuta solo un escalón. Elegir uno y esperar su resultado

~~~powershell
.\pruebas\carga\ejecutar-campana.ps1 -Usuarios 400 -Autorizado
.\pruebas\carga\ejecutar-campana.ps1 -Usuarios 500 -Autorizado
.\pruebas\carga\ejecutar-campana.ps1 -Usuarios 600 -Autorizado
~~~

También se admite el acceso directo equivalente con `ejecutar-escalon.ps1`.
Para comprobar el recorrido sin carga masiva

~~~powershell
.\pruebas\carga\ejecutar-escalon.ps1 -Usuarios 3 -Autorizado
~~~

La preparación crea una sede, ciclo, AS, temas, simulacro y postulantes sintéticos
nuevos dentro del proyecto aislado. El AG crea catálogo y usuarios de alcance
global. El AS crea, configura, programa y publica. La publicación consolida el
padrón activo. El AG solicita el cierre global al terminar la ventana.
No reutilizar datos de producción. La preparación no elimina registros de campañas
anteriores. Requiere espacio suficiente en PostgreSQL y memoria para k6.

Cada usuario registra una respuesta correcta y finaliza. La conciliación espera
10 puntos y 99 omisiones por intento. Los umbrales se leen sin cambios desde
`criterios-rendimiento.json`. Los resultados se guardan en
`pruebas/carga/evidencias/` y las credenciales sintéticas temporales en
`.runtime/` se retiran al salir. Ambos directorios están ignorados por Git.
Un código distinto de cero indica fallo de k6, de conciliación o de evidencias.
El cierre global espera el fin de la ventana programada, hasta 13 minutos desde
el inicio. No interrumpir el proceso durante esa espera.

## Evidencia de esta corrección

Pruebas de utilidades Node y análisis sintáctico PowerShell aprobados.
Se ejecutó un recorrido real de humo con 3 VU en el proyecto aislado.
k6 terminó con código 0 y el lanzador finalizó con código 0 tras verificar
el cierre y los resultados. No se ejecutaron 400, 500 ni 600 VU.

## Diagnóstico instrumentado de inicio

La instrumentación es optativa y exclusiva del Compose aislado. Para una
futura ejecución autorizada, configurar `EVALUA_PERF_INSTRUMENTACION=1` tanto
al iniciar las API de campaña con `compose.escalable.yml` como al ejecutar
el lanzador. No cambia los pools ni los bloqueos. El lanzador guarda
`perfil-api-*.ndjson`, `bloqueos-postgres.txt` y los recursos junto a la
conciliación. Sin la variable, no recoge estos archivos. No habilitarla en
producción.

Los nombres `inicio_*` corresponden a la petición POST de inicio, incluida
la respuesta del controlador. `pg_pool_en_cola` mide adquisiciones que
encontraron el pool saturado; incluye entrega y planificación del cliente.
`pg_transaccion` mide desde BEGIN hasta COMMIT/ROLLBACK. Las métricas de
bloqueo miden la duración de la consulta completa. El muestreo SQL registra,
en orden, hora UTC, sesiones activas, esperas Lock, esperas con bloqueadores
y esperas advisory. Las muestras son instantáneas, no tiempos acumulados de
espera. Cada p95 de perfil corresponde a una ventana de aproximadamente un
segundo; no se deben promediar esos percentiles para obtener el global.

El código 99 de k6 indica umbrales incumplidos. El lanzador intenta conciliar
también en ese caso, conserva `salida.txt`, `conciliacion.json` y el conteo
PostgreSQL, y termina con error aun si la conciliación es correcta. Una
conciliación incompleta queda marcada como tal.

La reutilización futura de la proyección del inicio coincide con la consulta
posterior en estado estable, como comprueba la prueba de integración. El
controlador actual vuelve a consultar propietario, estado, respuestas y tiempo
tras confirmar la transacción. Una respuesta o cierre concurrente puede
cambiar esos datos; el objeto inicial por sí solo no garantiza equivalencia.
No se cambió el contrato ni el flujo de producción.

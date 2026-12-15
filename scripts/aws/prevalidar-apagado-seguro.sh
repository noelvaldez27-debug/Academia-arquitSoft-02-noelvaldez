#!/usr/bin/env bash
set -Eeuo pipefail

ROOT=/opt/evalua-net/current
ENV_FILE=/etc/evalua-net/.env
cd "$ROOT"
[ -r "$ENV_FILE" ] || { echo 'Falta /etc/evalua-net/.env; no se autoriza apagar.' >&2; exit 1; }
compose() { docker compose --env-file "$ENV_FILE" -f docker-compose.aws.yml "$@"; }

SERVICIOS=$(compose ps --services --filter status=running | sort)
ESPERADOS=$(printf '%s\n' backend frontend postgres rabbitmq redis redis-cache worker-resultados worker-separatas | sort)
if [ "$SERVICIOS" != "$ESPERADOS" ]; then
  echo 'No todos los servicios requeridos están activos; se cancela el apagado.' >&2
  exit 1
fi

SQL=$(cat <<'SQL'
SELECT
 (SELECT count(*) FROM configuraciones_simulacro c JOIN versiones_simulacro v USING(id)
   WHERE c.inicio_programado IS NOT NULL AND c.fin_programado IS NOT NULL
     AND now() >= c.inicio_programado AND now() < c.fin_programado),
 (SELECT count(*) FROM examenes_rendicion WHERE cierre IS NULL),
 (SELECT count(*) FROM envios_examen_finalizado WHERE NOT publicado),
 (SELECT count(*) FROM envios_seleccion_simulacro WHERE NOT publicado),
 (SELECT count(*) FROM envios_entregas_preguntas WHERE NOT publicado),
 (SELECT count(*) FROM envios_cargas_docentes_excel WHERE NOT publicado),
 (SELECT count(*) FROM envios_entregas_administrativas_pdf WHERE NOT publicado),
 (SELECT count(*) FROM solicitudes_seleccion_simulacro WHERE estado IN ('PENDIENTE','PROCESANDO')),
 (SELECT count(*) FROM importaciones_examen_integral_pdf WHERE estado IN ('RECIBIDA','EN_PROCESO'));
SQL
)
COUNTS=$(compose exec -T postgres sh -ec 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F " " -c "$1"' sh "$SQL" | tr -d '\r')
read -r VENTANAS INTENTOS RESULTADOS SELECCIONES COLAS_DB DOCENTES ENTREGAS ADMIN_PDF IMPORTACIONES <<<"$COUNTS"

if [ "$VENTANAS $INTENTOS $RESULTADOS $SELECCIONES $COLAS_DB $DOCENTES $ENTREGAS $ADMIN_PDF $IMPORTACIONES" != '0 0 0 0 0 0 0 0 0' ]; then
  echo "Apagado bloqueado: ventanas activas=$VENTANAS, intentos abiertos=$INTENTOS, resultados pendientes=$RESULTADOS, selección outbox=$SELECCIONES, entregas/outbox=$COLAS_DB, cargas docentes=$DOCENTES, entregas administrativas=$ENTREGAS, selección activa=$ADMIN_PDF, importación PDF activa=$IMPORTACIONES." >&2
  exit 2
fi

QUEUE_STATE=$(compose exec -T rabbitmq rabbitmqctl list_queues -q name messages_ready messages_unacknowledged)
if printf '%s\n' "$QUEUE_STATE" | awk '$2 ~ /^[0-9]+$/ && $3 ~ /^[0-9]+$/ && ($2 + $3) > 0 { found=1 } END { exit !found }'; then
  echo 'Apagado bloqueado: RabbitMQ contiene mensajes listos o no confirmados.' >&2
  exit 2
fi

echo 'SAFE_TO_STOP: no hay ventanas activas, intentos, outbox, trabajos ni mensajes pendientes.'

#!/usr/bin/env bash
set -Eeuo pipefail

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  echo "Uso: sudo $0 <correo-ACME> [--staging]" >&2
  exit 64
fi
EMAIL="$1"
MODO="${2:-}"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/../.." && pwd)"
if [ "$MODO" != "" ] && [ "$MODO" != "--staging" ]; then
  echo "El segundo argumento admitido es --staging." >&2
  exit 64
fi

TOKEN=$(curl --fail --silent --show-error --request PUT \
  --header 'X-aws-ec2-metadata-token-ttl-seconds: 60' \
  http://169.254.169.254/latest/api/token)
IP=$(curl --fail --silent --show-error \
  --header "X-aws-ec2-metadata-token: $TOKEN" \
  http://169.254.169.254/latest/meta-data/public-ipv4)
[[ "$IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo 'No se obtuvo IPv4 dinámica válida.' >&2; exit 1; }

CERT_NAME=evalua-net-ip
if [ "$MODO" = "--staging" ]; then CERT_NAME=evalua-net-ip-staging; fi

ARGS=(certonly --non-interactive --agree-tos --email "$EMAIL" \
  --preferred-profile shortlived --webroot --webroot-path /var/www/certbot \
  --ip-address "$IP" --cert-name "$CERT_NAME")
if [ "$MODO" = "--staging" ]; then ARGS+=(--staging); fi
certbot "${ARGS[@]}"

if [ "$MODO" = "--staging" ]; then
  echo "Certificado de pruebas emitido para $IP. No es confiable para navegadores; verifica ACME antes de la emisión real."
  exit 0
fi

install -m 0644 "$REPO_ROOT/infra/aws/nginx-https-ip.conf" /etc/nginx/sites-available/evalua-net
ln -sfn /etc/nginx/sites-available/evalua-net /etc/nginx/sites-enabled/evalua-net
nginx -t
systemctl reload nginx

cat >/etc/systemd/system/evalua-net-certbot-renew.service <<'UNIT'
[Unit]
Description=Renovar el certificado IP corto de EVALUA-NET
After=network-online.target nginx.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/certbot renew --quiet --deploy-hook /bin/systemctl\ reload\ nginx
UNIT
cat >/etc/systemd/system/evalua-net-certbot-renew.timer <<'UNIT'
[Unit]
Description=Comprobar renovación de certificado IP dos veces al día

[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=1800
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now evalua-net-certbot-renew.timer
echo "HTTPS configurado para https://$IP. El certificado dura ~160 horas; comprueba el timer y el SAN después de cada reinicio con cambio de IPv4."

#!/usr/bin/env bash
# Despliega Agopify en un VPS (stack Docker Compose de producción), patrón gohabix.
#
# Uso en /opt/agopify:
#   bash scripts/deploy.sh check|first|update|status|logs
# Compatibilidad temporal con operadores existentes:
#   bash scripts/deploy.sh update          # actualización de un despliegue existente
#   bash scripts/deploy.sh --pull          # compatibilidad histórica
#   bash scripts/deploy.sh --skip-nginx    # solo Docker (no toca nginx / firewall / certbot del host)
#   bash scripts/deploy.sh --skip-tls      # nginx del host + firewall, sin Let's Encrypt
#   bash scripts/deploy.sh --skip-backup   # sin backup de la base y .env antes de recrear
#
# Primer despliegue: genera POSTGRES_PASSWORD, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET y
# PAYMENT_CREDENTIALS_KEY y CHANNEL_CREDENTIALS_KEY si están vacíos (quedan en .env; inclúyelo en tus backups).
# Requiere Docker 24+ con Compose v2 y un .env copiado de .env.production.example.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

COMPOSE=(docker compose)
SKIP_NGINX=false
SKIP_TLS=false
SKIP_BACKUP=false
DO_PULL=false
ACTION=legacy

log() { printf '\033[1;34m[deploy]\033[0m %s\n' "$*"; }
err() { printf '\033[1;31m[deploy]\033[0m %s\n' "$*" >&2; }
warn() { printf '\033[1;33m[deploy]\033[0m %s\n' "$*"; }

if [[ $# -gt 0 ]]; then
  case "$1" in
    check|first|update|status|logs) ACTION="$1"; shift ;;
  esac
fi

for arg in "$@"; do
  case "$arg" in
    --pull) DO_PULL=true ;;
    --skip-nginx) SKIP_NGINX=true ;;
    --skip-tls) SKIP_TLS=true ;;
    --skip-backup) SKIP_BACKUP=true ;;
    -h|--help)
      echo "Usage: bash scripts/deploy.sh <check|first|update|status|logs>"
      echo "Legacy: bash scripts/deploy.sh [--pull] [--skip-nginx] [--skip-tls] [--skip-backup]"
      exit 0
      ;;
    *)
      err "Unknown option: ${arg}"
      exit 1
      ;;
  esac
done

if [[ "$ACTION" != legacy && $# -gt 0 ]]; then
  err "Options are only supported by the legacy deploy command."
  exit 2
fi

[[ "$(uname -s)" == Linux && "$ROOT" == /opt/agopify ]] || {
  err "Production actions require /opt/agopify on the Linux deployment host."
  exit 2
}

command -v docker >/dev/null 2>&1 || { err "Docker not found. See docs/OPERATIONS.md."; exit 1; }
docker compose version >/dev/null 2>&1 || { err "Docker Compose v2 plugin not found."; exit 1; }
command -v curl >/dev/null 2>&1 || { err "curl not found (sudo apt-get install -y curl)."; exit 1; }
[[ -f .env ]] || { err "Missing .env — cp .env.production.example .env and fill it in."; exit 1; }

if [[ "$ACTION" == status ]]; then
  "${COMPOSE[@]}" ps
  exit 0
fi
if [[ "$ACTION" == logs ]]; then
  exec docker compose logs -f --tail 200
fi

read_env() {
  grep -m1 "^$1=" .env 2>/dev/null | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true
}

preflight() {
  bash -n scripts/deploy.sh scripts/backup.sh scripts/restore-backup.sh scripts/bootstrap-host.sh
  local name value duplicates
  duplicates="$(sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p' .env | sort | uniq -d)"
  [[ -z "$duplicates" ]] || { err "Duplicate .env variable names: $duplicates"; return 1; }
  local retired
  retired="$(sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p' .env | grep -E '^(CORS_ORIGIN|MARKETING_GA4_ID|MARKETING_META_PIXEL_ID|MARKETING_META_CAPI_ACCESS_TOKEN|MARKETING_META_APP_SECRET|MARKETING_META_GRAPH_VERSION|MARKETING_META_CAPI_TEST_EVENT_CODE|MARKETING_TIKTOK_PIXEL_ID)$' || true)"
  [[ -z "$retired" ]] || { err "Retired .env variable names: $retired"; return 1; }
  for name in APP_ENV NODE_ENV; do
    value="$(read_env "$name")"
    [[ -z "$value" || "$value" == production ]] || { err "${name} conflicts with the production runner."; return 1; }
  done
  local domain_re='^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'
  for name in STORE_BASE_DOMAIN CONSOLE_HOST; do
    value="$(read_env "$name")"
    [[ "$value" =~ $domain_re ]] || { err "${name} must be a valid public domain in .env."; return 1; }
  done
  value="$(read_env WEB_PORT)"
  [[ -z "$value" || "$value" =~ ^[0-9]+$ ]] || { err "WEB_PORT must be numeric."; return 1; }
  local db_password payment_key
  db_password="$(read_env POSTGRES_PASSWORD)"
  payment_key="$(read_env PAYMENT_CREDENTIALS_KEY)"
  # First boot generates these two values; check Compose with synthetic values only.
  POSTGRES_PASSWORD="${db_password:-synthetic-preflight-password}" \
    PAYMENT_CREDENTIALS_KEY="${payment_key:-$(printf 'a%.0s' {1..64})}" \
    "${COMPOSE[@]}" config --quiet
}

if [[ "$ACTION" == check ]]; then
  preflight
  log "Preflight passed; no services or private files were changed."
  exit 0
fi

if [[ "$ACTION" == first || "$ACTION" == update || "$ACTION" == legacy ]]; then
  preflight
  command -v flock >/dev/null 2>&1 || { err "flock is required for production deployment."; exit 2; }
  mkdir -p backups
  exec 9>"$ROOT/backups/.deploy.lock"
  flock -n 9 || { err "Another deployment is already running."; exit 2; }
  trap 'flock -u 9' EXIT
  if [[ "$ACTION" == first ]]; then
    docker volume inspect agopify_pgdata >/dev/null 2>&1 && { err "Database volume exists; use update."; exit 2; }
  elif [[ "$ACTION" == update ]]; then
    docker volume inspect agopify_pgdata >/dev/null 2>&1 || { err "Database volume is missing; use first."; exit 2; }
    DO_PULL=true
  fi
fi

if [[ "$DO_PULL" == true ]]; then
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || { err "Tracked checkout has local changes; refusing git pull."; exit 2; }
fi

if [[ "$DO_PULL" == true ]]; then
  [[ -d .git ]] || { err "Not a git repository — cannot --pull."; exit 1; }
  log "Pulling latest from origin..."
  git pull --ff-only
fi

# .env edited on Windows: CRLF would end up inside the container values.
sed -i 's/\r$//' .env
chmod 600 .env

set_env() {
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '\n%s=%s\n' "$1" "$2" >>.env
  fi
}

random_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$1"
  else
    head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

# ---- First-boot secrets -----------------------------------------------------
DATA_EXISTS=false
if docker volume inspect agopify_pgdata >/dev/null 2>&1; then DATA_EXISTS=true; fi

if [[ -z "$(read_env POSTGRES_PASSWORD)" ]]; then
  if [[ "$DATA_EXISTS" == true ]]; then
    err "POSTGRES_PASSWORD is empty but the volume agopify_pgdata already exists."
    err "Restore the original password in .env (a new one would not open the existing database)."
    exit 1
  fi
  set_env POSTGRES_PASSWORD "$(random_hex 24)"
  log "Generated POSTGRES_PASSWORD."
fi

if [[ -z "$(read_env PAYMENT_CREDENTIALS_KEY)" ]]; then
  if [[ "$DATA_EXISTS" == true ]]; then
    err "PAYMENT_CREDENTIALS_KEY is empty but the database already exists."
    err "Restore the original key: a new one cannot decrypt the connected Mercado Pago accounts."
    exit 1
  fi
  set_env PAYMENT_CREDENTIALS_KEY "$(random_hex 32)"
  log "Generated PAYMENT_CREDENTIALS_KEY (never change it once stores connect Mercado Pago)."
fi

if [[ -z "$(read_env TIKTOK_CREDENTIALS_KEY)" ]]; then
  set_env TIKTOK_CREDENTIALS_KEY "$(random_hex 32)"
  log "Generated TIKTOK_CREDENTIALS_KEY (never change it once TikTok accounts are connected)."
fi
[[ "$(read_env TIKTOK_CREDENTIALS_KEY)" != "$(read_env PAYMENT_CREDENTIALS_KEY)" ]] || {
  err "TIKTOK_CREDENTIALS_KEY must differ from PAYMENT_CREDENTIALS_KEY."
  exit 1
}

# Encrypts WhatsApp tokens for Embedded Signup and customer-owned Cloud API credentials.
# Safe to generate on an existing install when empty: nothing was sealed without this key.
if [[ -z "$(read_env CHANNEL_CREDENTIALS_KEY)" ]]; then
  set_env CHANNEL_CREDENTIALS_KEY "$(random_hex 32)"
  log "Generated CHANNEL_CREDENTIALS_KEY (never change it once WhatsApp channels are connected)."
fi

# Encrypts external commerce connector credentials (Magento, WooCommerce, …).
if [[ -z "$(read_env INTEGRATION_CREDENTIALS_KEY)" ]]; then
  set_env INTEGRATION_CREDENTIALS_KEY "$(random_hex 32)"
  log "Generated INTEGRATION_CREDENTIALS_KEY (never change it once commerce integrations are connected)."
fi

for key in JWT_ACCESS_SECRET JWT_REFRESH_SECRET; do
  if [[ -z "$(read_env "$key")" ]]; then
    set_env "$key" "$(random_hex 48)"
    log "Generated ${key}."
  fi
done

# ---- Validation ---------------------------------------------------------------
FAILED=false
fail() { err "$*"; FAILED=true; }

DOMAIN_RE='^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'
CONSOLE_HOST="$(read_env CONSOLE_HOST)"
STORE_BASE_DOMAIN="$(read_env STORE_BASE_DOMAIN)"
WEB_PORT="$(read_env WEB_PORT)"
WEB_PORT="${WEB_PORT:-8082}"

[[ "$CONSOLE_HOST" =~ $DOMAIN_RE ]] || fail "CONSOLE_HOST must be a public domain without https:// (e.g. app.agopify.com)"
[[ "$STORE_BASE_DOMAIN" =~ $DOMAIN_RE ]] || fail "STORE_BASE_DOMAIN must be a public domain without https:// (e.g. agopify.com)"
[[ "$CONSOLE_HOST" != "$STORE_BASE_DOMAIN" ]] || fail "CONSOLE_HOST must be a subdomain such as app.${STORE_BASE_DOMAIN}"
if [[ "$CONSOLE_HOST" == *".${STORE_BASE_DOMAIN}" ]]; then
  # A store with that slug would be shadowed by the console; these labels are reserved slugs.
  case "${CONSOLE_HOST%".${STORE_BASE_DOMAIN}"}" in
    app|admin|consola|console|dashboard|panel) ;;
    *) fail "CONSOLE_HOST under ${STORE_BASE_DOMAIN} must be app, admin, consola, console, dashboard or panel" ;;
  esac
fi
[[ "$CONSOLE_HOST$STORE_BASE_DOMAIN" != *example* ]] || fail "CONSOLE_HOST / STORE_BASE_DOMAIN still use the example domain"
[[ "$WEB_PORT" =~ ^[0-9]+$ ]] || fail "WEB_PORT must be a number (unique per app on this VPS)"
length_of() { read_env "$1" | tr -d '\n' | wc -c; }
(( $(length_of POSTGRES_PASSWORD) >= 16 )) || fail "POSTGRES_PASSWORD must have at least 16 characters"
# docker-compose.yml puts it inside DATABASE_URL unescaped.
[[ "$(read_env POSTGRES_PASSWORD)" =~ ^[A-Za-z0-9._~-]+$ ]] || fail "POSTGRES_PASSWORD may only use letters, digits and . _ ~ -"
for key in JWT_ACCESS_SECRET JWT_REFRESH_SECRET; do
  (( $(length_of "$key") >= 32 )) || fail "${key} must have at least 32 characters"
done

pair() {
  local a b
  a="$(read_env "$1")"
  b="$(read_env "$2")"
  if [[ -n "$a" && -z "$b" || -z "$a" && -n "$b" ]]; then fail "Set both $1 and $2, or neither"; fi
  [[ -n "$a" ]]
}
pair TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY || warn "Turnstile not configured: login, sign-up and checkout rely on IP rate limits only."
if pair PLATFORM_MERCADOPAGO_ACCESS_TOKEN PLATFORM_MERCADOPAGO_WEBHOOK_SECRET; then
  [[ -n "$(read_env PLATFORM_MERCADOPAGO_PUBLIC_KEY)" ]] || fail "PLATFORM_MERCADOPAGO_PUBLIC_KEY is required to pay plans in the console"
else
  warn "Plan checkout disabled (no PLATFORM_MERCADOPAGO_*)."
fi

if [[ "$(read_env EMAIL_MODE)" == "live" ]]; then
  [[ -n "$(read_env EMAIL_FROM)" ]] || fail "EMAIL_MODE=live requires EMAIL_FROM"
  if [[ "$(read_env EMAIL_PROVIDER)" == "resend" ]]; then
    [[ -n "$(read_env RESEND_API_KEY)" ]] || fail "EMAIL_PROVIDER=resend requires RESEND_API_KEY"
  fi
else
  warn "EMAIL_MODE is not live: order emails are not sent."
fi

if [[ "$(read_env MEDIA_STORAGE)" == "s3" ]]; then
  [[ -n "$(read_env MEDIA_S3_BUCKET)" ]] || fail "MEDIA_STORAGE=s3 requires MEDIA_S3_BUCKET"
  [[ -n "$(read_env MEDIA_CDN_URL)" ]] || fail "MEDIA_STORAGE=s3 requires MEDIA_CDN_URL (CloudFront)"
fi

[[ -n "$(read_env META_APP_SECRET)" ]] || warn "META_APP_SECRET empty: the WhatsApp webhook rejects every incoming message."

# Stores need the wildcard certificate, issued by DNS-01 through Cloudflare.
if [[ "$SKIP_NGINX" == false && "$SKIP_TLS" == false ]]; then
  CF_TOKEN="$(read_env CLOUDFLARE_API_TOKEN)"
  if [[ -z "$CF_TOKEN" ]]; then
    fail "CLOUDFLARE_API_TOKEN is required: Cloudflare → My Profile → API Tokens → 'Edit zone DNS' on ${STORE_BASE_DOMAIN}"
  elif ! curl -fsS -m 15 -H "Authorization: Bearer ${CF_TOKEN}" \
      "https://api.cloudflare.com/client/v4/zones?name=${STORE_BASE_DOMAIN}" 2>/dev/null \
      | grep -q "\"name\":\"${STORE_BASE_DOMAIN}\""; then
    fail "CLOUDFLARE_API_TOKEN cannot access the ${STORE_BASE_DOMAIN} zone (needs Zone · DNS · Edit on it)"
  fi
  unset CF_TOKEN
fi
[[ -n "$(read_env CERTBOT_EMAIL)$(read_env EMAIL_FROM)" ]] || warn "CERTBOT_EMAIL empty: HTTPS certificates will not be requested."
[[ "$FAILED" == false ]] || { err "Fix .env and run the deploy again."; exit 1; }

"${COMPOSE[@]}" config --quiet

# ---- Backup -----------------------------------------------------------------
if [[ "$SKIP_BACKUP" == true ]]; then
  log "Skipped pre-deploy backup (--skip-backup)."
elif "${COMPOSE[@]}" ps --status running --services 2>/dev/null | grep -qx postgres; then
  log "Creating pre-deploy backup (database + .env)..."
  if ! bash "${ROOT}/scripts/backup.sh" --no-media; then
    err "Pre-deploy backup failed. Aborting. Re-run with --skip-backup only if intended."
    exit 1
  fi
else
  if [[ "$ACTION" == update ]]; then
    err "Postgres is not running; update requires a successful backup."
    exit 1
  fi
  warn "Postgres not running — skipping pre-deploy backup (first boot OK)."
fi

log "Generating host nginx config..."
bash "${ROOT}/scripts/bootstrap-host.sh" --generate-only

# ---- Build & start ------------------------------------------------------------
UPDATED_SERVICES=false
declare -a PREVIOUS_IMAGES=()
for service in migrate api web console store; do
  running_image="$(docker inspect --format '{{.Image}}' "agopify-${service}" 2>/dev/null || true)"
  if [[ -n "$running_image" ]] && docker image inspect "$running_image" >/dev/null 2>&1; then
    docker image tag "$running_image" "agopify-${service}:pre-deploy"
    PREVIOUS_IMAGES+=("$service")
  fi
done
# The first split can recover the previous combined frontend on the console host.
if [[ ! " ${PREVIOUS_IMAGES[*]} " == *" console "* ]] && docker image inspect agopify-web:pre-deploy >/dev/null 2>&1; then
  docker image tag agopify-web:pre-deploy agopify-console:pre-deploy
  PREVIOUS_IMAGES+=(console)
fi
if [[ "$ACTION" == update ]]; then
  for service in api web console store; do
    [[ " ${PREVIOUS_IMAGES[*]} " == *" $service "* ]] || {
      err "Previous ${service} image is unavailable; refusing update without a recovery image."
      exit 2
    }
  done
fi

recover_previous_images() {
  local status=$?
  trap - EXIT
  if (( status != 0 )) && [[ "$UPDATED_SERVICES" == true ]]; then
    if (( ${#PREVIOUS_IMAGES[@]} == 0 )); then
      err "No previous running images were found; inspect Compose before retrying."
      exit "$status"
    fi
    err "Deployment failed after service update. Attempting application image recovery."
    for service in "${PREVIOUS_IMAGES[@]}"; do
      docker image tag "agopify-${service}:pre-deploy" "agopify-${service}:latest" || true
    done
    "${COMPOSE[@]}" up -d --no-build --wait api web console store nginx ||
      err "Automatic application recovery failed; inspect Compose and backups before retrying."
    err "Database migrations are not reversed by image recovery."
  fi
  exit "$status"
}
trap recover_previous_images EXIT

log "Building images one at a time (parallel Angular builds OOM on 2 GB VPS)..."
for service in migrate api web console store; do
  COMPOSE_PARALLEL_LIMIT=1 "${COMPOSE[@]}" build "$service"
done

if [[ "$ACTION" == update ]]; then
  "${COMPOSE[@]}" stop api || {
    "${COMPOSE[@]}" start api || true
    err "Could not stop the previous API safely."
    exit 1
  }
  "${COMPOSE[@]}" run --rm --no-deps api node dist/live/rotate-tiktok-key.cli.js --check || {
    "${COMPOSE[@]}" start api || err "Could not restart the previous API; inspect Compose."
    err "TikTok credentials still use the payment key or cannot be decrypted. Follow docs/operations/TIKTOK-LIVE.md before update."
    exit 1
  }
fi

log "Starting stack..."
UPDATED_SERVICES=true
"${COMPOSE[@]}" up -d --no-build --wait
# Regenerate the mounted routing template even when the nginx image is unchanged.
"${COMPOSE[@]}" up -d --no-build --no-deps --force-recreate --wait nginx

log "Waiting for health (http://127.0.0.1:${WEB_PORT}/api/v1/health)..."
HEALTH_OK=false
for _ in $(seq 1 120); do
  if curl -sf -H "Host: ${CONSOLE_HOST}" "http://127.0.0.1:${WEB_PORT}/api/v1/health" >/dev/null 2>&1; then
    HEALTH_OK=true
    break
  fi
  sleep 2
done

if [[ "$HEALTH_OK" != true ]]; then
  err "Health check timed out. Inspect: docker compose ps && docker compose logs --tail 100 migrate api store nginx"
  exit 1
fi
log "Health check OK."

STORE_STATUS="$(curl -s -o /dev/null -w '%{http_code}' -H "Host: deploy-check.${STORE_BASE_DOMAIN}" "http://127.0.0.1:${WEB_PORT}/" || true)"
if [[ "$STORE_STATUS" == "404" ]]; then
  log "Store server OK (unknown store answers 404)."
else
  err "Store server answered ${STORE_STATUS} for an unknown store (expected 404): docker compose logs store"
  exit 1
fi

SITE_STATUS="$(curl -s -o /dev/null -w '%{http_code}' -H "Host: ${STORE_BASE_DOMAIN}" "http://127.0.0.1:${WEB_PORT}/" || true)"
if [[ "$SITE_STATUS" == "200" ]]; then
  log "Marketing site OK (${STORE_BASE_DOMAIN})."
else
  err "Marketing site answered ${SITE_STATUS} for ${STORE_BASE_DOMAIN} (expected 200): docker compose logs web nginx"
  exit 1
fi

"${COMPOSE[@]}" ps
# Keep previous images for a deliberate application recovery.
UPDATED_SERVICES=false

if [[ "$SKIP_NGINX" == true ]]; then
  log "Skipped host bootstrap (--skip-nginx). Generated config: docker/nginx/generated/"
  exit 0
fi

BOOT_ARGS=()
[[ "$SKIP_TLS" == true ]] && BOOT_ARGS+=(--skip-tls)
log "Bootstrapping host (nginx, firewall 80/443, Let's Encrypt)..."
if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
  bash "${ROOT}/scripts/bootstrap-host.sh" "${BOOT_ARGS[@]}"
elif command -v sudo >/dev/null 2>&1 && sudo bash "${ROOT}/scripts/bootstrap-host.sh" "${BOOT_ARGS[@]}"; then
  :
else
  warn "Host bootstrap failed or sudo is unavailable: the public domains will not respond."
  warn "Fix with: sudo bash scripts/bootstrap-host.sh"
  exit 1
fi

#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

usage() {
  echo 'Usage: bash scripts/ops.sh <dev|prod> <setup|up|down|logs|check|first|update|status> [--help]' >&2
  exit 2
}

if [[ "${1:-}" == '--help' || "${1:-}" == '-h' ]]; then
  echo 'Development: setup, up, down, logs, check. Production (on /opt/agopify only): check, first, update, logs, status.'
  exit 0
fi
[[ $# -eq 2 ]] || usage
mode="$1"
action="$2"

prod_context() {
  [[ "$(uname -s)" == Linux && "$root" == /opt/agopify ]] || {
    echo 'Production actions run only from /opt/agopify on the Linux deployment host.' >&2
    exit 2
  }
  [[ -f .env ]] || { echo 'Missing private .env in /opt/agopify.' >&2; exit 2; }
  command -v docker >/dev/null || { echo 'Docker is required.' >&2; exit 2; }
  docker compose version >/dev/null
}

prod_check() {
  prod_context
  bash -n scripts/deploy.sh scripts/backup.sh scripts/restore-backup.sh scripts/bootstrap-host.sh
  for name in STORE_BASE_DOMAIN CONSOLE_HOST; do
    grep -q "^${name}=" .env || { echo "Missing ${name} in .env." >&2; exit 2; }
  done
  echo 'Host, Compose, shell syntax and required variable names passed preflight.'
}

prod_lock() {
  command -v flock >/dev/null || { echo 'flock is required for production changes.' >&2; exit 2; }
  mkdir -p "$root/backups"
  exec 9>"$root/backups/.ops.lock"
  flock -n 9 || { echo 'Another Agopify production operation is running.' >&2; exit 2; }
  trap 'flock -u 9' EXIT
}

case "$mode:$action" in
  dev:setup) node scripts/setup-local.mjs ;;
  dev:up) node scripts/docker.mjs dev ;;
  dev:down) node scripts/docker.mjs down ;;
  dev:logs) node scripts/docker.mjs logs ;;
  dev:check) npm run env:check -w @agopify/api && npm run test -w @agopify/api -- --runInBand env.validation.spec.ts ;;
  prod:check) prod_check ;;
  prod:first)
    prod_check
    prod_lock
    if docker volume inspect agopify_pgdata >/dev/null 2>&1; then
      echo 'Persistent production database already exists; first deployment refused.' >&2
      exit 2
    fi
    bash scripts/deploy.sh
    docker compose ps
    ;;
  prod:update)
    prod_check
    prod_lock
    docker volume inspect agopify_pgdata >/dev/null 2>&1 || {
      echo 'No production database volume; use prod first on a new installation.' >&2
      exit 2
    }
    bash scripts/deploy.sh --pull
    docker compose ps
    ;;
  prod:logs) prod_context; docker compose logs -f --tail 200 ;;
  prod:status) prod_context; docker compose ps ;;
  *) usage ;;
esac

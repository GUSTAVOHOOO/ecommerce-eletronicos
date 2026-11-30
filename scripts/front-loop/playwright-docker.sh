#!/usr/bin/env bash
set -euo pipefail

# Executa a suíte Playwright de apps/web em container Docker Linux canônico,
# desacoplado do sandbox bubblewrap (user namespaces) e de caminhos Windows.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ_REPO="$(cd "${SCRIPT_DIR}/../.." && pwd)"

if ! command -v docker >/dev/null 2>&1; then
  echo "Erro: 'docker' não encontrado no PATH. Instale ou habilite o Docker no WSL2/Linux." >&2
  exit 1
fi

case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    export MSYS_NO_PATHCONV=1
    if command -v cygpath >/dev/null 2>&1; then
      RAIZ_HOST="$(cygpath -w "${RAIZ_REPO}")"
    else
      RAIZ_HOST="${RAIZ_REPO}"
    fi
    ;;
  *)
    RAIZ_HOST="${RAIZ_REPO}"
    ;;
esac

VERSAO_PLAYWRIGHT="1.65.1"
if command -v node >/dev/null 2>&1 && [ -f "${RAIZ_REPO}/apps/web/node_modules/@playwright/test/package.json" ]; then
  VERSAO_DETECTADA="$(cd "${RAIZ_REPO}" && node -p "require('./apps/web/node_modules/@playwright/test/package.json').version" 2>/dev/null || true)"
  if [ -n "${VERSAO_DETECTADA}" ]; then
    VERSAO_PLAYWRIGHT="${VERSAO_DETECTADA}"
  fi
fi

IMAGEM_DOCKER="${PLAYWRIGHT_DOCKER_IMAGE:-mcr.microsoft.com/playwright:v${VERSAO_PLAYWRIGHT}-noble}"

DOCKER_ARGS=(
  --rm
  --init
  --ipc=host
  --add-host=host.docker.internal:host-gateway
  -v "${RAIZ_HOST}:/work"
  -w /work
  -e HOME=/tmp/playwright-home
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0
)

if [ -n "${PLAYWRIGHT_DOCKER_NETWORK:-}" ]; then
  DOCKER_ARGS+=(--network "${PLAYWRIGHT_DOCKER_NETWORK}")
fi

case "$(uname -s)" in
  Linux|Darwin)
    DOCKER_ARGS+=(-u "$(id -u):$(id -g)")
    ;;
esac

for VAR_ENV in \
  CI \
  PLAYWRIGHT_PORT \
  PLAYWRIGHT_BASE_URL \
  API_BASE_URL \
  APP_BASE_URL \
  COOKIE_SECRET \
  BFF_PROXY_SHARED_SECRET \
  NEXT_PUBLIC_APP_NAME \
  NEXT_TEST_PROXY \
  PLAYWRIGHT_DOCKER_BUILD
do
  if [ -n "${!VAR_ENV:-}" ]; then
    DOCKER_ARGS+=(-e "${VAR_ENV}=${!VAR_ENV}")
  fi
done

ARGS_PLAYWRIGHT=("$@")

exec docker run "${DOCKER_ARGS[@]}" "${IMAGEM_DOCKER}" bash -lc '
  set -euo pipefail
  mkdir -p "$HOME/.local/bin"
  export PATH="$HOME/.local/bin:$PATH"
  if ! command -v pnpm >/dev/null 2>&1; then
    if command -v corepack >/dev/null 2>&1; then
      corepack enable pnpm --install-directory="$HOME/.local/bin" >/dev/null 2>&1 || true
    fi
  fi
  if ! command -v pnpm >/dev/null 2>&1; then
    echo "Erro: pnpm não disponível no container Docker Playwright." >&2
    exit 1
  fi
  if [ "${PLAYWRIGHT_DOCKER_BUILD:-0}" = "1" ] || [ ! -d apps/web/.next ]; then
    pnpm --filter web build
  fi
  exec pnpm --filter web test:e2e "$@"
' -- ${ARGS_PLAYWRIGHT[@]+"${ARGS_PLAYWRIGHT[@]}"}

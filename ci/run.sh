#!/usr/bin/env bash
# Local CI for mockpos. The pre-push gate, the Mac runner and the public
# copy's ci.yml all run this script.
#   bash ci/run.sh --fast   install, typecheck, lint, format, unit, build
#   bash ci/run.sh          adds e2e (local dev servers, no Docker) and the
#                           Docker image build (skipped when Docker is down)
# STAGES=a,b limits the run to those stages.
set -euo pipefail
# shellcheck source=/dev/null
. "$(dirname "$0")/lib.sh"
ci_init "$@"

build() {
  CI=1 EXPO_NO_TELEMETRY=1 npm run build
}

e2e() {
  npx playwright install chromium
  npm run test:e2e
}

image() {
  trap 'docker rmi mockpos-ci >/dev/null 2>&1 || true' EXIT
  docker build --build-arg APP_ENV=preview -t mockpos-ci .
}

ci_stage install npm ci
ci_stage typecheck npm run typecheck
ci_stage lint npm run lint
ci_stage format npm run format:check
ci_stage unit npm test
ci_stage build build
ci_full_stage e2e e2e
ci_docker_stage image image
ci_finish

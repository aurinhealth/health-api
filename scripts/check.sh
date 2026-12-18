#!/usr/bin/env bash
# The checks a pull request has to pass, the same for Claude, Codex, Antigravity and CI
# (.github/workflows/checks.yml). Runs from a fresh clone on Ubuntu or macOS in about two minutes.
# It needs the private AI prompts in src/private (npm test says how to get them).
#   bash scripts/check.sh
# The iOS app builds and tests in the ios-native workflow on a Mac; that takes too long to run here.
set -uo pipefail
cd "$(dirname "$0")/.."

failed=()
run() {
  local name="$1"; shift
  echo "== $name"
  "$@" || failed+=("$name")
}

[ -d node_modules/eslint ] || npm run lint:install >/dev/null 2>&1 || failed+=("install eslint")

run "syntax (npm run check)" npm run check
run "lint (npm run lint)" npm run lint
run "tests (npm test)" npm test

if [ ${#failed[@]} -gt 0 ]; then
  echo
  echo "Failed:"
  printf ' - %s\n' "${failed[@]}"
  exit 1
fi
echo
echo "All checks passed."

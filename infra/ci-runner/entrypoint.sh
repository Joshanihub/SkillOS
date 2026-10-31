#!/usr/bin/env bash
set -eo pipefail

# SkillOS Self-Hosted CI Runner Entrypoint
# Handles ephemeral registration, graceful cleanup on SIGTERM/SIGINT

if [ -z "${GITHUB_REPOSITORY}" ] && [ -z "${GITHUB_ORGANIZATION}" ]; then
  echo "❌ ERROR: GITHUB_REPOSITORY (e.g. Joshanihub/SkillOS) or GITHUB_ORGANIZATION must be set."
  exit 1
fi

TARGET_URL="https://github.com/${GITHUB_REPOSITORY:-$GITHUB_ORGANIZATION}"

if [ -z "${RUNNER_TOKEN}" ]; then
  echo "❌ ERROR: RUNNER_TOKEN is required to register runner with ${TARGET_URL}"
  exit 1
fi

RUNNER_NAME="${RUNNER_NAME:-skillos-runner-$(hostname)-$(date +%s)}"
RUNNER_LABELS="${RUNNER_LABELS:-self-hosted,linux,x64,skillos-evidence}"
RUNNER_GROUP="${RUNNER_GROUP:-Default}"
EPHEMERAL_FLAG=""

if [ "${RUNNER_EPHEMERAL:-true}" = "true" ]; then
  EPHEMERAL_FLAG="--ephemeral"
fi

cleanup() {
  echo "🛑 Deregistering runner ${RUNNER_NAME}..."
  ./config.sh remove --token "${RUNNER_TOKEN}" || true
  exit 0
}

trap 'cleanup' SIGINT SIGTERM

echo "🚀 Configuring runner: ${RUNNER_NAME}"
echo "   URL:    ${TARGET_URL}"
echo "   Labels: ${RUNNER_LABELS}"

./config.sh \
  --url "${TARGET_URL}" \
  --token "${RUNNER_TOKEN}" \
  --name "${RUNNER_NAME}" \
  --labels "${RUNNER_LABELS}" \
  --runnergroup "${RUNNER_GROUP}" \
  --unattended \
  --replace \
  ${EPHEMERAL_FLAG}

echo "✅ Configuration successful. Starting runner listener..."
./run.sh & wait $!

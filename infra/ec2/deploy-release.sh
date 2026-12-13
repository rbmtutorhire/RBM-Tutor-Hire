#!/usr/bin/env bash
set -euo pipefail

: "${ARTIFACT_URI:?ARTIFACT_URI is required}"
: "${RELEASE_SHA:?RELEASE_SHA is required}"
: "${ARTIFACT_SHA256:?ARTIFACT_SHA256 is required}"

app_root="${APP_ROOT:-/opt/rbm}"
service_name="${SERVICE_NAME:-rbm-api}"
env_file="${ENV_FILE:-/etc/rbm/api.env}"
keep_releases="${KEEP_RELEASES:-5}"

release_dir="${app_root}/releases/${RELEASE_SHA}"
current_link="${app_root}/current"
artifact_path="/tmp/rbm-api-${RELEASE_SHA}.tar.gz"

command -v aws >/dev/null 2>&1 || {
  echo "AWS CLI is required on the instance." >&2
  exit 1
}

command -v curl >/dev/null 2>&1 || {
  echo "curl is required on the instance." >&2
  exit 1
}

id rbm >/dev/null 2>&1 || {
  echo "The rbm service user does not exist." >&2
  exit 1
}

test -f "${env_file}" || {
  echo "Environment file ${env_file} is missing." >&2
  exit 1
}

set -a
# shellcheck disable=SC1090
. "${env_file}"
set +a

health_url="${HEALTH_URL:-http://127.0.0.1:${PORT:-3000}/healthz}"

mkdir -p "${app_root}/releases"
rm -rf "${release_dir}"
mkdir -p "${release_dir}"

aws s3 cp "${ARTIFACT_URI}" "${artifact_path}"
actual_sha256="$(sha256sum "${artifact_path}" | awk '{print $1}')"

if [[ "${actual_sha256}" != "${ARTIFACT_SHA256}" ]]; then
  echo "Artifact checksum mismatch." >&2
  rm -f "${artifact_path}"
  exit 1
fi

tar -xzf "${artifact_path}" -C "${release_dir}"
rm -f "${artifact_path}"
chown -R rbm:rbm "${release_dir}"

previous_release=""
if [[ -L "${current_link}" ]]; then
  previous_release="$(readlink -f "${current_link}")"
fi

cd "${release_dir}"

if [[ ! -x node_modules/.bin/prisma ]]; then
  echo "Prisma CLI is missing from the release." >&2
  exit 1
fi

node_modules/.bin/prisma migrate deploy
node_modules/.bin/prisma migrate status

ln -sfn "${release_dir}" "${current_link}.next"
mv -Tf "${current_link}.next" "${current_link}"
chown -h rbm:rbm "${current_link}"

systemctl restart "${service_name}"

healthy=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "${health_url}" >/dev/null; then
    healthy=1
    break
  fi

  sleep 2
done

if [[ "${healthy}" -ne 1 ]]; then
  echo "Health check failed for ${health_url}." >&2
  journalctl -u "${service_name}" -n 80 --no-pager >&2 || true

  if [[ -n "${previous_release}" && -d "${previous_release}" ]]; then
    ln -sfn "${previous_release}" "${current_link}.next"
    mv -Tf "${current_link}.next" "${current_link}"
    chown -h rbm:rbm "${current_link}"
    systemctl restart "${service_name}"
  else
    systemctl stop "${service_name}" || true
  fi

  exit 1
fi

current_release="$(readlink -f "${current_link}")"
mapfile -t releases < <(
  find "${app_root}/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' |
    sort -rn |
    cut -d' ' -f2-
)

kept=0
for path in "${releases[@]}"; do
  if [[ "${path}" == "${current_release}" || "${path}" == "${previous_release}" ]]; then
    continue
  fi

  kept=$((kept + 1))

  if ((kept > keep_releases)); then
    rm -rf "${path}"
  fi
done

echo "Deployed ${RELEASE_SHA} to ${release_dir}"

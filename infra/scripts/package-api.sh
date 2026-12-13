#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
deploy_root="${repo_root}/deploy"
release_dir="${1:-${deploy_root}/rbm-api}"
archive="${2:-${deploy_root}/rbm-api.tar.gz}"
checksum="${archive}.sha256"

rm -rf "${release_dir}" "${archive}" "${checksum}"
mkdir -p "$(dirname "${release_dir}")" "$(dirname "${archive}")"

pnpm --filter @rbm/api deploy --prod --legacy --cpu=arm64 --os=linux --libc=glibc "${release_dir}"

find "${release_dir}" -maxdepth 1 -type f -name '.env*' ! -name '.env.example' -delete
rm -rf "${release_dir}/test" "${release_dir}/.turbo"

test -f "${release_dir}/dist/server.js" || {
  echo "Built API entrypoint dist/server.js is missing." >&2
  exit 1
}

test -x "${release_dir}/node_modules/.bin/prisma" || {
  echo "Prisma CLI is missing from the deploy artifact." >&2
  exit 1
}

arm_engine="$(find "${release_dir}/node_modules/.pnpm" -path '*@prisma*engines*' -name 'schema-engine-*arm64*' -print -quit)"

if [[ -z "${arm_engine}" ]]; then
  echo "ARM64 Prisma schema engine is missing from the deploy artifact." >&2
  exit 1
fi

tar -C "${release_dir}" -czf "${archive}" .
(cd "$(dirname "${archive}")" && sha256sum "$(basename "${archive}")" > "$(basename "${checksum}")")

echo "Created ${archive}"
cat "${checksum}"

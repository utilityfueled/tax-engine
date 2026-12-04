#!/bin/bash
set -euo pipefail
umask 077

if [[ ${RUNNER_ENVIRONMENT:-} != github-hosted || $(uname -sm) != 'Linux x86_64' ]]; then
  printf '%s\n' 'Requires a GitHub-hosted native Linux x86_64 runner.' >&2
  exit 1
fi
if [[ ! ${APPROVED_SOURCE_SHA:-} =~ ^[a-f0-9]{40}$ ||
      "$APPROVED_SOURCE_SHA" != "${GITHUB_SHA:-}" ||
      "$APPROVED_SOURCE_SHA" != "${GITHUB_WORKFLOW_SHA:-}" ]]; then
  printf '%s\n' 'Approved source, dispatch commit and workflow commit must match.' >&2
  exit 1
fi
test "$(git rev-parse HEAD)" = "$APPROVED_SOURCE_SHA"
test -z "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${BUILDX_BUILDER:-}"
test "$(docker context show)" = default
test "$(docker context inspect default --format '{{(index .Endpoints "docker").Host}}')" = unix:///var/run/docker.sock
[[ $(docker info --format '{{.OSType}}/{{.Architecture}}') =~ ^linux/(x86_64|amd64)$ ]]

src=infra/postgres-bookworm-security
base='docker.io/library/postgres:16.16-bookworm@sha256:a49f7438ba03589f9b1ca062f2da82e899b48ea1dc50d2449fa09a70be83ebca'
test "$(awk '/image: postgres:16[.]16-bookworm@sha256:/ {print $2}' compose.yaml)" = "${base#docker.io/library/}"
test "$(awk '$1=="FROM" && $2!="scratch" {print $2}' "$src/Dockerfile")" = "$base"
python3 - "$src" <<'PY'
from hashlib import sha256
import json
from pathlib import Path
import sys

source = Path(sys.argv[1])
receipt = (source / "qualification.json").read_bytes()
assert sha256(receipt).hexdigest() == "8a51b9fc34e038ecb23574ca37332322c010d9805ee7e45dc06a2a456cc0bd95"
qualified = json.loads(receipt)
for filename, digest in qualified["sourceInputs"].items():
    assert sha256((source / filename).read_bytes()).hexdigest() == digest, filename
PY

work=$(mktemp -d "$RUNNER_TEMP/bookworm-rollback.XXXXXXXX")
owner="bookworm-${work##*.}"
volume="$owner-data"
pgdata=/var/lib/postgresql/data
db=synthetic_rollback
admin=rollback_owner
reader=rollback_reader
container=
phase=prepare
cleanup() {
  local rc=$?
  trap - EXIT
  local owned
  owned=$(docker ps -aq --filter "label=io.vivalatax.rollback-owner=$owner") || rc=1
  while IFS= read -r id; do
    if [[ -z "$id" ]]; then continue; fi
    test "$(docker inspect --format '{{index .Config.Labels "io.vivalatax.rollback-owner"}}' "$id")" = "$owner" || exit 1
    if [[ "$(docker inspect --format '{{.State.Running}}' "$id")" = true ]]; then
      docker stop --time 25 "$id" >/dev/null || rc=1
    fi
    docker logs "$id" >&2 || rc=1
    docker rm "$id" >/dev/null || rc=1
  done <<< "$owned"
  if docker volume inspect "$volume" >/dev/null 2>&1; then
    [[ "$(docker volume inspect --format '{{index .Labels "io.vivalatax.rollback-owner"}}' "$volume")" = "$owner" ]] || exit 1
    docker volume rm "$volume" >/dev/null || rc=1
  fi
  test -z "$(docker ps -aq --filter "label=io.vivalatax.rollback-owner=$owner")" || rc=1
  test -z "$(docker volume ls -q --filter "label=io.vivalatax.rollback-owner=$owner")" || rc=1
  rm -rf -- "$work" || rc=1
  printf 'phase=%s cleanup_result=%s\n' "$phase" "$rc"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

python3 "$src/prepare.py" "$work/context" --arch amd64
docker pull --platform linux/amd64 "$base"
inspect_image() { docker image inspect --format "$2" "$1"; }
stock=$(inspect_image "$base" '{{.Id}}')
test "$stock" = 'sha256:68beac29d3dda63428173674fa868d5544913658694cd4b09f6f15230a0ba1bb'
test "$(inspect_image "$stock" '{{.Os}}/{{.Architecture}}')" = linux/amd64
phase=build
DOCKER_BUILDKIT=1 docker build --platform linux/amd64 --network none --no-cache --pull=false --iidfile "$work/candidate.iid" "$work/context"
candidate=$(inspect_image "$(cat "$work/candidate.iid")" '{{.Id}}')
test "$candidate" != "$stock"
test "$(inspect_image "$candidate" '{{.Os}}/{{.Architecture}}')" = linux/amd64
inspect_image "$stock" '{{range .RootFS.Layers}}{{println .}}{{end}}' | awk NF > "$work/stock-layers"
inspect_image "$candidate" '{{range .RootFS.Layers}}{{println .}}{{end}}' | awk NF > "$work/candidate-layers"
sed '$d' "$work/candidate-layers" | cmp "$work/stock-layers" -
runtime='{{json .Config.Entrypoint}} {{json .Config.Cmd}} {{json .Config.Env}} {{json .Config.User}} {{json .Config.Volumes}} {{json .Config.StopSignal}}'
test "$(inspect_image "$stock" "$runtime")" = "$(inspect_image "$candidate" "$runtime")"

docker volume create --label "io.vivalatax.rollback-owner=$owner" "$volume" >/dev/null
source_path=$(docker volume inspect --format '{{.Mountpoint}}' "$volume")
sql() { docker exec -i --user postgres "$container" psql -XAtq -v ON_ERROR_STOP=1 -U "$1" -d "$db"; }
start() {
  local image=$1 attempt
  docker run --detach --name "$owner-$phase" --label "io.vivalatax.rollback-owner=$owner" --platform linux/amd64 --pull never \
    --network none --mount "type=volume,source=$volume,target=$pgdata" \
    --env "POSTGRES_USER=$admin" --env "POSTGRES_DB=$db" --env POSTGRES_HOST_AUTH_METHOD=trust "$image" -c listen_addresses= >/dev/null
  container="$owner-$phase"
  test "$(docker inspect --format '{{.HostConfig.NetworkMode}} {{.Image}}' "$container")" = "none $image"
  test -z "$(docker port "$container")"
  docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}} {{.Source}} {{.Destination}} {{.RW}}{{end}}{{end}}' "$container" |
    grep -Fx "$volume $source_path $pgdata true"
  for ((attempt=0; attempt<60; attempt++)); do
    if docker exec "$container" /bin/sh -c '[ "$(head -n1 "$PGDATA/postmaster.pid")" = 1 ]' 2>/dev/null &&
      docker exec --user postgres "$container" pg_isready --quiet -U "$admin" -d "$db"; then break; fi
    sleep 1
  done
  test "$attempt" -lt 60
  test "$(sql "$admin" <<< 'SHOW server_version_num')" = 160016
  test -z "$(sql "$admin" <<< 'SHOW listen_addresses')"
}
stop() {
  local image=$1
  docker stop --time 25 "$container" >/dev/null
  test "$(docker inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$container")" = 'exited 0'
  docker logs "$container" > "$work/$phase.log" 2>&1
  grep -Fq 'database system is shut down' "$work/$phase.log"
  if grep -Fiq 'collation version mismatch' "$work/$phase.log"; then return 1; fi
  docker rm "$container" >/dev/null
  container=
  docker run --rm --label "io.vivalatax.rollback-owner=$owner" --platform linux/amd64 --pull never --read-only --network none --user postgres \
    --mount "type=volume,source=$volume,target=$pgdata,readonly" --entrypoint /usr/lib/postgresql/16/bin/pg_controldata "$image" "$pgdata" > "$work/$phase-control"
  grep -Eq '^Database cluster state:[[:space:]]+shut down$' "$work/$phase-control"
  grep -Eq "^Database system identifier:[[:space:]]+$(head -n1 "$work/baseline")$" "$work/$phase-control"
}
rows() { sql "$reader" <<< 'SELECT id,label,amount FROM rehearsal_entries ORDER BY id'; }
metadata() {
  sql "$admin" <<'SQL'
SELECT system_identifier FROM pg_control_system();
SELECT oid, datname, datlocprovider, datcollate, datctype, datcollversion, pg_database_collation_actual_version(oid)
FROM pg_database WHERE datname = current_database() AND datcollversion = pg_database_collation_actual_version(oid);
SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles
WHERE rolname IN ('rollback_owner','rollback_reader') ORDER BY rolname;
SELECT has_table_privilege('rollback_reader','rehearsal_entries','SELECT'),
       has_table_privilege('rollback_reader','rehearsal_entries','INSERT');
SELECT string_agg(label, chr(44) ORDER BY label) FROM rehearsal_entries WHERE id <= 3;
SQL
}

phase='initial-stock'
start "$stock"
sql "$admin" <<'SQL'
CREATE ROLE rollback_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE TABLE rehearsal_entries (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, label text NOT NULL, amount numeric(14,4) NOT NULL);
CREATE INDEX rehearsal_entries_label ON rehearsal_entries (label);
INSERT INTO rehearsal_entries(label,amount) VALUES ('zeta',17.2501), ('Alpha',5.0000), ('árbol',-0.0300);
GRANT SELECT ON rehearsal_entries TO rollback_reader;
SQL
printf '1|zeta|17.2501\n2|Alpha|5.0000\n3|árbol|-0.0300\n' > "$work/before"
rows | cmp "$work/before" -
metadata > "$work/baseline"
test "$(wc -l < "$work/baseline")" -eq 6
grep -Fxq 'rollback_owner|t|t|t|t' "$work/baseline"
grep -Fxq 'rollback_reader|t|f|f|f' "$work/baseline"
grep -Fxq 't|f' "$work/baseline"
stop "$stock"

phase=patched
start "$candidate"
rows | cmp "$work/before" -
metadata | cmp "$work/baseline" -
sql "$admin" <<'SQL'
BEGIN;
UPDATE rehearsal_entries SET amount=17.2526 WHERE id=1;
INSERT INTO rehearsal_entries(label,amount) VALUES ('patched-write',990000.0001);
COMMIT;
SQL
printf '1|zeta|17.2526\n2|Alpha|5.0000\n3|árbol|-0.0300\n4|patched-write|990000.0001\n' > "$work/after"
rows | cmp "$work/after" -
stop "$candidate"

phase='stock-rollback'
start "$stock"
rows | cmp "$work/after" -
metadata | cmp "$work/baseline" -
test "$(sql "$admin" <<< "INSERT INTO rehearsal_entries(label,amount) VALUES ('rollback-write',1.0001) RETURNING id;")" = 5
printf '5|rollback-write|1.0001\n' >> "$work/after"
rows | cmp "$work/after" -
stop "$stock"

phase=passed
printf 'source=%s\nplatform=linux/amd64\nstock=%s\ncandidate=%s\nextra_layer=%s\n' "$GITHUB_SHA" "$stock" "$candidate" "$(tail -n1 "$work/candidate-layers")"
printf 'same_volume=true\nnormal_stops=3\ncollation_and_roles=verified\npatched_and_rollback_writes=verified\n'
printf 'prior_arm64_validation_sha256=9655dcfea303a3a616250e6c8202653228831cca88c31f85b1fe656741923103\n'

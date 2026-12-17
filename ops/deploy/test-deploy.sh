#!/usr/bin/env bash
# Exercise the production script with temporary state and mocked server commands.
set -euo pipefail
cd "$(dirname "$0")"
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
sed 's|^base=.*|base=$fixture|; s|^shared=.*|shared=$fixture|' deploy.sh > "$root/deploy.sh"

uname() { echo aarch64; }
flock() { :; }
sleep() { :; }
curl() { [[ "$scenario" != route_failure && "$scenario" != rollback ]]; }
docker() {
  echo "$*" >> "$fixture/log"
  case "$*" in
    "exec chart-nginx nginx -T")
      echo 'include /etc/nginx/ssl/dongne/active.conf;'
      cat "$fixture/active.conf" ;;
    "exec chart-nginx nginx -s reload") echo reload >> "$fixture/reloads" ;;
    "inspect permit-map-postgres "*) echo 10.0.0.2 ;;
    "inspect dongne-green "*) if [[ "$scenario" == unhealthy ]]; then echo unhealthy; else echo healthy; fi ;;
    "inspect dongne-blue "*) echo healthy ;;
    "image inspect "*) echo arm64 ;;
    "ps -aq --no-trunc --filter name=^/dongne-blue$")
      if [[ "$scenario" != clean && "$scenario" != rollback ]]; then echo stale-id; fi ;;
    "top chart-nginx -eo pid,args")
      echo '1 nginx: master process nginx'
      echo "1$(wc -l < "$fixture/reloads") nginx: worker process"
      if [[ "$scenario" == busy ]]; then echo '10 nginx: worker process is shutting down'; fi ;;
    "run "*) echo new-id ;;
    "exec chart-nginx test "*|"exec chart-nginx nginx -t"|"network inspect "*|"pull "*|"stop "*|"rm "*) : ;;
    *) echo "Unexpected Docker call: $*" >&2; return 1 ;;
  esac
}

for scenario in clean retained missing mismatch busy unhealthy route_failure rollback; do
  fixture="$root/$scenario"
  mkdir -p "$fixture/playback"
  echo env > "$fixture/backend.env"
  touch "$fixture/reloads"
  if [[ "$scenario" != missing ]]; then echo green > "$fixture/active-color"; fi
  target=green
  if [[ "$scenario" == mismatch ]]; then target=blue; fi
  printf 'upstream dongne_backend {\n    server dongne-%s:8080;\n    keepalive 16;\n}\n' "$target" > "$fixture/active.conf"
  set +e
  (trap - EXIT; source "$root/deploy.sh" "ghcr.io/test/app@sha256:$(printf '%064d' 1)")
  result=$?
  set -e
  case "$scenario" in
    clean|retained)
      [[ "$result" == 0 && $(cat "$fixture/active-color") == blue ]]
      grep -qx 'rm dongne-green' "$fixture/log"
      if [[ "$scenario" == retained ]]; then
        grep -qx 'stop --time 40 stale-id' "$fixture/log"
        grep -qx 'rm stale-id' "$fixture/log"
      fi ;;
    rollback)
      [[ "$result" != 0 && $(cat "$fixture/active-color") == green ]]
      grep -q 'server dongne-green:8080;' "$fixture/active.conf"
      grep -q '^run ' "$fixture/log"
      if grep -Eq '^(stop|rm) ' "$fixture/log"; then exit 1; fi ;;
    *)
      [[ "$result" != 0 ]]
      if grep -Eq '^(stop|rm|run) ' "$fixture/log"; then exit 1; fi ;;
  esac
  echo "PASS $scenario"
done

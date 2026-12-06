#!/usr/bin/env bash
# 시각 회귀 도구.
#   bash scripts/visual/run.sh <label>          빌드 → 임시 Postgres+시드 → wrangler dev → .visual/<label>/ 캡처
#   bash scripts/visual/run.sh compare <a> <b>  페이지별 높이·diff 픽셀 비교 (.visual/diff-<a>-<b>/)
# 요구: Homebrew postgresql@17, ImageMagick(magick), playwright chromium.
set -euo pipefail
WEB="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$WEB/.visual"
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
PGPORT=5543
WPORT=8798

if [[ "${1:-}" == "compare" ]]; then
  # 높이 차이가 TOL(px, 기본 0)을 넘거나 한쪽에만 있는 페이지가 있으면 exit 1.
  A="$OUT/$2"; B="$OUT/$3"; D="$OUT/diff-$2-$3"; TOL="${TOL:-0}"; FAIL=0; mkdir -p "$D"
  for vp in desktop mobile; do
    for n in $( (ls "$A/$vp" "$B/$vp" 2>/dev/null) | grep '\.png$' | sed 's/\.png$//' | sort -u); do
      fa="$A/$vp/$n.png"; fb="$B/$vp/$n.png"
      if [[ ! -f "$fa" || ! -f "$fb" ]]; then echo "$vp/$n: MISSING in $([[ -f "$fa" ]] && echo "$3" || echo "$2")"; FAIL=1; continue; fi
      ha=$(magick identify -format "%h" "$fa"); hb=$(magick identify -format "%h" "$fb")
      px=$(magick compare -metric AE -fuzz 2% "$fa" "$fb" "$D/${vp}_$n.png" 2>&1 >/dev/null | cut -d' ' -f1 || true)
      d=$(( ha > hb ? ha - hb : hb - ha )); mark=""; (( d > TOL )) && { mark=" HEIGHT-MISMATCH"; FAIL=1; }
      echo "$vp/$n h:$ha→$hb diffpx=$px$mark"
    done
  done
  exit $FAIL
fi

LABEL="${1:?label required}"
PGDATA="$OUT/pg"; LOG="$OUT/run.log"
mkdir -p "$OUT"; : > "$LOG"
cleanup() {
  [[ -n "${WPID:-}" ]] && kill "$WPID" 2>/dev/null || true
  "$PGBIN/pg_ctl" -D "$PGDATA" -m fast stop >/dev/null 2>&1 || true
}
trap cleanup EXIT

(cd "$WEB" && npm run build >>"$LOG" 2>&1) || { echo "build failed (see $LOG)"; exit 1; }

rm -rf "$PGDATA"
"$PGBIN/initdb" -D "$PGDATA" -U postgres --auth=trust -E UTF8 >>"$LOG" 2>&1
"$PGBIN/pg_ctl" -D "$PGDATA" -o "-p $PGPORT -k $PGDATA" -l "$OUT/pg.log" -w start >>"$LOG" 2>&1
PSQL=("$PGBIN/psql" -q -h 127.0.0.1 -p "$PGPORT" -U postgres -v ON_ERROR_STOP=1)
"${PSQL[@]}" -c "alter user postgres password 'pw'" -c "create database vis" >>"$LOG"
for f in $(ls "$WEB/../../packages/db/migrations"/*.sql | sort); do
  sed 's/--> statement-breakpoint//' "$f" | "${PSQL[@]}" -d vis >>"$LOG"
done
"${PSQL[@]}" -d vis -f "$WEB/scripts/visual/seed.sql" >>"$LOG"

cd "$WEB"
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="postgres://postgres:pw@127.0.0.1:$PGPORT/vis" \
  npx wrangler dev --config build/server/wrangler.json --port "$WPORT" --env-file /dev/null --var SUPABASE_URL: >>"$LOG" 2>&1 &
WPID=$!
for _ in $(seq 1 60); do grep -q "Ready on" "$LOG" && break; sleep 1; done
grep -q "Ready on" "$LOG" || { echo "wrangler dev failed (see $LOG)"; exit 1; }

rm -rf "$OUT/$LABEL"
node "$WEB/scripts/visual/shoot.mjs" "http://localhost:$WPORT" "$OUT/$LABEL"
echo "captured: $(ls "$OUT/$LABEL"/desktop | wc -l | tr -d ' ') desktop, $(ls "$OUT/$LABEL"/mobile | wc -l | tr -d ' ') mobile → $OUT/$LABEL"

#!/usr/bin/env bash
# Submit, read, cancel an event against the deployed Worker while it uses Turnstile's always-pass test secret.
set -euo pipefail
API=${1:-https://map-api.sdcnitw.in}
START=$(date -u -d '+2 days' +%Y-%m-%dT10:00:00+05:30)
END=$(date -u -d '+2 days' +%Y-%m-%dT12:00:00+05:30)
ANCHOR=$(python3 -c "import sys; sys.path.insert(0,'backend/src'); from shared.venues import VENUES; print(next(iter(VENUES)))")
BODY=$(printf '{"email":"check@example.com","organizer":"SDC","title":"Live check","category":"talk","anchor":"%s","startsAt":"%s","endsAt":"%s","turnstile":"XXXX.DUMMY.TOKEN.XXXX"}' "$ANCHOR" "$START" "$END")
curl -fsS "$API/health"; echo
RESP=$(curl -fsS -X POST "$API/v1/events" -H 'content-type: application/json' -d "$BODY"); echo "$RESP"
TOKEN=$(python3 -c "import json,sys; print(json.loads(sys.argv[1])['token'])" "$RESP")
curl -fsS "$API/v1/events/manage" -H "Authorization: Bearer $TOKEN"; echo
curl -fsS -X DELETE "$API/v1/events/manage" -H "Authorization: Bearer $TOKEN"; echo
test "$(curl -s -o /dev/null -w '%{http_code}' "$API/admin/api/me")" = 403 && echo "admin locked: ok"
test "$(curl -s -o /dev/null -w '%{http_code}' "$API/files/pending/x.webp")" = 404 && echo "pending files hidden: ok"

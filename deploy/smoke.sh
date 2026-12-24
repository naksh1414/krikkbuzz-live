#!/usr/bin/env bash
# usage: smoke.sh <base-url>   e.g. https://34.93.1.2.sslip.io
set -uo pipefail
base=${1:?usage: smoke.sh <base-url>}; base=${base%/}
fail=0
check() { # name, command...
  local n=$1; shift
  if "$@" >/dev/null 2>&1; then echo "PASS $n"; else echo "FAIL $n"; fail=1; fi
}
code() { [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$1")" = "$2" ]; }
check "GET /api/health 200" code "$base/api/health" 200
check "GET /api/matches 200" code "$base/api/matches" 200
check "GET /match/demo 200" code "$base/match/demo" 200
check "GET /play/demo 200" code "$base/play/demo" 200
check "GET /  200" code "$base/" 200
check "balls?since=0 has balls" bash -c "curl -fsS --max-time 20 '$base/api/matches/demo/balls?since=0' | grep -q '\"seq\"'"

e="smoke$RANDOM$RANDOM@example.com"
body="{\"email\":\"$e\",\"name\":\"Smoke\",\"password\":\"smoke-pass-123\"}"
post() { curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'content-type: application/json' -d "$2" "$base/api/auth/$1"; }
check "signup 201" [ "$(post signup "$body")" = 201 ]
check "login 200" [ "$(post login "$body")" = 200 ]
check "bad login 401" [ "$(post login "{\"email\":\"$e\",\"password\":\"wrong-pass-123\"}")" = 401 ]

# node >= 22 has a built-in WebSocket; the VM has no node, so borrow the api image
js='const w=new WebSocket(process.argv[1].replace(/^http/,"ws")+"/ws?matchId=demo");let last=-1;const t0=Date.now();
setTimeout(()=>process.exit(1),15000);
w.onmessage=e=>{const m=JSON.parse(e.data);if(m.type!=="ball")return;
if(Date.now()-t0>1500&&m.seq>last){console.log("live seq",m.seq);process.exit(0)} // after the replay burst, so it is a live ball
last=Math.max(last,m.seq)};
w.onerror=()=>process.exit(1);'
wscheck() {
  if command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]; then node -e "$js" "$base"
  else docker run --rm --network host --entrypoint node krikbuzz-api -e "$js" "$base"; fi
}
check "ws ball with increasing seq within 15s" wscheck
exit $fail

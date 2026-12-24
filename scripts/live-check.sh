#!/usr/bin/env bash
# Checks the addresses people actually type, over public DNS and with real
# certificate checks: the site, www, a property page, the site's data and the tracker.
# Read-only. Exits 1 if anything is wrong. Run by .github/workflows/live-check.yml.
#
# Why: www served blank pages for six days in Dec 2026 and no AWS alarm could see it,
# because those alarms watch the CloudFront and server names, not these.
set -uo pipefail

SITE="https://theprimedeveloper.com"
WWW="https://www.theprimedeveloper.com"
APP="https://app.theprimedeveloper.com"
PAGE="/properties/centro-plaza"
failed=0

# One slow answer or a release restarting the API is not an outage, so each address
# gets four tries over about a minute.
get() { curl -sS -m 20 --retry 3 --retry-delay 15 --retry-all-errors --fail -A prime-live-check "$@"; }

expect() { # name, wanted text, actual
  if [[ "$3" == *"$2"* ]]; then echo "ok    $1"; else echo "FAIL  $1 (wanted: $2)"; failed=1; fi
}

expect "website page"         '<div id="root"'  "$(get "$SITE$PAGE" 2>&1)"
expect "website data"         'centro-plaza'    "$(get "$SITE/api/properties/centro-plaza" 2>&1)"
expect "website and database" '"status":"ok"'   "$(get "$SITE/api/health/ready" 2>&1)"
expect "tracker page"         '<div id="root"'  "$(get "$APP/" 2>&1)"
expect "tracker and database" '"status":"ok"'   "$(get "$APP/api/health/ready" 2>&1)"
# www must send people to the bare address: the site's own security policy blocks its
# data on any other name, which is what made the pages blank.
expect "www goes to the site" "301 $SITE$PAGE"  "$(get -o /dev/null -w '%{http_code} %{redirect_url}' "$WWW$PAGE" 2>&1)"

exit $failed

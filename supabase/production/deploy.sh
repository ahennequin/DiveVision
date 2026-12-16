#!/usr/bin/env bash
# Applies this repository's Supabase setup to a hosted project: docs/deploy-supabase.md.
set -euo pipefail

usage() {
    echo "usage: $0 link|db|auth|verify" >&2
    exit 2
}

require() {
    local name missing=()
    for name in "$@"; do
        [[ -n "${!name:-}" ]] || missing+=("$name")
    done
    if ((${#missing[@]})); then
        echo "error: set in your shell: ${missing[*]}" >&2
        exit 1
    fi
}

require_auth_env() {
    require PROD_SITE_URL SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS SMTP_ADMIN_EMAIL
    if [[ "$PROD_SITE_URL" != https://* || "$PROD_SITE_URL" == */ ]]; then
        echo "error: PROD_SITE_URL must start with https:// and have no trailing slash" >&2
        exit 1
    fi
    export PROD_REDIRECT_URLS="${PROD_REDIRECT_URLS:-$PROD_SITE_URL/**}"
}

[[ $# -eq 1 ]] || usage
command=$1
case "$command" in
    link | db | auth | verify) ;;
    *) usage ;;
esac

production_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$production_dir/../.." && pwd)"

require SUPABASE_ACCESS_TOKEN SUPABASE_PROJECT_REF
if [[ ! "$SUPABASE_PROJECT_REF" =~ ^[a-z]{20}$ ]]; then
    echo "error: SUPABASE_PROJECT_REF must be the 20-letter project ref" >&2
    exit 1
fi
remote="--remote=$SUPABASE_PROJECT_REF"

case "$command" in
    link)
        supabase --workdir "$repo_root" link --project-ref "$SUPABASE_PROJECT_REF"
        ;;
    db)
        # `db push` targets the local database unless --remote is given.
        supabase --workdir "$repo_root" db push "$remote" --dry-run
        supabase --workdir "$repo_root" db push "$remote"
        ;;
    auth)
        require_auth_env
        supabase --workdir "$production_dir" config validate --resolve-env
        # Shows the diff and asks before writing.
        supabase --workdir "$production_dir" config push "$remote"
        ;;
    verify)
        require_auth_env
        supabase --workdir "$repo_root" db push "$remote" --dry-run
        # `config diff --exit-code` also fails on settings the file does not declare,
        # so only the declared ones are checked here.
        supabase --workdir "$production_dir" config diff "$remote" --output-format json |
            python3 -I -c '
import json, sys

report = json.load(sys.stdin)
drift = [c for c in report["changes"] if c["declared"]]
for change in drift:
    print("differs:", ".".join(change["path"]), file=sys.stderr)
if "auth" not in report["scope"]["present"]:
    sys.exit("error: the hosted auth config could not be read")
if drift:
    sys.exit(1)
print("auth: every declared setting matches (the SMTP password cannot be compared)")
'
        ;;
esac

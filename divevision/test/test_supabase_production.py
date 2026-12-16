"""Guards on the hosted Supabase project's committed settings and deploy script.

No Supabase CLI or network is needed: the script runs against a stand-in `supabase`
that records its arguments.
"""

import json
import os
import subprocess
import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PRODUCTION_DIR = ROOT / "supabase" / "production"
SCRIPT = PRODUCTION_DIR / "deploy.sh"
REF = "abcdefghijklmnopqrst"

BASE_ENV = {"SUPABASE_ACCESS_TOKEN": "token", "SUPABASE_PROJECT_REF": REF}
AUTH_ENV = {
    **BASE_ENV,
    "PROD_SITE_URL": "https://app.example.com",
    "SMTP_HOST": "smtp.example.com",
    "SMTP_PORT": "587",
    "SMTP_USER": "user",
    "SMTP_PASS": "secret",
    "SMTP_ADMIN_EMAIL": "no-reply@example.com",
}


def production_config() -> dict:
    return tomllib.loads((PRODUCTION_DIR / "supabase" / "config.toml").read_text())


def test_production_auth_settings():
    auth = production_config()["auth"]

    assert auth["enable_signup"] is True
    assert auth["enable_anonymous_sign_ins"] is False
    assert auth["minimum_password_length"] >= 8
    assert auth["email"]["enabled"] is True
    assert auth["email"]["enable_confirmations"] is True
    assert auth["email"]["smtp"]["enabled"] is True
    assert auth["sms"]["enabled"] is False
    assert not any(p["enabled"] for p in auth["external"].values())


def test_deployment_values_come_from_the_environment():
    auth = production_config()["auth"]
    smtp = auth["email"]["smtp"]

    for key in ("host", "port", "user", "pass", "admin_email"):
        assert smtp[key].startswith("env("), key
    assert auth["site_url"] == "env(PROD_SITE_URL)"
    assert auth["additional_redirect_urls"] == "env(PROD_REDIRECT_URLS)"


@pytest.fixture
def deploy(tmp_path):
    """Run deploy.sh against a fake CLI; returns (result, recorded calls)."""
    log = tmp_path / "calls"
    report = tmp_path / "report.json"
    fake = tmp_path / "supabase"
    fake.write_text(
        "#!/usr/bin/env bash\n"
        f'echo "$* redirects=${{PROD_REDIRECT_URLS:-}}" >> "{log}"\n'
        f'if [[ "$*" == *"config diff"* ]]; then cat "{report}"; fi\n'
    )
    fake.chmod(0o755)

    def run(command, env, changes=(), present=("auth",)):
        report.write_text(
            json.dumps({"changes": list(changes), "scope": {"present": list(present)}})
        )
        result = subprocess.run(
            [str(SCRIPT), command],
            env={"PATH": f"{tmp_path}:{os.environ['PATH']}", **env},
            capture_output=True,
            text=True,
        )
        calls = log.read_text().splitlines() if log.exists() else []
        return result, calls

    return run


@pytest.mark.parametrize("missing", sorted(AUTH_ENV))
def test_auth_refuses_a_missing_variable(deploy, missing):
    env = {k: v for k, v in AUTH_ENV.items() if k != missing}

    result, calls = deploy("auth", env)

    assert result.returncode == 1
    assert missing in result.stderr
    assert calls == []


@pytest.mark.parametrize("url", ["http://app.example.com", "https://app.example.com/"])
def test_auth_refuses_a_bad_site_url(deploy, url):
    result, calls = deploy("auth", {**AUTH_ENV, "PROD_SITE_URL": url})

    assert result.returncode == 1
    assert calls == []


def test_auth_pushes_only_the_production_file_after_validating(deploy):
    result, calls = deploy("auth", AUTH_ENV)

    assert result.returncode == 0, result.stderr
    redirects = "redirects=https://app.example.com/**"
    assert calls == [
        f"--workdir {PRODUCTION_DIR} config validate --resolve-env {redirects}",
        f"--workdir {PRODUCTION_DIR} config push --remote={REF} {redirects}",
    ]


def test_db_always_targets_the_remote_and_previews_first(deploy):
    result, calls = deploy("db", BASE_ENV)

    assert result.returncode == 0, result.stderr
    assert [c.removesuffix(" redirects=") for c in calls] == [
        f"--workdir {ROOT} db push --remote={REF} --dry-run",
        f"--workdir {ROOT} db push --remote={REF}",
    ]


def test_verify_ignores_undeclared_settings(deploy):
    result, _ = deploy(
        "verify", AUTH_ENV, changes=[{"path": ["api"], "declared": False}]
    )

    assert result.returncode == 0, result.stderr


def test_verify_fails_on_a_declared_difference(deploy):
    result, _ = deploy(
        "verify",
        AUTH_ENV,
        changes=[{"path": ["auth", "site_url"], "declared": True}],
    )

    assert result.returncode == 1
    assert "auth.site_url" in result.stderr


def test_verify_fails_when_auth_cannot_be_read(deploy):
    result, _ = deploy("verify", AUTH_ENV, present=())

    assert result.returncode == 1


def test_unknown_command_runs_nothing(deploy):
    result, calls = deploy("reset", AUTH_ENV)

    assert result.returncode == 2
    assert calls == []

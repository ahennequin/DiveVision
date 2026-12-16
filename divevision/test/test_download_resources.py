"""`download_resources.sh` keeps a download only when its checksum matches.

`wget` is replaced by a shell function, so nothing is fetched.
"""

import hashlib
import subprocess
from pathlib import Path

import pytest

from divevision.src.models.u_shape_model import CHECKPOINT_PATH, CHECKPOINT_SHA256

SCRIPT = Path(__file__).parents[2] / "download_resources.sh"
CONTENT = "fake weights"
# Stands in for `wget -O <file> <url>`.
FAKE_WGET = f'wget() {{ printf %s "{CONTENT}" > "$2"; }}'


def _run(commands, cwd):
    return subprocess.run(
        ["bash", "-c", f'source "$1"; {commands}', "bash", str(SCRIPT)],
        cwd=cwd,
        capture_output=True,
        text=True,
    )


def test_a_download_with_the_expected_checksum_is_kept(tmp_path):
    expected = hashlib.sha256(CONTENT.encode()).hexdigest()

    result = _run(
        f"{FAKE_WGET}; download_verified url weights/model.pth {expected}", tmp_path
    )

    assert result.returncode == 0, result.stderr
    assert (tmp_path / "weights" / "model.pth").read_text() == CONTENT
    assert list((tmp_path / "weights").iterdir()) == [tmp_path / "weights/model.pth"]


@pytest.mark.parametrize(
    "fake_wget",
    [FAKE_WGET, 'wget() { printf partial > "$2"; return 1; }'],
    ids=["mismatch", "failed-download"],
)
def test_a_bad_download_is_deleted(tmp_path, fake_wget):
    result = _run(
        f"{fake_wget}; download_verified url model.pth {'0' * 64}", tmp_path
    )

    assert result.returncode != 0
    assert list(tmp_path.iterdir()) == []


def test_the_script_fetches_the_checkpoint_the_app_pins(tmp_path):
    result = _run(
        'download_verified() { echo "$2 $3"; }; download_u_shape_transformer_resources',
        tmp_path,
    )

    assert result.stdout.split() == [CHECKPOINT_PATH, CHECKPOINT_SHA256]

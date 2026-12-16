"""Re-estimate the U-Shape model's BatchNorm statistics and save the served state dict.

The upstream checkpoint only works in training mode: in eval mode its stored
BatchNorm statistics score below the untouched photo. This resets them and
takes their cumulative average over a fixed set of LSUI Degraded Images, with
dropout off, so the model can serve in eval mode: deterministic, and
independent of what else is in the batch. No weight is trained.

Run from the repository root, with the upstream checkpoint and LSUI in place:

    python -m divevision.src.recalibrate_u_shape

The result is what the app and the benchmark load, and what is published as a
release asset; `CHECKPOINT_SHA256` pins that file, and U-Shape refuses to load any
other. The bytes can differ on another CPU or PyTorch version, so change the pin
only together with the asset.
"""

import argparse
import hashlib
import io
import logging
import random
from collections.abc import Iterable, Sequence
from pathlib import Path

import torch
from PIL import Image
from torch.nn.modules.batchnorm import _BatchNorm

from divevision.src.models.u_shape_model import (
    CHECKPOINT_PATH,
    CHECKPOINT_SHA256,
    SOURCE_CHECKPOINT_PATH,
    SOURCE_CHECKPOINT_SHA256,
    UShapeModelWrapper,
)

CALIBRATION_DIR = "divevision/data/LSUI/input"
CALIBRATION_SIZE = 400
CALIBRATION_SEED = 1
BATCH_SIZE = 8


def sha256_of(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def calibration_images(directory: Path) -> list[Path]:
    """The fixed, seeded choice of calibration photos, in the order they are used."""
    images = sorted(directory.glob("*.jpg"))
    if len(images) < CALIBRATION_SIZE:
        raise SystemExit(
            f"Need {CALIBRATION_SIZE} JPEG images in {directory}, found {len(images)}"
        )
    return random.Random(CALIBRATION_SEED).sample(images, CALIBRATION_SIZE)


def load_batches(
    model: UShapeModelWrapper, paths: Sequence[Path]
) -> Iterable[torch.Tensor]:
    for start in range(0, len(paths), BATCH_SIZE):
        images = []
        for path in paths[start : start + BATCH_SIZE]:
            with Image.open(path) as image:
                images.append(image.convert("RGB"))
        yield model.preprocessing(images)


def recalibrate(model: UShapeModelWrapper, batches: Iterable[torch.Tensor]) -> None:
    """Replace `model`'s BatchNorm statistics with their average over `batches`."""
    batch_norms = [m for m in model.modules() if isinstance(m, _BatchNorm)]
    for batch_norm in batch_norms:
        batch_norm.reset_running_stats()
        batch_norm.momentum = None  # cumulative average

    model.eval()  # dropout off
    for batch_norm in batch_norms:
        batch_norm.train()  # only BatchNorm collects statistics
    with torch.no_grad():
        for batch in batches:
            model.forward(batch)
    model.eval()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", type=Path, default=Path(SOURCE_CHECKPOINT_PATH))
    parser.add_argument("--calibration-dir", type=Path, default=Path(CALIBRATION_DIR))
    parser.add_argument("--output", type=Path, default=Path(CHECKPOINT_PATH))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    if not args.source.is_file():
        raise SystemExit(f"Source checkpoint not found: {args.source}")
    source_sha256 = sha256_of(args.source)
    if source_sha256 != SOURCE_CHECKPOINT_SHA256:
        raise SystemExit(
            f"Unexpected source checkpoint {args.source}: sha256 {source_sha256}, "
            f"expected {SOURCE_CHECKPOINT_SHA256}"
        )

    # Floating-point sums depend on how they are split across threads.
    torch.set_num_threads(1)
    paths = calibration_images(args.calibration_dir)
    model = UShapeModelWrapper(
        checkpoint_path=str(args.source), checkpoint_sha256=SOURCE_CHECKPOINT_SHA256
    )
    recalibrate(model, load_batches(model, paths))

    # Serialised to memory first: saving to a path embeds its name in the file.
    buffer = io.BytesIO()
    torch.save(model.model_implementation.state_dict(), buffer)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(buffer.getvalue())

    output_sha256 = sha256_of(args.output)
    logging.info("Wrote %s\nsha256 %s", args.output, output_sha256)
    if output_sha256 != CHECKPOINT_SHA256:
        logging.warning("This differs from the pinned sha256 %s", CHECKPOINT_SHA256)


if __name__ == "__main__":
    main()

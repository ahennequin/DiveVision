"""The U-Shape inference protocol: deterministic, and at the measured quality.

Most tests here run without the checkpoint (`checkpoint_path=None`: random
weights are enough to show that dropout is off and batches don't interact).
The PSNR floor needs the served checkpoint (`./download_resources.sh`) and
skips without it; point `DIVEVISION_U_SHAPE_CHECKPOINT` at a copy kept
outside the default path.
"""

import hashlib
import io
import os
import pickle
from collections import defaultdict
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import torch
from PIL import Image
from skimage.metrics import peak_signal_noise_ratio

from divevision.src import recalibrate_u_shape, test as benchmark
from divevision.src.app.enhancement import enhance_image
from divevision.src.metrics.abstract_metric import AbstractMetric
from divevision.src.models.u_shape_model import (
    CHECKPOINT_PATH,
    CHECKPOINT_SHA256,
    UShapeModelWrapper,
)

RESOURCES = Path(__file__).parent / "resources"
SERVED_CHECKPOINT = Path(
    os.environ.get("DIVEVISION_U_SHAPE_CHECKPOINT", CHECKPOINT_PATH)
)


@pytest.fixture(scope="module")
def model():
    return UShapeModelWrapper(checkpoint_path=None)


def _sample(number: int) -> bytes:
    return (RESOURCES / f"lsui_sample_{number}.jpg").read_bytes()


def _batch(model, *numbers: int) -> torch.Tensor:
    return model.preprocessing(
        [Image.open(io.BytesIO(_sample(n))).convert("RGB") for n in numbers]
    )


def test_same_photo_twice_gives_identical_bytes(model):
    assert enhance_image(model, _sample(19)) == enhance_image(model, _sample(19))


def test_output_does_not_depend_on_the_rest_of_the_batch(model):
    with torch.no_grad():
        alone = model.forward(_batch(model, 19))
        batched = model.forward(_batch(model, 19, 1226))

    torch.testing.assert_close(batched[:1], alone, atol=1e-4, rtol=1e-4)


@pytest.mark.parametrize("orientation, size", [(1, (640, 360)), (6, (360, 640))])
def test_enhanced_image_has_the_originals_size(model, orientation, size):
    exif = Image.Exif()
    exif[0x0112] = orientation
    buffer = io.BytesIO()
    Image.open(io.BytesIO(_sample(19))).save(buffer, "JPEG", exif=exif)

    enhanced = Image.open(io.BytesIO(enhance_image(model, buffer.getvalue())))

    assert enhanced.size == size


def test_predict_returns_the_models_input_size(model):
    image = Image.open(io.BytesIO(_sample(19))).convert("RGB")

    (enhanced,) = model.predict(image)

    assert image.size == (640, 360)
    assert enhanced.size == (256, 256)


def test_predict_does_not_track_gradients(model):
    assert torch.is_grad_enabled()
    seen = []
    hook = model.model_implementation.Conv1.register_forward_hook(
        lambda *_: seen.append(torch.is_grad_enabled())
    )
    try:
        model.predict(Image.open(io.BytesIO(_sample(19))).convert("RGB"))
    finally:
        hook.remove()

    assert seen == [False]


def test_normalize_output_stretches_each_image_to_the_unit_range(model):
    batch = torch.stack(
        [
            torch.linspace(-0.5, 1.5, 3 * 4 * 4).reshape(3, 4, 4),
            torch.linspace(0.2, 0.4, 3 * 4 * 4).reshape(3, 4, 4),
        ]
    )

    normalized = model.normalize_output(batch)

    assert normalized.amin(dim=(1, 2, 3)).tolist() == [0.0, 0.0]
    assert normalized.amax(dim=(1, 2, 3)).tolist() == [1.0, 1.0]


def test_normalize_output_keeps_a_flat_image_finite(model):
    normalized = model.normalize_output(torch.full((3, 4, 4), 0.25))

    torch.testing.assert_close(normalized, torch.full((3, 4, 4), 0.25))


class _Payload:
    """Anything a pickle could carry besides tensors."""


def test_checkpoint_is_loaded_with_weights_only(tmp_path):
    checkpoint = tmp_path / "malicious.pth"
    torch.save({"payload": _Payload()}, checkpoint)

    with pytest.raises(pickle.UnpicklingError):
        UShapeModelWrapper(
            checkpoint_path=str(checkpoint), checkpoint_sha256=_sha256(checkpoint)
        )


def test_a_missing_checkpoint_is_an_error_not_random_weights(tmp_path):
    missing = tmp_path / "generator_795_bn_recalibrated.pth"

    with pytest.raises(FileNotFoundError, match="download_resources.sh") as error:
        UShapeModelWrapper(checkpoint_path=str(missing))

    assert str(missing) in str(error.value)


def _sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_a_checkpoint_with_the_wrong_hash_is_refused(tmp_path):
    checkpoint = tmp_path / "generator_795_bn_recalibrated.pth"
    checkpoint.write_bytes(b"not the served weights")

    with pytest.raises(ValueError, match="download_resources.sh") as error:
        UShapeModelWrapper(checkpoint_path=str(checkpoint))

    message = str(error.value)
    assert str(checkpoint) in message
    assert _sha256(checkpoint) in message
    assert CHECKPOINT_SHA256 in message


def test_a_checkpoint_with_the_expected_hash_is_loaded(tmp_path):
    expected = torch.nn.Linear(2, 2)
    checkpoint = tmp_path / "small.pth"
    torch.save(expected.state_dict(), checkpoint)
    model = UShapeModelWrapper(checkpoint_path=None)
    # A tiny stand-in for the network, so the fake file stays small.
    model.model_implementation = torch.nn.Linear(2, 2)
    model.checkpoint_path = str(checkpoint)
    model.checkpoint_sha256 = _sha256(checkpoint)

    model.load_checkpoint(torch.device("cpu"))

    torch.testing.assert_close(model.model_implementation.weight, expected.weight)


def test_recalibrate_rebuilds_batch_norm_statistics_and_leaves_eval_mode():
    torch.manual_seed(0)
    model = UShapeModelWrapper(checkpoint_path=None)
    batches = [_batch(model, 19, 1226), _batch(model, 1226, 19)]

    recalibrate_u_shape.recalibrate(model, batches)

    batch_norms = [
        module
        for module in model.modules()
        if isinstance(module, torch.nn.modules.batchnorm._BatchNorm)
    ]
    assert batch_norms
    assert {int(bn.num_batches_tracked) for bn in batch_norms} == {len(batches)}
    assert not any(module.training for module in model.modules())


def test_recalibration_refuses_an_unexpected_source_checkpoint(tmp_path):
    source = tmp_path / "other.pth"
    source.write_bytes(b"not the upstream checkpoint")
    output = tmp_path / "out.pth"

    with pytest.raises(SystemExit, match="sha256"):
        recalibrate_u_shape.main(["--source", str(source), "--output", str(output)])

    assert not output.exists()


class _RecordingMetric(AbstractMetric):
    name = "recording"

    def __init__(self):
        self.outputs = []

    def compute(self, enhanced_image, reference_image):
        self.outputs.append(enhanced_image)
        return torch.zeros(len(enhanced_image))


class _TwoImageDataset(torch.utils.data.Dataset):
    name = "two-images"

    def __init__(self, transform):
        self.transform = transform

    def __len__(self):
        return 2

    def __getitem__(self, idx):
        image = Image.open(io.BytesIO(_sample((19, 1226)[idx]))).convert("RGB")
        return self.transform(image), self.transform(image)


def test_benchmark_scores_the_same_output_the_app_serves(model, monkeypatch):
    run = SimpleNamespace(info=SimpleNamespace(run_id="run"))
    monkeypatch.setattr(
        benchmark,
        "mlflow",
        SimpleNamespace(
            set_experiment=lambda *a, **k: None,
            start_run=lambda: run,
            end_run=lambda: None,
            log_metrics=lambda *a, **k: None,
            log_params=lambda *a, **k: None,
        ),
    )
    metric = _RecordingMetric()

    benchmark.run_benchmark([model], [_TwoImageDataset], [metric])

    (scored,) = metric.outputs
    with torch.no_grad():
        expected = model.normalize_output(model.forward(_batch(model, 19, 1226)))
    torch.testing.assert_close(scored, expected, atol=1e-4, rtol=1e-4)


@pytest.fixture(scope="module")
def served_model():
    if not SERVED_CHECKPOINT.is_file():
        pytest.skip(f"served U-Shape checkpoint not found at {SERVED_CHECKPOINT}")
    return UShapeModelWrapper(checkpoint_path=str(SERVED_CHECKPOINT))


# Measured at 640x360 on the served JPEG: 19 -> 22.17 dB (untouched 13.24),
# 1226 -> 24.80 dB (untouched 15.80). The floors also fail on training mode or on
# clipping instead of min-max.
@pytest.mark.parametrize("number, floor_db", [(19, 21.6), (1226, 24.3)])
def test_psnr_floor_on_the_bundled_lsui_samples(served_model, number, floor_db):
    reference = Image.open(RESOURCES / f"lsui_reference_{number}.jpg").convert("RGB")
    expected = np.asarray(reference, dtype=np.float32) / 255

    enhanced = Image.open(
        io.BytesIO(enhance_image(served_model, _sample(number)))
    ).convert("RGB")
    actual = np.asarray(enhanced, dtype=np.float32) / 255

    assert peak_signal_noise_ratio(expected, actual, data_range=1) >= floor_db

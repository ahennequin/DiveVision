"""The single place the app turns an uploaded photo into an Enhanced Image.

The arq worker loads the model once (`load_model`) and calls `enhance_image`
for every job. Model imports stay inside `load_model` so the API process,
which imports `MODEL_NAME` from here, never pulls in PyTorch or loads weights.
"""

import io
from typing import TYPE_CHECKING

from PIL import Image, ImageOps, UnidentifiedImageError

if TYPE_CHECKING:
    from divevision.src.models.abstract_model import AbstractModel

# Must match `UShapeModelWrapper.name`; model choice is out of scope for now.
MODEL_NAME = "U-Shape"

ENHANCED_CONTENT_TYPE = "image/jpeg"
ENHANCED_EXTENSION = "jpg"
# Longest side of the Enhanced Image; a larger Original is scaled down to it.
MAX_LONG_EDGE = 4096
JPEG_QUALITY = 90
# Longest side of the thumbnail the gallery shows in place of the Enhanced Image.
THUMBNAIL_LONG_EDGE = 512
THUMBNAIL_QUALITY = 80
# Longest side of the preview the Photo screen shows in place of the full-size
# images (about 300 kB), which it only loads when the User downloads or shares them.
PREVIEW_LONG_EDGE = 1600
PREVIEW_QUALITY = 80


class UnreadableImageError(Exception):
    """The uploaded bytes could not be decoded as an image."""


def load_model() -> "AbstractModel":
    """Load the Enhancement Model the app serves; raises if its checkpoint is missing or altered."""
    from divevision.src.models import AbstractModel

    return AbstractModel.get_model(MODEL_NAME)


def _transfer_residual(model: "AbstractModel", degraded: Image.Image) -> Image.Image:
    """Apply the change the model makes at its input size to the full-size `degraded`.

    The model only sees a small square copy, so its output has lost the photo's
    detail and shape. Adding the upsampled difference between that output and its
    input to `degraded` keeps both. Relies on the input and the normalised output
    being RGB in [0, 1], as U-Shape's are.
    """
    import numpy as np
    import torch

    with torch.no_grad():
        model_input = model.preprocessing(degraded)
        model_output = model.normalize_output(model.forward(model_input))
    change = (model_output.reshape(model_input.shape) - model_input).permute(1, 2, 0)

    pixels = np.array(degraded)
    # One channel at a time, to bound memory on large photos.
    for channel in range(3):
        correction = Image.fromarray(change[..., channel].numpy()).resize(
            degraded.size, Image.Resampling.BICUBIC
        )
        corrected = pixels[..., channel] + np.asarray(correction) * 255
        pixels[..., channel] = np.rint(corrected).clip(0, 255)
    return Image.fromarray(pixels)


def enhance_image(model: "AbstractModel", original: bytes) -> bytes:
    """Run `model` on an uploaded photo's bytes and return the Enhanced Image as JPEG.

    The Enhanced Image has the Original's size as displayed (EXIF orientation
    applied), scaled down if its long edge exceeds `MAX_LONG_EDGE`. None of the
    Original's EXIF, and so no GPS position, is carried over.
    """
    try:
        with Image.open(io.BytesIO(original)) as image:
            # The colour profile says how to read the pixels, which are kept as
            # they are. A non-RGB profile would not fit the RGB output.
            icc_profile = (
                image.info.get("icc_profile") if image.mode in ("RGB", "RGBA") else None
            )
            # Phone photos are often stored sideways with an EXIF orientation
            # tag, and PNGs may carry an alpha channel the 3-channel model rejects.
            degraded = ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as e:
        raise UnreadableImageError(str(e)) from e
    # Only ever scales down, keeping the aspect ratio.
    degraded.thumbnail((MAX_LONG_EDGE, MAX_LONG_EDGE), Image.Resampling.LANCZOS)

    buffer = io.BytesIO()
    _transfer_residual(model, degraded).save(
        buffer, "JPEG", quality=JPEG_QUALITY, icc_profile=icc_profile
    )
    return buffer.getvalue()


def _jpeg_copy(
    image: Image.Image, icc_profile: bytes | None, long_edge: int, quality: int
) -> bytes:
    """A JPEG copy of `image` with its long edge at most `long_edge`, and no EXIF."""
    copy = image.convert("RGB")
    # Only ever scales down: a smaller image keeps its size.
    copy.thumbnail((long_edge, long_edge), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    copy.save(buffer, "JPEG", quality=quality, icc_profile=icc_profile)
    return buffer.getvalue()


def _jpeg_thumbnail(image: Image.Image, icc_profile: bytes | None) -> bytes:
    return _jpeg_copy(image, icc_profile, THUMBNAIL_LONG_EDGE, THUMBNAIL_QUALITY)


def _jpeg_preview(image: Image.Image, icc_profile: bytes | None) -> bytes:
    return _jpeg_copy(image, icc_profile, PREVIEW_LONG_EDGE, PREVIEW_QUALITY)


def make_thumbnail(enhanced: bytes) -> bytes:
    """Return a small JPEG copy of the Enhanced Image `enhanced`, for the gallery.

    Made from the Enhanced Image, which already has the Original's orientation
    applied and no EXIF, so the thumbnail matches it and carries no metadata
    either.
    """
    with Image.open(io.BytesIO(enhanced)) as image:
        return _jpeg_thumbnail(image, image.info.get("icc_profile"))


def make_original_thumbnail(original: bytes) -> bytes:
    """Return a small JPEG copy of the uploaded `original`, for the gallery.

    Shown while the photo is not (or never will be) enhanced. The Original's
    EXIF orientation is applied and the rest of its EXIF, GPS position
    included, is dropped: the saved JPEG carries only the colour profile.
    """
    with Image.open(io.BytesIO(original)) as image:
        icc_profile = (
            image.info.get("icc_profile") if image.mode in ("RGB", "RGBA") else None
        )
        return _jpeg_thumbnail(ImageOps.exif_transpose(image), icc_profile)


def make_preview(enhanced: bytes) -> bytes:
    """Return a ~1600 px JPEG copy of the Enhanced Image `enhanced`, for the Photo screen.

    Like `make_thumbnail`, made from the Enhanced Image, so it matches its
    orientation and carries no metadata.
    """
    with Image.open(io.BytesIO(enhanced)) as image:
        return _jpeg_preview(image, image.info.get("icc_profile"))


def make_original_preview(original: bytes) -> bytes:
    """Return a ~1600 px JPEG copy of the uploaded `original`, for the Photo screen.

    Like `make_original_thumbnail`: the EXIF orientation is applied and the rest
    of the EXIF, GPS position included, is dropped.
    """
    with Image.open(io.BytesIO(original)) as image:
        icc_profile = (
            image.info.get("icc_profile") if image.mode in ("RGB", "RGBA") else None
        )
        return _jpeg_preview(ImageOps.exif_transpose(image), icc_profile)

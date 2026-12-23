"""Capture date and GPS position read from an uploaded Original's EXIF.

Both are best effort: a photo without them, or with EXIF that cannot be read,
yields `None` fields and never an error. The Enhanced Image and the thumbnail
carry none of this (see `enhancement.py`); it lives only on the `photos` row.
"""

import io
import logging
import math
from dataclasses import dataclass
from datetime import datetime

from PIL import Image

logger = logging.getLogger(__name__)

_EXIF_IFD = 0x8769
_GPS_IFD = 0x8825
_DATETIME_ORIGINAL = 0x9003
_DATETIME_DIGITIZED = 0x9004
_GPS_LATITUDE_REF, _GPS_LATITUDE = 1, 2
_GPS_LONGITUDE_REF, _GPS_LONGITUDE = 3, 4


@dataclass(frozen=True)
class PhotoMetadata:
    """`captured_at` is the camera's local time as an ISO string, no zone."""

    captured_at: str | None = None
    latitude: float | None = None
    longitude: float | None = None

    def as_row(self) -> dict:
        return {
            "captured_at": self.captured_at,
            "latitude": self.latitude,
            "longitude": self.longitude,
        }


def _parse_captured_at(value) -> str | None:
    if isinstance(value, bytes):
        value = value.decode("ascii", "ignore")
    if not isinstance(value, str):
        return None
    try:
        # EXIF writes "YYYY:MM:DD HH:MM:SS"; anything after is not a date.
        return datetime.strptime(
            value.strip("\x00 ")[:19], "%Y:%m:%d %H:%M:%S"
        ).isoformat()
    except ValueError:
        return None


def _coordinate(values, ref, negative_ref: str, limit: float) -> float | None:
    degrees, minutes, seconds = (float(v) for v in values)
    if isinstance(ref, bytes):
        ref = ref.decode("ascii", "ignore")
    ref = str(ref).strip("\x00 ").upper()
    if ref not in (negative_ref, {"S": "N", "W": "E"}[negative_ref]):
        return None
    result = degrees + minutes / 60 + seconds / 3600
    if not math.isfinite(result) or not 0 <= result <= limit:
        return None
    return -result if ref == negative_ref else result


def _parse_position(gps: dict) -> tuple[float, float] | None:
    try:
        latitude = _coordinate(gps[_GPS_LATITUDE], gps[_GPS_LATITUDE_REF], "S", 90)
        longitude = _coordinate(gps[_GPS_LONGITUDE], gps[_GPS_LONGITUDE_REF], "W", 180)
    except (KeyError, TypeError, ValueError, ZeroDivisionError):
        return None
    if latitude is None or longitude is None:
        return None
    return latitude, longitude


def extract_metadata(original: bytes) -> PhotoMetadata:
    """Read the capture date and GPS position of `original`; never raises."""
    try:
        with Image.open(io.BytesIO(original)) as image:
            exif = image.getexif()
            exif_ifd = exif.get_ifd(_EXIF_IFD)
            gps = exif.get_ifd(_GPS_IFD)
    except Exception:  # EXIF is untrusted input; Pillow raises many types on it
        logger.warning("Could not read the EXIF of an upload", exc_info=True)
        return PhotoMetadata()

    captured_at = None
    for tag in (_DATETIME_ORIGINAL, _DATETIME_DIGITIZED):
        captured_at = _parse_captured_at(exif_ifd.get(tag))
        if captured_at:
            break
    position = _parse_position(gps)
    return PhotoMetadata(
        captured_at=captured_at,
        latitude=position[0] if position else None,
        longitude=position[1] if position else None,
    )

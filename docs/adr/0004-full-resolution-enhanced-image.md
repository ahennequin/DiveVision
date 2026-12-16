# Enhanced Images at the Original's resolution by residual transfer

U-Shape only accepts 256×256 input (learned positional encodings), so the app returned a 256×256
square whatever was uploaded, and tiling or feeding it larger images is not an option. The worker
now applies the change the model made at 256×256 to the full-size Original:
`original + bicubic_upsample(enhanced_256 - original_256)`, clipped. The Enhanced Image is stored as
a JPEG without EXIF (PNG would be 15-25 MB for a 12 MP photo), and the long edge is capped
(`ENHANCED_MAX_LONG_EDGE`) to bound the worker's memory and the stored size.

Measured on 60 UIEB pairs at native resolution (up to 1800×1350), against the Reference Image:

| Output | PSNR (dB) | SSIM | Sharpness (Original = 100) |
|---|---|---|---|
| Original, untouched | 17.57 | 0.791 | 100 |
| 256×256 output scaled back up | 19.65 | 0.658 | 14 |
| Residual transfer | 20.60 | 0.801 | 102 |
| Residual transfer, as served (JPEG quality 90) | 20.57 | 0.791 | 102 |

Upscaling the 256×256 output loses the photo's detail; transferring the ratio instead of the
difference scored lower in the prototype (20.28 dB) and over-sharpens.

The colour correction is only as fine as 256×256: the model cannot react to detail smaller than
that. An RGB Original's ICC colour profile is kept, since its pixel values are.

Photos enhanced earlier keep their 256×256 PNG. Nothing is migrated: clients read each row's
`processed_path`, the bucket accepts both types, and deleting a Photo removes both the `.jpg` and
the `.png` path.

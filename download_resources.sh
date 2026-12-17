#!/bin/bash -x
set -euo pipefail

# Download $1 to $2, and keep it only if its sha256 is $3.
function download_verified () {
    local url=$1 destination=$2 expected=$3 actual
    local partial="$destination.part"

    mkdir -p "$(dirname "$destination")"
    if ! wget -O "$partial" "$url"; then
        rm -f "$partial"
        echo "Download failed: $url" >&2
        return 1
    fi
    actual=$(sha256sum "$partial" | cut -d ' ' -f 1)
    if [[ "$actual" != "$expected" ]]; then
        rm -f "$partial"
        echo "Checksum mismatch for $url: got $actual, expected $expected. File deleted." >&2
        return 1
    fi
    mv "$partial" "$destination"
}

function download_u_shape_transformer_resources () {
    # The served weights: the upstream checkpoint with re-estimated BatchNorm statistics.
    # The checksum is CHECKPOINT_SHA256 in divevision/src/models/u_shape_model.py.
    download_verified \
        https://github.com/ahennequin/DiveVision/releases/download/ushape-bn-recalibrated-v1/generator_795_bn_recalibrated.pth \
        divevision/models/UShapeTransformer/saved_models/G/generator_795_bn_recalibrated.pth \
        a5c24c29388f27c90940b47600d07d1c6ee06c9586faae53f6853f0d8fd38eb9
}

function download_cevae_resources () {
    # Metrics parameters
    download_verified \
        https://raw.githubusercontent.com/xinntao/EDVR/master/basicsr/metrics/niqe_pris_params.npz \
        divevision/models/CEVAE/metrics/niqe_pris_params.npz \
        2a7c182a68c9e7f1b2e2e5ec723279d6f65d912b6fcaf37eb2bf03d7367c4296

    # Model weights
    download_verified \
        https://github.com/ahennequin/DiveVision/releases/download/cevae-checkpoint-v1/lsui-cevae-epoch119.ckpt \
        divevision/models/CEVAE/lsui-cevae-epoch119.ckpt \
        8124eb58d8f0259649ddf25b013d18e4acf9c1a2e830a9a0aee9055c65543d18
}

# Sourcing the script only defines the functions (used by the tests).
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    download_u_shape_transformer_resources
    download_cevae_resources
fi

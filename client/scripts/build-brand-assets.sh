#!/usr/bin/env bash
# Renders the app icon, adaptive icon, splash and favicon PNGs from the SVG sources in
# assets/brand/ (the mark of design report 5.3). Needs `rsvg-convert` (librsvg). The PNGs are
# committed, so this only runs when the mark changes.
set -euo pipefail
cd "$(dirname "$0")/.."

render() { # source name, output path, size
  rsvg-convert --width "$3" --height "$3" "assets/brand/$1.svg" --output "$2"
}

render icon assets/icon.png 1024
render android-foreground assets/android-icon-foreground.png 1024
render android-background assets/android-icon-background.png 1024
render android-monochrome assets/android-icon-monochrome.png 1024
render splash-icon assets/splash-icon.png 1024
render splash-icon-dark assets/splash-icon-dark.png 1024
render favicon assets/favicon.png 96

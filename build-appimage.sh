#!/bin/bash
set -e

PLUGINS=(
    aiff alsa apetag app audioconvert audiofx audioparsers audioresample autodetect
    coreelements faad flac gio id3demux interleave isomp4 libav mpg123 ogg opus
    opusparse playback pulseaudio typefindfunctions volume vorbis wavparse
)

SYSTEM_PLUGINS_DIR="${SYSTEM_PLUGINS_DIR:-/usr/lib/$(uname -m)-linux-gnu/gstreamer-1.0}"
GSTREAMER_PLUGINS_DIR="$(mktemp -d)"
export GSTREAMER_PLUGINS_DIR
trap 'rm -rf "$GSTREAMER_PLUGINS_DIR"' EXIT

for plugin in "${PLUGINS[@]}"; do
    cp "$SYSTEM_PLUGINS_DIR/libgst$plugin.so" "$GSTREAMER_PLUGINS_DIR/"
done

pnpm exec tauri "$@"

#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)/restored"

(cd "$SCRIPT_DIR" && sha256sum -c PARTS_SHA256SUMS.txt)

mkdir -p "$OUT_DIR"
LC_ALL=C cat "$SCRIPT_DIR"/vendor_boot_twrp_s6205.tar.gz.part* | tar -xzf - -C "$OUT_DIR"
LC_ALL=C cat "$SCRIPT_DIR"/vendor_boot_fox_s6205.tar.gz.part* | tar -xzf - -C "$OUT_DIR"
LC_ALL=C cat "$SCRIPT_DIR"/vendor_boot_stockmod_s6205.tar.gz.part* | tar -xzf - -C "$OUT_DIR"
LC_ALL=C cat "$SCRIPT_DIR"/boot_a_volup_s6205.tar.gz.part* | tar -xzf - -C "$OUT_DIR"
cp "$SCRIPT_DIR"/s6205_volup_recovery_module.zip "$SCRIPT_DIR"/volup_recovery.sh "$OUT_DIR"/

(cd "$OUT_DIR" && sha256sum -c "$SCRIPT_DIR/SHA256SUMS.txt")
echo "Restored to: $OUT_DIR"
ls -lh "$OUT_DIR"

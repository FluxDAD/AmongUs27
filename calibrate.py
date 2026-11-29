#!/usr/bin/env python3
"""Kalibrierungs-Tool: Zieht einen ADB-Screenshot und zeichnet ein 100px-Koordinatenraster."""

from __future__ import annotations

import argparse
import io
import json
from pathlib import Path
import subprocess
import sys
from typing import Any, Dict

from PIL import Image, ImageDraw, ImageFont


def load_config(config_path: Path) -> Dict[str, Any]:
    if not config_path.exists():
        return {}
    return json.loads(config_path.read_text(encoding="utf-8"))


def capture_adb_screenshot(adb_serial: str | None = None) -> bytes:
    cmd = ["adb"]
    if adb_serial:
        cmd.extend(["-s", adb_serial])
    cmd.extend(["exec-out", "screencap", "-p"])
    proc = subprocess.run(cmd, capture_output=True, check=False)
    if proc.returncode != 0 or not proc.stdout:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(
            f"ADB Screenshot fehlgeschlagen (Code {proc.returncode}): {err or 'keine Ausgabe'}"
        )
    return proc.stdout


def draw_calibration_grid(
    image: Image.Image,
    config: Dict[str, Any] | None = None,
    step: int = 100,
) -> Image.Image:
    base = image.convert("RGBA")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default()
    width, height = base.size

    # Feines 50px-Hilfsraster
    half_step = max(25, step // 2)
    for x in range(half_step, width, half_step):
        if x % step != 0:
            draw.line([(x, 0), (x, height)], fill=(255, 255, 255, 55), width=1)
    for y in range(half_step, height, half_step):
        if y % step != 0:
            draw.line([(0, y), (width, y)], fill=(255, 255, 255, 55), width=1)

    # Haupt-100px-Raster mit kontrastreichen Labels
    for x in range(0, width, step):
        draw.line([(x, 0), (x, height)], fill=(0, 230, 255, 190), width=2)
        label = str(x)
        draw.rectangle([x + 2, 2, x + 36, 18], fill=(0, 0, 0, 200))
        draw.text((x + 5, 4), label, fill=(0, 255, 255, 255), font=font)

    for y in range(0, height, step):
        draw.line([(0, y), (width, y)], fill=(0, 230, 255, 190), width=2)
        label = str(y)
        draw.rectangle([2, y + 2, 38, y + 18], fill=(0, 0, 0, 200))
        draw.text((5, y + 4), label, fill=(255, 235, 59, 255), font=font)

    # Vorhandene Koordinaten aus config.json einzeichnen
    coords = (config or {}).get("coordinates", {})
    for name, point in coords.items():
        if not isinstance(point, dict) or "x" not in point or "y" not in point:
            continue
        px = int(point["x"])
        py = int(point["y"])
        r = 10
        draw.ellipse(
            [(px - r, py - r), (px + r, py + r)],
            outline=(255, 64, 129, 255),
            width=3,
        )
        draw.line([(px - 16, py), (px + 16, py)], fill=(255, 64, 129, 255), width=2)
        draw.line([(px, py - 16), (px, py + 16)], fill=(255, 64, 129, 255), width=2)
        tag = f"{name} ({px},{py})"
        box_w = max(80, len(tag) * 6 + 10)
        tx = min(px + 12, max(4, width - box_w - 4))
        ty = max(4, py - 20)
        draw.rectangle([tx, ty, tx + box_w, ty + 16], fill=(20, 20, 20, 220))
        draw.text((tx + 4, ty + 3), tag, fill=(255, 128, 171, 255), font=font)

    combined = Image.alpha_composite(base, overlay)
    return combined.convert("RGB")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Erstellt einen Screenshot mit 100px-Koordinatenraster zur Kalibrierung."
    )
    parser.add_argument(
        "--config",
        default="config.json",
        help="Pfad zur config.json (Standard: config.json)",
    )
    parser.add_argument(
        "--output",
        default="calibration_grid.png",
        help="Ausgabedatei für das Rasterbild (Standard: calibration_grid.png)",
    )
    parser.add_argument(
        "--input",
        default=None,
        help="Optional: lokale PNG-Datei statt Live-ADB-Screenshot verwenden",
    )
    parser.add_argument(
        "--step",
        type=int,
        default=100,
        help="Rasterabstand in Pixeln (Standard: 100)",
    )
    args = parser.parse_args()

    config = load_config(Path(args.config))
    if args.input:
        img = Image.open(args.input)
    else:
        raw_png = capture_adb_screenshot(config.get("adb_serial"))
        img = Image.open(io.BytesIO(raw_png))

    grid_img = draw_calibration_grid(img, config=config, step=args.step)
    out_path = Path(args.output)
    grid_img.save(out_path)
    print(
        f"Kalibrierungsbild gespeichert: {out_path} ({grid_img.width}x{grid_img.height}px)"
    )
    print("Trage abgelesene Koordinaten in 'config.json' unter 'coordinates' ein.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

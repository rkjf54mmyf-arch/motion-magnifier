#!/usr/bin/env python3
# Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
"""Generate a loop-friendly limp-walker clip: 640x360, ~7s, dark bg.
Stick figure: torso + two legs. Right foot dips extra (asymmetric limp).
"""
import math
import struct
import subprocess
import sys
import zlib
from pathlib import Path

import numpy as np

W, H = 640, 360
FPS = 24
PERIOD = 24  # frames per walk cycle
CYCLES = 7
N = PERIOD * CYCLES  # 168 frames, 7.0s
OUT = Path("/workspace/motion-magnifier/sample_limp.mp4")


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def save_png(path: Path, rgb: np.ndarray) -> None:
    h, w = rgb.shape[:2]
    raw = b"".join(b"\x00" + rgb[i].tobytes() for i in range(h))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(raw, 9)))
        f.write(chunk(b"IEND", b""))


def draw_disk(img, cx, cy, r, color):
    h, w = img.shape[:2]
    x0 = max(0, int(cx - r - 1))
    x1 = min(w, int(cx + r + 2))
    y0 = max(0, int(cy - r - 1))
    y1 = min(h, int(cy + r + 2))
    yy, xx = np.ogrid[y0:y1, x0:x1]
    mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
    img[y0:y1, x0:x1][mask] = color


def draw_line(img, x0, y0, x1, y1, color, thickness=4):
    x0, y0, x1, y1 = float(x0), float(y0), float(x1), float(y1)
    n = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
    xs = np.linspace(x0, x1, n)
    ys = np.linspace(y0, y1, n)
    r = thickness * 0.55
    for x, y in zip(xs, ys):
        draw_disk(img, x, y, r, color)


def pose(t):
    """Return stick-figure joints for frame t. Right leg is the limp."""
    phase = 2 * math.pi * (t % PERIOD) / PERIOD
    hip_x = 320.0
    hip_y = 155.0
    ground = 292.0

    # Left (good) leg
    pl = phase
    lift_l = max(0.0, -math.cos(pl)) * 30.0
    lx = hip_x + 38.0 * math.sin(pl)
    ly = ground - lift_l

    # Right (limp) leg: opposite phase, shorter stride, extra stance dip, weaker lift
    pr = phase + math.pi
    lift_r = max(0.0, -math.cos(pr)) * 14.0
    dip_r = max(0.0, math.cos(pr)) * 34.0  # extra drop below ground = the limp
    rx = hip_x + 26.0 * math.sin(pr)
    ry = ground - lift_r + dip_r

    # Hip drops and leans toward bad side during limp stance
    hip_y += dip_r * 0.32
    hip_x += dip_r * 0.18

    head = (hip_x, hip_y - 62.0)
    # knees: midpoint with slight bend
    lk = ((hip_x + lx) * 0.5 + 6.0, (hip_y + ly) * 0.5 + 8.0)
    rk = ((hip_x + rx) * 0.5 - 6.0, (hip_y + ry) * 0.5 + 10.0)
    return {
        "head": head,
        "hip": (hip_x, hip_y),
        "lk": lk,
        "rk": rk,
        "lf": (lx, ly),
        "rf": (rx, ry),
        "dip": dip_r,
    }


def render(t):
    img = np.zeros((H, W, 3), dtype=np.uint8)
    img[:, :] = (12, 14, 22)
    # faint ground line
    img[298:302, 80:560] = (40, 44, 56)

    p = pose(t)
    body = (220, 228, 240)
    good = (120, 196, 255)
    limp = (255, 168, 64)

    hx, hy = p["hip"]
    hx0, hy0 = p["head"]
    draw_line(img, hx0, hy0 + 18, hx, hy, body, 5)
    draw_disk(img, hx0, hy0, 20, body)
    # left (good)
    draw_line(img, hx, hy, p["lk"][0], p["lk"][1], good, 4)
    draw_line(img, p["lk"][0], p["lk"][1], p["lf"][0], p["lf"][1], good, 4)
    draw_disk(img, p["lf"][0], p["lf"][1], 11, good)
    # right (limp) — thicker/orange so the bad step is obvious
    draw_line(img, hx, hy, p["rk"][0], p["rk"][1], limp, 5)
    draw_line(img, p["rk"][0], p["rk"][1], p["rf"][0], p["rf"][1], limp, 5)
    draw_disk(img, p["rf"][0], p["rf"][1], 13, limp)
    return img


def main():
    frames_dir = Path("/tmp/limp_frames")
    frames_dir.mkdir(parents=True, exist_ok=True)
    for t in range(N):
        save_png(frames_dir / f"f{t:04d}.png", render(t))

    cmd = [
        "ffmpeg", "-y", "-framerate", str(FPS),
        "-i", str(frames_dir / "f%04d.png"),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
        "-movflags", "+faststart",
        str(OUT),
    ]
    subprocess.check_call(cmd)
    print(f"wrote {OUT} ({N} frames, {N/FPS:.1f}s, {W}x{H})")


if __name__ == "__main__":
    main()

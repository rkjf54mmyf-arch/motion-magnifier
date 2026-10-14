#!/usr/bin/env python3
# Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
"""Headless proof: block-match two limp frames, warp so Strength multiplies
displacement (1x = original, 8x = eight times residual). Save original vs caricature.
"""
import struct
import subprocess
import zlib
from pathlib import Path

import numpy as np

ROOT = Path("/workspace/motion-magnifier")
FRAMES = Path("/tmp/limp_frames")
BLOCK = 16
SEARCH = 7
STRENGTH = 8.0  # displacement multiplier
T0, T1 = 8, 9
VAR_MIN = 20.0  # skip flat / empty blocks


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def save_png(path, rgb):
    h, w = rgb.shape[:2]
    raw = b"".join(b"\x00" + rgb[i].tobytes() for i in range(h))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(raw, 9)))
        f.write(chunk(b"IEND", b""))


def load_png(path):
    out = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]
    )
    return np.frombuffer(out, dtype=np.uint8).reshape(360, 640, 3).copy()


def luma(rgb):
    r = rgb[:, :, 0].astype(np.float32)
    g = rgb[:, :, 1].astype(np.float32)
    b = rgb[:, :, 2].astype(np.float32)
    return 0.299 * r + 0.587 * g + 0.114 * b


def block_match(prev, curr, block=BLOCK, search=SEARCH):
    """Forward flow (prev -> curr) per block. Flat blocks stay 0."""
    h, w = curr.shape
    gy, gx = h // block, w // block
    fx = np.zeros((gy, gx), np.float32)
    fy = np.zeros((gy, gx), np.float32)
    for by in range(gy):
        y = by * block
        for bx in range(gx):
            x = bx * block
            patch = curr[y : y + block, x : x + block]
            if patch.var() < VAR_MIN:
                continue
            # seed (0,0) so uniform/ties stay put
            best = np.abs(patch - prev[y : y + block, x : x + block]).sum()
            bdx = bdy = 0
            for dy in range(-search, search + 1):
                sy = y + dy
                if sy < 0 or sy + block > h:
                    continue
                for dx in range(-search, search + 1):
                    if dx == 0 and dy == 0:
                        continue
                    sx = x + dx
                    if sx < 0 or sx + block > w:
                        continue
                    ref = prev[sy : sy + block, sx : sx + block]
                    sad = np.abs(patch - ref).sum()
                    # tiny center bias
                    sad += 0.15 * (abs(dx) + abs(dy))
                    if sad < best:
                        best = sad
                        bdx, bdy = dx, dy
            # (bdx,bdy) = where curr patch sits in prev = backward. Forward = opposite.
            fx[by, bx] = -bdx
            fy[by, bx] = -bdy
    return fx, fy


def smooth(fx, fy):
    k = np.array([[1, 2, 1], [2, 4, 2], [1, 2, 1]], np.float32)
    k /= k.sum()
    px = np.pad(fx, 1, mode="edge")
    py = np.pad(fy, 1, mode="edge")
    outx = np.zeros_like(fx)
    outy = np.zeros_like(fy)
    for i in range(fx.shape[0]):
        for j in range(fx.shape[1]):
            outx[i, j] = (px[i : i + 3, j : j + 3] * k).sum()
            outy[i, j] = (py[i : i + 3, j : j + 3] * k).sum()
    return outx, outy


def upsample_flow(fx, fy, h, w, block=BLOCK):
    gy, gx = fx.shape
    yy = np.clip((np.arange(h) + 0.5) / block - 0.5, 0, gy - 1.001)
    xx = np.clip((np.arange(w) + 0.5) / block - 0.5, 0, gx - 1.001)
    y0 = np.floor(yy).astype(int)
    x0 = np.floor(xx).astype(int)
    wy = (yy - y0)[:, None]
    wx = (xx - x0)[None, :]
    y1 = np.clip(y0 + 1, 0, gy - 1)
    x1 = np.clip(x0 + 1, 0, gx - 1)

    def bl(a):
        return (
            a[y0[:, None], x0[None, :]] * (1 - wy) * (1 - wx)
            + a[y0[:, None], x1[None, :]] * (1 - wy) * wx
            + a[y1[:, None], x0[None, :]] * wy * (1 - wx)
            + a[y1[:, None], x1[None, :]] * wy * wx
        )

    return bl(fx), bl(fy)


def bilinear_sample(rgb, xs, ys):
    h, w = rgb.shape[:2]
    xs = np.clip(xs, 0, w - 1.001)
    ys = np.clip(ys, 0, h - 1.001)
    x0 = np.floor(xs).astype(np.int32)
    y0 = np.floor(ys).astype(np.int32)
    x1 = np.clip(x0 + 1, 0, w - 1)
    y1 = np.clip(y0 + 1, 0, h - 1)
    wx = (xs - x0)[..., None]
    wy = (ys - y0)[..., None]
    c00 = rgb[y0, x0].astype(np.float32)
    c10 = rgb[y0, x1].astype(np.float32)
    c01 = rgb[y1, x0].astype(np.float32)
    c11 = rgb[y1, x1].astype(np.float32)
    out = (
        c00 * (1 - wy) * (1 - wx)
        + c10 * (1 - wy) * wx
        + c01 * wy * (1 - wx)
        + c11 * wy * wx
    )
    return np.clip(out, 0, 255).astype(np.uint8)


def orange_stats(rgb):
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    m = (r > 180) & (g > 100) & (g < 210) & (b < 100)
    ys, xs = np.where(m)
    if len(xs) == 0:
        return None
    # lowest orange pixel ≈ sole of limp foot
    return {
        "cx": float(xs.mean()),
        "cy": float(ys.mean()),
        "y_max": float(ys.max()),
        "n": int(m.sum()),
    }


def blue_stats(rgb):
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    m = (b > 180) & (g > 140) & (r < 160)
    ys, xs = np.where(m)
    if len(xs) == 0:
        return None
    return {"cx": float(xs.mean()), "cy": float(ys.mean()), "y_max": float(ys.max()), "n": int(m.sum())}


def main():
    prev = load_png(FRAMES / f"f{T0:04d}.png")
    curr = load_png(FRAMES / f"f{T1:04d}.png")
    fx, fy = block_match(luma(prev), luma(curr))
    fx, fy = smooth(fx, fy)
    fx = np.clip(fx, -SEARCH, SEARCH)
    fy = np.clip(fy, -SEARCH, SEARCH)
    # temporal/global residual analog: subtract median (pan/bias), keep limp
    fx = fx - np.median(fx)
    fy = fy - np.median(fy)
    fxp, fyp = upsample_flow(fx, fy, curr.shape[0], curr.shape[1])
    h, w = curr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    extra = STRENGTH - 1.0  # 1x identity vs original motion, 8x = 8 * residual
    caric = bilinear_sample(curr, xx - extra * fxp, yy - extra * fyp)

    save_png(ROOT / "original_frame.png", curr)
    save_png(ROOT / "caricature_frame.png", caric)
    gap = np.full((h, 8, 3), 40, np.uint8)
    save_png(ROOT / "original_vs_caricature.png", np.concatenate([curr, gap, caric], axis=1))

    o0, o1 = orange_stats(curr), orange_stats(caric)
    b0, b1 = blue_stats(curr), blue_stats(caric)
    nz = np.count_nonzero((np.abs(fx) + np.abs(fy)) > 0.25)
    print(f"grid {fx.shape}  strength={STRENGTH}x (extra warp {extra})  frames {T0}->{T1}")
    print(f"nonzero blocks {nz}/{fx.size}  fy std={fy.std():.3f} max|fy|={np.abs(fy).max():.2f} max|fx|={np.abs(fx).max():.2f}")
    print(f"orange limp original   {o0}")
    print(f"orange limp caricature {o1}")
    print(f"blue good  original    {b0}")
    print(f"blue good  caricature  {b1}")
    if o0 and o1:
        print(f"LIMP FOOT extra: d_ymax={o1['y_max']-o0['y_max']:+.1f}px  d_cy={o1['cy']-o0['cy']:+.1f}px  d_cx={o1['cx']-o0['cx']:+.1f}px")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
# Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
"""Generate sample_limp.mp4 (asymmetric hitch walker) and proof frames."""
from __future__ import annotations

import math
import os
import struct
import subprocess
import sys
import zlib

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PUBLIC = os.path.join(ROOT, "public")
PROOF = os.path.join(ROOT, "proof")
os.makedirs(PUBLIC, exist_ok=True)
os.makedirs(PROOF, exist_ok=True)

W, H = 640, 360
FPS = 30
SECONDS = 5
NFRAMES = FPS * SECONDS
CYCLE = 24
OUT_MP4 = os.path.join(PUBLIC, "sample_limp.mp4")

RIGHT_RGB = np.array([255.0, 168.0, 40.0], dtype=np.float32)
LEFT_RGB = np.array([72.0, 214.0, 196.0], dtype=np.float32)
BODY_RGB = np.array([226.0, 232.0, 244.0], dtype=np.float32)
JOINT_RGB = np.array([180.0, 196.0, 220.0], dtype=np.float32)

PROC_W, PROC_H = 320, 180
STEP = 8
MEAN_ALPHA = 0.94
MAX_RESIDUAL = 14.0
STRENGTH = 5.0


def write_png(path: str, rgb: np.ndarray) -> None:
    rgb8 = np.clip(rgb, 0, 255).astype(np.uint8)
    h, w = rgb8.shape[:2]
    raw = b"".join(b"\x00" + rgb8[i].tobytes() for i in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def stamp_disk(img: np.ndarray, cy: float, cx: float, r: float, color: np.ndarray) -> None:
    h, w = img.shape[:2]
    y0, y1 = max(0, int(cy - r - 1)), min(h, int(cy + r + 2))
    x0, x1 = max(0, int(cx - r - 1)), min(w, int(cx + r + 2))
    if y1 <= y0 or x1 <= x0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dist = np.sqrt((yy - cy) ** 2 + (xx - cx) ** 2)
    cov = np.clip((r + 0.65) - dist, 0.0, 1.0)[..., None]
    patch = img[y0:y1, x0:x1]
    img[y0:y1, x0:x1] = patch * (1.0 - cov) + color.reshape(1, 1, 3) * cov


def stamp_line(img, y0, x0, y1, x1, r, color):
    dist = math.hypot(y1 - y0, x1 - x0)
    n = max(1, int(dist) + 1)
    for i in range(n + 1):
        t = i / n
        stamp_disk(img, y0 + t * (y1 - y0), x0 + t * (x1 - x0), r, color)


def hitch_bump(phase: float) -> float:
    target = 0.40
    d = (phase - target + math.pi) % (2 * math.pi) - math.pi
    return math.exp(-(d * d) / (2 * 0.22 * 0.22))


def limb(hip_x, hip_y, phase, thigh, shin, hitch=False):
    bump = hitch_bump(phase) if hitch else 0.0
    hip_ang = 0.52 * math.sin(phase) + (0.50 * bump if hitch else 0.0)
    knee_flex = 0.78 * max(0.0, math.sin(phase + 0.45)) ** 1.15
    if hitch:
        knee_flex += 0.22 * bump
    knee_x = hip_x + thigh * math.sin(hip_ang)
    knee_y = hip_y + thigh * math.cos(hip_ang)
    shin_ang = hip_ang - knee_flex
    ankle_x = knee_x + shin * math.sin(shin_ang)
    ankle_y = knee_y + shin * math.cos(shin_ang)
    if hitch:
        ankle_x += 30.0 * bump
        ankle_y += 38.0 * bump
    return (knee_x, knee_y), (ankle_x, ankle_y), bump


def make_background():
    rng = np.random.RandomState(7)
    bg = np.zeros((H, W, 3), np.float32)
    bg[:, :] = (11, 14, 24)
    grain = rng.randn(H, W).astype(np.float32) * 7.0
    bg += grain[..., None]
    for x in range(40, W, 48):
        bg[:, max(0, x) : x + 1] = np.clip(bg[:, max(0, x) : x + 1] + 10, 0, 255)
    floor_y = 292
    bg[floor_y:, :] = bg[floor_y:, :] * 0.55 + np.array([18.0, 22.0, 34.0])
    for x in range(0, W, 32):
        for t in np.linspace(0, 1, 48):
            yy = int(floor_y + t * (H - 1 - floor_y))
            xx = int(W / 2 + (x - W / 2) * (0.35 + 0.65 * t))
            if 0 <= xx < W and 0 <= yy < H:
                bg[yy, xx] = (28, 36, 52)
    bg[floor_y : floor_y + 2, :] = (46, 58, 78)
    for i, y in enumerate(range(80, 300, 10)):
        length = 18 if i % 5 == 0 else 8
        bg[y, 8 : 8 + length] = (70, 86, 110)
    return np.clip(bg, 0, 255)


def draw_walker(bg, frame):
    img = bg.copy()
    phase = 2 * math.pi * (frame / CYCLE)
    bob = 3.6 * abs(math.sin(phase))
    sway = 4.0 * math.sin(phase)
    hip_x = 320 + sway
    hip_y = 148 + bob
    neck_x, neck_y = hip_x, hip_y - 58
    head_x, head_y = neck_x, neck_y - 22

    def arm(offset):
        p = phase + offset
        ang2 = 0.62 * math.sin(p)
        hand_x = neck_x + 50 * math.sin(ang2)
        hand_y = neck_y + 50 * math.cos(ang2 * 0.15 + 0.15)
        mid_x = (neck_x + hand_x) / 2
        mid_y = (neck_y + 8 + hand_y) / 2
        stamp_line(img, neck_y + 6, neck_x, mid_y, mid_x, 4.2, BODY_RGB)
        stamp_line(img, mid_y, mid_x, hand_y, hand_x, 3.6, BODY_RGB)

    arm(0.0)
    arm(math.pi)
    stamp_line(img, neck_y, neck_x, hip_y, hip_x, 6.5, BODY_RGB)
    stamp_disk(img, head_y, head_x, 16.5, BODY_RGB)
    stamp_disk(img, hip_y, hip_x, 6.0, JOINT_RGB)

    l_knee, l_ankle, _ = limb(hip_x - 6, hip_y, phase + math.pi, 58, 56, hitch=False)
    r_knee, r_ankle, bump = limb(hip_x + 6, hip_y, phase, 58, 56, hitch=True)

    stamp_line(img, hip_y, hip_x - 6, l_knee[1], l_knee[0], 5.4, BODY_RGB)
    stamp_line(img, l_knee[1], l_knee[0], l_ankle[1], l_ankle[0], 4.8, BODY_RGB)
    stamp_line(img, hip_y, hip_x + 6, r_knee[1], r_knee[0], 5.4, BODY_RGB)
    stamp_line(img, r_knee[1], r_knee[0], r_ankle[1], r_ankle[0], 4.8, BODY_RGB)
    stamp_disk(img, l_knee[1], l_knee[0], 5.0, JOINT_RGB)
    stamp_disk(img, r_knee[1], r_knee[0], 5.0, JOINT_RGB)
    stamp_disk(img, l_ankle[1] + 3, l_ankle[0] + 4, 8.5, LEFT_RGB)
    stamp_disk(img, r_ankle[1] + 3, r_ankle[0] + 6, 8.5, RIGHT_RGB)
    if bump > 0.35:
        stamp_disk(img, r_ankle[1] + 3, r_ankle[0] + 6, 11.0, RIGHT_RGB)
    return img, r_ankle, bump


def resize_rgb(rgb, nw, nh):
    src_h, src_w = rgb.shape[:2]
    ys = (np.arange(nh) + 0.5) * src_h / nh - 0.5
    xs = (np.arange(nw) + 0.5) * src_w / nw - 0.5
    y0 = np.clip(np.floor(ys).astype(int), 0, src_h - 2)
    x0 = np.clip(np.floor(xs).astype(int), 0, src_w - 2)
    fy = (ys - y0)[:, None, None]
    fx = (xs - x0)[None, :, None]
    y1 = y0 + 1
    x1 = x0 + 1
    return (
        rgb[y0[:, None], x0[None, :]] * (1 - fy) * (1 - fx)
        + rgb[y0[:, None], x1[None, :]] * (1 - fy) * fx
        + rgb[y1[:, None], x0[None, :]] * fy * (1 - fx)
        + rgb[y1[:, None], x1[None, :]] * fy * fx
    ).astype(np.float32)


def to_gray(rgb):
    return (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]).astype(np.float32)


def block_flow(prev, curr, rad=6, block=8):
    """Integer SAD block matching on a coarse grid (numpy)."""
    h, w = prev.shape
    gh, gw = h // STEP, w // STEP
    u = np.zeros((gh, gw), np.float32)
    v = np.zeros((gh, gw), np.float32)
    r = block // 2
    origin = STEP // 2
    for gy in range(gh):
        for gx in range(gw):
            y = origin + gy * STEP
            x = origin + gx * STEP
            if y - r - rad < 0 or x - r - rad < 0 or y + r + rad >= h or x + r + rad >= w:
                continue
            ref = prev[y - r : y + r, x - r : x + r]
            if float(ref.var()) < 10.0:
                continue
            best = 1e18
            bu = bv = 0
            for dy in range(-rad, rad + 1):
                cy = curr[y - r + dy : y + r + dy, x - r - rad : x + r + rad + 1]
                # slide along x
                for dx in range(-rad, rad + 1):
                    b = curr[y - r + dy : y + r + dy, x - r + dx : x + r + dx]
                    s = float(np.abs(ref - b).sum())
                    if s < best:
                        best = s
                        bu, bv = dx, dy
            u[gy, gx] = bu
            v[gy, gx] = bv
    # spatial smooth
    for _ in range(3):
        up = np.pad(u, 1, mode="edge")
        vp = np.pad(v, 1, mode="edge")
        u = 0.4 * u + 0.15 * (up[1:-1, :-2] + up[1:-1, 2:] + up[:-2, 1:-1] + up[2:, 1:-1])
        v = 0.4 * v + 0.15 * (vp[1:-1, :-2] + vp[1:-1, 2:] + vp[:-2, 1:-1] + vp[2:, 1:-1])
    return u.astype(np.float32), v.astype(np.float32)


def upsample_flow(grid, w, h):
    gh, gw = grid.shape
    origin = STEP * 0.5
    ys = np.arange(h, dtype=np.float32)
    xs = np.arange(w, dtype=np.float32)
    fy = (ys - origin) / STEP
    fx = (xs - origin) / STEP
    fy = np.clip(fy, 0, gh - 1.001)
    fx = np.clip(fx, 0, gw - 1.001)
    y0 = np.floor(fy).astype(int)
    x0 = np.floor(fx).astype(int)
    y1 = np.minimum(y0 + 1, gh - 1)
    x1 = np.minimum(x0 + 1, gw - 1)
    a = fx - x0
    b = fy - y0
    g00 = grid[y0[:, None], x0[None, :]]
    g10 = grid[y0[:, None], x1[None, :]]
    g01 = grid[y1[:, None], x0[None, :]]
    g11 = grid[y1[:, None], x1[None, :]]
    aa = a[None, :]
    bb = b[:, None]
    return g00 * (1 - aa) * (1 - bb) + g10 * aa * (1 - bb) + g01 * (1 - aa) * bb + g11 * aa * bb


def warp_rgb(src, extra_u, extra_v):
    h, w = src.shape[:2]
    ys, xs = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    sx = np.clip(xs - extra_u, 0, w - 1.001)
    sy = np.clip(ys - extra_v, 0, h - 1.001)
    x0 = np.floor(sx).astype(int)
    y0 = np.floor(sy).astype(int)
    x1 = np.minimum(x0 + 1, w - 1)
    y1 = np.minimum(y0 + 1, h - 1)
    a = (sx - x0)[..., None]
    b = (sy - y0)[..., None]
    return (
        src[y0, x0] * (1 - a) * (1 - b)
        + src[y0, x1] * a * (1 - b)
        + src[y1, x0] * (1 - a) * b
        + src[y1, x1] * a * b
    )


def lowest_marker(rgb, target, tol=55.0):
    d = np.linalg.norm(rgb - target.reshape(1, 1, 3), axis=2)
    mask = d < tol
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return None
    i = int(np.argmax(ys))
    return float(xs[i]), float(ys[i]), int(mask.sum())


def annotate(img, foot, bar_color):
    out = img.copy()
    out[0:28, :] *= 0.32
    if foot:
        fx, fy, _n = foot
        fx, fy = int(fx), int(fy)
        y0, y1 = max(0, fy - 1), min(out.shape[0], fy + 2)
        x0, x1 = max(0, fx - 20), min(out.shape[1], fx + 21)
        out[y0:y1, x0:x1] = bar_color
        y0, y1 = max(0, fy - 20), min(out.shape[0], fy + 21)
        x0, x1 = max(0, fx - 1), min(out.shape[1], fx + 2)
        out[y0:y1, x0:x1] = bar_color
    return out


def main():
    bg = make_background()
    frames = []
    bumps = []
    print("rendering walker frames…")
    for i in range(NFRAMES):
        img, _ankle, bump = draw_walker(bg, i)
        frames.append(np.clip(img, 0, 255).astype(np.uint8))
        bumps.append(bump)
        if (i + 1) % 30 == 0:
            print(f"  {i+1}/{NFRAMES}")

    hitch_idx = int(np.argmax(bumps))
    print(f"peak hitch frame {hitch_idx} bump={bumps[hitch_idx]:.3f}")

    print("encoding", OUT_MP4)
    raw = b"".join(fr.tobytes() for fr in frames)
    proc = subprocess.run(
        [
            "ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
            "-s", f"{W}x{H}", "-r", str(FPS), "-i", "pipe:0",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16",
            "-movflags", "+faststart", OUT_MP4,
        ],
        input=raw,
        capture_output=True,
    )
    if proc.returncode != 0:
        sys.stderr.write(proc.stderr.decode("utf-8", "replace"))
        raise SystemExit("ffmpeg encode failed")
    print("wrote", OUT_MP4, os.path.getsize(OUT_MP4), "bytes")

    if os.environ.get("SKIP_PROOF"):
        print("skip numpy proof")
        return
    print("optical-flow caricature proof…")
    extra_scale = STRENGTH - 1.0
    mean_u = mean_v = None
    prev_g = None
    proof_orig = proof_car = None
    orig_foot = car_foot = None
    start = max(0, hitch_idx - 16)
    end = hitch_idx
    for i in range(start, end + 1):
        full = frames[i].astype(np.float32)
        small = resize_rgb(full, PROC_W, PROC_H)
        g = to_gray(small)
        if prev_g is None:
            prev_g = g
            continue
        fu, fv = block_flow(prev_g, g, rad=7, block=8)
        if mean_u is None:
            mean_u, mean_v = fu.copy(), fv.copy()
        else:
            mean_u = MEAN_ALPHA * mean_u + (1 - MEAN_ALPHA) * fu
            mean_v = MEAN_ALPHA * mean_v + (1 - MEAN_ALPHA) * fv
        ru, rv = fu - mean_u, fv - mean_v
        mag = np.sqrt(ru * ru + rv * rv) + 1e-6
        scale = np.minimum(1.0, MAX_RESIDUAL / mag)
        ru, rv = ru * scale, rv * scale
        if i == hitch_idx:
            eu = upsample_flow(ru, PROC_W, PROC_H) * extra_scale
            ev = upsample_flow(rv, PROC_W, PROC_H) * extra_scale
            car_small = warp_rgb(small, eu, ev)
            proof_orig = full
            proof_car = resize_rgb(car_small, W, H)
            orig_foot = lowest_marker(proof_orig, RIGHT_RGB)
            car_foot = lowest_marker(proof_car, RIGHT_RGB)
            print(f"  residual |u| mean={float(np.mean(np.abs(ru))):.3f} max={float(np.max(mag)):.2f}")
        prev_g = g
        print(f"  proof frame {i}")

    if proof_orig is None:
        raise SystemExit("failed to capture hitch frame")

    a_orig = annotate(proof_orig, orig_foot, (80, 220, 255))
    a_car = annotate(proof_car, car_foot, (255, 168, 40))
    write_png(os.path.join(PROOF, "original_hitch.png"), a_orig)
    write_png(os.path.join(PROOF, "caricature_hitch.png"), a_car)
    pair = np.concatenate([a_orig, a_car], axis=1)
    banner = np.zeros((40, pair.shape[1], 3), np.float32)
    banner[:] = (8, 10, 18)
    write_png(os.path.join(PROOF, "side_by_side.png"), np.concatenate([banner, pair], axis=0))

    ox = oy = cx = cy = float("nan")
    if orig_foot:
        ox, oy = orig_foot[0], orig_foot[1]
    if car_foot:
        cx, cy = car_foot[0], car_foot[1]
    metrics = (
        f"hitch_frame={hitch_idx}\n"
        f"strength={STRENGTH}  (warp extra = (strength-1)*residual)\n"
        f"original_right_foot_xy={ox:.1f},{oy:.1f}\n"
        f"caricature_right_foot_xy={cx:.1f},{cy:.1f}\n"
        f"delta_x={cx - ox:.1f}px (forward extra)\n"
        f"delta_y={cy - oy:.1f}px (downward extra; hitch BIGGER if delta_y>0)\n"
        f"original_marker_pixels={orig_foot[2] if orig_foot else 0}\n"
        f"caricature_marker_pixels={car_foot[2] if car_foot else 0}\n"
        f"sample={OUT_MP4}\n"
    )
    with open(os.path.join(PROOF, "metrics.txt"), "w") as f:
        f.write(metrics)
    print(metrics)


if __name__ == "__main__":
    main()

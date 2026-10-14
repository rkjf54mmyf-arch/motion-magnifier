/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

export const WATERMARK_TEXT = 'Viorel Badescu \u00b7 viorelbadescu@icloud.com';

/** Stamp a small, visible owner watermark in the bottom-right of a 2D canvas context. */
export function drawWatermark(ctx, w, h) {
  const size = Math.max(9, Math.round(h * 0.035));
  const pad = Math.max(4, Math.round(size * 0.6));
  ctx.save();
  ctx.font = `600 ${size}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = Math.max(2, size / 4);
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.strokeText(WATERMARK_TEXT, w - pad, h - pad);
  ctx.fillText(WATERMARK_TEXT, w - pad, h - pad);
  ctx.restore();
}

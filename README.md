Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com — Created 2026-08-11

# Motion Magnifier 1.0.0

Motion Magnifier exaggerates small movements in a video, such as a change in walking, a swing, or a vibration. It shows the original and magnified videos side by side and saves the result. All processing happens on your device. No video is uploaded, and no account is needed.

Viorel Badescu, an individual, is the sole owner. The software is **sold as-is**, without warranty. See [LICENSE](LICENSE).

## Start without installing

1. Download `Motion-Magnifier-1.0.0.html`, or unzip `motion-magnifier-1.0.0-browser.zip` and find `index.html`.
2. Open the file in a current version of Google Chrome, Microsoft Edge, Firefox, or Safari.
3. Use the built-in sample video, or choose **Open video** to select your own.

The file works offline and includes the sample video. Recommended browsers are current Chrome and Edge.

## Use the app

1. **Open video**, or drag a video onto the page.
2. Set **Strength** from 1× to 8×. At 1×, movement is unchanged.
3. Use **Play**, **Next frame**, or the position slider to inspect the video.
4. Choose the export resolution, frame rate, and layout: magnified video only, or original and magnified side by side.
5. Optionally set the start and end times to export only part of the video.
6. Choose **Export video**, or **Save current frame as PNG**. You can cancel a video export before it finishes.

Keyboard shortcuts: Space plays or pauses; R returns to the beginning.

## Limits

- Input formats depend on the browser. MP4 (H.264) and WebM are the most widely supported. If a file does not open, convert it to one of these formats.
- Exported videos are WebM files without audio.
- Each export can be up to 120 seconds long. Longer videos can be exported in separate sections.
- Resolution choices limit the longer side to 640, 1280, or 1920 pixels. The app does not enlarge a video beyond its original dimensions. Portrait videos keep their portrait orientation.
- The app works best with a stationary camera. Large movements and high strength can distort the picture.
- The owner's watermark appears on the magnified preview and on all exported videos and images.
- This is a visualization tool, not a medical or measurement device.

Convert an exported WebM to MP4 with the optional FFmpeg program:
```bash
ffmpeg -i input.webm -c:v libx264 -pix_fmt yuv420p output.mp4
```

## Build from source

Requires Node.js 20 or newer.
```bash
cd motion-magnifier-1.0.0/app
npm ci
npm run dev
```
Open http://127.0.0.1:5173/. The development server listens only on your own computer.

```bash
npm test
npm run build
```
The build creates the self-contained file `app/dist/index.html`.

To create all release downloads from a committed checkout, first run `npm ci` in `app/`, then run from the repository root (Python 3.10 or newer):
```bash
python3 scripts/build_release.py --output ../motion-magnifier-release
```

Optional engine check with FFmpeg:
```bash
cd app
npm run proof
```

## Verify downloads

Put the downloaded files and `SHA256SUMS` in the same folder.
```bash
sha256sum -c SHA256SUMS
```
On macOS use `shasum -a 256 -c SHA256SUMS`. On Windows PowerShell, run `Get-FileHash .\Motion-Magnifier-1.0.0.html -Algorithm SHA256` and compare the result with `SHA256SUMS`.

## How it works

The engine estimates movement between video frames using optical flow. It subtracts the slower average movement and moves pixels to exaggerate the remaining changes. Motion is analyzed at low resolution, and the result is applied to the higher-resolution output.

## Project layout

- `app/`: current browser application, source code, tests, and sample video.
- `starter/`: unfinished Flutter mobile starter; it does not magnify or export video.
- `motion_demo.html`: older static demonstration, retained for reference.
- `generate_limp.py`, `prove_warp.py`, `app/scripts/`: sample generation and earlier verification scripts.

---

Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com — Created 2026-08-11

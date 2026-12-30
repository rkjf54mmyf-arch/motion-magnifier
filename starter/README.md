Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com — Created 2026-08-11

# Motion Magnifier — Flutter starter

This unfinished starter is retained for reference. Use the browser application in `app/` to magnify and export video.

This starter contains the first real Flutter slice for Motion Magnifier:

- Video import from gallery on iOS, Android, and web
- Video recording on iOS and Android
- Cross-platform video preview
- Modular pose detector interface
- ML Kit pose-landmark implementation on iOS/Android
- Safe web fallback so the UI remains cross-platform

## Why pose detection is modular

The Flutter ML Kit bridge is mobile-only. The app therefore depends on an abstract
`PoseDetectorService`. Mobile currently uses ML Kit. Web currently returns an empty
result until the MediaPipe or MoveNet web adapter is added.

This is intentional: the motion amplification engine should not depend directly on
one pose vendor.

## Project structure

lib/
  main.dart
  core/
    models/
      pose_point.dart
  features/
    video_import/
      video_import_screen.dart
      video_import_controller_platform.dart
      video_import_controller_mobile.dart
      video_import_controller_web.dart
    pose/
      pose_detector_service.dart
      pose_detector_service_mobile.dart
      pose_detector_service_stub.dart

## Run

1. Install Flutter.
2. Create a Flutter project shell:
   `flutter create motion_magnifier`
3. Replace its `pubspec.yaml` and `lib/` folder with the files in this starter.
4. Run:
   `flutter pub get`
5. Run on a device:
   `flutter run`

## iOS setup

Add these keys to `ios/Runner/Info.plist`:

- `NSPhotoLibraryUsageDescription`
- `NSCameraUsageDescription`
- `NSMicrophoneUsageDescription`

For ML Kit pose detection, set the iOS deployment target to 15.5 or newer.

## Android

The current ML Kit Flutter bridge documents Android minSdk 21 and current target /
compile SDK requirements. The current `image_picker` package itself documents SDK 24+
support, so use Android minSdk 24+ for the complete starter.

## Next module

The next module should:
1. extract frames from the selected video,
2. feed frames into `PoseDetectorService`,
3. calculate frame-to-frame landmark displacement,
4. stabilize global camera motion,
5. multiply residual motion by the amplification slider,
6. render/export original and amplified video side-by-side.

---

Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com — Created 2026-08-11

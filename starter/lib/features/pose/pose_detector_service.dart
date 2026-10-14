// Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

import 'package:image_picker/image_picker.dart';
import '../../core/models/pose_point.dart';
import 'pose_detector_service_stub.dart'
    if (dart.library.io) 'pose_detector_service_mobile.dart'
    as implementation;

abstract class PoseDetectorService {
  factory PoseDetectorService() = implementation.PlatformPoseDetectorService;

  bool get isSupported;

  /// Detects body landmarks from a single image/frame.
  ///
  /// The video pipeline will call this repeatedly after frame extraction
  /// is added in the next motion-engine module.
  Future<List<PosePoint>> detectFromFrame(XFile frame);

  Future<void> dispose();
}

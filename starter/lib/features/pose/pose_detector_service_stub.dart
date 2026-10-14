// Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

import 'package:image_picker/image_picker.dart';
import '../../core/models/pose_point.dart';
import 'pose_detector_service.dart';

class PlatformPoseDetectorService implements PoseDetectorService {
  @override
  bool get isSupported => false;

  @override
  Future<List<PosePoint>> detectFromFrame(XFile frame) async {
    return const <PosePoint>[];
  }

  @override
  Future<void> dispose() async {}
}

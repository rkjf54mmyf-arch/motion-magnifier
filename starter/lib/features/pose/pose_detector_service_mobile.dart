// Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

import 'dart:io';

import 'package:google_mlkit_pose_detection/google_mlkit_pose_detection.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/models/pose_point.dart';
import 'pose_detector_service.dart';

class PlatformPoseDetectorService implements PoseDetectorService {
  PlatformPoseDetectorService()
      : _detector = PoseDetector(
          options: PoseDetectorOptions(
            mode: PoseDetectionMode.stream,
          ),
        );

  final PoseDetector _detector;

  @override
  bool get isSupported => Platform.isAndroid || Platform.isIOS;

  @override
  Future<List<PosePoint>> detectFromFrame(XFile frame) async {
    if (!isSupported) {
      return const <PosePoint>[];
    }

    final inputImage = InputImage.fromFilePath(frame.path);
    final poses = await _detector.processImage(inputImage);

    if (poses.isEmpty) {
      return const <PosePoint>[];
    }

    final pose = poses.first;

    return pose.landmarks.entries.map((entry) {
      final landmark = entry.value;
      return PosePoint(
        name: entry.key.name,
        x: landmark.x,
        y: landmark.y,
        z: landmark.z,
        likelihood: landmark.likelihood,
      );
    }).toList(growable: false);
  }

  @override
  Future<void> dispose() async {
    await _detector.close();
  }
}

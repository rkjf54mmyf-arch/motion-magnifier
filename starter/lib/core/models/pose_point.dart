// Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

class PosePoint {
  const PosePoint({
    required this.name,
    required this.x,
    required this.y,
    required this.z,
    required this.likelihood,
  });

  final String name;
  final double x;
  final double y;
  final double z;
  final double likelihood;
}

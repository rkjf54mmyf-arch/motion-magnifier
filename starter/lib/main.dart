// Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

import 'package:flutter/material.dart';
import 'features/video_import/video_import_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const MotionMagnifierApp());
}

class MotionMagnifierApp extends StatelessWidget {
  const MotionMagnifierApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Motion Magnifier',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.indigo),
        useMaterial3: true,
      ),
      home: const VideoImportScreen(),
    );
  }
}

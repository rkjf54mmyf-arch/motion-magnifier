// Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';
import 'package:video_player/video_player.dart';

class VideoImportControllerPlatform extends ChangeNotifier {
  VideoImportControllerPlatform({ImagePicker? picker})
      : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  XFile? _video;
  VideoPlayerController? _player;
  bool _busy = false;
  String? _error;

  XFile? get video => _video;
  VideoPlayerController? get player => _player;
  bool get busy => _busy;
  String? get error => _error;

  Future<void> pickVideo() async {
    await _select(ImageSource.gallery);
  }

  Future<void> recordVideo() async {
    _error = 'Recording is disabled in the web starter.';
    notifyListeners();
  }

  Future<void> _select(ImageSource source) async {
    _busy = true;
    _error = null;
    notifyListeners();

    try {
      final picked = await _picker.pickVideo(source: source);
      if (picked == null) return;

      final next = VideoPlayerController.networkUrl(Uri.parse(picked.path));
      await next.initialize();
      await next.setLooping(true);

      final old = _player;
      _video = picked;
      _player = next;
      await old?.dispose();
    } catch (e) {
      _error = 'Could not import video: $e';
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _player?.dispose();
    super.dispose();
  }
}

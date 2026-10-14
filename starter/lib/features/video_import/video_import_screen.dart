// Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../pose/pose_detector_service.dart';
import 'video_import_controller_platform.dart';

class VideoImportScreen extends StatefulWidget {
  const VideoImportScreen({super.key});

  @override
  State<VideoImportScreen> createState() => _VideoImportScreenState();
}

class _VideoImportScreenState extends State<VideoImportScreen> {
  late final VideoImportControllerPlatform _controller;
  late final PoseDetectorService _poseDetector;

  @override
  void initState() {
    super.initState();
    _controller = VideoImportControllerPlatform()..addListener(_refresh);
    _poseDetector = PoseDetectorService();
  }

  void _refresh() {
    if (mounted) {
      setState(() {});
    }
  }

  @override
  void dispose() {
    _controller
      ..removeListener(_refresh)
      ..dispose();
    _poseDetector.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final player = _controller.player;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Motion Magnifier'),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Import a video to begin motion analysis.',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 8),
              Text(
                _poseDetector.isSupported
                    ? 'Pose engine: mobile detector ready'
                    : 'Pose engine: web adapter will use MediaPipe/MoveNet',
              ),
              const SizedBox(height: 20),
              Expanded(
                child: _VideoPreview(player: player),
              ),
              if (_controller.error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _controller.error!,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.error,
                  ),
                ),
              ],
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: _controller.busy ? null : _controller.pickVideo,
                icon: const Icon(Icons.video_library_outlined),
                label: Text(
                  _controller.busy ? 'Loading…' : 'Import video',
                ),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: kIsWeb || _controller.busy
                    ? null
                    : _controller.recordVideo,
                icon: const Icon(Icons.videocam_outlined),
                label: const Text('Record video'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _VideoPreview extends StatelessWidget {
  const _VideoPreview({required this.player});

  final VideoPlayerController? player;

  @override
  Widget build(BuildContext context) {
    if (player == null || !player!.value.isInitialized) {
      return DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(20),
          color: Theme.of(context).colorScheme.surfaceContainerHighest,
        ),
        child: const Center(
          child: Icon(Icons.movie_outlined, size: 72),
        ),
      );
    }

    return Center(
      child: AspectRatio(
        aspectRatio: player!.value.aspectRatio,
        child: Stack(
          alignment: Alignment.center,
          children: [
            VideoPlayer(player!),
            IconButton.filledTonal(
              iconSize: 42,
              onPressed: () async {
                if (player!.value.isPlaying) {
                  await player!.pause();
                } else {
                  await player!.play();
                }
              },
              icon: Icon(
                player!.value.isPlaying
                    ? Icons.pause_rounded
                    : Icons.play_arrow_rounded,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

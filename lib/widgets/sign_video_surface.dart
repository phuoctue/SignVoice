import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

class SignVideoSurface extends StatelessWidget {
  const SignVideoSurface(
    this.controller, {
    super.key,
    this.label = 'Video ký hiệu',
    this.onRetry,
  });
  final VideoPlayerController controller;
  final String label;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext context) => Stack(
    alignment: Alignment.center,
    children: [
      Semantics(label: label, image: true, child: VideoPlayer(controller)),
      ValueListenableBuilder<VideoPlayerValue>(
        valueListenable: controller,
        builder: (_, value, _) {
          if (value.hasError) {
            return Semantics(
              liveRegion: true,
              container: true,
              child: ColoredBox(
                color: Colors.black87,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text(
                        'Video bị gián đoạn. Hãy thử tải lại.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      if (onRetry != null) ...[
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          key: const ValueKey('sign-video-surface-retry-btn'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(48, 48),
                            foregroundColor: Colors.white,
                            side: const BorderSide(color: Colors.white70),
                          ),
                          onPressed: onRetry,
                          icon: const Icon(Icons.refresh_rounded, size: 18),
                          label: const Text('Thử tải lại'),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            );
          }
          if (!value.isBuffering) return const SizedBox.shrink();
          return Semantics(
            label: 'Đang tải video',
            child: const CircularProgressIndicator(),
          );
        },
      ),
    ],
  );
}

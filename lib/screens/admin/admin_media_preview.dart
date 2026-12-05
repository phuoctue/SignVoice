import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../services/api/api_config.dart';

/// Accepts plain http(s) URLs and paths in the managed media store.
String? adminPreviewUrl(String raw) {
  final value = raw.trim();
  if (value.isEmpty || RegExp('[\\s"\'<>\\\\]').hasMatch(value)) return null;
  final uri = Uri.tryParse(value);
  if (uri != null && value.startsWith('/sign-media/') && !uri.hasAuthority) {
    return value;
  }
  if (uri == null ||
      !const ['http', 'https'].contains(uri.scheme) ||
      uri.host.isEmpty) {
    return null;
  }
  return value;
}

/// Live preview for the dictionary editor: plays the sign video once the URL
/// is valid, falls back to the illustration, then to a slim placeholder.
class AdminMediaPreview extends StatefulWidget {
  const AdminMediaPreview({
    super.key,
    required this.video,
    required this.thumbnail,
    this.onVideoError,
  });
  final TextEditingController video, thumbnail;
  final void Function(String url, bool failed)? onVideoError;
  @override
  State<AdminMediaPreview> createState() => _AdminMediaPreviewState();
}

class _AdminMediaPreviewState extends State<AdminMediaPreview> {
  Timer? _debounce;
  VideoPlayerController? _controller;
  String? _videoUrl, _thumbUrl;
  bool _videoReady = false, _videoFailed = false, _thumbFailed = false;
  int _epoch = 0;

  @override
  void initState() {
    super.initState();
    widget.video.addListener(_changed);
    widget.thumbnail.addListener(_changed);
    _thumbUrl = adminPreviewUrl(widget.thumbnail.text);
    _schedule(immediate: true);
  }

  @override
  void dispose() {
    widget.video.removeListener(_changed);
    widget.thumbnail.removeListener(_changed);
    _debounce?.cancel();
    _epoch++;
    _controller?.dispose();
    super.dispose();
  }

  void _changed() {
    final thumb = adminPreviewUrl(widget.thumbnail.text);
    if (thumb != _thumbUrl) {
      setState(() {
        _thumbUrl = thumb;
        _thumbFailed = false;
      });
    }
    _schedule();
  }

  void _schedule({bool immediate = false}) {
    _debounce?.cancel();
    final url = adminPreviewUrl(widget.video.text);
    if (url == _videoUrl) return;
    if (url == null) {
      _swap(null);
      return;
    }
    _debounce = Timer(
      immediate ? Duration.zero : const Duration(milliseconds: 700),
      () => _swap(url),
    );
  }

  Future<void> _swap(String? url) async {
    final epoch = ++_epoch;
    final old = _controller;
    _controller = null;
    if (mounted) {
      setState(() {
        _videoUrl = url;
        _videoReady = false;
        _videoFailed = false;
      });
    }
    old?.dispose();
    if (url == null) return;
    final controller = VideoPlayerController.networkUrl(
      Uri.parse(ApiConfig.mediaUrl(url)),
    );
    _controller = controller;
    try {
      await controller.initialize();
      if (!mounted || epoch != _epoch) return;
      controller.addListener(() {
        if (mounted && epoch == _epoch && widget.video.text.trim() == url) {
          final failed = controller.value.hasError;
          if (failed != _videoFailed) widget.onVideoError?.call(url, failed);
          setState(() => _videoFailed = failed);
        }
      });
      setState(() => _videoReady = true);
      if (widget.video.text.trim() == url) widget.onVideoError?.call(url, false);
    } catch (_) {
      if (!mounted || epoch != _epoch) return;
      setState(() => _videoFailed = true);
      if (widget.video.text.trim() == url) widget.onVideoError?.call(url, true);
    }
  }

  Widget _placeholder(BuildContext context, {String? message}) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      key: const ValueKey('admin-media-placeholder'),
      constraints: const BoxConstraints(minHeight: 64),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Row(
        children: [
          Icon(Icons.videocam_outlined, color: scheme.onSurfaceVariant),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message ?? 'Nhập URL video hợp lệ để xem trước',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        ],
      ),
    );
  }

  Widget _frame(Widget child) => Center(
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 360, maxHeight: 200),
      child: AspectRatio(
        aspectRatio: 16 / 9,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: ColoredBox(color: Colors.black, child: child),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    Widget body;
    if (_videoReady && controller != null && controller.value.isInitialized) {
      final playing = controller.value.isPlaying;
      body = _frame(
        Stack(
          alignment: Alignment.center,
          children: [
            Center(
              child: AspectRatio(
                aspectRatio: controller.value.aspectRatio == 0
                    ? 16 / 9
                    : controller.value.aspectRatio,
                child: VideoPlayer(controller),
              ),
            ),
            IconButton.filledTonal(
              key: const ValueKey('admin-media-play'),
              tooltip: playing ? 'Tạm dừng' : 'Phát video xem trước',
              onPressed: () => playing ? controller.pause() : controller.play(),
              icon: Icon(playing ? Icons.pause : Icons.play_arrow),
            ),
          ],
        ),
      );
    } else if (_thumbUrl != null && !_thumbFailed) {
      body = _frame(
        Image.network(
          ApiConfig.mediaUrl(_thumbUrl!),
          fit: BoxFit.contain,
          semanticLabel: 'Xem trước ảnh minh họa',
          errorBuilder: (_, _, _) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted && !_thumbFailed) {
                setState(() => _thumbFailed = true);
              }
            });
            return const SizedBox.shrink();
          },
        ),
      );
    } else {
      body = _placeholder(
        context,
        message: _videoUrl != null && !_videoFailed
            ? 'Đang tải xem trước video…'
            : null,
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        body,
        if (_videoUrl != null && _videoFailed)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              'Video không tải được, kiểm tra lại đường dẫn',
              key: const ValueKey('admin-media-error'),
              style: Theme.of(context).textTheme.bodySmall
                  ?.copyWith(color: Theme.of(context).colorScheme.error),
            ),
          ),
        const SizedBox(height: 12),
      ],
    );
  }
}

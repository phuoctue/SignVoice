import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../../services/learning/learning_service.dart';
import '../../../core/navigation.dart';
import '../../../services/media/sign_video_source.dart';
import '../../../services/media/video_source.dart';
import '../../../widgets/sign_video_surface.dart';
import 'camera_api_model.dart';
import 'camera_practice_controller.dart';
import 'landmark_frame.dart';
import 'native_landmark_source.dart';

const _bypassLabels = {
  'NO_CAMERA': 'Không có camera',
  'PERMISSION_DENIED': 'Không cấp quyền camera',
  'ACCESSIBILITY': 'Lối học trợ năng',
  'NO_TEMPLATE': 'Chưa có mẫu đối chiếu',
  'DEVICE_UNSUPPORTED': 'Thiết bị chưa hỗ trợ',
};
const _tips = {
  'NO_HANDS': 'Đưa hai tay vào khung hình.',
  'FROZEN_INPUT': 'Hãy thực hiện ký hiệu tự nhiên theo mẫu.',
  'TOO_SHORT': 'Thực hiện chậm rãi, đủ từ đầu đến cuối.',
  'LOW_FPS': 'Đóng bớt ứng dụng và tăng ánh sáng phía trước.',
  'POSE_COVERAGE': 'Giữ vai và thân trên trong khung.',
  'HAND_COVERAGE': 'Giữ tay trong khung suốt động tác.',
  'HAND_GAP': 'Tránh che khuất tay giữa các nhịp.',
  'FACE_COVERAGE': 'Đặt camera ngang mắt để thấy rõ mặt.',
  'REVERSED_PHASE': 'Xem lại hướng di chuyển ở tốc độ 0,5×.',
  'MISSING_PHASE': 'Làm đủ các nhịp và kết thúc như mẫu.',
  'INSUFFICIENT_MOTION': 'Thể hiện rõ biên độ chuyển động như mẫu.',
  'TEMPLATE_UNUSABLE': 'Mẫu chưa đủ điều kiện. Bạn có thể chọn lối thay thế.',
};

class CameraPracticePanel extends StatefulWidget {
  const CameraPracticePanel({
    super.key,
    required this.topicId,
    required this.word,
    required this.service,
    required this.policy,
    this.source,
    this.onConfirmed,
    this.active = true,
    this.onReload,
  });
  final String topicId;
  final LearningRecord word;
  final LearningService service;
  final CameraPolicy policy;
  final LandmarkSource? source;
  final void Function(CameraAttemptVerdict)? onConfirmed;
  final bool active;
  final Future<void> Function()? onReload;
  @override
  State<CameraPracticePanel> createState() => _CameraPracticePanelState();
}

class _CameraPracticePanelState extends State<CameraPracticePanel>
    with WidgetsBindingObserver {
  late CameraPracticeController c;
  bool alternatives = false;
  bool foreground = true;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _create();
  }

  void _create() {
    c = CameraPracticeController(
      service: widget.service,
      source: widget.source ?? NativeLandmarkSource(),
      topicId: widget.topicId,
      entryId: '${widget.word['_id']}',
      policy: widget.policy,
      templateRef: SignTemplateRef.decode(widget.word['signTemplate']),
      onConfirmed: (v) => widget.onConfirmed?.call(v),
    );
  }

  @override
  void didUpdateWidget(covariant CameraPracticePanel old) {
    super.didUpdateWidget(old);
    final oldRef = SignTemplateRef.decode(old.word['signTemplate']);
    final newRef = SignTemplateRef.decode(widget.word['signTemplate']);
    if (old.word['_id'] != widget.word['_id'] ||
        old.topicId != widget.topicId ||
        old.service != widget.service ||
        oldRef?.url != newRef?.url ||
        oldRef?.version != newRef?.version ||
        oldRef?.status != newRef?.status ||
        old.policy != widget.policy ||
        old.source != widget.source) {
      c.dispose();
      _create();
      alternatives = false;
    }
    if (!widget.active && old.active) {
      unawaited(c.cancel());
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (mounted) {
      setState(() => foreground = state == AppLifecycleState.resumed);
    }
    if (state != AppLifecycleState.resumed) {
      unawaited(c.cancel());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    c.dispose();
    super.dispose();
  }

  String get status => switch (c.phase) {
    CameraPracticePhase.idle =>
      c.hasTemplate
          ? 'Xem mẫu rồi thực hành bằng camera.'
          : 'Chưa có mẫu đối chiếu khả dụng.',
    CameraPracticePhase.permission =>
      'Đang xin quyền camera. Không sử dụng micro.',
    CameraPracticePhase.loading => 'Đang chuẩn bị mẫu và bộ xử lý trên máy…',
    CameraPracticePhase.ready =>
      'Giữ mặt, vai và hai tay trong khung rồi bắt đầu.',
    CameraPracticePhase.countdown => 'Chuẩn bị: ${c.countdown}',
    CameraPracticePhase.recording =>
      'Đang thu ký hiệu. Làm đủ động tác rồi hạ tay.',
    CameraPracticePhase.scoring => 'Đang chấm và chờ xác nhận từ máy chủ…',
    CameraPracticePhase.error => c.error ?? 'Hãy thử lại.',
    CameraPracticePhase.result =>
      c.verdict?.bypass == true
          ? 'Đã ghi nhận lối thay thế, không tính đã nhớ.'
          : c.verdict?.passed == true
          ? 'Đạt thực hành camera. Chưa tính đã nhớ.'
          : c.match?.quality.usable == true
          ? 'Chưa khớp mẫu. Bạn có thể thử lại.'
          : 'Chưa đủ chất lượng để chấm. Hãy xem gợi ý và thử lại.',
  };
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: c,
    builder: (context, _) {
      if (widget.word['cameraExempt'] == true) {
        return const Text('Từ này không cần luyện bằng camera tay.');
      }
      if (!widget.policy.requiredForProgress &&
          !c.hasTemplate &&
          !c.templateStale) {
        return const Text('Chưa có mẫu đối chiếu, bạn vẫn học bình thường.');
      }
      final active = widget.active && foreground;
      final enabled = active && !c.busy;
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Semantics(
                header: true,
                child: Text(
                  'Thực hành ký hiệu',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Riêng tư: video chỉ xử lý trên máy. Không gửi ảnh, video hay điểm cơ thể lên máy chủ.',
              ),
              Text(
                '${widget.policy.requiredForProgress ? 'Bắt buộc' : 'Tùy chọn'} · Đạt từ ${(widget.policy.scoreThreshold * 100).round()}% · Thử lại không giới hạn',
              ),
              if (!widget.policy.requiredForProgress)
                const Text('Camera đang tùy chọn theo chính sách máy chủ.'),
              const SizedBox(height: 12),
              Semantics(liveRegion: true, child: Text(status)),
              if ([
                CameraPracticePhase.permission,
                CameraPracticePhase.loading,
                CameraPracticePhase.scoring,
              ].contains(c.phase)) ...[
                const SizedBox(height: 8),
                if (!MediaQuery.disableAnimationsOf(context))
                  const LinearProgressIndicator(),
              ],
              if ([
                CameraPracticePhase.ready,
                CameraPracticePhase.countdown,
                CameraPracticePhase.recording,
              ].contains(c.phase)) ...[
                const SizedBox(height: 12),
                Semantics(
                  image: true,
                  label: 'Xem trước điểm tay và tư thế trực tiếp, không lưu hình ảnh',
                  child: ExcludeSemantics(
                    child: SizedBox(
                      height: 220,
                      child: ValueListenableBuilder<LandmarkFrame?>(
                        valueListenable: c.preview,
                        builder: (context, frame, _) => CustomPaint(
                          painter: _LandmarkPreview(
                            frame,
                            Theme.of(context).colorScheme.primary,
                          ),
                          child: frame == null
                              ? const Center(
                                  child: Text('Đang chờ điểm tay và tư thế…'),
                                )
                              : null,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
              if (c.phase == CameraPracticePhase.countdown)
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    '${c.countdown}',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.displayMedium,
                  ),
                ),
              if (c.phase == CameraPracticePhase.result &&
                  c.verdict?.bypass != true) ...[
                const SizedBox(height: 8),
                if (c.match?.quality.usable == true)
                  Text('Mức giống mẫu: ${(c.match!.score * 100).round()}/100'),
                Text(
                  c.match?.quality.usable == true
                      ? 'Chất lượng: đủ điều kiện'
                      : 'Chất lượng: chưa đủ điều kiện chấm',
                ),
                for (final tip
                    in c.reasons
                        .map(
                          (r) =>
                              _tips[r] ??
                              'Giữ tay, vai trong khung và xem lại mẫu chậm.',
                        )
                        .toSet()
                        .take(2))
                  Text('• $tip'),
              ],
              const SizedBox(height: 12),
              if (c.templateStale)
                FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: active
                      ? () {
                          final reload = widget.onReload;
                          if (reload != null) {
                            unawaited(reload());
                          } else {
                            replaceAppRoute(
                              context,
                              '/learn/topic/${widget.topicId}?study=1',
                            );
                          }
                        }
                      : null,
                  child: const Text('Tải lại bài học'),
                )
              else if (c.phase == CameraPracticePhase.ready)
                FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: active ? c.record : null,
                  child: const Text('Bắt đầu · đếm ngược 3–2–1'),
                )
              else if (c.pending != null)
                FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: enabled && !c.waiting ? c.retrySubmission : null,
                  child: Text(
                    c.waiting ? 'Vui lòng chờ…' : 'Gửi lại kết quả cùng lượt',
                  ),
                )
              else if (!c.busy)
                FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: enabled && c.hasTemplate ? c.prepare : null,
                  child: Text(
                    c.phase == CameraPracticePhase.idle
                        ? 'Thực hành bằng camera'
                        : 'Thử lại bằng camera',
                  ),
                ),
              if (c.busy || c.phase == CameraPracticePhase.ready)
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () => c.cancel(),
                  child: const Text('Hủy và tắt camera'),
                ),
              if (widget.word['videoUrl'] is String)
                _SlowSample(url: widget.word['videoUrl'], active: active),
              if (!c.templateStale)
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: enabled && c.pending == null
                      ? () => setState(() => alternatives = !alternatives)
                      : null,
                  child: const Text('Học bằng lối thay thế'),
                ),
              if (alternatives && !c.templateStale) ...[
                const Text(
                  'Chọn lý do phù hợp. Lối thay thế không tính đã nhớ và vẫn cần máy chủ xác nhận.',
                ),
                for (final reason in widget.policy.bypassReasons)
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: enabled && c.pending == null
                        ? () => c.bypass(reason)
                        : null,
                    child: Text(_bypassLabels[reason] ?? reason),
                  ),
              ],
            ],
          ),
        ),
      );
    },
  );
}

class _LandmarkPreview extends CustomPainter {
  _LandmarkPreview(this.frame, this.color);
  final LandmarkFrame? frame;
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final frame = this.frame;
    if (frame == null) {
      return;
    }
    final scale = size.width / (size.height * frame.aspect) > 1
        ? size.height
        : size.width / frame.aspect;
    final offset = Offset(
      (size.width - scale * frame.aspect) / 2,
      (size.height - scale) / 2,
    );
    Offset xy(List<double> p) =>
        offset +
        Offset(
          (frame.front ? 1 - p[0] : p[0]) * scale * frame.aspect,
          p[1] * scale,
        );
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2;
    for (final hand in frame.hands) {
      if (hand == null) {
        continue;
      }
      for (final chain in [
        [0, 1, 2, 3, 4],
        [0, 5, 6, 7, 8],
        [0, 9, 10, 11, 12],
        [0, 13, 14, 15, 16],
        [0, 17, 18, 19, 20],
        [5, 9, 13, 17],
      ]) {
        for (var i = 1; i < chain.length; i++) {
          canvas.drawLine(xy(hand[chain[i - 1]]), xy(hand[chain[i]]), paint);
        }
      }
      for (final p in hand) {
        canvas.drawCircle(xy(p), 2, paint);
      }
    }
    for (final pair in [
      [11, 12],
      [11, 13],
      [13, 15],
      [12, 14],
      [14, 16],
    ]) {
      final a = frame.pose[pair[0]], b = frame.pose[pair[1]];
      if (a.take(4).every((v) => v.isFinite) &&
          b.take(4).every((v) => v.isFinite) &&
          a[3] > .4 &&
          b[3] > .4) {
        canvas.drawLine(xy(a), xy(b), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_LandmarkPreview old) =>
      old.frame != frame || old.color != color;
}

class _SlowSample extends StatefulWidget {
  const _SlowSample({required this.url, required this.active});
  final String url;
  final bool active;
  @override
  State<_SlowSample> createState() => _SlowSampleState();
}

class _SlowSampleState extends State<_SlowSample> {
  VideoSource? source;
  VideoPlayerController? video;
  bool loading = false;
  String? error;
  @override
  void didUpdateWidget(covariant _SlowSample old) {
    super.didUpdateWidget(old);
    if (!widget.active) {
      unawaited(video?.pause());
    }
  }

  @override
  void dispose() {
    unawaited(video?.dispose());
    source?.dispose();
    super.dispose();
  }

  Future<void> play() async {
    if (loading || !widget.active) {
      return;
    }
    setState(() {
      loading = true;
      error = null;
    });
    try {
      if (video == null) {
        final value = await openSignVideo(widget.url);
        if (!mounted) {
          value.dispose();
          return;
        }
        source = value;
        final v = value.createController();
        video = v;
        await v.initialize().timeout(const Duration(seconds: 20));
        if (!mounted) {
          return;
        }
        await v.setVolume(0);
        await v.setPlaybackSpeed(.5);
        await v.setLooping(true);
      }
      if (mounted && widget.active) {
        if (video!.value.isPlaying) {
          await video!.pause();
        } else {
          await video!.play();
        }
      }
    } catch (_) {
      if (mounted) {
        error = 'Chưa tải được mẫu chậm. Hãy kiểm tra mạng rồi thử lại.';
        await video?.dispose();
        video = null;
        source?.dispose();
        source = null;
      }
    } finally {
      if (mounted) {
        setState(() => loading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (video?.value.isInitialized == true)
        AspectRatio(
          aspectRatio: video!.value.aspectRatio,
          child: SignVideoSurface(video!),
        ),
      TextButton(
        style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
        onPressed: loading || !widget.active ? null : play,
        child: Text(
          loading
              ? 'Đang tải video mẫu…'
              : video?.value.isPlaying == true
              ? 'Tạm dừng mẫu 0,5×'
              : 'Xem video mẫu chậm 0,5×',
        ),
      ),
      if (error != null) Semantics(liveRegion: true, child: Text(error!)),
    ],
  );
}

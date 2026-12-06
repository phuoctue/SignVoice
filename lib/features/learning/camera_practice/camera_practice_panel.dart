import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/navigation.dart';
import '../../../services/learning/learning_service.dart';
import '../../../services/sign_ai/media_access_error.dart';
import '../../../services/media/sign_video_source.dart';
import '../../../services/media/video_source.dart';
import '../../../widgets/sign_video_surface.dart';
import '../../../widgets/ui.dart';
import '../learning_support_widgets.dart';
import 'camera_api_model.dart';
import 'scoring_report_button.dart';
import 'camera_practice_controller.dart';
import 'camera_practice_visuals.dart';
import 'landmark_frame.dart';
import 'native_landmark_source.dart';

const _tips = {
  'NO_HANDS': 'Đưa hai tay vào khung hình.',
  'FROZEN_INPUT': 'Hãy thực hiện ký hiệu tự nhiên theo mẫu.',
  'TOO_SHORT': 'Chuyển động quá ngắn - làm đủ động tác; thử Tùy chỉnh thời gian dài hơn.',
  'LOW_FPS': 'Đóng bớt ứng dụng và tăng ánh sáng phía trước.',
  'POSE_COVERAGE': 'Giữ vai và thân trên trong khung.',
  'HAND_COVERAGE': 'Mẫu cần tay chưa được nhận diện đủ - giữ các tay như mẫu trong khung suốt động tác.',
  'HAND_GAP':
      'Tay rời khung hoặc bị che giữa động tác - giữ tay liên tục trong khung.',
  'FACE_COVERAGE': 'Đặt camera ngang mắt để thấy rõ mặt.',
  'REVERSED_PHASE': 'Xem lại hướng di chuyển ở tốc độ 0,5×.',
  'MISSING_PHASE': 'Thiếu nhịp đầu hoặc cuối - xem lại mẫu và thử Tùy chỉnh thời gian dài hơn.',
  'NO_USABLE_POSE':
      'Chưa thấy rõ vai và thân trên - lùi máy và tăng ánh sáng phía trước.',
  'NO_USABLE_HANDS':
      'Chưa thấy rõ bàn tay - đưa tay vào vùng sáng và tránh che khuất.',
  'INSUFFICIENT_MOTION': 'Thể hiện rõ biên độ chuyển động như mẫu.',
  'TEMPLATE_UNUSABLE': 'Mẫu chưa đủ điều kiện. Hãy tải lại bài học.',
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
    this.onReviewSample,
  });
  final String topicId;
  final LearningRecord word;
  final LearningService service;
  final CameraPolicy policy;
  final LandmarkSource? source;
  final void Function(CameraAttemptVerdict)? onConfirmed;
  final bool active;
  final Future<void> Function()? onReload;
  final VoidCallback? onReviewSample;
  @override
  State<CameraPracticePanel> createState() => _CameraPracticePanelState();
}

class _CameraPracticePanelState extends State<CameraPracticePanel>
    with WidgetsBindingObserver {
  late CameraPracticeController c;
  bool foreground = true;
  double? _bestScore;
  bool _showAllHints = false;
  Timer? _loadingGuidanceTimer;
  bool _loadingSlow = false;
  bool _retryingPerformance = false;
  final RecordingDurationMode _durationMode = RecordingDurationMode.custom;
  int _customDurationMs = 4500;
  final _durationInput = TextEditingController(text: '4,5');
  static const _durationKey = 'camera_practice_duration';
  static const _customDurationKey = 'camera_practice_custom_ms';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _bestScore = _initialBestScore(widget.word);
    _create();
    unawaited(_loadDuration());
  }

  Future<void> _loadDuration() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_durationKey);
    final custom = saved == 'custom'
        ? customRecordingDurationMs(prefs.getInt(_customDurationKey) ?? 4500)
        : switch (saved) {
            'short' => 3500,
            'long' => 5500,
            _ => 4500,
          };
    if (!mounted) return;
    setState(() {
      _customDurationMs = custom;
      _durationInput.text = (custom / 1000)
          .toStringAsFixed(1)
          .replaceAll('.', ',');
      c.durationMode = _durationMode;
      c.customDurationMs = custom;
    });
    await prefs.setInt(_customDurationKey, custom);
    await prefs.setString(_durationKey, 'custom');
  }

  Future<void> _setCustomDuration(double value) async {
    setState(() {
      _customDurationMs = customRecordingDurationMs(value);
      c.customDurationMs = _customDurationMs;
    });
    await (await SharedPreferences.getInstance()).setInt(
      _customDurationKey,
      _customDurationMs,
    );
  }

  void _preload() {
    if (widget.active && widget.word['cameraExempt'] != true && c.hasTemplate) {
      unawaited(c.warmUp().catchError((Object _) {}));
    }
  }

  double? _initialBestScore(LearningRecord word) {
    final raw = word['bestCameraScore'] ?? word['cameraBestScore'];
    if (raw is num && raw.isFinite && raw >= 0 && raw <= 1) {
      return raw.toDouble();
    }
    return null;
  }

  void _recordBestScore(double? candidate) {
    if (candidate == null || !candidate.isFinite) return;
    final clamped = candidate.clamp(0.0, 1.0);
    if (_bestScore == null || clamped > _bestScore!) {
      _bestScore = clamped;
    }
  }

  void _create() {
    c = CameraPracticeController(
      service: widget.service,
      source: widget.source ?? NativeLandmarkSource(),
      topicId: widget.topicId,
      entryId: '${widget.word['_id']}',
      policy: widget.policy,
      templateRef: SignTemplateRef.decode(widget.word['signTemplate']),
      onConfirmed: (v) {
        _recordBestScore(v.bestScore);
        widget.onConfirmed?.call(v);
      },
    );
    c.addListener(_updateLoadingGuidance);
    c.durationMode = _durationMode;
    c.customDurationMs = _customDurationMs;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _preload();
    });
  }

  void _updateLoadingGuidance() {
    if (c.phase == CameraPracticePhase.loading) {
      _loadingGuidanceTimer ??= Timer(const Duration(seconds: 10), () {
        if (mounted && c.phase == CameraPracticePhase.loading) {
          setState(() => _loadingSlow = true);
        }
      });
    } else {
      _loadingGuidanceTimer?.cancel();
      _loadingGuidanceTimer = null;
      _loadingSlow = false;
    }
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
      _loadingGuidanceTimer?.cancel();
      _loadingGuidanceTimer = null;
      _loadingSlow = false;
      c.dispose();
      _bestScore = _initialBestScore(widget.word);
      _create();
    }
    if (widget.active && !old.active) _preload();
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
    _durationInput.dispose();
    WidgetsBinding.instance.removeObserver(this);
    _loadingGuidanceTimer?.cancel();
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
      c.verdict?.passed == true
          ? 'Đạt thực hành camera.'
          : c.reasons.contains('LOW_FPS')
          ? 'Lượt này chưa phản ánh chính xác động tác của bạn.'
          : c.match?.quality.usable == true
          ? 'Chưa khớp mẫu. Bạn có thể thử lại.'
          : 'Chưa đủ dữ liệu để chấm.',
  };

  String get announcement {
    if (c.phase != CameraPracticePhase.result) return status;
    final bestScore = c.verdict?.bestScore;
    final score = c.match?.quality.usable != true
        ? ''
        : bestScore == null
        ? 'Chưa có điểm xác nhận.'
        : 'Điểm cao nhất ${(bestScore * 100).round()} trên 100.';
    final tip = c.verdict?.passed == true
        ? 'Bạn có thể luyện thêm bất cứ lúc nào.'
        : (c.reasons.isEmpty ? null : _tips[c.reasons.first]) ??
              'Giữ tay, vai trong khung và xem lại mẫu chậm.';
    return [status, if (score.isNotEmpty) score, tip].join(' ');
  }

  Widget _buildPerformanceGuidance(bool active) =>
      ValueListenableBuilder<LandmarkFrame?>(
        valueListenable: c.preview,
        builder: (context, frame, _) {
          final live =
              c.phase == CameraPracticePhase.ready ||
              c.phase == CameraPracticePhase.countdown ||
              c.phase == CameraPracticePhase.recording;
          final lowFps =
              (c.phase == CameraPracticePhase.result &&
                  c.verdict?.passed != true &&
                  c.reasons.contains('LOW_FPS')) ||
              (live &&
                  frame != null &&
                  frame.fps.isFinite &&
                  frame.fps > 0 &&
                  frame.fps < 8);
          if ((!lowFps && !_loadingSlow) ||
              c.phase == CameraPracticePhase.result ||
              c.phase == CameraPracticePhase.scoring ||
              c.pending != null) {
            return const SizedBox.shrink();
          }
          final scheme = Theme.of(context).colorScheme;
          return Padding(
            padding: const EdgeInsets.only(top: 12),
            child: AppCard(
              key: const ValueKey('camera-performance-guide'),
              color: scheme.surfaceContainerLow,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      lowFps
                          ? 'Thiết bị đang xử lý khung hình chậm. Lượt này chưa phản ánh chính xác động tác của bạn.'
                          : 'Mô hình đang cần thêm thời gian để chuẩn bị. Bạn có thể chờ thêm hoặc thử lại.',
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text('• Đóng bớt tab và ứng dụng đang dùng camera.'),
                  const Text(
                    '• Chọn nơi đủ sáng để camera thấy rõ vai và hai tay.',
                  ),
                  const Text(
                    '• Nếu vẫn chậm, khởi động lại ứng dụng rồi thử lại.',
                  ),
                  if (widget.policy.requiredForProgress) ...[
                    const SizedBox(height: 8),
                    const Text(
                      'Bài này vẫn cần đạt thực hành camera để chuyển tiếp. Bạn có thể xem lại mẫu trong lúc chuẩn bị.',
                    ),
                  ],
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    key: const ValueKey('camera-performance-retry'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: active
                        ? () async {
                            if (_retryingPerformance ||
                                (c.phase == CameraPracticePhase.loading &&
                                    !_loadingSlow) ||
                                c.pending != null ||
                                c.phase == CameraPracticePhase.scoring) {
                              return;
                            }
                            _retryingPerformance = true;
                            final controller = c;
                            try {
                              await controller.cancel();
                              if (mounted &&
                                  c == controller &&
                                  widget.active &&
                                  foreground) {
                                unawaited(controller.prepare());
                              }
                            } finally {
                              _retryingPerformance = false;
                            }
                          }
                        : null,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Thử lại'),
                  ),
                ],
              ),
            ),
          );
        },
      );

  double? _effectiveBestScore() {
    // An unscorable attempt must not display a previous numeric result.
    if (c.match?.quality.usable != true) return null;
    var best = _bestScore;
    final candidates = [
      c.verdict?.bestScore,
      if (c.match?.quality.usable == true) c.match?.score,
      if (c.pending?['score'] is num) (c.pending!['score'] as num).toDouble(),
    ];
    for (final value in candidates) {
      if (value != null && value.isFinite) {
        final clamped = value.clamp(0.0, 1.0);
        if (best == null || clamped > best) {
          best = clamped;
        }
      }
    }
    return best;
  }

  Widget _buildErrorPanel(BuildContext context, CameraVisualPalette palette) {
    final scheme = Theme.of(context).colorScheme;
    final code = c.errorCode;
    final isCalmInfo =
        code == 'permission_denied' ||
        code == 'no_camera' ||
        code == 'camera_busy' ||
        code == 'unsupported';
    final title = switch (code) {
      'permission_denied' => 'Chưa được cấp quyền camera',
      'no_camera' => 'Không tìm thấy camera',
      'camera_busy' => 'Camera đang bận ở ứng dụng khác',
      'unsupported' => 'Thiết bị chưa hỗ trợ xử lý camera',
      _ => 'Chưa thực hiện được lượt camera',
    };
    final bg = isCalmInfo
        ? scheme.surfaceContainerLow
        : scheme.errorContainer.withValues(alpha: 0.45);
    final border = isCalmInfo
        ? scheme.outlineVariant
        : scheme.error.withValues(alpha: 0.45);
    final iconBg = isCalmInfo
        ? scheme.primary.withValues(alpha: 0.12)
        : scheme.error.withValues(alpha: 0.14);
    final iconFg = isCalmInfo ? scheme.primary : scheme.error;

    return Semantics(
      liveRegion: true,
      child: Container(
        key: ValueKey(isCalmInfo ? 'camera-info-panel' : 'camera-alert-panel'),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: border),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: iconBg,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                isCalmInfo
                    ? (code == 'permission_denied' || code == 'no_camera'
                          ? Icons.videocam_off_outlined
                          : Icons.info_outline)
                    : Icons.error_outline,
                size: 20,
                color: iconFg,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w700,
                      color: isCalmInfo ? scheme.onSurface : scheme.error,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    status,
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.45,
                      color: scheme.onSurface,
                    ),
                  ),
                  if (code == 'permission_denied' && canOpenMediaAppSettings)
                    TextButton.icon(
                      onPressed: () async {
                        if (!await openMediaAppSettings() && mounted) {
                          if (!context.mounted) return;
                          toast(
                            context,
                            'Chưa mở được Cài đặt. Hãy mở Cài đặt của thiết bị.',
                          );
                        }
                      },
                      icon: const Icon(Icons.settings),
                      label: const Text('Mở Cài đặt'),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSkipLine(BuildContext context, {required bool exempt}) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      key: ValueKey(exempt ? 'camera-exempt-card' : 'camera-skip-note'),
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Text(
        exempt
            ? 'Từ này không cần thực hành camera.'
            : 'Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.',
        style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
      ),
    );
  }

  Widget _buildStageArea(
    BuildContext context,
    CameraVisualPalette palette,
    int thresholdPct,
    String wordName,
  ) {
    final liveCamera = [
      CameraPracticePhase.ready,
      CameraPracticePhase.countdown,
      CameraPracticePhase.recording,
    ].contains(c.phase);

    final (phaseBadge, badgeColor) = switch (c.phase) {
      CameraPracticePhase.ready => ('Sẵn sàng', palette.passFg),
      CameraPracticePhase.countdown => (
        'Chuẩn bị ${c.countdown}',
        palette.retryFg,
      ),
      CameraPracticePhase.recording => ('Đang quay', const Color(0xFFF87171)),
      CameraPracticePhase.permission => ('Xin quyền camera', palette.infoFg),
      CameraPracticePhase.loading => ('Đang chuẩn bị…', palette.infoFg),
      CameraPracticePhase.scoring => ('Đang chấm…', palette.infoFg),
      _ => (
        c.hasTemplate ? 'Sẵn sàng bật camera' : 'Thiếu mẫu',
        c.hasTemplate ? palette.infoFg : palette.retryFg,
      ),
    };

    Widget stageBody;

    if (liveCamera) {
      stageBody = RepaintBoundary(
        child: Semantics(
          image: true,
          label: 'Xem trước điểm tay và tư thế trực tiếp, không lưu hình ảnh',
          child: ExcludeSemantics(
            child: ValueListenableBuilder<LandmarkFrame?>(
              valueListenable: c.preview,
              builder: (context, frame, _) => Stack(
                fit: StackFit.expand,
                children: [
                  CustomPaint(
                    painter: _LandmarkPreview(
                      frame,
                      palette.handColor,
                      palette.poseColor,
                    ),
                    child: frame == null
                        ? const Center(
                            child: Padding(
                              padding: EdgeInsets.symmetric(horizontal: 24),
                              child: Text(
                                'Đang chờ điểm tay và tư thế…',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: Color(0xFFCBD5E1),
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          )
                        : null,
                  ),
                  if (c.phase == CameraPracticePhase.recording)
                    Positioned(
                      right: 16,
                      bottom: 16,
                      child: SizedBox(
                        width: 40,
                        height: 40,
                        child: CircularProgressIndicator(
                          value: c.recordingProgress,
                          strokeWidth: 4,
                          semanticsLabel: 'Tiến độ ghi hình',
                          backgroundColor: Colors.white24,
                          color: palette.infoFg,
                        ),
                      ),
                    ),
                  if (c.phase == CameraPracticePhase.countdown)
                    Center(
                      child: Container(
                        width: 88,
                        height: 88,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: const Color(0xFF0F172A)
                              .withValues(alpha: 0.84),
                          shape: BoxShape.circle,
                          border: Border.all(color: palette.retryFg, width: 3),
                        ),
                        child: Text(
                          '${c.countdown}',
                          style: const TextStyle(
                            fontSize: 40,
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      );
    } else if ([CameraPracticePhase.scoring].contains(c.phase)) {
      stageBody = Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 38, 20, 14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: palette.infoFg.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(
                  c.phase == CameraPracticePhase.scoring
                      ? Icons.analytics_outlined
                      : Icons.videocam_outlined,
                  size: 24,
                  color: const Color(0xFF93C5FD),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                status,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFFF8FAFC),
                ),
              ),
              if (!MediaQuery.disableAnimationsOf(context)) ...[
                const SizedBox(height: 10),
                const SizedBox(
                  width: 160,
                  child: LinearProgressIndicator(minHeight: 4),
                ),
              ],
            ],
          ),
        ),
      );
    } else {
      // Idle launchpad (or no-template state)
      stageBody = Center(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(22, 42, 22, 20),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 54,
                  height: 54,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.16),
                    ),
                  ),
                  child: Icon(
                    c.hasTemplate
                        ? Icons.videocam_outlined
                        : Icons.videocam_off_outlined,
                    size: 26,
                    color: c.hasTemplate
                        ? const Color(0xFF93C5FD)
                        : const Color(0xFFFBBF24),
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  c.hasTemplate
                      ? (wordName.isNotEmpty
                            ? 'Sẵn sàng thực hành “$wordName”'
                            : 'Sẵn sàng thực hành bằng camera')
                      : 'Từ này chưa có mẫu đối chiếu',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFFF8FAFC),
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  c.hasTemplate
                      ? 'Đặt đầu, hai vai và hai tay trong khung; ngồi lùi ra để thấy cả hai tay.'
                      : 'Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 12.5,
                    height: 1.45,
                    color: Color(0xFFCBD5E1),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return ValueListenableBuilder<LandmarkFrame?>(
      valueListenable: c.preview,
      builder: (context, frame, _) => LayoutBuilder(
        builder: (context, constraints) => CameraStageFrame(
          height:
              (constraints.maxWidth /
                      (frame != null &&
                              frame.aspect.isFinite &&
                              frame.aspect > 0
                          ? frame.aspect
                          : 4 / 3))
                  .clamp(
                    160.0,
                    (MediaQuery.sizeOf(context).height - 300).clamp(
                      160.0,
                      720.0,
                    ),
                  ),
          bottomOverlay: liveCamera
              ? const Padding(
                  padding: EdgeInsets.only(right: 56),
                  child: Text(
                    'Đặt đầu, hai vai và hai tay trong khung; ngồi lùi ra để thấy cả hai tay.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      backgroundColor: Color(0xCC0B1325),
                    ),
                  ),
                )
              : null,
          targetLabel: 'Ký hiệu · Đạt ≥ $thresholdPct%',
          phaseBadge: phaseBadge,
          phaseBadgeColor: badgeColor,
          child: stageBody,
        ),
      ),
    );
  }

  Widget _buildResultCard(
    BuildContext context,
    CameraVisualPalette palette,
    int thresholdPct,
    double? bestScore,
  ) {
    final passed = c.verdict?.passed == true;
    final usable = c.match?.quality.usable == true;
    final lowFps = c.reasons.contains('LOW_FPS');
    final delegate = c.source is NativeLandmarkSource
        ? (c.source as NativeLandmarkSource).delegate
        : 'chưa xác định';
    final tips = c.reasons
        .map((r) => _tips[r] ?? 'Giữ tay, vai trong khung và xem lại mẫu chậm.')
        .toSet()
        .toList();
    return Container(
      key: ValueKey(passed ? 'camera-result-pass' : 'camera-result-retry'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: passed ? palette.passBg : palette.retryBg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: passed ? palette.passBorder : palette.retryBorder,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (lowFps) ...[
            Text(
              'Chưa chấm được lượt này',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Semantics(
              liveRegion: true,
              child: Text(
                'Máy xử lý ~${(c.match?.quality.fps ?? 0).toStringAsFixed(1)} khung/giây · chế độ $delegate.',
              ),
            ),
          ],
          if (!lowFps)
            CameraScoreThresholdMeter(
              threshold: widget.policy.scoreThreshold,
              score: usable ? c.match?.score : null,
              bestScore: bestScore,
              passed: passed,
              isRetry: !passed,
              compact: true,
            ),
          const SizedBox(height: 8),
          if (!lowFps)
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                Chip(label: Text(usable ? 'Ghi hình rõ' : 'Chưa đủ dữ liệu')),
                Chip(
                  label: Text(
                    bestScore == null
                        ? 'Chưa có điểm'
                        : 'Cao nhất ${(bestScore * 100).round()}%',
                  ),
                ),
              ],
            ),
          if (c.match?.components.isNotEmpty == true) ...[
            const SizedBox(height: 8),
            for (final item in [
              ('handShape', 'Dạng tay'),
              ('pathShape', 'Đường chuyển động'),
              ('tempo', 'Nhịp độ'),
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            item.$2,
                            style: Theme.of(context).textTheme.labelMedium,
                          ),
                        ),
                        Text(
                          '${((c.match!.components[item.$1] as num) * 100).round()}%',
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    LinearProgressIndicator(
                      value: (c.match!.components[item.$1] as num)
                          .toDouble()
                          .clamp(0, 1),
                      semanticsLabel: '${item.$2} (phần trăm)',
                      semanticsValue:
                          '${((c.match!.components[item.$1] as num) * 100).round()}',
                      minHeight: 6,
                    ),
                  ],
                ),
              ),
          ],
          if (!passed && !lowFps) ...[
            for (final tip in tips.take(
              usable ? (_showAllHints ? tips.length : 2) : 1,
            ))
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text('• $tip'),
              ),
            if (usable && tips.length > 2)
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: () => setState(() => _showAllHints = !_showAllHints),
                child: Text(_showAllHints ? 'Thu gọn' : 'Xem thêm'),
              ),
          ],
          if (!usable && c.unscorableStreak >= 2)
            const Text('Đứng cách camera ~1 m, đủ sáng, hai tay trong khung'),
          const SizedBox(height: 8),
          _buildActions(
            widget.active && foreground,
            widget.active && foreground,
          ),
        ],
      ),
    );
  }

  Widget _buildActions(bool active, bool enabled) {
    VoidCallback? action;
    String? label;
    if (c.templateStale) {
      label = 'Tải lại bài học';
      action = active
          ? () {
              if (widget.onReload != null) {
                unawaited(widget.onReload!());
              } else {
                replaceAppRoute(
                  context,
                  '/learn/topic/${widget.topicId}?study=1',
                );
              }
            }
          : null;
    } else if (c.phase == CameraPracticePhase.ready) {
      label = 'Bắt đầu · đếm ngược 3–2–1';
      action = active ? c.record : null;
    } else if (c.pending != null) {
      label = c.waiting ? 'Vui lòng chờ…' : 'Gửi lại kết quả cùng lượt';
      action = enabled && !c.waiting ? c.retrySubmission : null;
    } else if (!c.busy) {
      label = c.phase == CameraPracticePhase.idle
          ? 'Thực hành bằng camera'
          : c.phase == CameraPracticePhase.result
          ? 'Thử lại'
          : 'Thử lại bằng camera';
      action = enabled && c.hasTemplate ? c.prepare : null;
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        if (label != null)
          Expanded(
            child: FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, 48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              ),
              onPressed: action,
              child: Semantics(
                label: label,
                excludeSemantics: true,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(label, maxLines: 1),
                ),
              ),
            ),
          ),
        if (c.busy || c.phase == CameraPracticePhase.ready) ...[
          if (label != null) const SizedBox(width: 8),
          Expanded(
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              ),
              onPressed: () => c.cancel(),
              child: const FittedBox(
                fit: BoxFit.scaleDown,
                child: Text('Hủy và tắt camera', maxLines: 1),
              ),
            ),
          ),
        ],
        if (widget.onReviewSample != null) ...[
          const SizedBox(width: 8),
          Expanded(
            child: OutlinedButton(
              key: const ValueKey('camera-review-sample-btn'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              ),
              onPressed: widget.onReviewSample,
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  c.phase == CameraPracticePhase.result
                      ? c.unscorableStreak >= 2
                            ? 'Xem mẫu rồi thử lại'
                            : 'Xem lại mẫu'
                      : 'Xem lại video mẫu',
                  maxLines: 1,
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: c,
    builder: (context, _) {
      final palette = CameraVisualPalette.of(context);
      if (widget.word['cameraExempt'] == true) {
        return _buildSkipLine(context, exempt: true);
      }
      if (!c.hasTemplate && !c.templateStale) {
        return _buildSkipLine(context, exempt: false);
      }

      final scheme = Theme.of(context).colorScheme;
      final active = widget.active && foreground;
      final enabled = active && !c.busy;
      final thresholdPct = (widget.policy.scoreThreshold * 100).round();
      final wordName = '${widget.word['word'] ?? ''}'.trim();
      final bestScore = _effectiveBestScore();
      final alreadyPassed =
          c.verdict?.passed == true || widget.word['cameraStatus'] == 'PASSED';
      final showStage =
          c.phase != CameraPracticePhase.result &&
          c.phase != CameraPracticePhase.error &&
          (c.hasTemplate || c.phase != CameraPracticePhase.idle);

      return AppCard(
        key: const ValueKey('camera-practice-card'),
        padding: const EdgeInsets.all(14),
        child: Semantics(
          container: true,
          explicitChildNodes: true,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: scheme.primary.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(
                      Icons.videocam_outlined,
                      size: 22,
                      color: scheme.primary,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Semantics(
                          header: true,
                          child: Text(
                            'Thực hành camera',
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(fontWeight: FontWeight.w800),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${wordName.isNotEmpty ? 'Ký hiệu “$wordName” · ' : ''}Đạt từ $thresholdPct%',
                          style: TextStyle(
                            fontSize: 13,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (alreadyPassed)
                    CameraBadgePill(
                      text: 'Đã đạt',
                      color: palette.passFg,
                      icon: Icons.check_circle_outline,
                    ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(
                    Icons.verified_user_outlined,
                    size: 14,
                    color: scheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Video chỉ xử lý trên máy bạn',
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                ],
              ),
              if (alreadyPassed && c.phase == CameraPracticePhase.idle) ...[
                const SizedBox(height: 10),
                Container(
                  key: const ValueKey('camera-already-passed-banner'),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: palette.passBg,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: palette.passBorder),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.check_circle_rounded,
                        size: 18,
                        color: palette.passFg,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Bạn đã đạt thực hành camera cho từ này và có thể luyện thêm bất cứ lúc nào.',
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: scheme.onSurface,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 10),
              if (c.phase == CameraPracticePhase.error)
                _buildErrorPanel(context, palette)
              else
                Semantics(
                  container: true,
                  liveRegion: true,
                  // Keep confirmed feedback separate from the card and its controls.
                  label: announcement,
                  excludeSemantics: true,
                  child: Text(
                    status,
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w600,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
              _buildPerformanceGuidance(active),
              if (showStage) ...[
                const SizedBox(height: 12),
                _buildStageArea(context, palette, thresholdPct, wordName),
              ],
              if (c.phase == CameraPracticePhase.result) ...[
                const SizedBox(height: 12),
                _buildResultCard(context, palette, thresholdPct, bestScore),
                LearningAttemptAdvice(
                  key: ValueKey(c.reportAttempt),
                  word: wordName,
                  components: c.match?.components,
                  previousComponents: c.previousComponents,
                  adviceVariant: c.adviceVariant,
                  reasons: c.reasons,
                  bestScore: bestScore,
                ),
              ],
              if (c.phase == CameraPracticePhase.error &&
                  c.pending != null) ...[
                const SizedBox(height: 10),
                CameraScoreThresholdMeter(
                  threshold: widget.policy.scoreThreshold,
                  isRetry: true,
                  liveHint: 'Kết quả lượt vừa rồi đang chờ gửi lên máy chủ',
                ),
              ],
              if ((c.phase == CameraPracticePhase.result ||
                      c.phase == CameraPracticePhase.error) &&
                  c.reportAttempt != null)
                if (c.match?.quality.usable == true)
                  ScoringReportButton(
                    key: ValueKey(c.reportAttempt!['attemptId']),
                    service: widget.service,
                    attempt: c.reportAttempt!,
                    template: c.templateRef,
                  ),
              const SizedBox(height: 8),
              if (c.phase != CameraPracticePhase.result)
                _buildActions(active, enabled),
              const SizedBox(height: 8),
              Text(
                'Thời lượng ghi hình',
                style: Theme.of(context).textTheme.labelMedium,
              ),
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: SizedBox(
                  key: const ValueKey(RecordingDurationMode.custom),
                  width: 180,
                  child: TextFormField(
                    key: const ValueKey('camera-custom-duration'),
                    controller: _durationInput,
                    enabled: enabled && !c.busy,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(
                      labelText: 'Tùy chỉnh',
                      helperText: '2–8 giây',
                      suffix: Text(
                        'giây',
                        key: ValueKey('camera-duration-seconds'),
                      ),
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    validator: (value) {
                      final seconds = double.tryParse(
                        (value ?? '').replaceAll(',', '.'),
                      );
                      return seconds == null ||
                              !seconds.isFinite ||
                              seconds < 2 ||
                              seconds > 8
                          ? 'Nhập 2–8 giây'
                          : null;
                    },
                    autovalidateMode: AutovalidateMode.onUserInteraction,
                    onEditingComplete: () {
                      _durationInput.text = (_customDurationMs / 1000)
                          .toStringAsFixed(1)
                          .replaceAll('.', ',');
                      FocusScope.of(context).unfocus();
                    },
                    onChanged: (value) {
                      final seconds = double.tryParse(
                        value.replaceAll(',', '.'),
                      );
                      if (seconds != null &&
                          seconds.isFinite &&
                          seconds >= 2 &&
                          seconds <= 8) {
                        unawaited(_setCustomDuration(seconds * 1000));
                      }
                    },
                  ),
                ),
              ),
              if (widget.onReviewSample == null &&
                  widget.word['videoUrl'] is String &&
                  '${widget.word['videoUrl']}'.isNotEmpty) ...[
                const SizedBox(height: 6),
                _SlowSample(url: widget.word['videoUrl'], active: active),
              ],
            ],
          ),
        ),
      );
    },
  );
}

class _LandmarkPreview extends CustomPainter {
  _LandmarkPreview(this.frame, this.handColor, this.poseColor);
  final LandmarkFrame? frame;
  final Color handColor;
  final Color poseColor;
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
    final posePaint = Paint()
      ..color = poseColor
      ..strokeWidth = 2.5
      ..strokeCap = StrokeCap.round;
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
        canvas.drawLine(xy(a), xy(b), posePaint);
      }
    }
    final handPaint = Paint()
      ..color = handColor
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round;
    final jointPaint = Paint()..color = Colors.white;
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
          canvas.drawLine(
            xy(hand[chain[i - 1]]),
            xy(hand[chain[i]]),
            handPaint,
          );
        }
      }
      for (final p in hand) {
        final center = xy(p);
        canvas.drawCircle(center, 3.2, handPaint);
        canvas.drawCircle(center, 1.5, jointPaint);
      }
    }
  }

  @override
  bool shouldRepaint(_LandmarkPreview old) =>
      old.frame != frame ||
      old.handColor != handColor ||
      old.poseColor != poseColor;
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
      if (video?.value.isInitialized == true) ...[
        ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: AspectRatio(
            aspectRatio: 4 / 3,
            child: Center(
              child: AspectRatio(
                aspectRatio: video!.value.aspectRatio,
                child: SignVideoSurface(video!),
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
      ],
      OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(double.infinity, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        onPressed: loading || !widget.active ? null : play,
        icon: Icon(
          video?.value.isPlaying == true
              ? Icons.pause_rounded
              : Icons.slow_motion_video_rounded,
          size: 19,
        ),
        label: Text(
          loading
              ? 'Đang tải video mẫu…'
              : video?.value.isPlaying == true
              ? 'Tạm dừng mẫu 0,5×'
              : 'Xem video mẫu chậm 0,5×',
        ),
      ),
      if (error != null) ...[
        const SizedBox(height: 6),
        Semantics(liveRegion: true, child: Text(error!)),
      ],
    ],
  );
}

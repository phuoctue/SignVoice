import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../../core/navigation.dart';
import '../../../services/learning/learning_service.dart';
import '../../../services/media/sign_video_source.dart';
import '../../../services/media/video_source.dart';
import '../../../widgets/sign_video_surface.dart';
import '../../../widgets/ui.dart';
import 'camera_api_model.dart';
import 'camera_practice_controller.dart';
import 'camera_practice_visuals.dart';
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
  double? _bestScore;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _bestScore = _initialBestScore(widget.word);
    _create();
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
      _bestScore = _initialBestScore(widget.word);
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

  double? _effectiveBestScore() {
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

  Widget _buildExemptCard(BuildContext context, CameraVisualPalette palette) {
    final scheme = Theme.of(context).colorScheme;
    return AppCard(
      key: const ValueKey('camera-exempt-card'),
      color: palette.passBg,
      borderColor: palette.passBorder,
      padding: const EdgeInsets.all(14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: palette.passFg.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.verified_outlined, size: 20, color: palette.passFg),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CameraBadgePill(
                  text: 'Miễn camera',
                  color: palette.passFg,
                  icon: Icons.check_circle_outline,
                ),
                const SizedBox(height: 6),
                Text(
                  'Từ này không cần luyện bằng camera tay.',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: scheme.onSurface,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOptionalNoTemplateCard(
    BuildContext context,
    CameraVisualPalette palette,
  ) {
    final scheme = Theme.of(context).colorScheme;
    return AppCard(
      key: const ValueKey('camera-optional-note'),
      color: palette.infoBg,
      borderColor: palette.infoBorder,
      padding: const EdgeInsets.all(14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: palette.infoFg.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.info_outline_rounded, size: 20, color: palette.infoFg),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CameraBadgePill(text: 'Tùy chọn', color: palette.infoFg),
                const SizedBox(height: 6),
                Text(
                  'Chưa có mẫu đối chiếu, bạn vẫn học bình thường.',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: scheme.onSurface,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStageArea(
    BuildContext context,
    CameraVisualPalette palette,
    int thresholdPct,
    String wordName,
  ) {
    final size = MediaQuery.sizeOf(context);
    final disableAnim = MediaQuery.disableAnimationsOf(context);
    final liveCamera = [
      CameraPracticePhase.ready,
      CameraPracticePhase.countdown,
      CameraPracticePhase.recording,
    ].contains(c.phase);
    final stageHeight = liveCamera
        ? (size.height < 460
              ? 200.0
              : (size.width * 0.68).clamp(250.0, 320.0))
        : (size.height < 460 ? 148.0 : (size.height * 0.25).clamp(156.0, 210.0));

    final (phaseBadge, badgeColor) = switch (c.phase) {
      CameraPracticePhase.ready => ('Sẵn sàng', palette.passFg),
      CameraPracticePhase.countdown => ('Chuẩn bị ${c.countdown}', palette.retryFg),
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
    Widget? bottomOverlay;

    if (liveCamera) {
      stageBody = Semantics(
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
                if (c.phase == CameraPracticePhase.countdown)
                  Center(
                    child: Container(
                      width: 88,
                      height: 88,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: const Color(0xFF0F172A).withValues(alpha: 0.84),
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
      );
      bottomOverlay = ValueListenableBuilder<LandmarkFrame?>(
        valueListenable: c.preview,
        builder: (context, frame, _) {
          final hasHands =
              frame != null && frame.hands.any((hand) => hand != null);
          final label = c.phase == CameraPracticePhase.recording
              ? 'Đang thu ký hiệu · Làm đủ động tác rồi hạ tay'
              : hasHands
              ? 'Đã thấy tay trong khung · Nhấn bắt đầu khi sẵn sàng'
              : 'Giữ mặt, vai và hai tay trong khung hình';
          return Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            decoration: BoxDecoration(
              color: const Color(0xFF0F172A).withValues(alpha: 0.84),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
            ),
            child: Row(
              children: [
                Icon(
                  c.phase == CameraPracticePhase.recording
                      ? Icons.fiber_manual_record_rounded
                      : hasHands
                      ? Icons.check_circle_outline_rounded
                      : Icons.pan_tool_outlined,
                  size: 16,
                  color: c.phase == CameraPracticePhase.recording
                      ? const Color(0xFFF87171)
                      : hasHands
                      ? palette.passFg
                      : const Color(0xFF93C5FD),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    label,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFFF8FAFC),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      );
    } else if ([
      CameraPracticePhase.permission,
      CameraPracticePhase.loading,
      CameraPracticePhase.scoring,
    ].contains(c.phase)) {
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
              if (!disableAnim) ...[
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
                      ? 'Đứng cách camera khoảng 1 sải tay, đủ sáng để thấy rõ vai và hai tay.'
                      : 'Bạn có thể chọn “Học bằng lối thay thế” bên dưới để tiếp tục lộ trình.',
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

    return CameraStageFrame(
      height: stageHeight,
      targetLabel: 'Ký hiệu · Đạt ≥ $thresholdPct%',
      phaseBadge: phaseBadge,
      phaseBadgeColor: badgeColor,
      bottomOverlay: bottomOverlay,
      child: stageBody,
    );
  }

  Widget _buildResultCard(
    BuildContext context,
    CameraVisualPalette palette,
    int thresholdPct,
    double? bestScore,
  ) {
    final scheme = Theme.of(context).colorScheme;
    final verdict = c.verdict;
    final match = c.match;
    final qualityThresholdPct = (widget.policy.qualityThreshold * 100).round();

    if (verdict?.bypass == true) {
      return Container(
        key: const ValueKey('camera-result-bypass'),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: palette.infoBg,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: palette.infoBorder),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: palette.infoFg.withValues(alpha: 0.16),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                Icons.accessibility_new_rounded,
                size: 22,
                color: palette.infoFg,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Đã ghi nhận lối học thay thế',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                      color: palette.infoFg,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Lối học thay thế đã mở bước tiếp theo, nhưng chưa tính đã nhớ cho tới khi bạn hoàn thành luyện tập.',
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.45,
                      color: scheme.onSurface,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      );
    }

    final passed = verdict?.passed == true;
    final usable = match?.quality.usable == true;
    final score = usable ? match?.score : null;
    final qualityScalar = match?.quality.scalar;
    final qualityPct =
        qualityScalar == null ? null : (qualityScalar.clamp(0.0, 1.0) * 100).round();
    final bestPct =
        bestScore == null ? null : (bestScore.clamp(0.0, 1.0) * 100).round();
    final accentFg = passed ? palette.passFg : palette.retryFg;
    final bg = passed ? palette.passBg : palette.retryBg;
    final border = passed ? palette.passBorder : palette.retryBorder;

    final title = passed
        ? 'Khớp mẫu — Đạt thực hành camera'
        : usable
        ? 'Chưa khớp mẫu — Hãy thử lại'
        : 'Cần điều chỉnh khung hình — Hãy thử lại';
    final subtitle = passed
        ? 'Tuyệt vời! Bạn đã mở khóa bước tiếp theo. Hoàn thành luyện tập cuối nhóm để xác nhận đã nhớ từ.'
        : usable
        ? 'Gần đạt rồi! Bạn có thể thử lại không giới hạn hoặc xem lại mẫu ở tốc độ chậm.'
        : 'Chưa đủ tín hiệu rõ để chấm. Điều chỉnh ánh sáng và vị trí tay rồi thử lại.';

    final qualityTile = CameraMetricTile(
      title: 'Chất lượng ghi hình',
      value: usable
          ? (qualityPct != null ? 'Tốt ($qualityPct%)' : 'Đủ điều kiện')
          : 'Chưa đủ điều kiện chấm',
      subtitle: 'Ngưỡng chất lượng riêng: $qualityThresholdPct%',
      valueColor: usable ? palette.passFg : palette.retryFg,
    );

    final bestTile = CameraMetricTile(
      title: 'Điểm cao nhất',
      value: bestPct != null ? '$bestPct/100' : '--/100',
      subtitle: 'Thử lại không giới hạn',
    );

    final tips = c.reasons
        .map(
          (r) => _tips[r] ?? 'Giữ tay, vai trong khung và xem lại mẫu chậm.',
        )
        .toSet()
        .take(2)
        .toList();

    return Container(
      key: ValueKey(passed ? 'camera-result-pass' : 'camera-result-retry'),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: accentFg.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: accentFg.withValues(alpha: 0.4)),
                ),
                child: Icon(
                  passed ? Icons.auto_awesome_rounded : Icons.refresh_rounded,
                  size: 22,
                  color: accentFg,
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
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: accentFg,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      subtitle,
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.45,
                        color: scheme.onSurface,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          CameraScoreThresholdMeter(
            threshold: widget.policy.scoreThreshold,
            score: score,
            bestScore: bestScore,
            passed: passed,
            isRetry: !passed,
          ),
          const SizedBox(height: 10),
          LayoutBuilder(
            builder: (context, constraints) {
              final textScale = MediaQuery.textScalerOf(context).scale(1);
              final twoCols = constraints.maxWidth >= 340 && textScale < 1.4;
              if (twoCols) {
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: qualityTile),
                    const SizedBox(width: 10),
                    Expanded(child: bestTile),
                  ],
                );
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  qualityTile,
                  const SizedBox(height: 8),
                  bestTile,
                ],
              );
            },
          ),
          if (!passed && tips.isNotEmpty) ...[
            const SizedBox(height: 10),
            for (final tip in tips)
              Padding(
                padding: const EdgeInsets.only(top: 3),
                child: Text(
                  '• $tip',
                  style: TextStyle(
                    fontSize: 13,
                    height: 1.45,
                    color: scheme.onSurface,
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: c,
    builder: (context, _) {
      final palette = CameraVisualPalette.of(context);
      if (widget.word['cameraExempt'] == true) {
        return _buildExemptCard(context, palette);
      }
      if (!widget.policy.requiredForProgress &&
          !c.hasTemplate &&
          !c.templateStale) {
        return _buildOptionalNoTemplateCard(context, palette);
      }

      final scheme = Theme.of(context).colorScheme;
      final active = widget.active && foreground;
      final enabled = active && !c.busy;
      final thresholdPct = (widget.policy.scoreThreshold * 100).round();
      final wordName = '${widget.word['word'] ?? ''}'.trim();
      final bestScore = _effectiveBestScore();
      final alreadyPassed =
          c.verdict?.passed == true || widget.word['cameraStatus'] == 'PASSED';
      final alreadyBypassed =
          c.verdict?.bypass == true || widget.word['cameraStatus'] == 'BYPASSED';
      final showStage =
          c.phase != CameraPracticePhase.result &&
          c.phase != CameraPracticePhase.error &&
          (c.hasTemplate || c.phase != CameraPracticePhase.idle);
      final liveCamera = [
        CameraPracticePhase.ready,
        CameraPracticePhase.countdown,
        CameraPracticePhase.recording,
      ].contains(c.phase);

      return AppCard(
        key: const ValueKey('camera-practice-card'),
        padding: const EdgeInsets.all(14),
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
                          'Thực hành ký hiệu',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${wordName.isNotEmpty ? 'Ký hiệu “$wordName” · ' : ''}Đạt từ $thresholdPct% · Thử lại không giới hạn',
                        style: TextStyle(
                          fontSize: 13,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                CameraBadgePill(
                  text: widget.policy.requiredForProgress
                      ? 'Bắt buộc để qua bài'
                      : 'Tùy chọn',
                  color: widget.policy.requiredForProgress
                      ? palette.infoFg
                      : scheme.onSurfaceVariant,
                ),
                if (alreadyPassed)
                  CameraBadgePill(
                    text: 'Đã luyện camera',
                    color: palette.passFg,
                    icon: Icons.check_circle_outline,
                  )
                else if (alreadyBypassed)
                  CameraBadgePill(
                    text: 'Đã dùng lối thay thế',
                    color: palette.infoFg,
                    icon: Icons.accessibility_new_rounded,
                  ),
              ],
            ),
            if (!widget.policy.requiredForProgress) ...[
              const SizedBox(height: 6),
              Text(
                'Camera đang tùy chọn theo chính sách máy chủ.',
                style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
              ),
            ],
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: palette.infoBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: palette.infoBorder),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.verified_user_outlined,
                    size: 18,
                    color: palette.infoFg,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Riêng tư: video chỉ xử lý trên máy. Không gửi ảnh, video hay điểm cơ thể lên máy chủ.',
                      style: TextStyle(
                        fontSize: 12.5,
                        height: 1.45,
                        color: scheme.onSurface,
                      ),
                    ),
                  ),
                ],
              ),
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
            Semantics(
              liveRegion: true,
              child: Text(
                status,
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: c.phase == CameraPracticePhase.error
                      ? palette.retryFg
                      : scheme.onSurface,
                ),
              ),
            ),
            if (showStage) ...[
              const SizedBox(height: 12),
              _buildStageArea(context, palette, thresholdPct, wordName),
              if (c.hasTemplate || liveCamera) ...[
                const SizedBox(height: 10),
                if (liveCamera)
                  ValueListenableBuilder<LandmarkFrame?>(
                    valueListenable: c.preview,
                    builder: (context, frame, _) {
                      final hasHands = frame != null &&
                          frame.hands.any((hand) => hand != null);
                      return CameraScoreThresholdMeter(
                        threshold: widget.policy.scoreThreshold,
                        bestScore: bestScore,
                        liveHint: c.phase == CameraPracticePhase.recording
                            ? 'Đang chấm động tác theo mốc $thresholdPct%'
                            : hasHands
                            ? 'Đã thấy tay · Mốc đạt $thresholdPct%'
                            : 'Đưa tay vào khung · Mốc đạt $thresholdPct%',
                      );
                    },
                  )
                else
                  CameraScoreThresholdMeter(
                    threshold: widget.policy.scoreThreshold,
                    bestScore: bestScore,
                  ),
              ],
            ],
            if (c.phase == CameraPracticePhase.result) ...[
              const SizedBox(height: 12),
              _buildResultCard(context, palette, thresholdPct, bestScore),
            ],
            if (c.phase == CameraPracticePhase.error && c.pending != null) ...[
              const SizedBox(height: 10),
              CameraScoreThresholdMeter(
                threshold: widget.policy.scoreThreshold,
                score: (c.pending!['score'] as num?)?.toDouble(),
                bestScore: bestScore,
                passed: c.pending!['outcome'] == 'PASS',
                isRetry: c.pending!['outcome'] != 'PASS',
                liveHint: 'Kết quả lượt vừa rồi đang chờ gửi lên máy chủ',
              ),
            ],
            const SizedBox(height: 14),
            if (c.templateStale)
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size(double.infinity, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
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
                icon: const Icon(Icons.refresh_rounded, size: 19),
                label: const Text('Tải lại bài học'),
              )
            else if (c.phase == CameraPracticePhase.ready)
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size(double.infinity, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                onPressed: active ? c.record : null,
                icon: const Icon(Icons.play_arrow_rounded, size: 20),
                label: const Text('Bắt đầu · đếm ngược 3–2–1'),
              )
            else if (c.pending != null)
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size(double.infinity, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                onPressed: enabled && !c.waiting ? c.retrySubmission : null,
                icon: const Icon(Icons.cloud_upload_outlined, size: 19),
                label: Text(
                  c.waiting ? 'Vui lòng chờ…' : 'Gửi lại kết quả cùng lượt',
                ),
              )
            else if (!c.busy)
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size(double.infinity, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                onPressed: enabled && c.hasTemplate ? c.prepare : null,
                icon: Icon(
                  c.phase == CameraPracticePhase.idle
                      ? Icons.videocam_outlined
                      : Icons.refresh_rounded,
                  size: 19,
                ),
                label: Text(
                  c.phase == CameraPracticePhase.idle
                      ? 'Thực hành bằng camera'
                      : 'Thử lại bằng camera',
                ),
              ),
            if (c.busy || c.phase == CameraPracticePhase.ready) ...[
              const SizedBox(height: 8),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(double.infinity, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                onPressed: () => c.cancel(),
                icon: const Icon(Icons.close_rounded, size: 18),
                label: const Text('Hủy và tắt camera'),
              ),
            ],
            if (widget.word['videoUrl'] is String &&
                '${widget.word['videoUrl']}'.isNotEmpty) ...[
              const SizedBox(height: 6),
              _SlowSample(url: widget.word['videoUrl'], active: active),
            ],
            if (!c.templateStale) ...[
              const SizedBox(height: 4),
              Semantics(
                button: true,
                expanded: alternatives,
                child: TextButton(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(double.infinity, 48),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: enabled && c.pending == null
                      ? () => setState(() => alternatives = !alternatives)
                      : null,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Flexible(
                        child: Text(
                          'Học bằng lối thay thế',
                          textAlign: TextAlign.center,
                        ),
                      ),
                      const SizedBox(width: 4),
                      Icon(
                        alternatives
                            ? Icons.keyboard_arrow_up_rounded
                            : Icons.keyboard_arrow_down_rounded,
                        size: 18,
                      ),
                    ],
                  ),
                ),
              ),
            ],
            if (alternatives && !c.templateStale) ...[
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: scheme.outlineVariant),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Chọn lý do phù hợp. Lối thay thế không tính đã nhớ và vẫn cần máy chủ xác nhận.',
                      style: TextStyle(
                        fontSize: 12.5,
                        height: 1.45,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(height: 8),
                    for (final reason in widget.policy.bypassReasons)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(double.infinity, 48),
                            alignment: Alignment.centerLeft,
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 10,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onPressed: enabled && c.pending == null
                              ? () => c.bypass(reason)
                              : null,
                          child: Text(_bypassLabels[reason] ?? reason),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ],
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
          canvas.drawLine(xy(hand[chain[i - 1]]), xy(hand[chain[i]]), handPaint);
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
            aspectRatio: video!.value.aspectRatio,
            child: SignVideoSurface(video!),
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

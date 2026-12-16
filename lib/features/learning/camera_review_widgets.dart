import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/camera_practice_controller.dart';
import 'camera_practice/camera_practice_visuals.dart';
import 'camera_practice/guidance.dart';
import 'camera_practice/landmark_frame.dart';
import 'camera_practice/native_landmark_source.dart';
import 'camera_review_model.dart';
import 'learning_widgets.dart';
import 'sentence_widgets.dart';

/// 3-step visual progress bar: Chuẩn bị → Ký → Kết quả.
class ReviewStageStepper extends StatelessWidget {
  const ReviewStageStepper({super.key, required this.stage});

  final ReviewStage stage;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final palette = CameraVisualPalette.of(context);
    final steps = [
      (ReviewStage.prepare, context.l10n.learnStagePrepare, '1'),
      (ReviewStage.signing, context.l10n.learnStageSign, '2'),
      (ReviewStage.result, context.l10n.learnStageResult, '3'),
    ];
    final currentIdx = stage.index;
    return Semantics(
      container: true,
      label: steps[currentIdx].$2,
      child: Row(
        key: const ValueKey('review-stage-stepper'),
        children: [
          for (var i = 0; i < steps.length; i++) ...[
            if (i > 0)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Icon(
                  Icons.chevron_right_rounded,
                  size: 16,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            Expanded(
              child: Container(
                key: ValueKey('review-stage-step-${steps[i].$1.name}'),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                decoration: BoxDecoration(
                  color: i == currentIdx
                      ? scheme.primaryContainer
                      : i < currentIdx
                      ? palette.passBg
                      : scheme.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: i == currentIdx
                        ? scheme.primary
                        : i < currentIdx
                        ? palette.passBorder
                        : scheme.outlineVariant,
                    width: i == currentIdx ? 1.5 : 1,
                  ),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (i < currentIdx)
                      Icon(Icons.check_rounded, size: 15, color: palette.passFg)
                    else
                      Text(
                        '${steps[i].$3}.',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          color: i == currentIdx
                              ? scheme.onPrimaryContainer
                              : scheme.onSurfaceVariant,
                        ),
                      ),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        steps[i].$2,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: i == currentIdx
                              ? FontWeight.w800
                              : FontWeight.w600,
                          color: i == currentIdx
                              ? scheme.onPrimaryContainer
                              : i < currentIdx
                              ? palette.passFg
                              : scheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Ordered word chips for a sentence in "Ôn theo câu".
class SentenceWordChipsBar extends StatelessWidget {
  const SentenceWordChipsBar({
    super.key,
    required this.sentence,
    required this.activeWordIndex,
    required this.outcomeAtWord,
  });

  final SentenceReviewUnit sentence;
  final int activeWordIndex;
  final WordReviewOutcome? Function(int wordIndex) outcomeAtWord;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final palette = CameraVisualPalette.of(context);
    return AppCard(
      key: const ValueKey('sentence-word-chips-card'),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            sentence.displayText,
            style: Theme.of(
              context,
            ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
          ),
          if (!sentence.orderApproved) ...[
            const SizedBox(height: 6),
            Text(
              context.l10n.learnProvisionalOrderSelfCheckNote,
              key: const ValueKey('sentence-provisional-order-note'),
              style: TextStyle(
                fontSize: 12,
                color: scheme.onSurfaceVariant,
              ),
            ),
          ],
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (var i = 0; i < sentence.words.length; i++)
                _buildWordChip(
                  context,
                  index: i,
                  word: sentence.words[i],
                  active: i == activeWordIndex,
                  outcome: outcomeAtWord(i),
                  scheme: scheme,
                  palette: palette,
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildWordChip(
    BuildContext context, {
    required int index,
    required CameraReviewWord word,
    required bool active,
    required WordReviewOutcome? outcome,
    required ColorScheme scheme,
    required CameraVisualPalette palette,
  }) {
    final passed = outcome?.passed == true;
    final failed = outcome != null && !outcome.passed;
    final Color bg;
    final Color border;
    final Color fg;
    IconData? icon;
    if (passed) {
      bg = palette.passBg;
      border = palette.passBorder;
      fg = palette.passFg;
      icon = Icons.check_circle_outline_rounded;
    } else if (failed) {
      bg = palette.retryBg;
      border = palette.retryBorder;
      fg = palette.retryFg;
      icon = Icons.refresh_rounded;
    } else if (active) {
      bg = scheme.primaryContainer;
      border = scheme.primary;
      fg = scheme.onPrimaryContainer;
      icon = Icons.front_hand_outlined;
    } else {
      bg = scheme.surfaceContainerLow;
      border = scheme.outlineVariant;
      fg = scheme.onSurfaceVariant;
    }
    final pct = outcome?.score != null
        ? ' ${(outcome!.score!.clamp(0.0, 1.0) * 100).round()}%'
        : '';
    return Container(
      key: ValueKey('sentence-word-chip-$index'),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: border, width: active ? 2 : 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 15, color: fg),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              '${index + 1}. ${word.word}$pct',
              style: TextStyle(
                fontSize: 13,
                fontWeight: active || passed || failed
                    ? FontWeight.w700
                    : FontWeight.w500,
                color: fg,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Mobile-first camera recall / self-check stage widget.
/// Camera stays OFF until the learner explicitly taps "Bật camera".
class CameraReviewStageCard extends StatefulWidget {
  const CameraReviewStageCard({
    super.key,
    required this.word,
    required this.service,
    required this.policy,
    required this.stage,
    required this.checkMode,
    required this.onStageChanged,
    required this.onResult,
    required this.onNext,
    required this.nextLabel,
    this.fallbackReason,
    this.referenceVideoUrl,
    this.existingOutcome,
    this.submitCameraAttempt = false,
    this.assignmentId,
    this.onCameraUnavailable,
    this.onForceSelfCheck,
    this.onRetryWord,
    this.landmarkSourceFactory,
    this.busy = false,
  });

  final CameraReviewWord word;
  final LearningService service;
  final CameraPolicy policy;
  final ReviewStage stage;
  final WordCheckMode checkMode;
  final SelfCheckFallbackReason? fallbackReason;
  final String? referenceVideoUrl;
  final WordReviewOutcome? existingOutcome;
  final bool submitCameraAttempt;
  final String? assignmentId;
  final ValueChanged<ReviewStage> onStageChanged;
  final ValueChanged<WordReviewOutcome> onResult;
  final VoidCallback onNext;
  final String nextLabel;
  final void Function({required bool permissionDenied})? onCameraUnavailable;
  final VoidCallback? onForceSelfCheck;
  final VoidCallback? onRetryWord;
  final LandmarkSource Function()? landmarkSourceFactory;
  final bool busy;

  @override
  State<CameraReviewStageCard> createState() => _CameraReviewStageCardState();
}

class _CameraReviewStageCardState extends State<CameraReviewStageCard>
    with WidgetsBindingObserver {
  CameraPracticeController? _controller;
  bool _selfCheckRevealed = false;
  bool _reportedUnavailable = false;
  bool _cameraTurnedOn = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _syncController();
  }

  @override
  void didUpdateWidget(covariant CameraReviewStageCard old) {
    super.didUpdateWidget(old);
    final wordChanged =
        old.word.entryId != widget.word.entryId ||
        old.word.word != widget.word.word ||
        old.word.topicId != widget.word.topicId ||
        old.word.templateRef?.url != widget.word.templateRef?.url;
    if (wordChanged) {
      _selfCheckRevealed = false;
      _reportedUnavailable = false;
      _cameraTurnedOn = false;
      _disposeController();
      _syncController();
    } else if (old.checkMode != widget.checkMode) {
      if (widget.checkMode == WordCheckMode.selfCheck) {
        _cameraTurnedOn = false;
        _disposeController();
      } else {
        _syncController();
      }
    } else if (old.stage != widget.stage &&
        widget.stage == ReviewStage.prepare) {
      _selfCheckRevealed = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) {
      unawaited(_controller?.cancel());
      if (mounted && _cameraTurnedOn) {
        setState(() => _cameraTurnedOn = false);
      }
    }
  }

  void _syncController() {
    if (widget.checkMode != WordCheckMode.camera ||
        !widget.word.hasTemplate(widget.policy)) {
      return;
    }
    final ctrl = CameraPracticeController(
      service: widget.service,
      source: widget.landmarkSourceFactory?.call() ?? NativeLandmarkSource(),
      topicId: widget.word.topicId,
      entryId: widget.word.entryId,
      policy: widget.policy,
      templateRef: widget.word.templateRef,
      submitAttempt: widget.submitCameraAttempt,
      assignmentId: widget.assignmentId,
      onConfirmed: _handleCameraConfirmed,
    );
    ctrl.addListener(_onControllerTick);
    _controller = ctrl;
  }

  void _disposeController() {
    final ctrl = _controller;
    _controller = null;
    if (ctrl != null) {
      ctrl.removeListener(_onControllerTick);
      ctrl.dispose();
    }
  }

  void _onControllerTick() {
    final ctrl = _controller;
    if (!mounted || ctrl == null) return;
    if (ctrl.phase == CameraPracticePhase.error && !_reportedUnavailable) {
      final code = ctrl.errorCode;
      if (code == 'permission_denied' ||
          code == 'no_camera' ||
          code == 'unsupported') {
        _reportedUnavailable = true;
        _cameraTurnedOn = false;
        widget.onCameraUnavailable?.call(
          permissionDenied: code == 'permission_denied',
        );
      }
    }
    setState(() {});
  }

  void _handleCameraConfirmed(CameraAttemptVerdict verdict) {
    if (!mounted) return;
    final ctrl = _controller;
    final match = ctrl?.match;
    final duration = (ctrl?.reportAttempt?['durationMs'] as num?)?.toInt();
    setState(() => _cameraTurnedOn = false);
    widget.onResult(
      WordReviewOutcome(
        word: widget.word,
        passed: verdict.passed,
        mode: WordCheckMode.camera,
        score: verdict.bestScore ?? match?.score,
        quality: match?.quality.scalar,
        durationMs: duration,
        cameraAttemptId: verdict.attemptId,
      ),
    );
  }

  Future<void> _turnOnCamera() async {
    final ctrl = _controller;
    if (ctrl == null) return;
    if (ctrl.pending != null) {
      await ctrl.retrySubmission();
      return;
    }
    setState(() => _cameraTurnedOn = true);
    widget.onStageChanged(ReviewStage.signing);
    await ctrl.prepare();
  }

  Future<void> _turnOffCamera() async {
    await _controller?.cancel();
    if (!mounted) return;
    setState(() => _cameraTurnedOn = false);
    widget.onStageChanged(ReviewStage.prepare);
  }

  void _retry() {
    _selfCheckRevealed = false;
    _cameraTurnedOn = false;
    unawaited(_controller?.cancel());
    widget.onRetryWord?.call();
    widget.onStageChanged(ReviewStage.prepare);
    setState(() {});
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _disposeController();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final palette = CameraVisualPalette.of(context);
    final thresholdPct = (widget.policy.scoreThreshold * 100).round();
    final isSelfCheck = widget.checkMode == WordCheckMode.selfCheck;

    return AppCard(
      key: const ValueKey('camera-review-stage-card'),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ReviewStageStepper(stage: widget.stage),
          const SizedBox(height: 14),
          // Meaning / word prompt (no video shown during prepare/signing).
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: scheme.outlineVariant),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      context.l10n.learnSignThisMeaning,
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: scheme.primary,
                      ),
                    ),
                    CameraBadgePill(
                      text: isSelfCheck
                          ? context.l10n.learnSelfCheckMode
                          : context.l10n.learnSignPassAtP0(thresholdPct),
                      color: isSelfCheck ? palette.retryFg : palette.infoFg,
                      icon: isSelfCheck
                          ? Icons.visibility_outlined
                          : Icons.videocam_outlined,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Semantics(
                  header: true,
                  child: Text(
                    widget.word.word,
                    key: const ValueKey('camera-review-target-word'),
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                if (widget.word.definition.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    widget.word.definition,
                    style: TextStyle(
                      fontSize: 13.5,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (isSelfCheck)
            _buildSelfCheckFlow(context, scheme, palette)
          else
            _buildCameraFlow(context, scheme, palette, thresholdPct),
        ],
      ),
    );
  }

  Widget _buildPrivacyRow(BuildContext context, ColorScheme scheme) => Row(
    key: const ValueKey('camera-review-privacy-note'),
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Icon(
        Icons.verified_user_outlined,
        size: 16,
        color: scheme.onSurfaceVariant,
      ),
      const SizedBox(width: 6),
      Expanded(
        child: Text(
          context.l10n.learnCameraPrivacyNote,
          style: TextStyle(
            fontSize: 12,
            height: 1.4,
            color: scheme.onSurfaceVariant,
          ),
        ),
      ),
    ],
  );

  Widget _buildCameraFlow(
    BuildContext context,
    ColorScheme scheme,
    CameraVisualPalette palette,
    int thresholdPct,
  ) {
    final ctrl = _controller;
    if (widget.stage == ReviewStage.result && widget.existingOutcome != null) {
      return _buildCameraResult(
        context,
        scheme,
        palette,
        widget.existingOutcome!,
      );
    }

    final phase = ctrl?.phase ?? CameraPracticePhase.idle;
    final liveCamera =
        _cameraTurnedOn &&
        (phase == CameraPracticePhase.ready ||
            phase == CameraPracticePhase.countdown ||
            phase == CameraPracticePhase.recording);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final previewHeight = liveCamera
                ? (constraints.maxWidth * 0.92).clamp(240.0, 400.0)
                : (constraints.maxWidth * 0.66).clamp(196.0, 268.0);
            return CameraStageFrame(
              height: previewHeight,
              targetLabel: context.l10n.learnSignPassAtP0(thresholdPct),
              phaseBadge: switch (phase) {
                CameraPracticePhase.ready => context.l10n.learnReady,
                CameraPracticePhase.countdown => context.l10n
                    .learnGetReadyP0Variant2(ctrl?.countdown ?? 3),
                CameraPracticePhase.recording => context.l10n.learnRecording,
                CameraPracticePhase.permission =>
                  context.l10n.learnRequestingCameraAccess,
                CameraPracticePhase.loading => context.l10n.learnPreparing,
                CameraPracticePhase.scoring => context.l10n.learnScoring,
                _ => context.l10n.learnStagePrepare,
              },
              phaseBadgeColor: switch (phase) {
                CameraPracticePhase.ready => palette.passFg,
                CameraPracticePhase.countdown => palette.retryFg,
                CameraPracticePhase.recording => const Color(0xFFF87171),
                _ => palette.infoFg,
              },
              bottomOverlay: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xCC0B1325),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  context.l10n.learnHandFrameGuide,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              child: liveCamera && ctrl != null
                  ? _buildLiveLandmarkStage(context, ctrl, palette)
                  : _buildIdleViewfinder(context, phase, palette),
            );
          },
        ),
        const SizedBox(height: 10),
        _buildPrivacyRow(context, scheme),
        if (phase == CameraPracticePhase.error && ctrl?.error != null) ...[
          const SizedBox(height: 10),
          Semantics(
            liveRegion: true,
            child: Notice(ctrl!.error!, key: const ValueKey('camera-review-err')),
          ),
        ],
        const SizedBox(height: 12),
        if (phase == CameraPracticePhase.error &&
            ctrl != null &&
            ctrl.pending != null) ...[
          FilledButton.icon(
            key: const ValueKey('camera-review-retry-submit-btn'),
            style: FilledButton.styleFrom(
              minimumSize: const Size(double.infinity, 50),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: (widget.busy || ctrl.waiting)
                ? null
                : () => unawaited(ctrl.retrySubmission()),
            icon: const Icon(Icons.refresh_rounded),
            label: Text(context.l10n.learnResendCameraResult),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            key: const ValueKey('camera-review-discard-pending-btn'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(double.infinity, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: widget.busy ? null : _turnOffCamera,
            icon: const Icon(Icons.close_rounded),
            label: Text(context.l10n.learnCancelAndTurnOffCamera),
          ),
          if (widget.onForceSelfCheck != null) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(
              key: const ValueKey('camera-review-selfcheck-btn'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(double.infinity, 48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: widget.busy
                  ? null
                  : () {
                      unawaited(ctrl.cancel());
                      widget.onForceSelfCheck?.call();
                    },
              icon: const Icon(Icons.visibility_outlined),
              label: Text(context.l10n.learnSelfCheckSwitchBtn),
            ),
          ],
        ] else if (!_cameraTurnedOn ||
            phase == CameraPracticePhase.idle ||
            phase == CameraPracticePhase.error) ...[
          FilledButton.icon(
            key: const ValueKey('camera-review-enable-btn'),
            style: FilledButton.styleFrom(
              minimumSize: const Size(double.infinity, 50),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: widget.busy ? null : _turnOnCamera,
            icon: const Icon(Icons.videocam_rounded),
            label: Text(context.l10n.learnTurnOnCamera),
          ),
          if (widget.onForceSelfCheck != null) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(
              key: const ValueKey('camera-review-selfcheck-btn'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(double.infinity, 48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: widget.busy ? null : widget.onForceSelfCheck,
              icon: const Icon(Icons.visibility_outlined),
              label: Text(context.l10n.learnSelfCheckSwitchBtn),
            ),
          ],
        ] else if (phase == CameraPracticePhase.ready && ctrl != null) ...[
          FilledButton.icon(
            key: const ValueKey('camera-review-record-btn'),
            style: FilledButton.styleFrom(
              minimumSize: const Size(double.infinity, 50),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: widget.busy ? null : ctrl.record,
            icon: const Icon(Icons.fiber_manual_record_rounded),
            label: Text(context.l10n.learnStartCountdown321),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            key: const ValueKey('camera-review-stop-btn'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(double.infinity, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: _turnOffCamera,
            icon: const Icon(Icons.videocam_off_outlined),
            label: Text(context.l10n.learnTurnOffCamera),
          ),
        ] else ...[
          OutlinedButton.icon(
            key: const ValueKey('camera-review-stop-btn'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(double.infinity, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: _turnOffCamera,
            icon: const Icon(Icons.close_rounded),
            label: Text(context.l10n.learnTurnOffCamera),
          ),
        ],
      ],
    );
  }

  Widget _buildIdleViewfinder(
    BuildContext context,
    CameraPracticePhase phase,
    CameraVisualPalette palette,
  ) {
    final busy =
        phase == CameraPracticePhase.loading ||
        phase == CameraPracticePhase.permission ||
        phase == CameraPracticePhase.scoring;
    return Center(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 44),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 60,
              height: 60,
              decoration: BoxDecoration(
                color: palette.bracketColor.withValues(alpha: 0.14),
                shape: BoxShape.circle,
                border: Border.all(
                  color: palette.bracketColor.withValues(alpha: 0.45),
                ),
              ),
              child: Icon(
                busy
                    ? Icons.hourglass_top_rounded
                    : Icons.front_hand_outlined,
                size: 30,
                color: const Color(0xFF93C5FD),
              ),
            ),
            const SizedBox(height: 10),
            Text(
              busy
                  ? (phase == CameraPracticePhase.scoring
                        ? context.l10n.learnScoring
                        : context.l10n.learnPreparing)
                  : context.l10n.learnTurnOnCamera,
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: Color(0xFFF8FAFC),
                fontSize: 15,
                fontWeight: FontWeight.w700,
              ),
            ),
            if (busy && !MediaQuery.disableAnimationsOf(context)) ...[
              const SizedBox(height: 10),
              const SizedBox(
                width: 140,
                child: LinearProgressIndicator(minHeight: 4),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildLiveLandmarkStage(
    BuildContext context,
    CameraPracticeController ctrl,
    CameraVisualPalette palette,
  ) => ValueListenableBuilder<LandmarkFrame?>(
    valueListenable: ctrl.preview,
    builder: (context, frame, _) => Stack(
      fit: StackFit.expand,
      children: [
        CustomPaint(
          painter: _ReviewLandmarkPainter(
            frame: frame,
            handColor: palette.handColor,
            poseColor: palette.poseColor,
          ),
          child: frame == null
              ? Center(
                  child: Text(
                    context.l10n.learnWaitingForHandAndPoseLandmarks,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Color(0xFFCBD5E1),
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                )
              : null,
        ),
        if (ctrl.phase == CameraPracticePhase.countdown)
          Center(
            child: Container(
              width: 84,
              height: 84,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: const Color(0xFF0F172A).withValues(alpha: 0.86),
                shape: BoxShape.circle,
                border: Border.all(color: palette.retryFg, width: 3),
              ),
              child: Text(
                '${ctrl.countdown}',
                style: const TextStyle(
                  fontSize: 38,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        if (ctrl.phase == CameraPracticePhase.recording)
          Positioned(
            right: 14,
            bottom: 46,
            child: SizedBox(
              width: 40,
              height: 40,
              child: CircularProgressIndicator(
                value: ctrl.recordingProgress,
                strokeWidth: 4,
                backgroundColor: Colors.white24,
                color: palette.infoFg,
              ),
            ),
          ),
        if (ctrl.phase == CameraPracticePhase.recording && frame != null)
          Positioned(
            left: 12,
            right: 60,
            bottom: 48,
            child: _LiveHandHintBadge(
              hints: liveHints(frame, ctrl.handsNeeded),
              need: ctrl.handsNeeded,
            ),
          ),
      ],
    ),
  );

  Widget _buildCameraResult(
    BuildContext context,
    ColorScheme scheme,
    CameraVisualPalette palette,
    WordReviewOutcome outcome,
  ) {
    final scorePct = ((outcome.score ?? 0).clamp(0.0, 1.0) * 100).round();
    final passed = outcome.passed;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          liveRegion: true,
          child: Container(
            key: ValueKey(
              passed ? 'camera-review-pass-card' : 'camera-review-retry-card',
            ),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: passed ? palette.passBg : palette.retryBg,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: passed ? palette.passBorder : palette.retryBorder,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Icon(
                      passed
                          ? Icons.check_circle_rounded
                          : Icons.info_outline_rounded,
                      color: passed ? palette.passFg : palette.retryFg,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        passed
                            ? context.l10n.learnCameraMatchPassedP0(scorePct)
                            : context.l10n.learnCameraMatchRetryP0(scorePct),
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: passed ? palette.passFg : palette.retryFg,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                CameraScoreThresholdMeter(
                  threshold: widget.policy.scoreThreshold,
                  score: outcome.score,
                  passed: passed,
                  isRetry: !passed,
                  compact: true,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        _buildReferenceVideoSection(context, scheme),
        const SizedBox(height: 14),
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                key: const ValueKey('camera-review-retry-btn'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                onPressed: widget.busy ? null : _retry,
                icon: const Icon(Icons.replay_rounded, size: 18),
                label: Text(context.l10n.learnSignAgain),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              flex: 2,
              child: FilledButton.icon(
                key: const ValueKey('camera-review-next-btn'),
                style: FilledButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                onPressed: widget.busy ? null : widget.onNext,
                icon: const Icon(Icons.arrow_forward_rounded, size: 18),
                label: Text(widget.nextLabel),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildSelfCheckFlow(
    BuildContext context,
    ColorScheme scheme,
    CameraVisualPalette palette,
  ) {
    final fallbackNote = switch (widget.fallbackReason) {
      SelfCheckFallbackReason.noCamera ||
      SelfCheckFallbackReason.permissionDenied ||
      SelfCheckFallbackReason.cameraDisabled =>
        context.l10n.learnSelfCheckNoCameraNote,
      SelfCheckFallbackReason.noTemplate =>
        context.l10n.learnSelfCheckNoTemplateNote,
      SelfCheckFallbackReason.provisionalOrder =>
        context.l10n.learnProvisionalOrderSelfCheckNote,
      _ => null,
    };

    final revealed = _selfCheckRevealed || widget.stage == ReviewStage.result;
    final decided = widget.existingOutcome != null &&
        widget.stage == ReviewStage.result;

    return Column(
      key: const ValueKey('selfcheck-fallback-panel'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (fallbackNote != null) ...[
          Semantics(
            liveRegion: true,
            child: Container(
              key: const ValueKey('selfcheck-fallback-note'),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: palette.infoBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: palette.infoBorder),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.info_outline, size: 18, color: palette.infoFg),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      fallbackNote,
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.4,
                        color: scheme.onSurface,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
        ],
        if (!revealed) ...[
          Text(
            context.l10n.learnSelfCheckPrompt,
            style: TextStyle(fontSize: 14, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            key: const ValueKey('selfcheck-reveal-btn'),
            style: FilledButton.styleFrom(
              minimumSize: const Size(double.infinity, 50),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: widget.busy
                ? null
                : () {
                    setState(() => _selfCheckRevealed = true);
                    widget.onStageChanged(ReviewStage.signing);
                  },
            icon: const Icon(Icons.play_circle_outline_rounded),
            label: Text(context.l10n.learnSelfCheckRevealVideo),
          ),
        ] else ...[
          _buildReferenceVideoSection(context, scheme),
          const SizedBox(height: 14),
          if (!decided) ...[
            Text(
              context.l10n.learnSelfCheckQuestion,
              style: const TextStyle(
                fontSize: 14.5,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    key: const ValueKey('selfcheck-fail-btn'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 50),
                      foregroundColor: palette.retryFg,
                      side: BorderSide(color: palette.retryBorder, width: 1.5),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: widget.busy
                        ? null
                        : () => widget.onResult(
                            WordReviewOutcome(
                              word: widget.word,
                              passed: false,
                              mode: WordCheckMode.selfCheck,
                              fallbackReason: widget.fallbackReason,
                            ),
                          ),
                    icon: const Icon(Icons.close_rounded),
                    label: Text(context.l10n.learnSelfCheckIncorrect),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton.icon(
                    key: const ValueKey('selfcheck-pass-btn'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 50),
                      backgroundColor: palette.passFg,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: widget.busy
                        ? null
                        : () => widget.onResult(
                            WordReviewOutcome(
                              word: widget.word,
                              passed: true,
                              mode: WordCheckMode.selfCheck,
                              fallbackReason: widget.fallbackReason,
                            ),
                          ),
                    icon: const Icon(Icons.check_rounded),
                    label: Text(context.l10n.learnSelfCheckCorrect),
                  ),
                ),
              ],
            ),
          ] else ...[
            Semantics(
              liveRegion: true,
              child: Notice(
                widget.existingOutcome!.passed
                    ? context.l10n.learnSelfCheckCorrect
                    : context.l10n.learnSelfCheckIncorrect,
                key: const ValueKey('selfcheck-recorded-notice'),
              ),
            ),
            const SizedBox(height: 12),
            FilledButton.icon(
              key: const ValueKey('camera-review-next-btn'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(double.infinity, 50),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: widget.busy ? null : widget.onNext,
              icon: const Icon(Icons.arrow_forward_rounded),
              label: Text(widget.nextLabel),
            ),
          ],
        ],
      ],
    );
  }

  Widget _buildReferenceVideoSection(
    BuildContext context,
    ColorScheme scheme,
  ) {
    final wordRecord = widget.word.toLearningRecord();
    final hasWordMedia =
        widget.word.videoUrl.isNotEmpty ||
        widget.word.thumbnailUrl.isNotEmpty ||
        widget.word.imageUrls.isNotEmpty;
    final sentenceUrl = widget.referenceVideoUrl?.trim() ?? '';

    return Column(
      key: const ValueKey('reference-video-reveal'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          context.l10n.learnReferenceVideoCompare,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: scheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 8),
        if (hasWordMedia)
          LearningWordContent(
            wordRecord,
            key: ValueKey('review-ref-word-${widget.word.entryId}'),
            showMeaning: false,
            showFrames: false,
            hideQuizLabels: true,
            previewHeight: 200,
          )
        else if (sentenceUrl.isNotEmpty)
          SentenceVideoPlayer(
            key: ValueKey('review-ref-sentence-$sentenceUrl'),
            videoUrl: sentenceUrl,
            title: widget.word.word,
            pauseVideo: ModalRoute.isCurrentOf(context) == false,
          )
        else
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: scheme.outlineVariant),
            ),
            child: Text(
              widget.word.word,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
          ),
      ],
    );
  }
}

/// Summary view with passed stats, list of words to retry, and actions.
class CameraReviewSummaryCard extends StatelessWidget {
  const CameraReviewSummaryCard({
    super.key,
    required this.title,
    required this.passedCount,
    required this.totalCount,
    required this.wordsToRetry,
    required this.primaryLabel,
    required this.onPrimary,
    this.onRetryMissed,
    this.extraContent,
  });

  final String title;
  final int passedCount;
  final int totalCount;
  final List<CameraReviewWord> wordsToRetry;
  final String primaryLabel;
  final VoidCallback onPrimary;
  final VoidCallback? onRetryMissed;
  final Widget? extraContent;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final palette = CameraVisualPalette.of(context);
    final allPassed = wordsToRetry.isEmpty;

    return Column(
      key: const ValueKey('camera-review-summary'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(header: true, child: Heading(title, size: 22)),
        const SizedBox(height: 12),
        AppCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: (allPassed ? palette.passFg : palette.retryFg)
                          .withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(
                      allPassed
                          ? Icons.emoji_events_outlined
                          : Icons.replay_circle_filled_outlined,
                      color: allPassed ? palette.passFg : palette.retryFg,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          context.l10n.learnSummaryPassedCountP0P1(
                            passedCount,
                            totalCount,
                          ),
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          allPassed
                              ? context.l10n.learnAllWordsPassedSummary
                              : context.l10n.learnSummaryWordsToRetry,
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
              if (extraContent != null) ...[
                const SizedBox(height: 12),
                extraContent!,
              ],
            ],
          ),
        ),
        if (wordsToRetry.isNotEmpty) ...[
          const SizedBox(height: 16),
          Heading(context.l10n.learnSummaryWordsToRetry, size: 17),
          const SizedBox(height: 8),
          Wrap(
            key: const ValueKey('summary-retry-words-list'),
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final w in wordsToRetry)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: palette.retryBg,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: palette.retryBorder),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.refresh_rounded,
                        size: 16,
                        color: palette.retryFg,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        w.word,
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: scheme.onSurface,
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
          if (onRetryMissed != null) ...[
            const SizedBox(height: 14),
            OutlinedButton.icon(
              key: const ValueKey('summary-retry-missed-btn'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(double.infinity, 48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: onRetryMissed,
              icon: const Icon(Icons.replay_rounded),
              label: Text(context.l10n.learnRetryMissedWords),
            ),
          ],
        ],
        const SizedBox(height: 14),
        FilledButton.icon(
          key: const ValueKey('summary-primary-btn'),
          style: FilledButton.styleFrom(
            minimumSize: const Size(double.infinity, 50),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
          ),
          onPressed: onPrimary,
          icon: const Icon(Icons.check_rounded),
          label: Text(primaryLabel),
        ),
      ],
    );
  }
}

class _LiveHandHintBadge extends StatelessWidget {
  const _LiveHandHintBadge({required this.hints, required this.need});

  final LiveHints hints;
  final HandsNeeded? need;

  @override
  Widget build(BuildContext context) {
    final String? text;
    if (hints.hands == LiveHands.none) {
      text = need == HandsNeeded.one
          ? context.l10n.learnTipKeepSigningHandInView
          : context.l10n.learnKeepBothHandsInTheFrame;
    } else if (hints.hands == LiveHands.second) {
      text = context.l10n.learnKeepBothHandsInTheFrame;
    } else if (hints.edge) {
      text = context.l10n.learnHandFrameGuide;
    } else if (!hints.shoulders) {
      text = context.l10n.learnKeepYourShouldersAndUpperBodyIn;
    } else {
      text = null;
    }
    if (text == null) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: const Color(0xDD92400E),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        text,
        style: const TextStyle(
          color: Colors.white,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _ReviewLandmarkPainter extends CustomPainter {
  const _ReviewLandmarkPainter({
    required this.frame,
    required this.handColor,
    required this.poseColor,
  });

  final LandmarkFrame? frame;
  final Color handColor;
  final Color poseColor;

  @override
  void paint(Canvas canvas, Size size) {
    final current = frame;
    if (current == null || size.width <= 0 || size.height <= 0) return;
    final aspect =
        current.aspect.isFinite && current.aspect > 0 ? current.aspect : 1.0;
    final scale = size.width / (size.height * aspect) > 1
        ? size.height
        : size.width / aspect;
    final offset = Offset(
      (size.width - scale * aspect) / 2,
      (size.height - scale) / 2,
    );

    bool isFinitePt(List<double> pt) =>
        pt.length >= 2 && pt[0].isFinite && pt[1].isFinite;

    Offset project(List<double> pt) =>
        offset +
        Offset(
          (current.front ? 1 - pt[0] : pt[0]) * scale * aspect,
          pt[1] * scale,
        );

    final posePaint = Paint()
      ..color = poseColor.withValues(alpha: 0.85)
      ..strokeWidth = 2.5
      ..strokeCap = StrokeCap.round;
    for (final pair in const [
      [11, 12],
      [11, 13],
      [13, 15],
      [12, 14],
      [14, 16],
    ]) {
      if (pair[0] >= current.pose.length || pair[1] >= current.pose.length) {
        continue;
      }
      final a = current.pose[pair[0]];
      final b = current.pose[pair[1]];
      if (a.length >= 4 &&
          b.length >= 4 &&
          a.take(4).every((v) => v.isFinite) &&
          b.take(4).every((v) => v.isFinite) &&
          a[3] > 0.4 &&
          b[3] > 0.4) {
        canvas.drawLine(project(a), project(b), posePaint);
      }
    }

    final handPaint = Paint()
      ..color = handColor
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round;
    final jointPaint = Paint()..color = Colors.white;
    for (final hand in current.hands) {
      if (hand == null || hand.isEmpty) continue;
      for (final chain in const [
        [0, 1, 2, 3, 4],
        [0, 5, 6, 7, 8],
        [0, 9, 10, 11, 12],
        [0, 13, 14, 15, 16],
        [0, 17, 18, 19, 20],
        [5, 9, 13, 17],
      ]) {
        for (var i = 1; i < chain.length; i++) {
          final aIdx = chain[i - 1];
          final bIdx = chain[i];
          if (aIdx >= hand.length || bIdx >= hand.length) continue;
          final a = hand[aIdx];
          final b = hand[bIdx];
          if (isFinitePt(a) && isFinitePt(b)) {
            canvas.drawLine(project(a), project(b), handPaint);
          }
        }
      }
      for (final pt in hand) {
        if (!isFinitePt(pt)) continue;
        final center = project(pt);
        canvas.drawCircle(center, 3.2, handPaint);
        canvas.drawCircle(center, 1.5, jointPaint);
      }
    }
  }

  @override
  bool shouldRepaint(_ReviewLandmarkPainter old) =>
      old.frame != frame ||
      old.handColor != handColor ||
      old.poseColor != poseColor;
}

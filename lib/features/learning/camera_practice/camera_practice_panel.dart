import '../../../l10n/l10n.dart';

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
import 'guidance.dart';
import 'landmark_frame.dart';
import 'native_landmark_source.dart';

/// One-hand signs never ask for a second hand: hand reasons get the signing-hand tip.
Map<String, String> _handTips(BuildContext context, HandsNeeded? need) => {
  ..._tips(context),
  if (need == HandsNeeded.one)
    for (final r in handReasons) r: context.l10n.learnTipKeepSigningHandInView,
};

Map<String, String> _tips(BuildContext context) => {
  'NO_HANDS': context.l10n.learnKeepBothHandsInTheFrame,
  'FROZEN_INPUT': context.l10n.learnPerformTheSignNaturallyFollowingTheSample,
  'TOO_SHORT': context.l10n.learnTheMotionWasTooShortCompleteThe,
  'LOW_FPS': context.l10n.learnCloseOtherAppsAndImproveTheLighting,
  'POSE_COVERAGE': context.l10n.learnKeepYourShouldersAndUpperBodyIn,
  'HAND_COVERAGE': context.l10n.learnTheHandsRequiredByTheSampleWere,
  'HAND_GAP': context.l10n.learnAHandLeftTheFrameOrWas,
  'FACE_COVERAGE': context.l10n.learnPlaceTheCameraAtEyeLevelSo,
  'REVERSED_PHASE': context.l10n.learnWatchTheDirectionOfMovementAgainAt,
  'MISSING_PHASE': context.l10n.learnTheStartOrEndWasMissingReview,
  'NO_USABLE_POSE': context.l10n.learnYourShouldersAndUpperBodyAreUnclear,
  'NO_USABLE_HANDS': context.l10n.learnYourHandsAreUnclearMoveThemInto,
  'INSUFFICIENT_MOTION': context.l10n.learnMatchTheFullRangeOfMotionIn,
  'TEMPLATE_UNUSABLE': context.l10n.learnTheSampleIsNotUsableYetReload,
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
  bool _durationInvalid = false;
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

  void _stepDuration(int deltaMs) {
    final next = customRecordingDurationMs(_customDurationMs + deltaMs);
    _durationInput.text = (next / 1000)
        .toStringAsFixed(1)
        .replaceAll('.', ',');
    _durationInvalid = false;
    unawaited(_setCustomDuration(next.toDouble()));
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
          ? context.l10n.learnWatchTheSampleThenPractiseWithThe
          : context.l10n.learnNoComparisonSampleIsAvailableYet,
    CameraPracticePhase.permission =>
      context.l10n.learnRequestingCameraAccessTheMicrophoneIsNot,
    CameraPracticePhase.loading =>
      context.l10n.learnPreparingTheSampleAndOnDeviceProcessor,
    CameraPracticePhase.ready => switch (c.handsNeeded) {
      HandsNeeded.one => context.l10n.learnKeepYourFaceShouldersAndSigningHand,
      HandsNeeded.two => context.l10n.learnKeepYourFaceShouldersAndBothHands,
      null => context.l10n.learnKeepYourFaceShouldersAndHands,
    },
    CameraPracticePhase.countdown => context.l10n.learnGetReadyP0(c.countdown),
    CameraPracticePhase.recording =>
      context.l10n.learnRecordingYourSignCompleteTheMovementThen,
    CameraPracticePhase.scoring =>
      context.l10n.learnScoringAndWaitingForServerConfirmation,
    CameraPracticePhase.error =>
      context.l10n.localeName == 'en'
          ? context.l10n.learnUnableToCompleteCameraPractice
          : c.error ?? context.l10n.learnPleaseTryAgain,
    CameraPracticePhase.result =>
      c.verdict?.bypass == true
          ? context.l10n.learnCameraNotApplicable
          : c.verdict?.passed == true
          ? context.l10n.learnCameraPracticePassed
          : c.reasons.contains('LOW_FPS')
          ? context.l10n.learnThisAttemptMayNotAccuratelyReflectYour
          : c.match?.quality.usable == true
          ? context.l10n.learnTheSampleDidNotMatchYetYou
          : context.l10n.learnNotEnoughDataToScore,
  };

  String get announcement {
    if (c.phase != CameraPracticePhase.result) return status;
    final bestScore = c.verdict?.bestScore;
    final score = c.match?.quality.usable != true
        ? ''
        : bestScore == null
        ? context.l10n.learnNoConfirmedScoreYet
        : context.l10n.learnBestScoreP0OutOf100((bestScore * 100).round());
    final tip = c.verdict?.passed == true
        ? context.l10n.learnYouCanPractiseMoreAtAnyTime
        : (c.reasons.isEmpty
                  ? null
                  : _handTips(context, c.handsNeeded)[c.reasons.first]) ??
              context.l10n.learnKeepYourHandsAndShouldersInThe;
    return [status, if (score.isNotEmpty) score, tip].join(' ');
  }

  Widget _buildPerformanceGuidance(
    bool active,
  ) => ValueListenableBuilder<LandmarkFrame?>(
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
                      ? context.l10n.learnYourDeviceIsProcessingFramesSlowlyThis
                      : context.l10n.learnTheModelNeedsMoreTimeToPrepare,
                ),
              ),
              const SizedBox(height: 8),
              Text(context.l10n.learnCloseOtherTabsAndAppsUsingThe),
              Text(context.l10n.learnChooseAWellLitPlaceSoThe),
              Text(context.l10n.learnIfItIsStillSlowRestartThe),
              if (widget.policy.requiredForProgress) ...[
                const SizedBox(height: 8),
                Text(context.l10n.learnPassCameraPracticeToContinueThisLesson),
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
                label: Text(context.l10n.retry),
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
      'permission_denied' =>
        context.l10n.learnCameraPermissionHasNotBeenGranted,
      'no_camera' => context.l10n.learnNoCameraFound,
      'camera_busy' => context.l10n.learnAnotherAppIsUsingTheCamera,
      'unsupported' =>
        context.l10n.learnThisDeviceDoesNotSupportCameraProcessing,
      _ => context.l10n.learnUnableToCompleteCameraPractice,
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
                  if (c.errorDiagnostic case final diagnostic?)
                    SelectableText(
                      '${context.l10n.learnCameraDiagnosticCode}: $diagnostic',
                      key: const ValueKey('camera-native-diagnostic'),
                      style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
                    ),
                  for (final tip in switch (code) {
                    'no_camera' => [
                      context.l10n.learnRecoveryNoCamera1,
                      context.l10n.learnRecoveryNoCamera2,
                    ],
                    'camera_busy' => [
                      context.l10n.learnRecoveryBusy1,
                      context.l10n.learnRecoveryBusy2,
                    ],
                    'unsupported' => [
                      context.l10n.learnRecoveryUnsupported1,
                      context.l10n.learnRecoveryUnsupported2,
                    ],
                    _ => const <String>[],
                  })
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        '• $tip',
                        style: TextStyle(
                          fontSize: 12.5,
                          height: 1.45,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  if (c.unavailableReason != null) ...[
                    Text(context.l10n.learnCameraNotApplicableExplanation),
                    TextButton(
                      key: const ValueKey('camera-continue-without'),
                      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                      onPressed: widget.active && foreground
                          ? () { final reason = c.unavailableReason; if (reason != null) unawaited(c.bypass(reason)); }
                          : null,
                      child: Text(context.l10n.learnContinueWithoutCamera),
                    ),
                  ],
                  if (code == 'permission_denied' && canOpenMediaAppSettings)
                    TextButton.icon(
                      onPressed: () async {
                        if (!await openMediaAppSettings() && mounted) {
                          if (!context.mounted) return;
                          toast(
                            context,
                            context
                                .l10n
                                .learnUnableToOpenSettingsOpenYourDevice,
                          );
                        }
                      },
                      icon: const Icon(Icons.settings),
                      label: Text(context.l10n.learnOpenSettings),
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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            exempt
                ? context.l10n.learnThisWordDoesNotRequireCameraPractice
                : context.l10n.learnNoCameraSampleIsAvailableForThis,
            style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
          ),
          if (!exempt && widget.onReviewSample != null)
            TextButton.icon(
              key: const ValueKey('camera-skip-review-sample-btn'),
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: widget.onReviewSample,
              icon: const Icon(Icons.visibility_outlined, size: 18),
              label: Text(context.l10n.learnReviewSampleVideo),
            ),
        ],
      ),
    );
  }

  String _headHandsLine(BuildContext context) => switch (c.handsNeeded) {
    HandsNeeded.one => context.l10n.learnKeepYourHeadShouldersAndSigningHand,
    HandsNeeded.two => context.l10n.learnKeepYourHeadShouldersAndBothHands,
    null => context.l10n.learnKeepYourHeadShouldersAndHands,
  };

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

    final (String? phaseBadge, Color badgeColor) = switch (c.phase) {
      CameraPracticePhase.ready => (context.l10n.learnReady, palette.passFg),
      CameraPracticePhase.countdown => (
        context.l10n.learnGetReadyP0Variant2(c.countdown),
        palette.retryFg,
      ),
      CameraPracticePhase.recording => (
        context.l10n.learnRecording,
        const Color(0xFFF87171),
      ),
      CameraPracticePhase.permission => (
        context.l10n.learnRequestingCameraAccess,
        palette.infoFg,
      ),
      CameraPracticePhase.loading => (
        context.l10n.learnPreparing,
        palette.infoFg,
      ),
      CameraPracticePhase.scoring => (
        context.l10n.learnScoring,
        palette.infoFg,
      ),
      _ => (
        c.hasTemplate ? null : context.l10n.learnSampleMissing,
        c.hasTemplate ? palette.infoFg : palette.retryFg,
      ),
    };

    Widget stageBody;

    if (liveCamera) {
      stageBody = RepaintBoundary(
        child: Semantics(
          image: true,
          label: context.l10n.learnLiveHandAndPoseLandmarksPreviewImages,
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
                        ? Center(
                            child: Padding(
                              padding: EdgeInsets.symmetric(horizontal: 24),
                              child: Text(
                                context
                                    .l10n
                                    .learnWaitingForHandAndPoseLandmarks,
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
                          semanticsLabel: context.l10n.learnRecordingProgress,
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
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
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
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  c.hasTemplate
                      ? (wordName.isNotEmpty
                            ? context.l10n.learnReadyToPractiseP0(wordName)
                            : context.l10n.learnReadyForCameraPractice)
                      : context.l10n.learnThisWordHasNoComparisonSampleYet,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFFF8FAFC),
                  ),
                ),
                if (!c.hasTemplate) ...[
                  const SizedBox(height: 6),
                  Text(
                    context.l10n.learnNoCameraSampleIsAvailableForThis,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 12.5,
                      height: 1.45,
                      color: Color(0xFFCBD5E1),
                    ),
                  ),
                ],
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
          height: liveCamera
              ? (constraints.maxWidth /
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
                    )
              : (constraints.maxWidth * 0.48).clamp(144.0, 176.0),
          bottomOverlay: liveCamera
              ? Padding(
                  padding: EdgeInsets.only(right: 56),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (c.phase == CameraPracticePhase.recording &&
                          frame != null)
                        _LiveChips(
                          hints: liveHints(frame, c.handsNeeded),
                          need: c.handsNeeded,
                        ),
                      Text(
                        _headHandsLine(context),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          backgroundColor: Color(0xCC0B1325),
                        ),
                      ),
                    ],
                  ),
                )
              : null,
          targetLabel: c.phase == CameraPracticePhase.idle && c.hasTemplate
              ? null
              : context.l10n.learnSignPassAtP0(thresholdPct),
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
    if (c.verdict?.bypass == true) {
      return Semantics(
        liveRegion: true,
        child: Column(
          key: const ValueKey('camera-not-applicable'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(context.l10n.learnCameraNotApplicable),
            Text(context.l10n.learnCameraNotApplicableExplanation),
            TextButton(
              onPressed: widget.active && foreground ? c.prepare : null,
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              child: Text(context.l10n.retry),
            ),
          ],
        ),
      );
    }
    final usable = c.match?.quality.usable == true;
    final lowFps = c.reasons.contains('LOW_FPS');
    final delegate = c.source is NativeLandmarkSource
        ? (c.source as NativeLandmarkSource).delegate
        : context.l10n.learnUnknown;
    final tips = c.reasons
        .map(
          (r) =>
              _handTips(context, c.handsNeeded)[r] ??
              context.l10n.learnKeepYourHandsAndShouldersInThe,
        )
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
              context.l10n.learnUnableToScoreThisAttempt,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Semantics(
              liveRegion: true,
              child: Text(
                context.l10n.learnProcessingP0FramesSecondP1Mode(
                  (c.match?.quality.fps ?? 0).toStringAsFixed(1),
                  delegate,
                ),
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
                Chip(
                  label: Text(
                    usable
                        ? context.l10n.learnClearRecording
                        : context.l10n.learnNotEnoughData,
                  ),
                ),
                Chip(
                  label: Text(
                    bestScore == null
                        ? context.l10n.learnNoScoreYet
                        : context.l10n.learnBestP0((bestScore * 100).round()),
                  ),
                ),
              ],
            ),
          if (c.match?.components.isNotEmpty == true) ...[
            const SizedBox(height: 8),
            for (final item in [
              ('handShape', context.l10n.learnHandShape),
              ('pathShape', context.l10n.learnMovementPath),
              ('tempo', context.l10n.learnTiming),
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
                      semanticsLabel: context.l10n.learnP0Percent(item.$2),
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
                child: Text(
                  _showAllHints
                      ? context.l10n.learnShowLess
                      : context.l10n.learnShowMore,
                ),
              ),
          ],
          if (!usable && c.unscorableStreak >= 2)
            Text(context.l10n.learnStayAbout1MFromTheCamera),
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
      label = context.l10n.learnReloadLesson;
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
      label = context.l10n.learnStartCountdown321;
      action = active ? c.record : null;
    } else if (c.pending != null) {
      label = c.waiting
          ? context.l10n.learnPleaseWait
          : context.l10n.learnResendThisAttemptSResult;
      action = enabled && !c.waiting ? c.retrySubmission : null;
    } else if (!c.busy) {
      label = c.phase == CameraPracticePhase.idle
          ? context.l10n.learnPractiseWithCamera
          : c.phase == CameraPracticePhase.result
          ? context.l10n.retry
          : context.l10n.learnRetryWithCamera;
      action = enabled && c.hasTemplate ? c.prepare : null;
    }
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final showCancel = c.busy || c.phase == CameraPracticePhase.ready;
    final showReview = widget.onReviewSample != null;
    final stackAll = textScale >= 1.35;

    Widget buildLabel(String text, {bool wrap = false}) => wrap
        ? Text(text, textAlign: TextAlign.center)
        : FittedBox(fit: BoxFit.scaleDown, child: Text(text, maxLines: 1));

    final primaryButton = label == null
        ? null
        : FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            ),
            onPressed: action,
            child: Semantics(
              label: label,
              excludeSemantics: true,
              child: buildLabel(
                label,
                wrap: stackAll || (showCancel && showReview),
              ),
            ),
          );
    final cancelButton = !showCancel
        ? null
        : OutlinedButton(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            ),
            onPressed: () => c.cancel(),
            child: buildLabel(
              context.l10n.learnCancelAndTurnOffCamera,
              wrap: stackAll,
            ),
          );
    final reviewButton = !showReview
        ? null
        : OutlinedButton(
            key: const ValueKey('camera-review-sample-btn'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            ),
            onPressed: widget.onReviewSample,
            child: buildLabel(
              c.phase == CameraPracticePhase.result
                  ? c.unscorableStreak >= 2
                        ? context.l10n.learnWatchTheSampleAndRetry
                        : context.l10n.learnReviewSample
                  : context.l10n.learnReviewSampleVideo,
              wrap: stackAll,
            ),
          );
    final allButtons = <Widget>[
      ?primaryButton,
      ?cancelButton,
      ?reviewButton,
    ];

    if (stackAll) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < allButtons.length; i++) ...[
            if (i > 0) const SizedBox(height: 8),
            allButtons[i],
          ],
        ],
      );
    }
    if (primaryButton != null && cancelButton != null && reviewButton != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          primaryButton,
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: cancelButton),
              const SizedBox(width: 8),
              Expanded(child: reviewButton),
            ],
          ),
        ],
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        for (var i = 0; i < allButtons.length; i++) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(child: allButtons[i]),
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
                            context.l10n.learnCameraPractice,
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(fontWeight: FontWeight.w800),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          context.l10n.learnP0PassAtP1(
                            wordName.isNotEmpty
                                ? context.l10n.learnSignP0(wordName)
                                : '',
                            thresholdPct,
                          ),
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
                      text: context.l10n.learnPassed,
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
                      context.l10n.learnVideoIsProcessedOnlyOnYourDevice,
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
                          context.l10n.learnYouPassedCameraPracticeForThisWord,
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
              if (widget.word['cameraStatus'] == 'NOT_APPLICABLE' && c.verdict?.bypass != true)
                Text(context.l10n.learnCameraNotApplicableExplanation),
              if (showStage) ...[
                const SizedBox(height: 12),
                _buildStageArea(context, palette, thresholdPct, wordName),
              ],
              if (c.phase == CameraPracticePhase.result) ...[
                const SizedBox(height: 12),
                _buildResultCard(context, palette, thresholdPct, bestScore),
                if (c.verdict?.bypass != true)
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
                  liveHint: context.l10n.learnTheLastResultIsWaitingToBe,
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
              // Below the actions and idle only: V100 keeps the primary button on screen.
              if (c.hasTemplate && c.phase == CameraPracticePhase.idle) ...[
                const SizedBox(height: 10),
                _FramingGuide(need: c.handsNeeded),
              ],
              const SizedBox(height: 8),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 6,
                children: [
                  Text(
                    context.l10n.learnRecordingDuration,
                    style: Theme.of(context).textTheme.labelMedium,
                  ),
                  Container(
                    key: const ValueKey(RecordingDurationMode.custom),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainerLow,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: _durationInvalid
                            ? scheme.error
                            : scheme.outlineVariant,
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          key: const ValueKey('camera-duration-dec'),
                          tooltip: context.l10n.learnDecreaseRecordingDuration,
                          constraints: const BoxConstraints(
                            minWidth: 48,
                            minHeight: 48,
                          ),
                          padding: EdgeInsets.zero,
                          icon: const Icon(Icons.remove, size: 18),
                          onPressed:
                              enabled && !c.busy && _customDurationMs > 2000
                              ? () => _stepDuration(-500)
                              : null,
                        ),
                        ConstrainedBox(
                          constraints: const BoxConstraints(
                            minWidth: 72,
                            maxWidth: 72,
                            minHeight: 48,
                          ),
                          child: Semantics(
                            label: context.l10n.learnRecordingDurationRangeLabel,
                            child: TextFormField(
                              key: const ValueKey('camera-custom-duration'),
                              controller: _durationInput,
                              enabled: enabled && !c.busy,
                              textAlign: TextAlign.center,
                              textAlignVertical: TextAlignVertical.center,
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                    decimal: true,
                                  ),
                              decoration: InputDecoration(
                                constraints: const BoxConstraints(
                                  minHeight: 48,
                                ),
                                filled: false,
                                border: InputBorder.none,
                                enabledBorder: InputBorder.none,
                                focusedBorder: InputBorder.none,
                                disabledBorder: InputBorder.none,
                                contentPadding: const EdgeInsets.symmetric(
                                  horizontal: 2,
                                  vertical: 12,
                                ),
                                suffix: Text(
                                  context.l10n.learnSeconds,
                                  key: const ValueKey(
                                    'camera-duration-seconds',
                                  ),
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: scheme.onSurfaceVariant,
                                  ),
                                ),
                              ),
                              onEditingComplete: () {
                                setState(() {
                                  _durationInvalid = false;
                                  _durationInput.text =
                                      (_customDurationMs / 1000)
                                          .toStringAsFixed(1)
                                          .replaceAll('.', ',');
                                });
                                FocusScope.of(context).unfocus();
                              },
                              onChanged: (value) {
                                final seconds = double.tryParse(
                                  value.replaceAll(',', '.'),
                                );
                                final valid =
                                    seconds != null &&
                                    seconds.isFinite &&
                                    seconds >= 2 &&
                                    seconds <= 8;
                                if (_durationInvalid != !valid) {
                                  setState(() => _durationInvalid = !valid);
                                }
                                if (valid) {
                                  unawaited(_setCustomDuration(seconds * 1000));
                                }
                              },
                            ),
                          ),
                        ),
                        IconButton(
                          key: const ValueKey('camera-duration-inc'),
                          tooltip: context.l10n.learnIncreaseRecordingDuration,
                          constraints: const BoxConstraints(
                            minWidth: 48,
                            minHeight: 48,
                          ),
                          padding: EdgeInsets.zero,
                          icon: const Icon(Icons.add, size: 18),
                          onPressed:
                              enabled && !c.busy && _customDurationMs < 8000
                              ? () => _stepDuration(500)
                              : null,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (_durationInvalid)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      context.l10n.learnEnter28Seconds,
                      style: TextStyle(fontSize: 12, color: scheme.error),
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
        error = context.l10n.learnUnableToLoadTheSlowSampleCheck;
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
              ? context.l10n.learnLoadingSampleVideo
              : video?.value.isPlaying == true
              ? context.l10n.learnPause05Sample
              : context.l10n.learnWatchSampleAt05Speed,
        ),
      ),
      if (error != null) ...[
        const SizedBox(height: 6),
        Semantics(liveRegion: true, child: Text(error!)),
      ],
    ],
  );
}

/// Pre-check: collapsible camera tips keeping the sign-specific hand note scannable.
class _FramingGuide extends StatefulWidget {
  const _FramingGuide({required this.need});
  final HandsNeeded? need;

  @override
  State<_FramingGuide> createState() => _FramingGuideState();
}

class _FramingGuideState extends State<_FramingGuide> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final bodyStyle = TextStyle(
      fontSize: 12.5,
      height: 1.4,
      color: scheme.onSurfaceVariant,
    );
    final handNote = switch (widget.need) {
      HandsNeeded.one => l10n.learnFramingOneHand,
      HandsNeeded.two => l10n.learnFramingTwoHands,
      null => l10n.learnFramingHandsGeneric,
    };
    return Container(
      key: const ValueKey('camera-framing-guide'),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            button: true,
            expanded: _expanded,
            label: _expanded
                ? l10n.learnCollapseCameraTips
                : l10n.learnExpandCameraTips,
            child: InkWell(
              key: const ValueKey('camera-framing-guide-toggle'),
              onTap: () => setState(() => _expanded = !_expanded),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(
                            Icons.tips_and_updates_outlined,
                            size: 17,
                            color: scheme.primary,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              l10n.learnFramingGuideTitle,
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: scheme.onSurface,
                              ),
                            ),
                          ),
                          Icon(
                            _expanded
                                ? Icons.keyboard_arrow_up_rounded
                                : Icons.keyboard_arrow_down_rounded,
                            size: 20,
                            color: scheme.onSurfaceVariant,
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(handNote, style: bodyStyle),
                    ],
                  ),
                ),
              ),
            ),
          ),
          if (_expanded) ...[
            Divider(height: 1, color: scheme.outlineVariant),
            Padding(
              key: const ValueKey('camera-framing-guide-details'),
              padding: const EdgeInsets.all(12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    image: true,
                    label: switch (widget.need) {
                      HandsNeeded.one => l10n.learnFramingDiagramOne,
                      HandsNeeded.two => l10n.learnFramingDiagramTwo,
                      null => l10n.learnFramingDiagramGeneric,
                    },
                    child: ExcludeSemantics(
                      child: CustomPaint(
                        size: const Size(64, 48),
                        painter: _FramingDiagram(
                          widget.need,
                          scheme.onSurfaceVariant,
                          scheme.primary,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('• ${l10n.learnFramingLight}', style: bodyStyle),
                        const SizedBox(height: 4),
                        Text(
                          '• ${l10n.learnFramingEyeLevel}',
                          style: bodyStyle,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _FramingDiagram extends CustomPainter {
  const _FramingDiagram(this.need, this.body, this.hand);
  final HandsNeeded? need;
  final Color body, hand;

  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = body;
    final w = size.width, h = size.height;
    canvas.drawCircle(Offset(w / 2, h * .27), h * .14, stroke);
    canvas.drawArc(
      Rect.fromLTWH(w * .2, h * .52, w * .6, h * .9),
      3.14,
      3.14,
      false,
      stroke,
    );
    final solid = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5
      ..color = hand;
    final faint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = hand.withValues(alpha: .45);
    final r = h * .1, y = h * .66;
    canvas.drawCircle(
      Offset(w * (need == HandsNeeded.two ? .32 : .7), y),
      r,
      solid,
    );
    if (need != HandsNeeded.one) {
      canvas.drawCircle(
        Offset(w * .68, y),
        r,
        need == HandsNeeded.two ? solid : faint,
      );
    } else {
      canvas.drawCircle(Offset(w * .3, h * .82), r, faint);
    }
  }

  @override
  bool shouldRepaint(_FramingDiagram old) =>
      old.need != need || old.body != body || old.hand != hand;
}

/// Live recording feedback: icon plus text, never colour alone.
class _LiveChips extends StatelessWidget {
  const _LiveChips({required this.hints, required this.need});
  final LiveHints hints;
  final HandsNeeded? need;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final chips = <(bool, String)>[
      (
        hints.hands == LiveHands.ok,
        switch (hints.hands) {
          LiveHands.ok =>
            need == HandsNeeded.two
                ? l10n.learnLiveHandBoth
                : l10n.learnLiveHandOne,
          LiveHands.second => l10n.learnLiveHandSecond,
          LiveHands.none => l10n.learnLiveHandNone,
        },
      ),
      (
        hints.hands == LiveHands.none || !hints.edge,
        hints.edge ? l10n.learnLiveEdgeWarn : l10n.learnLiveEdgeOk,
      ),
      (
        hints.shoulders,
        hints.shoulders
            ? l10n.learnLiveShouldersOk
            : l10n.learnLiveShouldersWarn,
      ),
    ];
    return Semantics(
      key: const ValueKey('camera-live-chips'),
      container: true,
      liveRegion: true,
      label:
          '${l10n.learnLiveChipsLabel}: ${chips.map((c) => c.$2).join(', ')}',
      child: ExcludeSemantics(
        child: Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Wrap(
            alignment: WrapAlignment.center,
            spacing: 6,
            runSpacing: 4,
            children: [
              for (final (ok, text) in chips)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: ok
                        ? const Color(0xD10A0E28)
                        : const Color(0xFF7C2D12),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: ok ? Colors.white24 : const Color(0xFFFDBA74),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        ok
                            ? Icons.check_circle_outline
                            : Icons.warning_amber_rounded,
                        size: 13,
                        color: Colors.white,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        text,
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

import 'dart:math' as math;

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/navigation.dart';
import '../../l10n/l10n.dart';
import '../../providers/auth_provider.dart';
import '../../services/learning/first_run_store.dart';
import '../../services/learning/learning_service.dart';
import 'sign_recognition_guide.dart';

export '../../services/learning/first_run_store.dart';

enum FirstRunCloseReason { complete, skip }

Future<void> openFirstRun(
  BuildContext context, {
  bool automatic = false,
  VoidCallback? onStartFirstLesson,
  VoidCallback? onSkipped,
  Future<SharedPreferences> Function()? loadPrefs,
}) async {
  final auth = context.read<AuthProvider>();
  final id = auth.user?.id;
  if (!auth.isAuthenticated || auth.user?.isGuest != false || id == null) {
    return;
  }
  final service = context.read<LearningService>();
  SharedPreferences? prefs;
  try {
    prefs = await (loadPrefs ?? SharedPreferences.getInstance)();
    if (automatic && !needsFirstRun(prefs, id)) return;
    if (!automatic) await prefs.setString(firstRunKey(id), 'pending');
  } catch (_) {
    if (automatic) return;
    /* Manual open remains usable even when local storage is blocked. */
  }
  if (!context.mounted || auth.user?.id != id) return;
  var closing = false;
  FirstRunCloseReason? closeReason;
  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    animationStyle: MediaQuery.disableAnimationsOf(context)
        ? AnimationStyle.noAnimation
        : null,
    builder: (dialogContext) => Consumer<AuthProvider>(
      builder: (_, current, _) {
        if (current.user?.id != id && !closing) {
          closing = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (dialogContext.mounted) Navigator.of(dialogContext).pop();
          });
          return const SizedBox.shrink();
        }
        Future<void> finish(FirstRunCloseReason reason) async {
          if (closing) return;
          closing = true;
          closeReason = reason;
          try {
            await prefs?.setString(firstRunKey(id), 'done');
          } catch (_) {
            /* Skip remains available if local storage is blocked. */
          }
          if (dialogContext.mounted) Navigator.of(dialogContext).pop();
        }

        return FirstRunDialog(
          saveGoal: (fresh, review) =>
              service.saveGoals(newWords: fresh, reviewWords: review),
          requestCamera: _requestCamera,
          close: () => finish(FirstRunCloseReason.skip),
          onComplete: () => finish(FirstRunCloseReason.complete),
        );
      },
    ),
  );
  if (!context.mounted || auth.user?.id != id || closeReason == null) return;
  if (closeReason == FirstRunCloseReason.complete) {
    if (onStartFirstLesson != null) {
      onStartFirstLesson();
    } else {
      await pushAppRoute(context, '/learn');
    }
    return;
  }
  if (onSkipped != null) {
    onSkipped();
    return;
  }
  final messenger = ScaffoldMessenger.maybeOf(context);
  messenger?.hideCurrentSnackBar();
  messenger?.showSnackBar(
    SnackBar(
      content: const Text(
        'Bạn vẫn có thể chọn bài học đầu tiên ngay mà không cần camera.',
      ),
      action: SnackBarAction(
        label: 'Chọn bài học',
        onPressed: () {
          if (context.mounted && auth.user?.id == id) {
            pushAppRoute(context, '/learn');
          }
        },
      ),
    ),
  );
}

Future<void> _requestCamera() async {
  final cameras = await availableCameras();
  if (cameras.isEmpty) throw StateError('Camera unavailable');
  final controller = CameraController(
    cameras.first,
    ResolutionPreset.low,
    enableAudio: false,
  );
  try {
    await controller.initialize();
  } finally {
    await controller.dispose();
  }
}

class _StepMeta {
  const _StepMeta({
    required this.shortLabel,
    required this.title,
    required this.subtitle,
  });
  final String shortLabel;
  final String title;
  final String subtitle;
}

class _GoalPreset {
  const _GoalPreset({
    required this.newWords,
    required this.reviewWords,
    required this.estimate,
    required this.pace,
    required this.icon,
    required this.recommended,
  });
  final int newWords;
  final int reviewWords;
  final String estimate;
  final String pace;
  final IconData icon;
  final bool recommended;
}

enum _RewardTier { common, rare, epic, legend }

class _RewardLadderRow {
  const _RewardLadderRow({
    required this.days,
    required this.milestone,
    required this.kinds,
    required this.copy,
    required this.tier,
    required this.isFrame,
  });
  final int days;
  final String milestone;
  final String kinds;
  final String copy;
  final _RewardTier tier;
  final bool isFrame;
}

class FirstRunDialog extends StatefulWidget {
  const FirstRunDialog({
    super.key,
    required this.saveGoal,
    required this.requestCamera,
    required this.close,
    this.onComplete,
  });
  final Future<void> Function(int fresh, int review) saveGoal;
  final Future<void> Function() requestCamera;
  final Future<void> Function() close;
  final Future<void> Function()? onComplete;
  @override
  State<FirstRunDialog> createState() => _FirstRunDialogState();
}

class _FirstRunDialogState extends State<FirstRunDialog> {
  int step = 0, goal = 1;
  bool saving = false, requestingCamera = false, cameraReady = false;
  String error = '', camera = '';
  final heading = FocusNode();
  final scrollController = ScrollController();

  List<_StepMeta> _stepsFor(BuildContext context) {
    final l10n = context.l10n;
    return [
      const _StepMeta(
        shortLabel: 'Mục tiêu',
        title: 'Chọn mục tiêu mỗi ngày',
        subtitle:
            'Một chút mỗi ngày. Bạn có thể đổi mục tiêu trong Tiến độ học tập.',
      ),
      const _StepMeta(
        shortLabel: 'Camera',
        title: 'Làm quen với camera',
        subtitle:
            'Camera giúp bạn đối chiếu động tác với video mẫu khi luyện tập.',
      ),
      _StepMeta(
        shortLabel: l10n.signGuideStepShortLabel,
        title: l10n.signGuideStepTitle,
        subtitle: l10n.signGuideStepSubtitle,
      ),
      const _StepMeta(
        shortLabel: 'Lộ trình & Thưởng',
        title: 'Lộ trình học của bạn',
        subtitle:
            'Học đều từng bước ngắn và tích lũy phần thưởng qua mỗi cột mốc.',
      ),
    ];
  }

  static const goals = [
    _GoalPreset(
      newWords: 3,
      reviewWords: 5,
      estimate: 'Khoảng 5 phút/ngày',
      pace: 'Khởi đầu nhẹ nhàng',
      icon: Icons.eco_outlined,
      recommended: false,
    ),
    _GoalPreset(
      newWords: 5,
      reviewWords: 10,
      estimate: 'Khoảng 10 phút/ngày',
      pace: 'Nhịp học cân bằng',
      icon: Icons.local_fire_department_outlined,
      recommended: true,
    ),
    _GoalPreset(
      newWords: 10,
      reviewWords: 20,
      estimate: 'Khoảng 20 phút/ngày',
      pace: 'Tăng tốc vốn từ',
      icon: Icons.bolt_rounded,
      recommended: false,
    ),
  ];

  static const rewardLadder = [
    _RewardLadderRow(
      days: 3,
      milestone: '3 ngày liên tiếp',
      kinds: 'Huy hiệu · Danh hiệu · Khung',
      copy: 'Khởi động chuỗi học đầu tiên',
      tier: _RewardTier.common,
      isFrame: false,
    ),
    _RewardLadderRow(
      days: 7,
      milestone: '7 ngày liên tiếp',
      kinds: 'Huy hiệu · Khung · Ảnh đại diện',
      copy: 'Giữ lửa trọn tuần đầu tiên',
      tier: _RewardTier.common,
      isFrame: true,
    ),
    _RewardLadderRow(
      days: 30,
      milestone: '30 ngày liên tiếp',
      kinds: 'Huy hiệu · Danh hiệu · Khung · Ảnh đại diện',
      copy: 'Tròn một tháng tạo thói quen',
      tier: _RewardTier.rare,
      isFrame: true,
    ),
    _RewardLadderRow(
      days: 100,
      milestone: '100 ngày liên tiếp',
      kinds: 'Huy hiệu · Danh hiệu · Khung · Ảnh đại diện',
      copy: 'Bền bỉ chinh phục trăm ngày',
      tier: _RewardTier.epic,
      isFrame: false,
    ),
    _RewardLadderRow(
      days: 365,
      milestone: '1 năm · 365 ngày',
      kinds: 'Huy hiệu · Danh hiệu · Khung · Ảnh đại diện',
      copy: 'Cột mốc rực rỡ suốt một năm đồng hành',
      tier: _RewardTier.legend,
      isFrame: true,
    ),
  ];

  @override
  void dispose() {
    heading.dispose();
    scrollController.dispose();
    super.dispose();
  }

  void next(int value) {
    setState(() {
      step = value;
      error = '';
    });
    if (scrollController.hasClients) {
      scrollController.jumpTo(0);
    }
    heading.requestFocus();
  }

  Future<void> save() async {
    if (saving) return;
    setState(() {
      saving = true;
      error = '';
    });
    try {
      final chosen = goals[goal];
      await widget.saveGoal(chosen.newWords, chosen.reviewWords);
      if (mounted && step == 0) next(1);
    } catch (_) {
      if (mounted) {
        setState(
          () => error =
              'Chưa lưu được mục tiêu. Hãy thử lại hoặc bỏ qua bước này.',
        );
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> allowCamera() async {
    if (requestingCamera) return;
    setState(() {
      requestingCamera = true;
      cameraReady = false;
      camera = 'Đang chờ quyền camera…';
    });
    try {
      await widget.requestCamera();
      if (mounted) {
        setState(() {
          cameraReady = true;
          camera =
              'Camera đã sẵn sàng. Camera chỉ mở lại khi bạn bắt đầu luyện tập.';
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          cameraReady = false;
          camera =
              'Chưa mở được camera. Bạn vẫn có thể xem video mẫu và luyện tập không dùng camera.';
        });
      }
    } finally {
      if (mounted) setState(() => requestingCamera = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final media = MediaQuery.of(context);
    final reducedMotion = MediaQuery.disableAnimationsOf(context);
    final motionDuration = reducedMotion
        ? Duration.zero
        : const Duration(milliseconds: 200);
    final textScale = media.textScaler.scale(14) / 14;
    final compactArt = media.size.width < 380 && textScale >= 1.75;
    final steps = _stepsFor(context);
    final current = steps[step];
    const buttonStyle = ButtonStyle(
      minimumSize: WidgetStatePropertyAll(Size(48, 48)),
    );

    final surfaceCard = scheme.surface;
    final elevatedBg = dark
        ? scheme.surfaceContainerHigh
        : scheme.surfaceContainerLow;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) widget.close();
      },
      child: Dialog(
        insetPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 16),
        backgroundColor: surfaceCard,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: scheme.outlineVariant.withValues(alpha: 0.7)),
        ),
        clipBehavior: Clip.antiAlias,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: 520,
            maxHeight: media.size.height * 0.9,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _buildStepperHeader(
                context,
                stepCount: steps.length,
                elevatedBg: elevatedBg,
                motionDuration: motionDuration,
                buttonStyle: buttonStyle,
              ),
              Flexible(
                child: SingleChildScrollView(
                  controller: scrollController,
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                  child: AnimatedSwitcher(
                    duration: motionDuration,
                    switchInCurve: Curves.easeOutCubic,
                    switchOutCurve: Curves.easeInCubic,
                    transitionBuilder: (child, animation) {
                      if (reducedMotion) return child;
                      final slide = Tween<Offset>(
                        begin: const Offset(0, 0.03),
                        end: Offset.zero,
                      ).animate(animation);
                      return FadeTransition(
                        opacity: animation,
                        child: SlideTransition(position: slide, child: child),
                      );
                    },
                    child: Column(
                      key: ValueKey(step),
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _buildHero(
                          context,
                          current: current,
                          dark: dark,
                          compactArt: compactArt,
                        ),
                        const SizedBox(height: 14),
                        if (step == 0)
                          _buildGoalStep(
                            context,
                            dark: dark,
                            elevatedBg: elevatedBg,
                            motionDuration: motionDuration,
                          ),
                        if (step == 1)
                          _buildCameraStep(
                            context,
                            dark: dark,
                            elevatedBg: elevatedBg,
                            buttonStyle: buttonStyle,
                          ),
                        if (step == 2) const SignRecognitionGuideContent(),
                        if (step == 3)
                          _buildRoadmapAndRewardsStep(
                            context,
                            dark: dark,
                            elevatedBg: elevatedBg,
                          ),
                      ],
                    ),
                  ),
                ),
              ),
              _buildStickyFooter(
                context,
                stepCount: steps.length,
                elevatedBg: elevatedBg,
                buttonStyle: buttonStyle,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStepperHeader(
    BuildContext context, {
    required int stepCount,
    required Color elevatedBg,
    required Duration motionDuration,
    required ButtonStyle buttonStyle,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final l10n = context.l10n;
    final progress = (step + 1) / stepCount;

    return Container(
      padding: const EdgeInsets.fromLTRB(14, 8, 8, 10),
      decoration: BoxDecoration(
        color: elevatedBg,
        border: Border(
          bottom: BorderSide(
            color: scheme.outlineVariant.withValues(alpha: 0.6),
          ),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 2,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Text(
                      l10n.signGuideDialogHeader,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: scheme.onSurfaceVariant,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.primaryContainer,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      l10n.firstRunStepPill(step + 1, stepCount),
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: scheme.onPrimaryContainer,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              TextButton(
                style: buttonStyle.copyWith(
                  padding: const WidgetStatePropertyAll(
                    EdgeInsets.symmetric(horizontal: 10),
                  ),
                  visualDensity: VisualDensity.compact,
                ),
                onPressed: widget.close,
                child: Text(l10n.firstRunSkipTour),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Semantics(
            label: l10n.firstRunProgressSemantics(step + 1, stepCount),
            value: '${(progress * 100).round()}%',
            child: Row(
              children: [
                for (var i = 0; i < stepCount; i++) ...[
                  ExcludeSemantics(
                    child: Container(
                      width: 18,
                      height: 18,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: i == step
                            ? scheme.primary
                            : i < step
                            ? scheme.primaryContainer
                            : scheme.surface,
                        border: Border.all(
                          color: i <= step
                              ? scheme.primary
                              : scheme.outlineVariant,
                          width: 1.5,
                        ),
                      ),
                      alignment: Alignment.center,
                      child: i < step
                          ? Icon(
                              Icons.check,
                              size: 11,
                              color: scheme.onPrimaryContainer,
                            )
                          : Text(
                              '${i + 1}',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: i == step
                                    ? scheme.onPrimary
                                    : scheme.onSurfaceVariant,
                              ),
                            ),
                    ),
                  ),
                  if (i < stepCount - 1) ...[
                    const SizedBox(width: 6),
                    Expanded(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(999),
                        child: Container(
                          height: 4,
                          color: scheme.outlineVariant.withValues(alpha: 0.35),
                          alignment: Alignment.centerLeft,
                          child: AnimatedFractionallySizedBox(
                            duration: motionDuration,
                            curve: Curves.easeOutCubic,
                            widthFactor: i < step ? 1.0 : 0.0,
                            child: Container(
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(999),
                                gradient: LinearGradient(
                                  colors: [scheme.primary, scheme.secondary],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                  ],
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHero(
    BuildContext context, {
    required _StepMeta current,
    required bool dark,
    required bool compactArt,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final gradientColors = switch (step) {
      0 || 2 => [
        Color.alphaBlend(
          scheme.primaryContainer.withValues(alpha: dark ? 0.5 : 0.75),
          scheme.surface,
        ),
        scheme.surface,
      ],
      1 => [
        Color.alphaBlend(
          scheme.secondaryContainer.withValues(alpha: dark ? 0.45 : 0.65),
          scheme.surface,
        ),
        scheme.surface,
      ],
      _ => dark
          ? [const Color(0xFF2B2216), scheme.surface]
          : [const Color(0xFFFEF3C7), scheme.surface],
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.65)),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: gradientColors,
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Focus(
                  focusNode: heading,
                  child: Semantics(
                    header: true,
                    liveRegion: true,
                    child: Text(
                      current.title,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        height: 1.25,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  current.subtitle,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurfaceVariant,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
          if (!compactArt) ...[
            const SizedBox(width: 10),
            if (step == 2)
              const SignGuideHeroArt()
            else
              ExcludeSemantics(
                child: SizedBox(
                  width: 52,
                  height: 52,
                  child: CustomPaint(painter: _HeroArtPainter(step: step)),
                ),
              ),
          ],
        ],
      ),
    );
  }

  Widget _buildGoalStep(
    BuildContext context, {
    required bool dark,
    required Color elevatedBg,
    required Duration motionDuration,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Số từ mỗi ngày',
          style: theme.textTheme.labelMedium?.copyWith(
            color: scheme.onSurfaceVariant,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        for (var i = 0; i < goals.length; i++) ...[
          _buildGoalCard(
            context,
            index: i,
            option: goals[i],
            dark: dark,
            elevatedBg: elevatedBg,
            motionDuration: motionDuration,
          ),
          if (i < goals.length - 1) const SizedBox(height: 8),
        ],
        if (error.isNotEmpty) ...[
          const SizedBox(height: 10),
          Semantics(
            liveRegion: true,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: scheme.errorContainer,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: scheme.error.withValues(alpha: 0.6)),
              ),
              child: Text(
                error,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: scheme.onErrorContainer,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildGoalCard(
    BuildContext context, {
    required int index,
    required _GoalPreset option,
    required bool dark,
    required Color elevatedBg,
    required Duration motionDuration,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final selected = goal == index;

    final iconBg = switch (index) {
      0 => dark ? const Color(0xFF0E2C33) : const Color(0xFFE6F6F3),
      1 => scheme.primaryContainer,
      _ => dark ? const Color(0xFF2B2233) : const Color(0xFFFEF3C7),
    };
    final iconFg = switch (index) {
      0 => dark ? const Color(0xFF5EEAD4) : const Color(0xFF0F766E),
      1 => scheme.onPrimaryContainer,
      _ => dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309),
    };

    return Semantics(
      button: true,
      selected: selected,
      inMutuallyExclusiveGroup: true,
      label:
          '${option.newWords} từ mới, ${option.reviewWords} lượt ôn từ/câu, ${option.estimate}${option.recommended ? ', Gợi ý' : ''}',
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: saving ? null : () => setState(() => goal = index),
          child: AnimatedContainer(
            duration: motionDuration,
            constraints: const BoxConstraints(minHeight: 64),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              color: selected
                  ? scheme.primaryContainer.withValues(alpha: dark ? 0.45 : 0.6)
                  : elevatedBg,
              border: Border.all(
                color: selected
                    ? scheme.primary
                    : scheme.outlineVariant.withValues(alpha: 0.7),
                width: selected ? 2 : 1,
              ),
            ),
            child: Row(
              children: [
                ExcludeSemantics(
                  child: Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: iconBg,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(option.icon, color: iconFg, size: 20),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            '${option.newWords} từ mới · ${option.reviewWords} lượt ôn từ/câu',
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          if (option.recommended)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: scheme.primary,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                'Gợi ý',
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: scheme.onPrimary,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Wrap(
                        spacing: 6,
                        runSpacing: 2,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            option.estimate,
                            style: theme.textTheme.bodySmall?.copyWith(
                              fontWeight: FontWeight.w600,
                              color: scheme.onSurface,
                            ),
                          ),
                          Text(
                            '· ${option.pace}',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                ExcludeSemantics(
                  child: Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: selected ? scheme.primary : Colors.transparent,
                      border: Border.all(
                        color: selected
                            ? scheme.primary
                            : scheme.outline,
                        width: 2,
                      ),
                    ),
                    child: selected
                        ? Icon(Icons.check, size: 14, color: scheme.onPrimary)
                        : null,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildCameraStep(
    BuildContext context, {
    required bool dark,
    required Color elevatedBg,
    required ButtonStyle buttonStyle,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final tealBg = dark ? const Color(0xFF0E2C33) : const Color(0xFFE6F6F3);
    final tealFg = dark ? const Color(0xFF5EEAD4) : const Color(0xFF0F766E);

    Widget privacyRow(IconData icon, String bodyText) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: Container(
              width: 28,
              height: 28,
              decoration: BoxDecoration(
                color: tealBg,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(icon, color: tealFg, size: 15),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              bodyText,
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurfaceVariant,
                height: 1.35,
              ),
            ),
          ),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: elevatedBg,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: scheme.outlineVariant.withValues(alpha: 0.7),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              privacyRow(
                Icons.verified_user_outlined,
                'Trong luyện tập bài học, hình ảnh được xử lý trên thiết bị để nhận diện các điểm chuyển động. Video camera không được tải lên; kết quả luyện tập được gửi để lưu tiến độ.',
              ),
              Divider(
                height: 14,
                color: scheme.outlineVariant.withValues(alpha: 0.5),
              ),
              privacyRow(
                Icons.play_circle_outline,
                'Bạn có thể bỏ qua và xem video mẫu. Chỉ yêu cầu quyền khi bạn chọn bên dưới.',
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            style: buttonStyle,
            onPressed: requestingCamera ? null : allowCamera,
            icon: const Icon(Icons.videocam_outlined, size: 18),
            label: const Text('Cho phép camera'),
          ),
        ),
        if (camera.isNotEmpty) ...[
          const SizedBox(height: 6),
          Semantics(
            liveRegion: true,
            child: Text(
              camera,
              style: theme.textTheme.bodySmall?.copyWith(
                color: cameraReady
                    ? (dark
                          ? const Color(0xFF86EFAC)
                          : const Color(0xFF0F6A3C))
                    : scheme.onSurfaceVariant,
                fontWeight: cameraReady ? FontWeight.w600 : FontWeight.w400,
                height: 1.35,
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildRoadmapAndRewardsStep(
    BuildContext context, {
    required bool dark,
    required Color elevatedBg,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    const roadmap = [
      (
        '1',
        'Bài học → Luyện tập',
        'Chọn chủ đề, xem video mẫu rồi thử nhớ ký hiệu.',
      ),
      (
        '2',
        'Camera',
        'Khi sẵn sàng, bật camera trong bài luyện tập để đối chiếu động tác.',
      ),
      (
        '3',
        'Ôn tập',
        'Trở lại mỗi ngày để ôn những từ đã học và theo dõi tiến độ.',
      ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < roadmap.length; i++) ...[
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: elevatedBg,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: scheme.outlineVariant.withValues(alpha: 0.65),
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ExcludeSemantics(
                  child: Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: scheme.primaryContainer,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      roadmap[i].$1,
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: scheme.onPrimaryContainer,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        roadmap[i].$2,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        roadmap[i].$3,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onSurfaceVariant,
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
        ],
        const SizedBox(height: 4),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: elevatedBg,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: scheme.outlineVariant.withValues(alpha: 0.7),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Icon(
                    Icons.emoji_events_outlined,
                    size: 18,
                    color: dark
                        ? const Color(0xFFFBBF24)
                        : const Color(0xFFB45309),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        'Phần thưởng khi học',
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                'Mở khóa huy hiệu, danh hiệu, khung và ảnh đại diện theo chuỗi ngày học.',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: scheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 10),
              for (var i = 0; i < rewardLadder.length; i++) ...[
                _buildRewardRow(context, item: rewardLadder[i], dark: dark),
                if (i < rewardLadder.length - 1) const SizedBox(height: 6),
              ],
            ],
          ),
        ),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: elevatedBg,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: scheme.outlineVariant.withValues(alpha: 0.7),
            ),
          ),
          child: Text(
            'Tiếp theo: chọn một chủ đề đang xuất bản để xem video mẫu — bạn vẫn học được dù chưa bật camera.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurfaceVariant,
              height: 1.4,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildRewardRow(
    BuildContext context, {
    required _RewardLadderRow item,
    required bool dark,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isLegend = item.tier == _RewardTier.legend;
    return Semantics(
      label: '${item.milestone}. ${item.kinds}. ${item.copy}.',
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          color: isLegend
              ? (dark
                    ? const Color(0xFF2A2118)
                    : const Color(0xFFFFFBEB))
              : scheme.surface,
          border: Border.all(
            color: isLegend
                ? const Color(0xFFF59E0B).withValues(alpha: 0.55)
                : scheme.outlineVariant.withValues(alpha: 0.6),
          ),
        ),
        child: Row(
          children: [
            ExcludeSemantics(
              child: SizedBox(
                width: 40,
                height: 40,
                child: CustomPaint(
                  painter: _RewardTokenPainter(
                    tier: item.tier,
                    isFrame: item.isFrame,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 6,
                    runSpacing: 2,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(
                        item.milestone,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        item.kinds,
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: scheme.primary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    item.copy,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: scheme.onSurfaceVariant,
                      height: 1.35,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStickyFooter(
    BuildContext context, {
    required int stepCount,
    required Color elevatedBg,
    required ButtonStyle buttonStyle,
  }) {
    final scheme = Theme.of(context).colorScheme;
    final l10n = context.l10n;
    final secondaryButton = step > 0
        ? OutlinedButton(
            style: buttonStyle,
            onPressed: () => next(step - 1),
            child: Text(l10n.firstRunBack),
          )
        : TextButton(
            style: buttonStyle,
            onPressed: () => next(1),
            child: Text(l10n.firstRunSkipStep),
          );

    final primaryButton = FilledButton(
      style: buttonStyle,
      onPressed: step == 0 && saving
          ? null
          : () => step == 0
                ? save()
                : step < stepCount - 1
                ? next(step + 1)
                : (widget.onComplete ?? widget.close)(),
      child: Text(
        step == 0
            ? saving
                  ? l10n.firstRunSaving
                  : l10n.firstRunSaveAndContinue
            : step < stepCount - 1
            ? l10n.firstRunContinue
            : l10n.firstRunStartLearning,
      ),
    );

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
      decoration: BoxDecoration(
        color: elevatedBg,
        border: Border(
          top: BorderSide(color: scheme.outlineVariant.withValues(alpha: 0.6)),
        ),
      ),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 8,
        runSpacing: 8,
        children: [secondaryButton, primaryButton],
      ),
    );
  }
}

class _HeroArtPainter extends CustomPainter {
  const _HeroArtPainter({required this.step});
  final int step;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 96;
    canvas.save();
    canvas.scale(s, s);
    if (step == 0) {
      _paintTarget(canvas);
    } else if (step == 1) {
      _paintSigningHand(canvas);
    } else {
      _paintTrophy(canvas);
    }
    canvas.restore();
  }

  void _paintTarget(Canvas canvas) {
    const center = Offset(46, 50);
    canvas.drawCircle(
      center,
      34,
      Paint()
        ..color = const Color(0xFF3B82F6).withValues(alpha: 0.25)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 6,
    );
    canvas.drawCircle(
      center,
      23,
      Paint()
        ..color = const Color(0xFF3B82F6).withValues(alpha: 0.6)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 5,
    );
    canvas.drawCircle(
      center,
      13,
      Paint()
        ..color = const Color(0xFF14B8A6).withValues(alpha: 0.22)
        ..style = PaintingStyle.fill,
    );
    canvas.drawCircle(
      center,
      13,
      Paint()
        ..color = const Color(0xFF14B8A6)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3.5,
    );
    canvas.drawCircle(center, 5, Paint()..color = const Color(0xFF2563EB));
    canvas.drawLine(
      const Offset(47, 49),
      const Offset(75, 21),
      Paint()
        ..color = const Color(0xFFF59E0B)
        ..strokeWidth = 4.2
        ..strokeCap = StrokeCap.round,
    );
    final fletch = Path()
      ..moveTo(74, 22)
      ..lineTo(72, 12)
      ..lineTo(80, 16)
      ..lineTo(84, 24)
      ..close();
    canvas.drawPath(fletch, Paint()..color = const Color(0xFFFBBF24));
  }

  void _paintSigningHand(Canvas canvas) {
    final bracket = Paint()
      ..color = const Color(0xFF14B8A6)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.6
      ..strokeCap = StrokeCap.round;
    void corner(Offset p1, Offset cornerPt, Offset p2) {
      final path = Path()
        ..moveTo(p1.dx, p1.dy)
        ..quadraticBezierTo(cornerPt.dx, cornerPt.dy, p2.dx, p2.dy);
      canvas.drawPath(path, bracket);
    }

    corner(const Offset(14, 28), const Offset(14, 14), const Offset(28, 14));
    corner(const Offset(68, 14), const Offset(82, 14), const Offset(82, 28));
    corner(const Offset(82, 68), const Offset(82, 82), const Offset(68, 82));
    corner(const Offset(28, 82), const Offset(14, 82), const Offset(14, 68));

    final palm = RRect.fromRectAndRadius(
      const Rect.fromLTWH(34, 42, 30, 30),
      const Radius.circular(13),
    );
    canvas.drawRRect(
      palm,
      Paint()..color = const Color(0xFF3B82F6).withValues(alpha: 0.22),
    );
    final handStroke = Paint()
      ..color = const Color(0xFF3B82F6)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.4
      ..strokeCap = StrokeCap.round;
    canvas.drawRRect(palm, handStroke);
    for (final finger in const [
      (39.0, 27.0, 44.0),
      (47.0, 22.0, 44.0),
      (55.0, 25.0, 44.0),
      (62.0, 31.0, 46.0),
    ]) {
      canvas.drawLine(
        Offset(finger.$1, finger.$2),
        Offset(finger.$1, finger.$3),
        handStroke,
      );
    }
    canvas.drawLine(
      const Offset(28, 48),
      const Offset(35, 58),
      handStroke,
    );
  }

  void _paintTrophy(Canvas canvas) {
    canvas.drawCircle(
      const Offset(48, 46),
      33,
      Paint()..color = const Color(0xFFF59E0B).withValues(alpha: 0.14),
    );
    final cup = Path()
      ..moveTo(31, 24)
      ..lineTo(65, 24)
      ..lineTo(65, 40)
      ..arcToPoint(
        const Offset(31, 40),
        radius: const Radius.circular(17),
        clockwise: true,
      )
      ..close();
    canvas.drawPath(
      cup,
      Paint()..color = const Color(0xFFF59E0B).withValues(alpha: 0.26),
    );
    final goldStroke = Paint()
      ..color = const Color(0xFFF59E0B)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.6
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(cup, goldStroke);
    final leftHandle = Path()
      ..moveTo(31, 29)
      ..lineTo(22, 29)
      ..quadraticBezierTo(22, 43, 32, 44);
    final rightHandle = Path()
      ..moveTo(65, 29)
      ..lineTo(74, 29)
      ..quadraticBezierTo(74, 43, 64, 44);
    canvas.drawPath(leftHandle, goldStroke);
    canvas.drawPath(rightHandle, goldStroke);
    canvas.drawLine(const Offset(48, 57), const Offset(48, 68), goldStroke);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(34, 68, 28, 9),
        const Radius.circular(4.5),
      ),
      Paint()..color = const Color(0xFF3B82F6).withValues(alpha: 0.35),
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(34, 68, 28, 9),
        const Radius.circular(4.5),
      ),
      Paint()
        ..color = const Color(0xFF3B82F6)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3,
    );
    _drawStar(canvas, const Offset(48, 39), 7.5, const Color(0xFFFBBF24));
  }

  @override
  bool shouldRepaint(covariant _HeroArtPainter oldDelegate) =>
      oldDelegate.step != step;
}

class _RewardTokenPainter extends CustomPainter {
  const _RewardTokenPainter({required this.tier, required this.isFrame});
  final _RewardTier tier;
  final bool isFrame;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.width * 0.42;
    final (primary, accent) = switch (tier) {
      _RewardTier.common => (const Color(0xFF14B8A6), const Color(0xFF3B82F6)),
      _RewardTier.rare => (const Color(0xFFF59E0B), const Color(0xFFEA580C)),
      _RewardTier.epic => (const Color(0xFF38BDF8), const Color(0xFF2563EB)),
      _RewardTier.legend => (const Color(0xFFA855F7), const Color(0xFFF59E0B)),
    };

    if (isFrame) {
      canvas.drawCircle(
        center,
        radius,
        Paint()
          ..shader = LinearGradient(
            colors: [primary, accent],
          ).createShader(Rect.fromCircle(center: center, radius: radius))
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3.2,
      );
      canvas.drawCircle(
        center,
        radius * 0.68,
        Paint()..color = primary.withValues(alpha: 0.16),
      );
      _drawStar(canvas, center, radius * 0.36, accent);
      canvas.drawCircle(
        Offset(center.dx, center.dy - radius),
        2.6,
        Paint()..color = accent,
      );
    } else {
      final shield = Path()
        ..moveTo(center.dx, center.dy - radius)
        ..lineTo(center.dx + radius * 0.85, center.dy - radius * 0.55)
        ..lineTo(center.dx + radius * 0.85, center.dy + radius * 0.12)
        ..quadraticBezierTo(
          center.dx + radius * 0.72,
          center.dy + radius * 0.72,
          center.dx,
          center.dy + radius,
        )
        ..quadraticBezierTo(
          center.dx - radius * 0.72,
          center.dy + radius * 0.72,
          center.dx - radius * 0.85,
          center.dy + radius * 0.12,
        )
        ..lineTo(center.dx - radius * 0.85, center.dy - radius * 0.55)
        ..close();
      canvas.drawPath(shield, Paint()..color = primary.withValues(alpha: 0.2));
      canvas.drawPath(
        shield,
        Paint()
          ..color = primary
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.4
          ..strokeJoin = StrokeJoin.round,
      );
      _drawStar(canvas, center, radius * 0.4, accent);
    }
  }

  @override
  bool shouldRepaint(covariant _RewardTokenPainter oldDelegate) =>
      oldDelegate.tier != tier || oldDelegate.isFrame != isFrame;
}

void _drawStar(Canvas canvas, Offset center, double outerRadius, Color color) {
  final innerRadius = outerRadius * 0.45;
  final path = Path();
  for (var i = 0; i < 10; i++) {
    final angle = -math.pi / 2 + i * math.pi / 5;
    final r = i.isEven ? outerRadius : innerRadius;
    final pt = Offset(
      center.dx + math.cos(angle) * r,
      center.dy + math.sin(angle) * r,
    );
    if (i == 0) {
      path.moveTo(pt.dx, pt.dy);
    } else {
      path.lineTo(pt.dx, pt.dy);
    }
  }
  path.close();
  canvas.drawPath(path, Paint()..color = color);
}

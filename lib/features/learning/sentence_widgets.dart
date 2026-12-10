import '../../l10n/l10n.dart';

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../core/theme.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../services/media/sign_video_source.dart';
import '../../services/media/video_source.dart';
import '../../widgets/sign_video_surface.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';

Color sentenceSuccessColor(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark
    ? const Color(0xFF5EEAD4)
    : const Color(0xFF0F766E);

Color sentenceDangerColor(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark
    ? const Color(0xFFFCA5A5)
    : AppColors.red;

Color sentenceWarningColor(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark
    ? const Color(0xFFFCD34D)
    : const Color(0xFFB45309);

class SentenceStatusPill extends StatelessWidget {
  const SentenceStatusPill({
    super.key,
    required this.label,
    required this.color,
    this.icon,
  });

  final String label;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? .18 : .12),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: color.withValues(alpha: dark ? .42 : .32)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            ExcludeSemantics(child: Icon(icon, size: 14, color: color)),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Entry card rendered after the sub-topic word list only when `summary.total > 0`.
class TopicSentenceCard extends StatelessWidget {
  const TopicSentenceCard({
    super.key,
    required this.summary,
    required this.onStart,
    this.busy = false,
  });

  final SentenceUnitSummary summary;
  final VoidCallback onStart;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    if (summary.total <= 0) return const SizedBox.shrink();
    final scheme = Theme.of(context).colorScheme;
    final success = sentenceSuccessColor(context);
    final fraction = (summary.meaningCorrect / summary.total).clamp(0.0, 1.0);
    final description = summary.unlocked == 0
        ? context.l10n.learnLockedRememberAtLeast80OfComponent
        : summary.meaningCorrect >= summary.total
        ? context.l10n.learnYouUnderstoodAllP0PublishedSentencesIn(
            summary.total,
          )
        : context.l10n.learnUnlockedP0P1SentencesWatchAReal(
            summary.unlocked,
            summary.total,
          );

    return Semantics(
      container: true,
      label: context.l10n.learnTopicSentencesUnderstoodP0OfP1Unlocked(
        summary.meaningCorrect,
        summary.total,
        summary.unlocked,
        summary.total,
      ),
      child: AppCard(
        key: const ValueKey('topic-sentence-card'),
        padding: const EdgeInsets.all(16),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final wide = constraints.maxWidth >= 560;
            final info = Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Semantics(
                      header: true,
                      child: Heading(
                        context.l10n.learnTopicSentences,
                        size: 17,
                      ),
                    ),
                    if (summary.due > 0)
                      SentenceStatusPill(
                        label: context.l10n.learnP0SentencesToReview(
                          summary.due,
                        ),
                        color: sentenceWarningColor(context),
                      ),
                    SentenceStatusPill(
                      key: const ValueKey('topic-sentence-progress-pill'),
                      label: context.l10n.learnP0P1SentencesUnderstood(
                        summary.meaningCorrect,
                        summary.total,
                      ),
                      color: summary.meaningCorrect > 0
                          ? success
                          : scheme.onSurfaceVariant,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  description,
                  style: TextStyle(
                    fontSize: 13,
                    height: 1.45,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 10),
                Semantics(
                  label: context.l10n
                      .learnSentenceLessonProgressUnderstoodP0OfP1(
                        summary.meaningCorrect,
                        summary.total,
                      ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: LinearProgressIndicator(
                      value: fraction,
                      minHeight: 7,
                      backgroundColor: scheme.outlineVariant.withValues(
                        alpha: .4,
                      ),
                      valueColor: AlwaysStoppedAnimation<Color>(
                        summary.meaningCorrect >= summary.total
                            ? success
                            : scheme.primary,
                      ),
                    ),
                  ),
                ),
              ],
            );

            final cta = FilledButton.icon(
              key: const ValueKey('topic-sentence-cta'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: const EdgeInsets.symmetric(
                  horizontal: 18,
                  vertical: 12,
                ),
              ),
              onPressed: busy ? null : onStart,
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: Text(
                summary.due > 0
                    ? context.l10n.learnReviewSentences
                    : context.l10n.learnStudySentences,
              ),
            );

            final leadingIcon = Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: scheme.primaryContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: ExcludeSemantics(
                child: Icon(
                  Icons.chat_bubble_outline_rounded,
                  color: scheme.onPrimaryContainer,
                  size: 22,
                ),
              ),
            );

            if (wide) {
              return Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  leadingIcon,
                  const SizedBox(width: 14),
                  Expanded(child: info),
                  const SizedBox(width: 16),
                  ConstrainedBox(
                    constraints: const BoxConstraints(minWidth: 140),
                    child: cta,
                  ),
                ],
              );
            }

            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    leadingIcon,
                    const SizedBox(width: 12),
                    Expanded(child: info),
                  ],
                ),
                const SizedBox(height: 14),
                cta,
              ],
            );
          },
        ),
      ),
    );
  }
}

class SentenceVideoPlayer extends StatefulWidget {
  const SentenceVideoPlayer({
    super.key,
    required this.videoUrl,
    required this.title,
    this.attribution,
    this.license,
    this.pauseVideo = false,
  });

  final String videoUrl;
  final String title;
  final String? attribution;
  final String? license;
  final bool pauseVideo;

  @override
  State<SentenceVideoPlayer> createState() => _SentenceVideoPlayerState();
}

class _SentenceVideoPlayerState extends State<SentenceVideoPlayer>
    with WidgetsBindingObserver {
  static const _playbackRates = [0.5, 0.75, 1.0];

  VideoPlayerController? _controller;
  VideoSource? _source;
  int _generation = 0;
  bool _loading = false;
  bool _retrying = false;
  bool _foreground = true;
  bool _loop = false;
  double _rate = 1.0;
  String? _error;
  String? _statusAnnouncement;

  String _classifyVideoError(Object? error, String? platformDescription) {
    final text = '${platformDescription ?? ''} ${error ?? ''}'.toLowerCase();
    if (text.contains('decode') ||
        text.contains('codec') ||
        text.contains('format') ||
        text.contains('media_err_decode')) {
      return context.l10n.learnUnableToDecodeTheSignVideoTapVariant2;
    }
    if (text.contains('socket') ||
        text.contains('network') ||
        text.contains('timeout') ||
        text.contains('http') ||
        text.contains('connection') ||
        text.contains('host')) {
      return context.l10n.learnANetworkErrorPreventedLoadingTheSign;
    }
    return context.l10n.learnUnableToPlayTheSignVideoCheck;
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _foreground =
        WidgetsBinding.instance.lifecycleState == null ||
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
    unawaited(prefetchSignVideo(widget.videoUrl));
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (!_foreground) {
      _controller?.pause();
    }
  }

  @override
  void didUpdateWidget(covariant SentenceVideoPlayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.pauseVideo && !oldWidget.pauseVideo) {
      _controller?.pause();
    }
    if (oldWidget.videoUrl != widget.videoUrl) {
      _disposeVideo();
      unawaited(prefetchSignVideo(widget.videoUrl));
    }
  }

  void _disposeVideo({bool clearError = true}) {
    _generation++;
    _controller?.removeListener(_onVideoTick);
    _controller?.dispose();
    _source?.dispose();
    _controller = null;
    _source = null;
    _loading = false;
    _retrying = false;
    if (clearError) {
      _error = null;
      _statusAnnouncement = null;
    }
  }

  void _onVideoTick() {
    final controller = _controller;
    if (!mounted || controller == null) return;
    if (controller.value.hasError) {
      final message = _classifyVideoError(
        null,
        controller.value.errorDescription,
      );
      final gen = _generation;
      setState(() {
        _error = message;
        _statusAnnouncement = null;
      });
      unawaited(_cleanupBrokenController(controller, gen));
      return;
    }
    setState(() {});
  }

  Future<void> _cleanupBrokenController(
    VideoPlayerController broken,
    int gen,
  ) async {
    if (!mounted || gen != _generation || _controller != broken) return;
    broken.removeListener(_onVideoTick);
    _controller = null;
    _source?.dispose();
    _source = null;
    await broken.dispose();
    if (mounted && gen == _generation) setState(() {});
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _disposeVideo();
    super.dispose();
  }

  Future<void> _togglePlay() async {
    if (_loading || !_foreground || widget.pauseVideo) return;
    final current = _controller;
    if (current != null &&
        current.value.isInitialized &&
        !current.value.hasError) {
      try {
        if (current.value.isPlaying) {
          await current.pause();
        } else {
          await current.play();
        }
        if (!mounted) return;
        if (current.value.hasError) {
          setState(
            () => _error = _classifyVideoError(
              null,
              current.value.errorDescription,
            ),
          );
          unawaited(_cleanupBrokenController(current, _generation));
        } else {
          setState(() => _error = null);
        }
      } catch (err) {
        if (mounted) {
          setState(
            () => _error = _classifyVideoError(
              err,
              current.value.errorDescription,
            ),
          );
        }
      }
      return;
    }
    if (_error != null || current?.value.hasError == true) {
      await _retry();
      return;
    }
    await _loadAndPlay();
  }

  Future<void> _retry() async {
    if (_loading || !_foreground || widget.pauseVideo) return;
    _disposeVideo(clearError: false);
    await _loadAndPlay(keepExistingError: true);
  }

  Future<void> _loadAndPlay({bool keepExistingError = false}) async {
    final gen = ++_generation;
    setState(() {
      _loading = true;
      _retrying = keepExistingError;
      if (!keepExistingError) _error = null;
      _statusAnnouncement = keepExistingError
          ? context.l10n.learnReloadingSignVideo
          : null;
    });
    VideoPlayerController? created;
    try {
      final source = await openSignVideo(widget.videoUrl);
      if (!mounted || gen != _generation) {
        source.dispose();
        return;
      }
      _source = source;
      created = source.createController();
      _controller = created;
      await created.initialize().timeout(const Duration(seconds: 20));
      if (!mounted || gen != _generation) return;
      if (created.value.hasError) {
        throw StateError(created.value.errorDescription ?? 'decode error');
      }
      created.addListener(_onVideoTick);
      await created.setVolume(0);
      await created.setLooping(_loop);
      if (_rate != 1.0) {
        await created.setPlaybackSpeed(_rate);
      }
      if (!mounted || gen != _generation) return;
      if (_foreground && !widget.pauseVideo) {
        await created.play();
      }
      if (!mounted || gen != _generation) return;
      if (created.value.hasError) {
        throw StateError(created.value.errorDescription ?? 'playback error');
      }
      _error = null;
      if (keepExistingError) {
        _statusAnnouncement = context.l10n.learnSignVideoReloaded;
      }
    } catch (err) {
      if (mounted && gen == _generation) {
        _error = _classifyVideoError(err, created?.value.errorDescription);
        _statusAnnouncement = null;
        created?.removeListener(_onVideoTick);
        // Never await dispose() here: video_player's dispose() hangs forever if createWithOptions threw.
        if (created != null) {
          unawaited(created.dispose().catchError((_) {}));
        }
        _source?.dispose();
        _source = null;
        _controller = null;
      }
    } finally {
      if (mounted && gen == _generation) {
        setState(() {
          _loading = false;
          _retrying = false;
        });
      }
    }
  }

  Future<void> _setRate(double nextRate) async {
    setState(() => _rate = nextRate);
    final controller = _controller;
    if (controller == null ||
        !controller.value.isInitialized ||
        controller.value.hasError) {
      return;
    }
    try {
      await controller.setPlaybackSpeed(nextRate);
      if (mounted) setState(() => _error = null);
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = context.l10n.learnUnableToChangePlaybackSpeedYouCan,
        );
      }
    }
  }

  Future<void> _toggleLoop() async {
    final next = !_loop;
    setState(() => _loop = next);
    final controller = _controller;
    if (controller != null &&
        controller.value.isInitialized &&
        !controller.value.hasError) {
      try {
        await controller.setLooping(next);
      } catch (_) {}
    }
  }

  Future<void> _replay() async {
    if (_loading || !_foreground || widget.pauseVideo) return;
    final controller = _controller;
    if (controller == null ||
        !controller.value.isInitialized ||
        controller.value.hasError ||
        _error != null) {
      await _retry();
      return;
    }
    try {
      await controller.seekTo(Duration.zero);
      if (!mounted || !_foreground || widget.pauseVideo) return;
      await controller.play();
      if (!mounted) return;
      if (controller.value.hasError) {
        setState(
          () => _error = _classifyVideoError(
            null,
            controller.value.errorDescription,
          ),
        );
        unawaited(_cleanupBrokenController(controller, _generation));
      } else {
        setState(() => _error = null);
      }
    } catch (err) {
      if (mounted) {
        setState(
          () => _error = _classifyVideoError(
            err,
            controller.value.errorDescription,
          ),
        );
      }
    }
  }

  String _formatRate(double value) => switch (value) {
    0.5 => context.l10n.learn05Variant2,
    0.75 => context.l10n.learn075,
    _ => context.l10n.learn1,
  };

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final danger = sentenceDangerColor(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final ready =
        _controller?.value.isInitialized == true &&
        _controller?.value.hasError != true;
    final playing = ready && _controller!.value.isPlaying;

    return Semantics(
      container: true,
      label: context.l10n.learnSignVideoForP0(widget.title),
      child: AppCard(
        key: const ValueKey('sentence-video-player'),
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: ready
                  ? Container(
                      constraints: const BoxConstraints(
                        minHeight: 200,
                        maxHeight: 320,
                      ),
                      color: const Color(0xFF090E1A),
                      child: AspectRatio(
                        aspectRatio: _controller!.value.aspectRatio,
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            FittedBox(
                              fit: BoxFit.contain,
                              child: SizedBox(
                                width: _controller!.value.size.width > 0
                                    ? _controller!.value.size.width
                                    : 1280,
                                height: _controller!.value.size.height > 0
                                    ? _controller!.value.size.height
                                    : 720,
                                child: SignVideoSurface(
                                  _controller!,
                                  label: context.l10n.learnSignVideoForP0(
                                    widget.title,
                                  ),
                                ),
                              ),
                            ),
                            Positioned(
                              top: 10,
                              left: 10,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: .65),
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: .22),
                                  ),
                                ),
                                child: Text(
                                  context.l10n.learnRealSignerSVideo,
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    )
                  : Container(
                      constraints: const BoxConstraints(minHeight: 200),
                      padding: const EdgeInsets.fromLTRB(12, 10, 12, 18),
                      color: const Color(0xFF090E1A),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Align(
                            alignment: Alignment.centerLeft,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: .65),
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: .22),
                                ),
                              ),
                              child: Text(
                                context.l10n.learnRealSignerSVideo,
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 18),
                          Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (_loading)
                                  Semantics(
                                    label: _retrying
                                        ? context
                                              .l10n
                                              .learnReloadingSignVideoVariant2
                                        : context.l10n.learnLoadingSignVideo,
                                    child: const CircularProgressIndicator(
                                      color: Colors.white,
                                    ),
                                  )
                                else
                                  Semantics(
                                    button: true,
                                    label: _error != null
                                        ? context.l10n.learnReloadVideoP0(
                                            widget.title,
                                          )
                                        : context.l10n.learnPlayVideoP0(
                                            widget.title,
                                          ),
                                    child: InkWell(
                                      onTap: _error != null
                                          ? _retry
                                          : _togglePlay,
                                      borderRadius: BorderRadius.circular(40),
                                      child: Container(
                                        width: 64,
                                        height: 64,
                                        decoration: BoxDecoration(
                                          color:
                                              (_error != null
                                                      ? const Color(0xFFEF4444)
                                                      : Colors.white)
                                                  .withValues(alpha: .18),
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                            color:
                                                (_error != null
                                                        ? const Color(
                                                            0xFFFCA5A5,
                                                          )
                                                        : Colors.white)
                                                    .withValues(alpha: .5),
                                          ),
                                        ),
                                        child: Icon(
                                          _error != null
                                              ? Icons.refresh_rounded
                                              : Icons.play_arrow_rounded,
                                          color: Colors.white,
                                          size: 36,
                                        ),
                                      ),
                                    ),
                                  ),
                                const SizedBox(height: 10),
                                Text(
                                  _loading
                                      ? (_retrying
                                            ? context
                                                  .l10n
                                                  .learnReloadingSignerSVideo
                                            : context
                                                  .l10n
                                                  .learnLoadingSignerSVideo)
                                      : _error != null
                                      ? context.l10n.learnUnableToPlaySignVideo
                                      : context.l10n.learnTapToWatchSignVideo,
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(
                                    color: Color(0xFFE2E8F0),
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 8),
                        ],
                      ),
                    ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                OutlinedButton.icon(
                  key: const ValueKey('sentence-video-play-btn'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: _loading ? null : _togglePlay,
                  icon: Icon(
                    playing ? Icons.pause_rounded : Icons.play_arrow_rounded,
                    size: 20,
                  ),
                  label: Text(
                    _loading
                        ? context.l10n.learnLoading
                        : playing
                        ? context.l10n.learnPause
                        : context.l10n.learnPlayVideo,
                  ),
                ),
                OutlinedButton.icon(
                  key: const ValueKey('sentence-replay-btn'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: _loading ? null : _replay,
                  icon: const Icon(Icons.replay_rounded, size: 18),
                  label: Text(context.l10n.learnWatchAgain),
                ),
                FilterChip(
                  key: const ValueKey('sentence-loop-toggle'),
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  avatar: Icon(
                    Icons.repeat_rounded,
                    size: 16,
                    color: _loop ? scheme.primary : scheme.onSurfaceVariant,
                  ),
                  label: Text(context.l10n.learnLoop),
                  selected: _loop,
                  onSelected: _loading ? null : (_) => _toggleLoop(),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  context.l10n.learnSpeed,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                for (final rate in _playbackRates)
                  ChoiceChip(
                    key: ValueKey('sentence-speed-$rate'),
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    label: Text(_formatRate(rate)),
                    tooltip: context.l10n.learnSpeedP0(_formatRate(rate)),
                    selected: _rate == rate,
                    onSelected: _loading ? null : (_) => _setRate(rate),
                  ),
              ],
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Semantics(
                liveRegion: true,
                container: true,
                child: Container(
                  key: const ValueKey('sentence-video-error'),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: danger.withValues(alpha: dark ? .16 : .08),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: danger.withValues(alpha: dark ? .5 : .38),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          ExcludeSemantics(
                            child: Padding(
                              padding: const EdgeInsets.only(top: 2),
                              child: Icon(
                                Icons.warning_amber_rounded,
                                color: danger,
                                size: 20,
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              _error!,
                              style: TextStyle(
                                fontSize: 13.5,
                                height: 1.45,
                                fontWeight: FontWeight.w600,
                                color: danger,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: FilledButton.icon(
                          key: const ValueKey('sentence-video-retry-btn'),
                          style: FilledButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: _loading ? null : _retry,
                          icon: const Icon(Icons.refresh_rounded, size: 18),
                          label: Text(
                            _retrying
                                ? context.l10n.learnReloading
                                : context.l10n.learnReload,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ] else if (_statusAnnouncement != null)
              Semantics(
                liveRegion: true,
                label: _statusAnnouncement,
                child: const SizedBox.shrink(),
              ),
          ],
        ),
      ),
    );
  }
}

class LockedSentencePanel extends StatelessWidget {
  const LockedSentencePanel({
    super.key,
    required this.unit,
    required this.enrolled,
    required this.learningWords,
    required this.learningTotal,
    required this.onPracticeTopic,
    required this.onOpenWordList,
    required this.onOpenWord,
  });

  final SentenceUnitItem unit;
  final bool enrolled;
  final List<LearningRecord> learningWords;
  final int learningTotal;
  final VoidCallback onPracticeTopic;
  final VoidCallback onOpenWordList;
  final ValueChanged<LearningRecord> onOpenWord;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final warning = sentenceWarningColor(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final isUnavailable =
        unit.lockReason == SentenceLockReason.contentUnavailable;
    final missingCount = remainingWordsToUnlock(unit.unlock);
    final req = math.max(1, unit.unlock.requiredCount);
    final fillFraction = (unit.unlock.remembered / req).clamp(0.0, 1.0);
    final thresholdFraction = (unit.unlock.threshold / req).clamp(0.0, 1.0);

    return AppCard(
      key: const ValueKey('sentence-locked-panel'),
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: warning.withValues(alpha: dark ? .18 : .14),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: warning.withValues(alpha: dark ? .45 : .35),
                  ),
                ),
                child: ExcludeSemantics(
                  child: Icon(Icons.lock_outline_rounded, color: warning),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Semantics(
                      header: true,
                      child: Heading(
                        isUnavailable
                            ? context
                                  .l10n
                                  .learnSentenceLessonTemporarilyUnavailable
                            : context.l10n.learnThisSentenceLessonIsLocked,
                        size: 18,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      isUnavailable
                          ? context
                                .l10n
                                .learnSomeComponentSignsInThisSentenceAre
                          : context.l10n.learnRememberAtLeastP0P1ComponentWords(
                              unit.unlock.threshold,
                              unit.unlock.requiredCount,
                              unit.title,
                            ),
                      style: TextStyle(
                        fontSize: 14,
                        height: 1.45,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (!isUnavailable) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    spacing: 12,
                    runSpacing: 6,
                    children: [
                      Text.rich(
                        TextSpan(
                          text: context.l10n.learnRememberedVariant2,
                          style: TextStyle(
                            fontSize: 13,
                            color: scheme.onSurfaceVariant,
                          ),
                          children: [
                            TextSpan(
                              text:
                                  '${unit.unlock.remembered}/${unit.unlock.requiredCount}',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                color: scheme.onSurface,
                              ),
                            ),
                            TextSpan(text: context.l10n.learnComponentWords),
                          ],
                        ),
                      ),
                      Text.rich(
                        TextSpan(
                          style: TextStyle(
                            fontSize: 13,
                            color: scheme.onSurfaceVariant,
                          ),
                          children: missingCount > 0
                              ? [
                                  TextSpan(text: context.l10n.learnStillNeed),
                                  TextSpan(
                                    text: context.l10n.learnP0Words(
                                      missingCount,
                                    ),
                                    style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: scheme.onSurface,
                                    ),
                                  ),
                                  TextSpan(
                                    text: context.l10n.learnToReachP0Words(
                                      unit.unlock.threshold,
                                    ),
                                  ),
                                ]
                              : [
                                  TextSpan(
                                    text: context.l10n.learnReachedP0Words(
                                      unit.unlock.threshold,
                                    ),
                                    style: TextStyle(
                                      fontWeight: FontWeight.w700,
                                      color: sentenceSuccessColor(context),
                                    ),
                                  ),
                                ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Semantics(
                    label: context.l10n.learnRememberedP0OfP1ComponentWordsAt(
                      unit.unlock.remembered,
                      unit.unlock.requiredCount,
                      unit.unlock.threshold,
                    ),
                    child: LayoutBuilder(
                      builder: (context, constraints) {
                        final w = constraints.maxWidth;
                        final markerLeft = (w * thresholdFraction).clamp(
                          2.0,
                          math.max(2.0, w - 4.0),
                        );
                        return SizedBox(
                          height: 14,
                          child: Stack(
                            alignment: Alignment.centerLeft,
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: SizedBox(
                                  height: 8,
                                  width: w,
                                  child: ColoredBox(
                                    color: scheme.outlineVariant.withValues(
                                      alpha: .45,
                                    ),
                                    child: FractionallySizedBox(
                                      alignment: Alignment.centerLeft,
                                      widthFactor: fillFraction,
                                      child: ColoredBox(color: scheme.primary),
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                left: markerLeft - 1.5,
                                child: Container(
                                  width: 3,
                                  height: 14,
                                  decoration: BoxDecoration(
                                    color: warning,
                                    borderRadius: BorderRadius.circular(2),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
            if (learningWords.isNotEmpty) ...[
              const SizedBox(height: 16),
              Column(
                key: const ValueKey('sentence-missing-words'),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    learningTotal > learningWords.length
                        ? context.l10n.learnWordsNotYetRememberedInThisTopic(
                            learningWords.length,
                            learningTotal,
                          )
                        : context.l10n
                              .learnWordsNotYetRememberedInThisTopicVariant2(
                                learningWords.length,
                              ),
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    context.l10n.learnChooseAWordBelowToStudyAnd,
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.4,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final word in learningWords)
                        OutlinedButton.icon(
                          key: ValueKey('sentence-missing-word-${word['_id']}'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(48, 48),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 10,
                            ),
                          ),
                          onPressed: () => onOpenWord(word),
                          icon: const Icon(Icons.menu_book_outlined, size: 16),
                          label: Text('${word['word'] ?? ''}'),
                        ),
                    ],
                  ),
                ],
              ),
            ],
          ],
          const SizedBox(height: 18),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              FilledButton.icon(
                key: const ValueKey('sentence-locked-practice-cta'),
                style: FilledButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 18,
                    vertical: 12,
                  ),
                ),
                onPressed: isUnavailable ? onOpenWordList : onPracticeTopic,
                icon: Icon(
                  isUnavailable
                      ? Icons.arrow_back_rounded
                      : Icons.play_arrow_rounded,
                  size: 20,
                ),
                label: Text(
                  isUnavailable
                      ? context.l10n.learnReturnToTopic
                      : context.l10n.learnPractiseWordsToUnlock,
                ),
              ),
              if (!isUnavailable && enrolled)
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                  ),
                  onPressed: onOpenWordList,
                  child: Text(context.l10n.learnViewWordList),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class SentenceSessionTally {
  const SentenceSessionTally({
    this.answered = 0,
    this.correct = 0,
    this.firstTryCorrect = 0,
  });

  final int answered;
  final int correct;
  final int firstTryCorrect;

  SentenceSessionTally record(SentenceAnswerVerdict verdict) =>
      SentenceSessionTally(
        answered: answered + 1,
        correct: correct + (verdict.correct ? 1 : 0),
        firstTryCorrect:
            firstTryCorrect + (isFirstTryCorrectVerdict(verdict) ? 1 : 0),
      );
}

class SentenceCompletionView extends StatelessWidget {
  const SentenceCompletionView({
    super.key,
    required this.topicName,
    required this.data,
    required this.tally,
    required this.onRestart,
    required this.onSelectUnit,
    required this.onBackToTopic,
    required this.onExploreDictionary,
    this.reviewOnly = false,
    this.fromTodayReview = false,
    this.todayQueue,
  });

  final String topicName;
  final TopicSentencesData data;
  final SentenceSessionTally tally;
  final VoidCallback onRestart;
  final ValueChanged<String> onSelectUnit;
  final VoidCallback onBackToTopic;
  final VoidCallback onExploreDictionary;
  final bool reviewOnly;
  final bool fromTodayReview;
  final ReviewQueue? todayQueue;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final success = sentenceSuccessColor(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final lockedCount = data.summary.total - data.summary.unlocked;
    final allUnderstood =
        data.summary.total > 0 &&
        data.summary.meaningCorrect >= data.summary.total;
    final dailyGoalReached =
        fromTodayReview && todayQueue != null && todayQueue!.remaining == 0;
    final batchTotalDue = data.totalDue ?? data.units.length;
    final remainingBeyondBatch = math.max(0, batchTotalDue - data.units.length);
    final hasMoreSentences =
        (remainingBeyondBatch > 0 ||
        todayQueue?.canStartSentenceSession == true ||
        tally.answered > tally.correct);

    Widget statBox({
      required String label,
      required String value,
      bool accent = false,
    }) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      decoration: BoxDecoration(
        color: accent
            ? success.withValues(alpha: dark ? .14 : .08)
            : scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: accent
              ? success.withValues(alpha: dark ? .4 : .3)
              : scheme.outlineVariant,
        ),
      ),
      child: Column(
        children: [
          Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 6),
          Text(
            value,
            style: TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.w800,
              color: accent ? success : scheme.onSurface,
            ),
          ),
        ],
      ),
    );

    return AppCard(
      key: const ValueKey('sentence-completion'),
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 60,
              height: 60,
              decoration: BoxDecoration(
                color: success.withValues(alpha: dark ? .18 : .12),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: success.withValues(alpha: .35)),
              ),
              child: ExcludeSemantics(
                child: Icon(
                  Icons.emoji_events_outlined,
                  color: success,
                  size: 32,
                ),
              ),
            ),
          ),
          const SizedBox(height: 14),
          Semantics(
            header: true,
            child: Text(
              reviewOnly
                  ? (dailyGoalReached
                        ? context.l10n.learnYouReachedTodaySReviewGoal
                        : context.l10n.learnSentenceReviewBatchComplete)
                  : (allUnderstood
                        ? context.l10n.learnSentenceStudyComplete
                        : context.l10n.learnUnlockedSentencesComplete),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            reviewOnly
                ? (dailyGoalReached && todayQueue != null
                      ? context.l10n.learnTodaySProgressReachedP0P1You(
                          todayQueue!.reviewedToday ?? 0,
                          todayQueue!.dailyLimit ?? 0,
                        )
                      : context.l10n.learnYouCompletedABatchOfP0Sentences(
                          data.units.length,
                          remainingBeyondBatch > 0
                              ? context.l10n.learnP0SentencesDueInTotalP1Left(
                                  batchTotalDue,
                                  remainingBeyondBatch,
                                )
                              : '.',
                          todayQueue?.reviewedToday != null &&
                                  todayQueue?.dailyLimit != null
                              ? context.l10n.learnTodaySProgressP0P1P2Attempts2(
                                  todayQueue!.reviewedToday!,
                                  todayQueue!.dailyLimit!,
                                  todayQueue!.remaining ?? 0,
                                )
                              : context
                                    .l10n
                                    .learnSentenceSpacedReviewIsUpdatedIndependentlyOf,
                        ))
                : context.l10n.learnTopicP0P1Variant2(
                    topicName,
                    lockedCount > 0
                        ? context.l10n
                              .learnYouPractisedAllUnlockedSentencesP0Sentences(
                                lockedCount,
                              )
                        : context
                              .l10n
                              .learnYouCompletedAllSentenceLessonsInThis,
                  ),
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 14,
              height: 1.45,
              color: scheme.onSurfaceVariant,
            ),
          ),
          if (reviewOnly && todayQueue != null) ...[
            const SizedBox(height: 12),
            Container(
              key: const ValueKey('sentence-completion-today-status'),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: dailyGoalReached
                    ? scheme.errorContainer.withValues(alpha: .4)
                    : scheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: dailyGoalReached
                      ? scheme.error
                      : scheme.outlineVariant,
                ),
              ),
              child: Text(
                dailyGoalReached
                    ? context.l10n.learnTodaySReviewGoalReachedP0P1Variant2(
                        todayQueue!.reviewedToday ?? 0,
                        todayQueue!.dailyLimit ?? 0,
                      )
                    : context.l10n.learnTodaySReviewP0P1P2AttemptsVariant2(
                        todayQueue!.reviewedToday ?? 0,
                        todayQueue!.dailyLimit ?? 0,
                        todayQueue!.remaining ?? 0,
                        todayQueue!.canStartWordSession
                            ? context.l10n.learnP0WordsStillDue(
                                todayQueue!.wordItemCount,
                              )
                            : '',
                      ),
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: dailyGoalReached ? scheme.error : scheme.onSurface,
                ),
              ),
            ),
          ],
          const SizedBox(height: 18),
          LayoutBuilder(
            builder: (context, constraints) {
              final stats = [
                statBox(
                  label: reviewOnly
                      ? context.l10n.learnCorrectInThisSession
                      : context.l10n.learnSentencesUnderstood,
                  value: reviewOnly
                      ? '${tally.correct}/${tally.answered}'
                      : '${data.summary.meaningCorrect}/${data.summary.total}',
                  accent: true,
                ),
                statBox(
                  label: context.l10n.learnCorrectOnFirstAttemptThisSession,
                  value: '${tally.firstTryCorrect}/${tally.answered}',
                ),
                statBox(
                  label: reviewOnly
                      ? context.l10n.learnSentencesInThisBatch
                      : context.l10n.learnUnlockedSentences,
                  value: reviewOnly
                      ? (remainingBeyondBatch > 0
                            ? '${data.units.length}/$batchTotalDue'
                            : '${data.units.length}')
                      : '${data.summary.unlocked}/${data.summary.total}',
                ),
              ];
              if (constraints.maxWidth >= 560) {
                return Row(
                  children: [
                    for (var i = 0; i < stats.length; i++) ...[
                      if (i > 0) const SizedBox(width: 10),
                      Expanded(child: stats[i]),
                    ],
                  ],
                );
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < stats.length; i++) ...[
                    if (i > 0) const SizedBox(height: 10),
                    stats[i],
                  ],
                ],
              );
            },
          ),
          const SizedBox(height: 18),
          for (final unit in data.units) ...[
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 10,
                runSpacing: 8,
                children: [
                  Text.rich(
                    TextSpan(
                      text: unit.title,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                      children: [
                        TextSpan(
                          text: ' · ${unit.type.label}',
                          style: TextStyle(
                            fontWeight: FontWeight.w500,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (unit.locked)
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: () => onSelectUnit(unit.id),
                      icon: const Icon(Icons.lock_outline_rounded, size: 16),
                      label: Text(context.l10n.learnViewUnlockRequirements),
                    )
                  else if (unit.progress?.meaningCorrect == true)
                    SentenceStatusPill(
                      label: context.l10n.learnUnderstood,
                      color: success,
                      icon: Icons.check_circle_outline_rounded,
                    )
                  else
                    OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: () => onSelectUnit(unit.id),
                      child: Text(context.l10n.learnKeepPractising),
                    ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 14),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              if (fromTodayReview) ...[
                FilledButton.icon(
                  key: const ValueKey('sentence-completion-back-btn'),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                  ),
                  onPressed: onBackToTopic,
                  icon: const Icon(Icons.arrow_back_rounded, size: 18),
                  label: Text(
                    !dailyGoalReached && todayQueue?.canStartWordSession == true
                        ? context.l10n.learnBackToTodaySReviewP0Words(
                            todayQueue!.wordItemCount,
                          )
                        : context.l10n.learnBackToTodaySReview,
                  ),
                ),
                if (hasMoreSentences)
                  OutlinedButton.icon(
                    key: const ValueKey('sentence-completion-restart-btn'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                    ),
                    onPressed: onRestart,
                    icon: const Icon(Icons.replay_rounded, size: 18),
                    label: Text(
                      remainingBeyondBatch > 0
                          ? context.l10n
                                .learnReviewNextSentenceBatchP0SentencesLeft(
                                  remainingBeyondBatch,
                                )
                          : context.l10n.learnLoadNextSentenceBatch,
                    ),
                  ),
              ] else ...[
                FilledButton.icon(
                  key: const ValueKey('sentence-completion-back-btn'),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                  ),
                  onPressed: onBackToTopic,
                  icon: Icon(
                    lockedCount > 0
                        ? Icons.menu_book_outlined
                        : Icons.arrow_back_rounded,
                    size: 18,
                  ),
                  label: Text(
                    lockedCount > 0
                        ? context
                              .l10n
                              .learnLearnMoreWordsToUnlockRemainingSentences
                        : context.l10n.learnReturnToTopic,
                  ),
                ),
                if (data.summary.unlocked > 0)
                  OutlinedButton.icon(
                    key: const ValueKey('sentence-completion-restart-btn'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                    ),
                    onPressed: onRestart,
                    icon: const Icon(Icons.replay_rounded, size: 18),
                    label: Text(
                      reviewOnly
                          ? context.l10n.learnReviewNextSentenceBatch
                          : context.l10n.learnPractiseAgainFromTheStart,
                    ),
                  ),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                  ),
                  onPressed: onExploreDictionary,
                  child: Text(context.l10n.learnExploreDictionary),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// Credits and review disclosure are available even before the word prerequisite unlocks.
class SentencePublicationNotice extends StatelessWidget {
  const SentencePublicationNotice({super.key, required this.unit});
  final SentenceUnitItem unit;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final warning = sentenceWarningColor(context);
    final credits = [
      unit.attribution,
      unit.source,
    ].whereType<String>().where((part) => part.isNotEmpty).join(' · ');
    final rawLicense = unit.license?.trim();
    final includeLicense =
        rawLicense != null &&
        rawLicense.isNotEmpty &&
        !' ${credits.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), ' ')} '
            .contains(
              ' ${rawLicense.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), ' ').trim()} ',
            );
    final creditText = [
      if (credits.isNotEmpty) context.l10n.learnSourceP0(credits),
      if (includeLicense) context.l10n.learnLicenceP0(rawLicense),
    ].join(' · ');
    final needsReview = unit.reviewStatus == 'NEEDS_EXPERT_REVIEW';
    if (!needsReview && creditText.isEmpty) return const SizedBox.shrink();

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Wrap(
        spacing: 10,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          if (needsReview)
            SentenceStatusPill(
              label: context.l10n.learnReferenceMeaningAwaitingEditorialReview,
              color: warning,
              icon: Icons.info_outline_rounded,
            ),
          if (creditText.isNotEmpty)
            Text(
              creditText,
              key: const ValueKey('sentence-media-credit'),
              style: TextStyle(
                fontSize: 12,
                height: 1.4,
                color: scheme.onSurfaceVariant,
              ),
            ),
        ],
      ),
    );
  }
}

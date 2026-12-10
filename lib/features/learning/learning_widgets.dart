import '../../l10n/l10n.dart';

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../services/api/api_config.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import '../../widgets/sign_video_surface.dart';
import '../../services/media/sign_video_source.dart';
import '../../services/media/video_source.dart';
import '../../services/media/managed_media.dart';
import 'learning_copy.dart';
import 'learning_notebook_models.dart';

/// Only approved, validated English metadata is shown in the English UI.
class LearningMeaning extends StatelessWidget {
  const LearningMeaning(this.word, {super.key});
  final LearningRecord word;

  @override
  Widget build(BuildContext context) {
    final english = context.l10n.localeName == 'en';
    final meaning = decodeLearningMeaningEn(word['meaningEn']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        BodyText(
          english
              ? (meaning?['text'] as String? ??
                    context.l10n.learnEnglishMeaningUnavailable)
              : '${word['definition'] ?? ''}',
        ),
        if (english) ...[
          const SizedBox(height: 6),
          Text(
            context.l10n.learnVslDisclaimer,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ],
    );
  }
}

// Collections retain their existing Vietnamese UI until the remaining i18n task.
const learningLabels = {
  'LEARNING': 'Đang học',
  'REMEMBERED': 'Đã nhớ',
  'REVIEW': 'Cần ôn',
};

Map<String, String> learningLabelsFor(BuildContext context) => {
  'LEARNING': context.l10n.learnLearning,
  'REMEMBERED': context.l10n.learnRemembered,
  'REVIEW': context.l10n.learnNeedsReview,
};
const learningColors = {
  'LEARNING': Color(0xFF2563EB),
  'REMEMBERED': Color(0xFF087F6E),
  'REVIEW': Color(0xFFB86E00),
};

class AiDraftBadge extends StatelessWidget {
  const AiDraftBadge(this.contentSource, {super.key});
  final String? contentSource;

  @override
  Widget build(BuildContext context) {
    if (contentSource != 'AI_DRAFT') return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Text(
        context.l10n.learnReferenceMeaningAIDraftAwaitingEditorialReview,
        style: Theme.of(context).textTheme.bodySmall,
      ),
    );
  }
}

class SignPhoto extends StatefulWidget {
  const SignPhoto(
    this.source, {
    super.key,
    this.word = '',
    this.height = 140,
    this.width,
    this.fit = BoxFit.contain,
    this.frameOverlay,
  });
  final String? source;
  final String word;
  final double height;
  final double? width;
  final BoxFit fit;
  final Widget Function(Widget)? frameOverlay;
  @override
  State<SignPhoto> createState() => _SignPhotoState();
}

class _SignPhotoState extends State<SignPhoto> {
  Future<Uint8List>? _loading;
  Uint8List? _inlineBytes;
  @override
  void didUpdateWidget(SignPhoto oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.source != widget.source) {
      _loading = null;
      _inlineBytes = null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final SignPhoto(:source, :word, :height, :width, :fit, :frameOverlay) =
        widget;
    ImageFrameBuilder? frameBuilder;
    if (frameOverlay != null) {
      frameBuilder = (_, child, _, _) {
        final image = child is RawImage ? child.image : null;
        if (image == null) return child;
        return Semantics(
          image: true,
          label: context.l10n.learnSignImageForP0(word),
          child: Center(
            child: AspectRatio(
              aspectRatio: image.width / image.height,
              child: frameOverlay(child),
            ),
          ),
        );
      };
    }
    Widget fallback({bool loading = false}) {
      final message = loading
          ? context.l10n.learnLoadingImage
          : context.l10n.learnNoImageYet;
      return Semantics(
        image: true,
        label: context.l10n.learnP0SignP1(message, word),
        child: Tooltip(
          message: message,
          child: ExcludeSemantics(
            child: Container(
              color: Theme.of(context).colorScheme.surfaceContainerLow,
              alignment: Alignment.center,
              child: LayoutBuilder(
                builder: (context, constraints) => Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.sign_language_outlined, size: 32),
                    if (constraints.maxWidth >= 100 &&
                        constraints.maxHeight >= 100) ...[
                      const SizedBox(height: 5),
                      Flexible(
                        child: Text(
                          message,
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: 10),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    Widget image;
    final url = source ?? '';
    final decodeWidth = width == null
        ? 640
        : (width * MediaQuery.devicePixelRatioOf(context)).ceil().clamp(
            64,
            640,
          );
    if (url.isEmpty) {
      image = fallback();
    } else if (url.startsWith('data:image/')) {
      try {
        image = Image.memory(
          _inlineBytes ??= base64Decode(url.split(',').last),
          fit: fit,
          cacheWidth: decodeWidth,
          semanticLabel: context.l10n.learnSignImageForP0(word),
          excludeFromSemantics: frameOverlay != null,
          frameBuilder: frameBuilder,
          errorBuilder: (_, _, _) => fallback(),
        );
      } catch (_) {
        image = fallback();
      }
    } else {
      final uri = Uri.parse(ApiConfig.mediaUrl(url));
      Widget memory(Uint8List bytes) => Image.memory(
        bytes,
        fit: fit,
        cacheWidth: decodeWidth,
        gaplessPlayback: true,
        semanticLabel: context.l10n.learnSignImageForP0(word),
        excludeFromSemantics: frameOverlay != null,
        frameBuilder: frameBuilder,
        errorBuilder: (_, _, _) => fallback(),
      );
      final cached = isManagedMedia(uri) ? managedMediaBytes.peek(uri) : null;
      if (cached != null) {
        image = memory(cached);
      } else if (isManagedMedia(uri)) {
        _loading ??= managedMediaBytes.load(uri);
        image = FutureBuilder<Uint8List>(
          future: _loading,
          builder: (_, snapshot) => snapshot.hasData
              ? memory(snapshot.data!)
              : fallback(loading: !snapshot.hasError),
        );
      } else {
        image = Image.network(
          uri.toString(),
          fit: fit,
          cacheWidth: decodeWidth,
          gaplessPlayback: true,
          semanticLabel: context.l10n.learnSignImageForP0(word),
          excludeFromSemantics: frameOverlay != null,
          frameBuilder: frameBuilder,
          errorBuilder: (_, _, _) => fallback(),
          loadingBuilder: (_, child, progress) =>
              progress == null ? child : fallback(loading: true),
        );
      }
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: SizedBox(
        height: height,
        width: width ?? double.infinity,
        child: ColoredBox(
          color: Theme.of(context).colorScheme.surfaceContainerLow,
          child: image,
        ),
      ),
    );
  }
}

class LearningLoadingSkeleton extends StatelessWidget {
  const LearningLoadingSkeleton({super.key, this.rows = 3, this.label});

  final int rows;
  final String? label;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final barColor = scheme.surfaceContainerHighest;
    final subtleBar = scheme.surfaceContainerHigh;
    return Semantics(
      label: label ?? context.l10n.learnLoadingContent,
      child: ExcludeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (var i = 0; i < rows; i++) ...[
              if (i > 0) const SizedBox(height: 12),
              AppCard(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FractionallySizedBox(
                      widthFactor: i == 0 ? 0.58 : 0.46,
                      child: Container(
                        height: 16,
                        decoration: BoxDecoration(
                          color: barColor,
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    FractionallySizedBox(
                      widthFactor: 0.88,
                      child: Container(
                        height: 12,
                        decoration: BoxDecoration(
                          color: subtleBar,
                          borderRadius: BorderRadius.circular(6),
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    FractionallySizedBox(
                      widthFactor: 0.64,
                      child: Container(
                        height: 12,
                        decoration: BoxDecoration(
                          color: subtleBar,
                          borderRadius: BorderRadius.circular(6),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class LearningPager extends StatelessWidget {
  const LearningPager({
    super.key,
    required this.page,
    required this.pages,
    required this.onPage,
    this.busy = false,
  });
  final int page, pages;
  final bool busy;
  final ValueChanged<int> onPage;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 18),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        IconButton.outlined(
          tooltip: context.l10n.learnPreviousPage,
          onPressed: !busy && page > 1 ? () => onPage(page - 1) : null,
          icon: const Icon(Icons.chevron_left),
        ),
        Flexible(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            child: Text('Trang $page / $pages', textAlign: TextAlign.center),
          ),
        ),
        IconButton.outlined(
          tooltip: 'Trang sau',
          onPressed: !busy && page < pages ? () => onPage(page + 1) : null,
          icon: const Icon(Icons.chevron_right),
        ),
      ],
    ),
  );
}

class StageFilters extends StatelessWidget {
  const StageFilters({super.key, required this.value, required this.onChanged});
  final String value;
  final ValueChanged<String> onChanged;
  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 6,
    runSpacing: 4,
    children: [
      for (final entry in {
        'ALL': context.l10n.learnAll,
        ...learningLabelsFor(context),
      }.entries)
        ChoiceChip(
          label: Text(entry.value),
          selected: value == entry.key,
          onSelected: (_) => onChanged(entry.key),
        ),
    ],
  );
}

class LearningSummary extends StatelessWidget {
  const LearningSummary(this.summary, {super.key, this.compact = false});
  final bool compact;
  final LearningRecord summary;
  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      for (final entry in {
        'learning': context.l10n.learnLearning,
        'remembered': context.l10n.learnRemembered,
        'review': context.l10n.learnNeedsReview,
      }.entries)
        Expanded(
          child: Padding(
            padding: const EdgeInsets.all(3),
            child: Container(
              padding: EdgeInsets.symmetric(
                vertical: compact ? 12 : 14,
                horizontal: compact ? 6 : 5,
              ),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                border: Border.all(
                  color: Theme.of(context).colorScheme.outlineVariant,
                ),
                borderRadius: BorderRadius.circular(compact ? 20 : 14),
              ),
              child: Column(
                children: [
                  Text(
                    context.l10n.learnP0P1(
                      summary[entry.key] ?? 0,
                      compact ? context.l10n.learnWords2 : '',
                    ),
                    style: TextStyle(
                      fontSize: compact ? 20 : 26,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  Text(
                    entry.value,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 13),
                  ),
                  if (!compact)
                    Text(
                      context.l10n.learnWords,
                      style: TextStyle(fontSize: 12),
                    ),
                ],
              ),
            ),
          ),
        ),
    ],
  );
}

class LearningWordContent extends StatefulWidget {
  const LearningWordContent(
    this.word, {
    super.key,
    this.showMeaning = true,
    this.hideQuizLabels = false,
    this.quizControls = false,
    this.previewHeight = 230,
    this.showFrames = true,
    this.pauseVideo = false,
  });
  final LearningRecord word;
  final bool showMeaning;
  final bool hideQuizLabels;
  final bool quizControls, showFrames, pauseVideo;
  final double previewHeight;
  @override
  State<LearningWordContent> createState() => _LearningWordContentState();
}

class _LearningWordContentState extends State<LearningWordContent>
    with WidgetsBindingObserver {
  VideoPlayerController? _video;
  VideoSource? _source;
  final _framesScroll = ScrollController(keepScrollOffset: false);
  int _generation = 0;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    primeImagePreviews([widget.word]);
    _frame = _previewFrame(widget.word);
    unawaited(prefetchSignVideo('${widget.word['videoUrl'] ?? ''}'));
  }

  int _previewFrame(LearningRecord word) {
    final images = word['imageUrls'] as List? ?? [];
    final index = images.indexOf(word['thumbnailUrl']);
    return index < 0 ? 0 : index;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) _video?.pause();
  }

  bool _loadingVideo = false;
  bool _retryingVideo = false;
  bool _showVideo = false;
  String? _videoError;
  int _frame = 0;
  double _speed = 1;
  bool get _canPlay =>
      !widget.pauseVideo &&
      (WidgetsBinding.instance.lifecycleState == null ||
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed);

  String _classifyWordVideoError(Object? error, String? platformDescription) {
    final text = '${platformDescription ?? ''} ${error ?? ''}'.toLowerCase();
    if (text.contains('decode') ||
        text.contains('codec') ||
        text.contains('format')) {
      return context.l10n.learnUnableToDecodeTheSignVideoTap;
    }
    if (text.contains('socket') ||
        text.contains('network') ||
        text.contains('timeout') ||
        text.contains('http') ||
        text.contains('connection') ||
        text.contains('host')) {
      return context.l10n.learnANetworkErrorPreventedLoadingTheVideo;
    }
    return context.l10n.learnUnableToLoadTheVideoTapReload;
  }

  void _onVideoTick() {
    final controller = _video;
    if (!mounted || controller == null) return;
    if (controller.value.hasError) {
      final message = _classifyWordVideoError(
        null,
        controller.value.errorDescription,
      );
      final gen = _generation;
      setState(() {
        _videoError = message;
        _showVideo = false;
      });
      unawaited(_cleanupBrokenVideo(controller, gen));
      return;
    }
    setState(() {});
  }

  Future<void> _cleanupBrokenVideo(
    VideoPlayerController broken,
    int gen,
  ) async {
    if (!mounted || gen != _generation || _video != broken) return;
    broken.removeListener(_onVideoTick);
    _video = null;
    _source?.dispose();
    _source = null;
    await broken.dispose();
    if (mounted && gen == _generation) setState(() {});
  }

  @override
  void didUpdateWidget(covariant LearningWordContent oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.pauseVideo && !oldWidget.pauseVideo) {
      _video?.pause();
    }
    if ((oldWidget.word['_id'] ??
            oldWidget.word['entryId'] ??
            oldWidget.word['videoUrl']) !=
        (widget.word['_id'] ??
            widget.word['entryId'] ??
            widget.word['videoUrl'])) {
      _generation++;
      _video?.removeListener(_onVideoTick);
      _video?.dispose();
      _source?.dispose();
      _source = null;
      _video = null;
      _loadingVideo = false;
      _retryingVideo = false;
      _showVideo = false;
      _videoError = null;
      _frame = _previewFrame(widget.word);
      primeImagePreviews([widget.word]);
      unawaited(prefetchSignVideo('${widget.word['videoUrl'] ?? ''}'));
    }
  }

  @override
  void dispose() {
    _generation++;
    _framesScroll.dispose();
    WidgetsBinding.instance.removeObserver(this);
    _video?.removeListener(_onVideoTick);
    _video?.dispose();
    _source?.dispose();
    super.dispose();
  }

  Future<void> _retryVideo() async {
    if (_loadingVideo) return;
    _generation++;
    final old = _video;
    old?.removeListener(_onVideoTick);
    _video = null;
    _source?.dispose();
    _source = null;
    await old?.dispose();
    if (!mounted) return;
    await _play(keepExistingError: true);
  }

  Future<void> _play({bool keepExistingError = false}) async {
    if (_loadingVideo) return;
    if (_video != null) {
      final controller = _video!;
      if (controller.value.hasError || !controller.value.isInitialized) {
        await _retryVideo();
        return;
      }
      final pause = controller.value.isPlaying && _showVideo;
      setState(() => _showVideo = true);
      try {
        if (pause) {
          await controller.pause();
        } else if (_canPlay) {
          await controller.play();
        }
        if (mounted && !controller.value.hasError) {
          setState(() => _videoError = null);
        }
      } catch (err) {
        if (mounted) {
          setState(
            () => _videoError = _classifyWordVideoError(
              err,
              controller.value.errorDescription,
            ),
          );
        }
      }
      return;
    }
    setState(() {
      _loadingVideo = true;
      _retryingVideo = keepExistingError;
      _showVideo = true;
      if (!keepExistingError) _videoError = null;
    });
    final generation = ++_generation;
    VideoPlayerController? controller;
    try {
      final source = await openSignVideo('${widget.word['videoUrl']}');
      if (!mounted || generation != _generation) {
        source.dispose();
        return;
      }
      _source = source;
      controller = source.createController();
      _video = controller;
      await controller.initialize().timeout(const Duration(seconds: 20));
      if (!mounted || _video != controller) return;
      if (controller.value.hasError) {
        throw StateError(controller.value.errorDescription ?? 'decode error');
      }
      controller.addListener(_onVideoTick);
      await controller.setVolume(0);
      await controller.setLooping(true);
      if (widget.quizControls && _speed != 1) {
        await controller.setPlaybackSpeed(_speed);
      }
      if (!mounted || generation != _generation) return;
      if (_showVideo && _canPlay) {
        await controller.play();
      }
      if (!mounted || generation != _generation) return;
      if (controller.value.hasError) {
        throw StateError(controller.value.errorDescription ?? 'playback error');
      }
      _videoError = null;
    } catch (err) {
      if (mounted && generation == _generation) {
        _videoError = _classifyWordVideoError(
          err,
          controller?.value.errorDescription,
        );
        controller?.removeListener(_onVideoTick);
        // Never await dispose() here: video_player's dispose() hangs forever if createWithOptions threw.
        if (controller != null) {
          unawaited(controller.dispose().catchError((_) {}));
        }
        _source?.dispose();
        _source = null;
        _video = null;
      }
    } finally {
      if (mounted && generation == _generation) {
        setState(() {
          _loadingVideo = false;
          _retryingVideo = false;
        });
      }
    }
  }

  Future<void> _speedTo(double speed) async {
    final generation = _generation, controller = _video;
    try {
      await controller?.setPlaybackSpeed(speed);
      if (mounted && generation == _generation) {
        setState(() {
          _speed = speed;
          _videoError = null;
        });
      }
    } catch (_) {
      if (mounted && generation == _generation) {
        setState(
          () =>
              _videoError = context.l10n.learnUnableToChangePlaybackSpeedYouCan,
        );
      }
    }
  }

  Future<void> _replay() async {
    final generation = _generation, controller = _video;
    if (controller == null ||
        !controller.value.isInitialized ||
        controller.value.hasError ||
        _videoError != null) {
      await _retryVideo();
      return;
    }
    try {
      setState(() => _showVideo = true);
      await controller.seekTo(Duration.zero);
      if (!mounted || generation != _generation || !_showVideo || !_canPlay) {
        return;
      }
      await controller.play();
      if (mounted && generation == _generation && !controller.value.hasError) {
        setState(() => _videoError = null);
      }
    } catch (err) {
      if (mounted && generation == _generation) {
        setState(
          () => _videoError = _classifyWordVideoError(
            err,
            controller.value.errorDescription,
          ),
        );
      }
    }
  }

  LearningAnswerMask get _answerMask => widget.hideQuizLabels
      ? learningAnswerMask(widget.word)
      : LearningAnswerMask.none;

  Widget _quizMedia(Widget child) {
    final mask = _answerMask;
    if (mask == LearningAnswerMask.none) return child;
    const vieSignBlue = Color(0xFF19499D);
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: LayoutBuilder(
        builder: (context, size) {
          Positioned overlay(Rect rect, Color color) => Positioned.fromRect(
            rect: Rect.fromLTWH(
              rect.left * size.maxWidth,
              rect.top * size.maxHeight,
              rect.width * size.maxWidth,
              rect.height * size.maxHeight,
            ),
            child: IgnorePointer(
              child: ColoredBox(
                key: const ValueKey('quiz-answer-mask'),
                color: color,
              ),
            ),
          );
          return Stack(
            fit: StackFit.expand,
            children: [
              child,
              if (mask != LearningAnswerMask.vieSign) ...[
                overlay(
                  const Rect.fromLTWH(.365, .055, .635, .082),
                  const Color(0xFF1F6F8B),
                ),
                overlay(
                  const Rect.fromLTWH(.60, .137, .40, .05),
                  const Color(0xFF1F6F8B),
                ),
              ],
              if (mask != LearningAnswerMask.qipedc) ...[
                overlay(const Rect.fromLTWH(.48, .79, .12, .117), vieSignBlue),
                overlay(const Rect.fromLTWH(.60, .78, .38, .132), vieSignBlue),
              ],
            ],
          );
        },
      ),
    );
  }

  Widget Function(Widget)? get _photoOverlay =>
      _answerMask == LearningAnswerMask.none ? null : _quizMedia;

  @override
  Widget build(BuildContext context) {
    final word = widget.word;
    final images = (word['imageUrls'] as List? ?? [])
        .whereType<String>()
        .toList();
    final image = images.isNotEmpty
        ? images[_frame.clamp(0, images.length - 1)]
        : word['thumbnailUrl'] ?? word['imageUrl'];
    final name = '${word['word'] ?? ''}';
    final ready = _video?.value.isInitialized == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (word['mediaUnavailable'] == true)
          Padding(
            padding: EdgeInsets.only(bottom: 12),
            child: Notice(context.l10n.learnNoSampleImagesOrVideoAreAvailable),
          ),
        if (ready && _showVideo)
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: SizedBox(
              height: widget.previewHeight,
              child: Center(
                child: AspectRatio(
                  aspectRatio: _video!.value.aspectRatio,
                  child: _quizMedia(
                    SignVideoSurface(
                      _video!,
                      label: widget.showMeaning
                          ? context.l10n.learnSignVideoForP0(name)
                          : context.l10n.learnQuestionSignVideo,
                      onRetry: _retryVideo,
                    ),
                  ),
                ),
              ),
            ),
          )
        else
          SignPhoto(
            image as String?,
            word: widget.showMeaning ? name : context.l10n.learnQuestion,
            height: widget.previewHeight,
            frameOverlay: _photoOverlay,
          ),
        if ('${word['videoUrl'] ?? ''}'.isNotEmpty) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: _loadingVideo ? null : _play,
            icon: Icon(
              _video?.value.isPlaying == true
                  ? Icons.pause
                  : Icons.play_circle_outline,
            ),
            label: Text(
              _loadingVideo
                  ? context.l10n.learnLoadingVideo
                  : _video?.value.isPlaying == true
                  ? context.l10n.learnPauseVideo
                  : context.l10n.learnWatchSignVideo,
            ),
          ),
        ],
        if (_videoError != null) ...[
          const SizedBox(height: 8),
          Semantics(
            liveRegion: true,
            container: true,
            child: Column(
              key: const ValueKey('learning-video-error'),
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Notice(_videoError!),
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton.icon(
                    key: const ValueKey('learning-video-retry-btn'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _loadingVideo ? null : _retryVideo,
                    icon: const Icon(Icons.refresh_rounded, size: 18),
                    label: Text(
                      _retryingVideo
                          ? context.l10n.learnReloading
                          : context.l10n.learnReload,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
        if (widget.quizControls && '${word['videoUrl'] ?? ''}'.isNotEmpty)
          Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              TextButton.icon(
                onPressed: _loadingVideo ? null : _replay,
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                icon: const Icon(Icons.replay),
                label: Text(context.l10n.learnWatchAgain),
              ),
              for (final speed in [.5, 1.0])
                ChoiceChip(
                  label: Text(
                    speed == .5 ? context.l10n.learn05 : context.l10n.learn1,
                  ),
                  tooltip: speed == .5
                      ? context.l10n.learnPlayAtHalfSpeed
                      : context.l10n.learnNormalSpeed,
                  selected: _speed == speed,
                  onSelected: _loadingVideo ? null : (_) => _speedTo(speed),
                ),
            ],
          ),
        if (widget.showFrames && images.length > 1) ...[
          const SizedBox(height: 8),
          Text(
            context.l10n.learnMovementSequenceImageP0P1(
              _frame + 1,
              images.length,
            ),
            style: Theme.of(context).textTheme.labelMedium,
          ),
          const SizedBox(height: 6),
          SizedBox(
            height: 72,
            child: SingleChildScrollView(
              controller: _framesScroll,
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (var i = 0; i < images.length; i++)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Semantics(
                        button: true,
                        selected: _frame == i && !_showVideo,
                        label: context.l10n.learnViewImageP0(i + 1),
                        child: InkWell(
                          onTap: () {
                            _video?.pause();
                            setState(() {
                              _frame = i;
                              _showVideo = false;
                            });
                          },
                          child: Container(
                            decoration: BoxDecoration(
                              border: Border.all(
                                color: _frame == i
                                    ? Theme.of(context).colorScheme.primary
                                    : Colors.transparent,
                                width: 2,
                              ),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: SignPhoto(
                              images[i],
                              width: 66,
                              height: 68,
                              word: widget.showMeaning
                                  ? context.l10n.learnP0StepP1(name, i + 1)
                                  : context.l10n.learnQuestionStepP0(i + 1),
                              frameOverlay: _photoOverlay,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
        if (widget.showMeaning) ...[
          const SizedBox(height: 18),
          if (context.l10n.localeName == 'en' ||
              hasLearningDefinition('${word['definition'] ?? ''}')) ...[
            Heading(context.l10n.learnMeaning, size: 17),
            const SizedBox(height: 6),
            LearningMeaning(word),
          ],
          if ('${word['usageExample'] ?? ''}'.trim().isNotEmpty) ...[
            const SizedBox(height: 18),
            Heading(context.l10n.learnUsageExampleVietnamese, size: 17),
            const SizedBox(height: 6),
            BodyText('“${word['usageExample']}”'),
          ],
          if (hasLearningDefinition('${word['definition'] ?? ''}') ||
              '${word['usageExample'] ?? ''}'.trim().isNotEmpty)
            AiDraftBadge(word['contentSource'] as String?),
          if ('${word['notes'] ?? ''}'.isNotEmpty)
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: Text(context.l10n.learnSourceNotesVietnamese),
              children: [
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: BodyText('${word['notes']}'),
                ),
              ],
            ),
        ],
      ],
    );
  }
}

Future<void> showLearningWord(BuildContext context, LearningRecord word) async {
  await showAdaptivePanel<void>(
    context: context,
    builder: (context) => SizedBox(
      height: MediaQuery.sizeOf(context).height * .9,
      child: Scaffold(
        appBar: AppBar(
          title: Text('${word['word']}'),
          leading: IconButton(
            tooltip: context.l10n.learnClose,
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.close),
          ),
        ),
        body: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: LearningWordContent(
              word,
              previewHeight: (constraints.maxHeight * .5).clamp(180, 400),
            ),
          ),
        ),
      ),
    ),
  );
}

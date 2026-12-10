import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../services/api/api_client.dart';
import '../../services/api/api_config.dart';
import '../../services/media/sign_video_prefetch.dart';
import '../../services/media/sign_video_source.dart';
import '../../services/media/video_source.dart';
import '../../widgets/sign_video_surface.dart';
import '../../widgets/ui.dart' show AppButton;
import '../learning/learning_widgets.dart' show SignPhoto;

typedef SequenceLoader = Future<Map<String, dynamic>> Function(String text);

final _knownSources = <(RegExp, String)>[
  (
    RegExp(
      r'\bQIPEDC\b|Từ điển trong dataset do người vận hành cung cấp',
      caseSensitive: false,
      unicode: true,
    ),
    'Nguồn: QIPEDC',
  ),
  (
    RegExp(r'namwu/ViSignLanguage(?:-[a-z0-9_-]+)?', caseSensitive: false),
    'Nguồn: namwu/ViSignLanguage',
  ),
  (
    RegExp(r'KhangCN/Video_VSL', caseSensitive: false),
    'Nguồn: KhangCN/Video_VSL',
  ),
];

final _metadataBoundary = RegExp(
  r'(?:;|\bgiấy phép\b|\bvăn bản giấy phép\b|\barchive không kèm\b|\bvideo bỏ âm thanh\b|\bchuyển\s+h\.?264\b|\bh\.?264\b|\bnhãn theo nguồn\b|\bsha256\b|\b5 ảnh theo thứ tự\b)',
  caseSensitive: false,
  unicode: true,
);

final _forbiddenSourceOutput = RegExp(
  r'sha256|https?://|/sign-media/|giấy phép|h\.?264|nhãn theo nguồn|[a-f\d]{32,}',
  caseSensitive: false,
  unicode: true,
);

String? _cleanFallbackSource(String raw) {
  final match = RegExp(
    r'\bNguồn:\s*(.+)',
    caseSensitive: false,
    unicode: true,
  ).firstMatch(raw);
  final captured = match?.group(1);
  if (captured == null || captured.isEmpty) return null;
  var value = captured
      .replaceAll(
        RegExp(r'\(\s*(?:https?://|/sign-media/)[^)]*\)', caseSensitive: false),
        '',
      )
      .replaceAll(
        RegExp(r'(?:https?://|/sign-media/)\S+', caseSensitive: false),
        '',
      );
  final cut = _metadataBoundary.firstMatch(value);
  if (cut != null) value = value.substring(0, cut.start);
  value = value
      .replaceAll(RegExp(r'\(\s*\)'), '')
      .replaceAll(RegExp(r'^[\s.,;:\-–—]+|[\s.,;:\-–—]+$'), '')
      .replaceAll(RegExp(r'\s+'), ' ');
  if (value.isEmpty || _forbiddenSourceOutput.hasMatch(value)) return null;
  return 'Nguồn: $value';
}

/// Collapses verbose dataset/license/SHA256 attribution strings into short,
/// deduplicated "Nguồn: ..." lines safe for learner-facing display.
String shortSourceLabel(String? raw, {String locale = 'vi'}) {
  if (raw == null || raw.trim().isEmpty) return '';
  final labels = <String>{};
  for (final line in raw.split(RegExp(r'\r?\n+'))) {
    final trimmed = line.trim();
    if (trimmed.isEmpty) continue;
    final hits = <(int, String)>[];
    for (final (pattern, label) in _knownSources) {
      final match = pattern.firstMatch(trimmed);
      if (match != null) hits.add((match.start, label));
    }
    if (hits.isNotEmpty) {
      hits.sort((a, b) => a.$1.compareTo(b.$1));
      for (final (_, label) in hits) {
        labels.add(label);
      }
      continue;
    }
    final fallback = _cleanFallbackSource(trimmed);
    if (fallback != null) labels.add(fallback);
  }
  final copy = lookupAppLocalizations(Locale(locale));
  return labels
      .map(
        (label) => locale == 'en'
            ? copy.learnSourceP0(label.replaceFirst('Nguồn: ', ''))
            : label,
      )
      .join('\n');
}

Future<Map<String, dynamic>> loadSignSequence(String text) async {
  final response = await ApiClient.instance.post(
    '/sign-sequence',
    body: {'text': text},
    requiresAuth: true,
  );
  final data = Map<String, dynamic>.from(response['data'] as Map);
  Map<String, dynamic> resolve(dynamic value) {
    final segment = Map<String, dynamic>.from(value as Map);
    for (final field in ['thumbnailUrl', 'videoUrl']) {
      if (segment[field] is String) {
        segment[field] = ApiConfig.mediaUrl(segment[field] as String);
      }
    }
    if (segment['imageUrls'] is List) {
      segment['imageUrls'] = (segment['imageUrls'] as List)
          .whereType<String>()
          .map(ApiConfig.mediaUrl)
          .toList();
    }
    if (segment['letters'] is List) {
      segment['letters'] = (segment['letters'] as List).map(resolve).toList();
    }
    return segment;
  }

  data['segments'] = (data['segments'] as List).map(resolve).toList();
  return data;
}

class SignSequenceController {
  Future<void> Function(String text)? _load;
  VoidCallback? _clear;

  Future<void> load(String text) => _load?.call(text) ?? Future<void>.value();
  void clear() => _clear?.call();
}

class SignSequencePanel extends StatefulWidget {
  const SignSequencePanel({
    super.key,
    required this.text,
    this.loader = loadSignSequence,
    this.controller,
    this.showTriggerButton = true,
    this.initialSegments,
    this.onSegmentsChanged,
    this.onLoadingChanged,
  });
  final String text;
  final SequenceLoader loader;
  final SignSequenceController? controller;
  final bool showTriggerButton;
  final List<Map<String, dynamic>>? initialSegments;
  final ValueChanged<List<Map<String, dynamic>>?>? onSegmentsChanged;
  final ValueChanged<bool>? onLoadingChanged;
  @override
  State<SignSequencePanel> createState() => _SignSequencePanelState();
}

class _SignSequencePanelState extends State<SignSequencePanel> {
  List<Map<String, dynamic>>? segments;
  bool loading = false;
  String? error;
  int request = 0;
  String _loadedText = '';
  SignVideoPrefetch _prefetch = SignVideoPrefetch();

  @override
  void initState() {
    super.initState();
    if (widget.initialSegments != null) {
      segments = widget.initialSegments!
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
      _loadedText = widget.text;
    }
    _attachController(widget.controller);
    ApiClient.instance.libraryChanged.addListener(libraryUpdated);
  }

  void _attachController(SignSequenceController? controller) {
    if (controller == null) return;
    controller._load = (text) => load(overrideText: text);
    controller._clear = _clearResults;
  }

  void _detachController(SignSequenceController? controller) {
    if (controller == null) return;
    controller._load = null;
    controller._clear = null;
  }

  void _clearResults() {
    _prefetch.dispose();
    _prefetch = SignVideoPrefetch();
    request++;
    if (!mounted) return;
    setState(() {
      segments = null;
      error = null;
      loading = false;
      _loadedText = '';
    });
    widget.onLoadingChanged?.call(false);
    widget.onSegmentsChanged?.call(null);
  }

  void libraryUpdated() {
    if (!mounted || (segments == null && !loading)) return;
    _prefetch.dispose();
    _prefetch = SignVideoPrefetch();
    setState(() => segments = null);
    unawaited(load(overrideText: _loadedText.isNotEmpty ? _loadedText : null));
  }

  @override
  void dispose() {
    _detachController(widget.controller);
    ApiClient.instance.libraryChanged.removeListener(libraryUpdated);
    request++;
    _prefetch.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> playbackItems(List<Map<String, dynamic>> items) =>
      [
        for (final item in items)
          if (item['type'] == 'fingerspelling')
            for (final letter in item['letters'] as List)
              {
                ...Map<String, dynamic>.from(letter),
                'text': context.l10n.restP0FingerspellP1(
                  letter['text'],
                  item['text'],
                ),
              }
          else
            item,
      ];

  @override
  void didUpdateWidget(covariant SignSequencePanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      _detachController(oldWidget.controller);
      _attachController(widget.controller);
    }
    if (widget.showTriggerButton && oldWidget.text != widget.text) {
      _prefetch.dispose();
      _prefetch = SignVideoPrefetch();
      request++;
      segments = null;
      error = null;
      loading = false;
      _loadedText = '';
    }
  }

  Future<void> load({String? overrideText}) async {
    final target = (overrideText ?? widget.text).trim();
    if (target.isEmpty) return;
    final version = ++request;
    setState(() {
      loading = true;
      error = null;
    });
    widget.onLoadingChanged?.call(true);
    try {
      final data = await widget.loader(target);
      if (!mounted || version != request) return;
      final loaded = (data['segments'] as List)
          .map((value) => Map<String, dynamic>.from(value as Map))
          .toList();
      setState(() {
        segments = loaded;
        _loadedText = target;
      });
      widget.onSegmentsChanged?.call(loaded);
      _prefetch.warm(
        playbackItems(loaded)
            .where((item) => item['type'] == 'sign')
            .take(2)
            .map((item) => '${item['videoUrl'] ?? ''}'),
      );
    } catch (_) {
      if (mounted && version == request) {
        setState(
          () => error = context.l10n.restUnableToLoadSignsYourTextHasBeen,
        );
      }
    } finally {
      if (mounted && version == request) {
        setState(() => loading = false);
        widget.onLoadingChanged?.call(false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = segments?.where((s) => s['type'] != 'punctuation').toList();
    final scheme = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.showTriggerButton)
          AppButton(
            loading
                ? context.l10n.restFindingSigns
                : context.l10n.restViewSigns,
            icon: Icons.sign_language_outlined,
            onPressed: loading || widget.text.trim().isEmpty ? null : load,
          ),
        if (loading) ...[
          if (widget.showTriggerButton) const SizedBox(height: 8),
          const LinearProgressIndicator(),
        ],
        if (error != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(error!, style: TextStyle(color: scheme.error)),
                if (!widget.showTriggerButton) ...[
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: loading || widget.text.trim().isEmpty
                        ? null
                        : () => load(overrideText: widget.text),
                    icon: const Icon(Icons.refresh, size: 18),
                    label: Text(context.l10n.retry),
                  ),
                ],
              ],
            ),
          ),
        if (items == null &&
            !loading &&
            error == null &&
            !widget.showTriggerButton)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Column(
              children: [
                Icon(
                  Icons.back_hand_outlined,
                  size: 32,
                  color: scheme.onSurfaceVariant,
                ),
                const SizedBox(height: 8),
                Text(
                  context.l10n.restSpeakOrTypeVietnameseThenTapTranslateTo,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 13,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        if (items != null) ...[
          if (items.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 8),
              child: Text(context.l10n.restNoWordsToLookUp),
            ),
          if (items.isNotEmpty) ...[
            OutlinedButton.icon(
              onPressed: () => showDialog<void>(
                context: context,
                builder: (_) => SignVideoDialog(
                  items: playbackItems(items),
                  initialIndex: 0,
                  playSequence: true,
                ),
              ),
              icon: const Icon(Icons.playlist_play),
              label: Text(context.l10n.restViewInSequence),
            ),
            const SizedBox(height: 4),
            for (var i = 0; i < items.length; i++) _card(items[i], i, items),
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                context.l10n.restSignsFollowWordsPhrasesInTheTextThis,
                style: Theme.of(context).textTheme.bodySmall
                    ?.copyWith(color: scheme.onSurfaceVariant),
              ),
            ),
          ],
        ],
      ],
    );
  }

  Widget _card(
    Map<String, dynamic> item,
    int index,
    List<Map<String, dynamic>> items,
  ) {
    final spelling = item['type'] == 'fingerspelling';
    final letters = (item['letters'] as List? ?? [])
        .map((value) => Map<String, dynamic>.from(value as Map))
        .toList();
    final found = item['type'] == 'sign' || spelling;
    final images =
        (spelling
                ? letters
                      .map(
                        (letter) =>
                            letter['thumbnailUrl'] ??
                            (letter['imageUrls'] as List? ?? []).firstOrNull,
                      )
                      .whereType<String>()
                      .toList()
                : item['imageUrls'] as List? ?? [])
            .whereType<String>()
            .toList();
    final thumbnail = item['thumbnailUrl'] as String?;
    final video = item['videoUrl'] as String?;
    final pictures = images.isNotEmpty ? images : [?thumbnail];
    final rawAttribution = spelling
        ? letters
              .map((letter) => letter['attribution'])
              .whereType<String>()
              .toSet()
              .join('\n')
        : item['attribution'] as String?;
    final shortSource = shortSourceLabel(
      rawAttribution,
      locale: context.l10n.localeName,
    );
    final message = switch (item['type']) {
      'ambiguous' => context.l10n.restMultipleSignsHaveTheSameNameVariantsMust,
      'missing_media' => context.l10n.restThisEntryHasNoUsableImagesOrVideo,
      _ => context.l10n.restNoPublishedSignsForThisSegmentYet,
    };
    final scheme = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 6),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              '${index + 1}. ${item['text']}',
              style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700),
            ),
            if (!found)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(message),
              ),
            if (spelling) ...[
              const SizedBox(height: 6),
              Text(
                context.l10n.restFingerspellingFallback,
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              Wrap(
                spacing: 6,
                runSpacing: 4,
                children: [
                  for (final letter in letters)
                    Chip(
                      label: Text(
                        context.l10n.restP0LetterP1(
                          letter['text'],
                          '${letter['word']}'.toUpperCase(),
                        ),
                      ),
                    ),
                ],
              ),
              if (item['hasTone'] == true)
                Padding(
                  padding: EdgeInsets.only(top: 4),
                  child: Text(
                    context.l10n.restImagesShowBasicLettersToneMarksAreRetained,
                  ),
                ),
            ],
            if (found && pictures.isNotEmpty) ...[
              const SizedBox(height: 8),
              SignReferenceImages(
                key: ValueKey(pictures.join('|')),
                urls: pictures,
                word: spelling
                    ? context.l10n.restFingerspellP0(item['text'])
                    : '${item['word'] ?? item['text']}',
                initialIndex: thumbnail != null && pictures.contains(thumbnail)
                    ? pictures.indexOf(thumbnail)
                    : 0,
                enableZoom: true,
              ),
              if (images.isEmpty)
                Padding(
                  padding: EdgeInsets.only(top: 4),
                  child: Text(
                    context.l10n.restPreviewImagesWatchTheVideoToFollowThe,
                  ),
                ),
            ],
            if (found &&
                (video != null ||
                    spelling &&
                        letters.any((letter) => letter['videoUrl'] != null)))
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  icon: const Icon(Icons.play_circle_outline),
                  label: Text(
                    spelling
                        ? context.l10n.restViewFingerspelling
                        : context.l10n.restWatchMovement,
                  ),
                  onPressed: () => showDialog<void>(
                    context: context,
                    builder: (_) => SignVideoDialog(
                      items: spelling
                          ? playbackItems([item])
                          : playbackItems(items),
                      initialIndex: spelling
                          ? 0
                          : playbackItems(items).indexOf(item),
                      playSequence: spelling,
                    ),
                  ),
                ),
              ),
            if (found && shortSource.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  shortSource,
                  key: ValueKey('segment-source-$index'),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall
                      ?.copyWith(color: scheme.onSurfaceVariant),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class SignReferenceImages extends StatefulWidget {
  const SignReferenceImages({
    super.key,
    required this.urls,
    required this.word,
    this.initialIndex = 0,
    this.enableZoom = false,
  });
  final List<String> urls;
  final String word;
  final int initialIndex;

  /// Only Speech→Sign results enable tap-to-zoom fullscreen lightbox;
  /// dictionary views render step images directly without opening another view.
  final bool enableZoom;

  @override
  State<SignReferenceImages> createState() => _SignReferenceImagesState();
}

class _SignReferenceImagesState extends State<SignReferenceImages> {
  late int index;
  late final PageController pages;
  @override
  void initState() {
    super.initState();
    index = widget.initialIndex.clamp(0, widget.urls.length - 1);
    pages = PageController(initialPage: index, keepPage: false);
  }

  @override
  void dispose() {
    pages.dispose();
    super.dispose();
  }

  Future<void> _openLightbox(int startIndex) async {
    if (!widget.enableZoom || widget.urls.isEmpty) return;
    final lastIndex = await showDialog<int>(
      context: context,
      barrierColor: Colors.black87,
      useSafeArea: false,
      builder: (_) => SignImageLightbox(
        urls: widget.urls,
        word: widget.word,
        initialIndex: startIndex,
      ),
    );
    if (!mounted || lastIndex == null || lastIndex == index) return;
    setState(() => index = lastIndex.clamp(0, widget.urls.length - 1));
    if (pages.hasClients) pages.jumpToPage(index);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Column(
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: SizedBox(
            height: 240,
            child: PageView.builder(
              controller: pages,
              itemCount: widget.urls.length,
              onPageChanged: (value) => setState(() => index = value),
              itemBuilder: (_, i) {
                final photo = SignPhoto(
                  widget.urls[i],
                  key: ValueKey(widget.urls[i]),
                  word: context.l10n.restP0ImageP1(widget.word, i + 1),
                  height: 240,
                  fit: BoxFit.contain,
                );
                if (!widget.enableZoom) return photo;
                return Semantics(
                  button: true,
                  label: context.l10n.restEnlargeP0ImageP1(widget.word, i + 1),
                  child: InkWell(
                    key: ValueKey('sign-image-zoom-$i'),
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => _openLightbox(i),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        photo,
                        Positioned(
                          right: 8,
                          bottom: 8,
                          child: Container(
                            padding: const EdgeInsets.all(6),
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.6),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: const Icon(
                              Icons.zoom_in,
                              size: 18,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ),
        if (widget.urls.length > 1) ...[
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              IconButton(
                tooltip: context.l10n.restPreviousImage,
                onPressed: index == 0
                    ? null
                    : () => pages.jumpToPage(index - 1),
                icon: const Icon(Icons.chevron_left),
              ),
              Flexible(
                child: Text(
                  context.l10n.restImageP0P1SwipeToFollowTheMovement(
                    index + 1,
                    widget.urls.length,
                  ),
                  textAlign: TextAlign.center,
                ),
              ),
              IconButton(
                tooltip: context.l10n.restNextImage,
                onPressed: index == widget.urls.length - 1
                    ? null
                    : () => pages.jumpToPage(index + 1),
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
          if (widget.enableZoom) ...[
            const SizedBox(height: 6),
            SizedBox(
              height: 68,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: widget.urls.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (_, i) {
                  final active = i == index;
                  return InkWell(
                    key: ValueKey('sign-step-thumb-$i'),
                    borderRadius: BorderRadius.circular(10),
                    onTap: () {
                      setState(() => index = i);
                      if (pages.hasClients) pages.jumpToPage(i);
                      unawaited(_openLightbox(i));
                    },
                    child: Container(
                      width: 86,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: active
                              ? scheme.primary
                              : scheme.outlineVariant,
                          width: active ? 2 : 1,
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          SignPhoto(
                            widget.urls[i],
                            word: context.l10n.restP0ImageP1(
                              widget.word,
                              i + 1,
                            ),
                            height: 68,
                            width: 86,
                            fit: BoxFit.cover,
                          ),
                          Align(
                            alignment: Alignment.bottomCenter,
                            child: Container(
                              width: double.infinity,
                              color: Colors.black.withValues(alpha: 0.62),
                              padding: const EdgeInsets.symmetric(vertical: 2),
                              child: Text(
                                context.l10n.restImageP0(i + 1),
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 10,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ],
      ],
    );
  }
}

class SignImageLightbox extends StatefulWidget {
  const SignImageLightbox({
    super.key,
    required this.urls,
    required this.word,
    this.initialIndex = 0,
  });

  final List<String> urls;
  final String word;
  final int initialIndex;

  @override
  State<SignImageLightbox> createState() => _SignImageLightboxState();
}

class _SignImageLightboxState extends State<SignImageLightbox> {
  late int _index;
  late final PageController _pages;

  @override
  void initState() {
    super.initState();
    _index = widget.initialIndex.clamp(0, widget.urls.length - 1);
    _pages = PageController(initialPage: _index);
  }

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  void _move(int delta) {
    final next = (_index + delta).clamp(0, widget.urls.length - 1);
    if (next == _index) return;
    setState(() => _index = next);
    _pages.jumpToPage(next);
  }

  @override
  Widget build(BuildContext context) {
    final total = widget.urls.length;
    return Dialog.fullscreen(
      backgroundColor: const Color(0xFF0B1220),
      child: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          widget.word,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          context.l10n.restImageP0(_index + 1),
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    key: const ValueKey('lightbox-close'),
                    tooltip: context.l10n.learnClose,
                    onPressed: () => Navigator.of(context).pop(_index),
                    icon: const Icon(Icons.close, color: Colors.white),
                  ),
                ],
              ),
            ),
            Expanded(
              child: PageView.builder(
                key: const ValueKey('lightbox-pager'),
                controller: _pages,
                itemCount: total,
                onPageChanged: (value) => setState(() => _index = value),
                itemBuilder: (_, i) => InteractiveViewer(
                  minScale: 1,
                  maxScale: 4,
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: SignPhoto(
                        widget.urls[i],
                        key: ValueKey('lightbox-photo-$i'),
                        word: context.l10n.restP0ImageP1(widget.word, i + 1),
                        height: MediaQuery.sizeOf(context).height * 0.65,
                        fit: BoxFit.contain,
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: Row(
                children: [
                  if (total > 1)
                    OutlinedButton.icon(
                      key: const ValueKey('lightbox-prev'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        side: BorderSide(
                          color: _index > 0
                              ? Colors.white54
                              : Colors.white.withValues(alpha: 0.2),
                        ),
                      ),
                      onPressed: _index > 0 ? () => _move(-1) : null,
                      icon: const Icon(Icons.chevron_left, size: 18),
                      label: Text(context.l10n.learnPrevious),
                    ),
                  Expanded(
                    child: Text(
                      '${_index + 1}/$total',
                      key: const ValueKey('lightbox-counter'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  if (total > 1)
                    OutlinedButton.icon(
                      key: const ValueKey('lightbox-next'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        side: BorderSide(
                          color: _index < total - 1
                              ? Colors.white54
                              : Colors.white.withValues(alpha: 0.2),
                        ),
                      ),
                      onPressed: _index < total - 1 ? () => _move(1) : null,
                      icon: const Icon(Icons.chevron_right, size: 18),
                      iconAlignment: IconAlignment.end,
                      label: const Text('Sau'),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class SignVideoDialog extends StatefulWidget {
  const SignVideoDialog({
    super.key,
    required this.items,
    required this.initialIndex,
    this.playSequence = false,
    this.videoLoader = openSignVideo,
    this.prefetch = prefetchSignVideo,
  });
  final List<Map<String, dynamic>> items;
  final int initialIndex;
  final bool playSequence;
  final Future<VideoSource> Function(String) videoLoader;
  final Future<void> Function(String) prefetch;
  @override
  State<SignVideoDialog> createState() => _SignVideoDialogState();
}

class _SignPlayback {
  _SignPlayback(this.source) : player = source.createController();
  final VideoSource source;
  final VideoPlayerController player;
  Future<void>? _disposing;
  Future<void> dispose() => _disposing ??= _release();
  Future<void> _release() async {
    try {
      await player.dispose();
    } finally {
      source.dispose();
    }
  }
}

class _SignVideoDialogState extends State<SignVideoDialog>
    with WidgetsBindingObserver {
  _SignPlayback? _playback;
  VideoPlayerController? get controller => _playback?.player;
  late final _prefetch = SignVideoPrefetch(load: widget.prefetch);
  late int index;
  int generation = 0;
  bool advancing = false;
  String? error;
  bool loading = true;
  bool libraryStale = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    ApiClient.instance.libraryChanged.addListener(libraryUpdated);
    index = widget.initialIndex;
    open();
  }

  void libraryUpdated() {
    if (!mounted) return;
    generation++;
    _prefetch.dispose();
    unawaited(_playback?.dispose());
    _playback = null;
    setState(() => libraryStale = true);
  }

  Future<void> open() async {
    final version = ++generation;
    final previous = _playback;
    _playback = null;
    await previous?.dispose();
    if (!mounted || version != generation) return;
    final url = widget.items[index]['videoUrl'] as String?;
    if (widget.items[index]['type'] != 'sign' || url == null) {
      _prefetch.warm(const []);
      setState(() {
        loading = false;
        error = context.l10n.restNoVideoForThisSegmentTapNextTo;
      });
      return;
    }
    _prefetch.warm(
      widget.items
          .skip(index + 1)
          .take(2)
          .where((item) => item['type'] == 'sign')
          .map((item) => '${item['videoUrl'] ?? ''}'),
    );
    var accepting = true;
    _SignPlayback? playback;
    try {
      final resource = await widget
          .videoLoader(url)
          .then((resource) {
            if (!accepting || !mounted || version != generation) {
              resource.dispose();
              return null;
            }
            return resource;
          })
          .timeout(const Duration(seconds: 20));
      if (resource == null) return;
      playback = _SignPlayback(resource);
      _playback = playback;
      final player = playback.player;
      await player.initialize().timeout(const Duration(seconds: 20));
      if (!mounted || version != generation) return;
      await player.setVolume(0);
      await player.setLooping(false);
      player.addListener(() {
        if (mounted &&
            version == generation &&
            player.value.hasError &&
            error == null) {
          setState(() {
            loading = false;
            error = context.l10n.restUnableToPlayVideoYouCanRetry;
          });
          return;
        }
        if (mounted &&
            version == generation &&
            widget.playSequence &&
            !advancing &&
            player.value.isCompleted &&
            index < widget.items.length - 1) {
          advancing = true;
          scheduleMicrotask(() {
            if (mounted && version == generation) move(1);
          });
        }
      });
      if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed ||
          WidgetsBinding.instance.lifecycleState == null) {
        await player.play();
      }
      if (mounted && version == generation) {
        setState(() {
          loading = false;
          error = null;
        });
      }
    } catch (_) {
      accepting = false;
      await playback?.dispose();
      if (mounted && version == generation) {
        _playback = null;
        setState(() {
          loading = false;
          error = context.l10n.restUnableToPlayVideoYouCanRetry;
        });
      }
    }
  }

  void move(int delta) {
    if (index + delta < 0 || index + delta >= widget.items.length) return;
    setState(() {
      index += delta;
      advancing = false;
      loading = true;
      error = null;
    });
    open();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) controller?.pause();
  }

  @override
  void dispose() {
    ApiClient.instance.libraryChanged.removeListener(libraryUpdated);
    generation++;
    _prefetch.dispose();
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_playback?.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => libraryStale
      ? AlertDialog(
          title: Text(context.l10n.restThisSignWasJustUpdated),
          content: Text(context.l10n.restCloseThisWindowAndOpenTheSignAgain),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(context.l10n.learnClose),
            ),
          ],
        )
      : AlertDialog(
          scrollable: true,
          title: Text(
            '${index + 1}/${widget.items.length}: ${widget.items[index]['text']}',
          ),
          content: SizedBox(
            width: 480,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (widget.items[index]['type'] == 'sign')
                  SizedBox(
                    height: MediaQuery.sizeOf(context).height * .35,
                    child:
                        controller?.value.isInitialized == true &&
                            !loading &&
                            error == null
                        ? Center(
                            child: AspectRatio(
                              aspectRatio: controller!.value.aspectRatio,
                              child: SignVideoSurface(controller!),
                            ),
                          )
                        : Stack(
                            fit: StackFit.expand,
                            children: [
                              SignPhoto(
                                widget.items[index]['thumbnailUrl']
                                        as String? ??
                                    (widget.items[index]['imageUrls'] as List?)
                                        ?.whereType<String>()
                                        .firstOrNull,
                                word: '${widget.items[index]['text']}',
                                height: MediaQuery.sizeOf(context).height * .35,
                              ),
                              if (loading)
                                Align(
                                  alignment: Alignment.bottomCenter,
                                  child: Card(
                                    child: Padding(
                                      padding: EdgeInsets.all(12),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          SizedBox(
                                            width: 18,
                                            height: 18,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                            ),
                                          ),
                                          SizedBox(width: 10),
                                          Text(context.l10n.restLoadingVideo),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                  ),
                if (error != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Text(error!),
                  ),
                if (!loading && error == null && controller != null) ...[
                  VideoProgressIndicator(controller!, allowScrubbing: true),
                  Wrap(
                    children: [
                      TextButton(
                        onPressed: () => controller!.play(),
                        child: Text(context.l10n.restPlay),
                      ),
                      TextButton(
                        onPressed: () => controller!.pause(),
                        child: Text(context.l10n.restStop),
                      ),
                      TextButton(
                        onPressed: () async {
                          await controller!.seekTo(Duration.zero);
                          await controller!.play();
                        },
                        child: Text(context.l10n.restReplay),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: index > 0 ? () => move(-1) : null,
              child: Text(context.l10n.learnPrevious),
            ),
            TextButton(
              onPressed: index < widget.items.length - 1 ? () => move(1) : null,
              child: Text(context.l10n.learnNextVariant2),
            ),
            if (error != null)
              TextButton(
                onPressed: () {
                  setState(() {
                    loading = true;
                    error = null;
                  });
                  open();
                },
                child: Text(context.l10n.retry),
              ),
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(context.l10n.learnClose),
            ),
          ],
        );
}

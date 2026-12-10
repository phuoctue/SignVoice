import '../../l10n/l10n.dart';
import 'learning_localizations.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/navigation.dart';
import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_copy.dart';
import 'offline_topic_screen.dart';
import '../../widgets/load_error_notice.dart';
import 'learning_card_sliver.dart';
import 'learning_page_controller.dart';
import 'learning_widgets.dart';
import 'topic_hierarchy.dart';
import 'topic_word_list_widgets.dart';

enum _LearningSubFilter { all, unseen, inProgress }

enum _ParentChildFilter { all, learning, unseen, completed }

class TopicWordListScreen extends StatefulWidget {
  const TopicWordListScreen({
    super.key,
    required this.topicId,
    this.initialStage = 'ALL',
  });

  final String topicId;
  final String initialStage;

  @override
  State<TopicWordListScreen> createState() => _TopicWordListScreenState();
}

class _TopicWordListScreenState extends State<TopicWordListScreen> {
  late final LearningPageController controller;
  late final LearningService service;
  late final String? accountId;
  final _scroll = ScrollController();
  final _searchController = TextEditingController();
  final _seen = <String>{};

  late String stage = topicStageOrder.contains(widget.initialStage)
      ? widget.initialStage
      : 'ALL';
  String _searchQuery = '';
  bool _legendExpanded = false;
  bool _busy = false;
  bool _resumeRecall = false;
  String? _quizError;
  _LearningSubFilter _learningSubFilter = _LearningSubFilter.all;
  _ParentChildFilter _parentFilter = _ParentChildFilter.all;

  List<CategoryTreeNode> _categoryNodes = const [];
  Map<String, TopicProgressEntry> _childProgress = const {};
  bool _loadingTree = true;

  String get _storageKey => 'signvoice.study.v1:$accountId:${widget.topicId}';
  int get _page => controller.page;
  bool _hasUnseenSummary = false;
  String get _requestStage =>
      stage == 'LEARNING' &&
          _learningSubFilter == _LearningSubFilter.unseen &&
          _hasUnseenSummary
      ? 'UNSEEN'
      : stage;

  CategoryTopicContext? get _categoryContext => resolveCategoryContext(
    widget.topicId,
    _categoryNodes,
    progress: _childProgress,
  );

  @override
  void initState() {
    super.initState();
    service = context.read<LearningService>();
    accountId = context.read<AuthProvider?>()?.user?.id;
    controller = LearningPageController(
      cachedPage: (page) =>
          service.cachedTopic(widget.topicId, page: page, stage: _requestStage),
      loadPage: (page) =>
          service.topic(widget.topicId, page: page, stage: _requestStage),
      errorMessage: 'Chưa tải được chủ đề. Hãy thử lại.',
    )..addListener(_onControllerChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(_initialize());
    });
  }

  @override
  void dispose() {
    controller.removeListener(_onControllerChanged);
    controller.dispose();
    _scroll.dispose();
    _searchController.dispose();
    super.dispose();
  }

  void _onControllerChanged() {
    if (mounted) {
      setState(() {
        if (controller.data != null) {
          _hasUnseenSummary = controller.data!.summary['unseen'] is num;
        }
      });
    }
  }

  Future<void> _initialize() async {
    await Future.wait([_loadSeenIds(), _loadCategoryTree(), controller.load()]);
  }

  Future<void> _loadSeenIds() async {
    if (accountId == null) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      final stored = prefs.getStringList('$_storageKey:seen') ?? const [];
      if (!mounted) return;
      setState(() {
        _seen
          ..clear()
          ..addAll(stored);
      });
    } catch (_) {
      // Local seen state is best-effort only.
    }
  }

  Future<void> _loadCategoryTree() async {
    final admin = context.read<AdminWorkspaceService?>();
    if (admin == null) {
      if (mounted) setState(() => _loadingTree = false);
      return;
    }
    try {
      final raw = await admin.activeCategories();
      if (!mounted) return;
      final nodes = decodeCategoryTreeNodes(raw);
      setState(() {
        _categoryNodes = nodes;
        _loadingTree = false;
      });
      final ctx = resolveCategoryContext(widget.topicId, nodes);
      if (ctx is ParentTopicContext) {
        unawaited(_loadChildProgress());
      }
    } catch (_) {
      if (mounted) setState(() => _loadingTree = false);
    }
  }

  Future<void> _loadChildProgress() async {
    try {
      final rows = await service.progressSummary(parentId: widget.topicId);
      final merged = decodeTopicProgressMap(rows);
      if (mounted) {
        setState(() => _childProgress = merged);
      }
    } catch (_) {
      // Progress enrichment is best-effort and must not block parent view.
    }
  }

  Future<void> _refresh() async {
    service.invalidatePages();
    await _initialize();
  }

  Future<void> _changePage(int next) async {
    setState(() {
      _quizError = null;
      _resumeRecall = false;
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
    await controller.load(page: next);
  }

  void _selectStage(String next) {
    if (_busy || next == stage) return;
    setState(() {
      stage = next;
      _quizError = null;
      _resumeRecall = false;
      _learningSubFilter = _LearningSubFilter.all;
    });
    unawaited(_changePage(1));
  }

  void _selectLearningSubFilter(_LearningSubFilter next) {
    if (next == _learningSubFilter) return;
    setState(() => _learningSubFilter = next);
    if (_hasUnseenSummary) unawaited(_changePage(1));
  }

  Future<void> _startOrContinue({
    String? targetTopicId,
    bool enrolled = true,
  }) async {
    if (_busy) return;
    final id = targetTopicId ?? widget.topicId;
    setState(() => _busy = true);
    try {
      if (!enrolled) {
        await service.start(id);
      }
      if (!mounted) return;
      await pushAppRoute(context, '/learn/topic/$id?study=1');
      if (mounted) {
        await _loadSeenIds();
        await controller.load(background: true);
        if (_categoryContext is ParentTopicContext) {
          unawaited(_loadChildProgress());
        }
      }
    } catch (e) {
      if (mounted) {
        toast(
          context,
          e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToStartTopicPleaseTryAgain,
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openQuiz({required bool choice}) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _quizError = null;
      _resumeRecall = false;
    });
    try {
      final quiz = await service.startQuiz(widget.topicId, choice: choice);
      if (!mounted) return;
      final format = quiz['kind'] == 'VIDEO_CHOICE' ? '?format=choice' : '';
      await pushAppRoute(context, '/learn/quiz/${quiz['_id']}$format');
      if (mounted) await controller.load();
    } catch (e) {
      if (mounted) {
        setState(() {
          _resumeRecall =
              choice && e is ApiException && e.code == 'QUIZ_UPDATED';
          _quizError = _resumeRecall
              ? context.l10n.learnThisTopicHasAnUnfinishedRecallReview
              : e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToOpenReviewPleaseTryAgain;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openSiblingTopic(String id) async {
    await replaceAppRoute(context, '/learn/topic/$id');
  }

  Future<void> _openChildTopic(String id) async {
    await pushAppRoute(context, '/learn/topic/$id');
    if (mounted) unawaited(_loadChildProgress());
  }

  int _stageCount(LearningPage data, String key) {
    final s = data.summary;
    return switch (key) {
      'ALL' => (s['total'] as num? ?? data.total).toInt(),
      'LEARNING' => (s['learning'] as num? ?? 0).toInt(),
      'REMEMBERED' => (s['remembered'] as num? ?? 0).toInt(),
      'REVIEW' => (s['review'] as num? ?? 0).toInt(),
      _ => 0,
    };
  }

  ({String id, int number, String word})? _nextLesson(LearningPage data) {
    if (data.items.isEmpty) return null;
    final offset = (_page - 1) * data.pageSize;
    for (var i = 0; i < data.items.length; i++) {
      final item = data.items[i];
      final ds = deriveWordDisplayStage(item, _seen);
      if (ds == WordDisplayStage.unseen || ds == WordDisplayStage.learning) {
        return (
          id: '${item['_id']}',
          number: offset + i + 1,
          word: '${item['word'] ?? ''}',
        );
      }
    }
    final first = data.items.first;
    return (
      id: '${first['_id']}',
      number: offset + 1,
      word: '${first['word'] ?? ''}',
    );
  }

  bool _isRowLocked(List<LearningRecord> words, int index, bool enrolled) {
    if (!enrolled) return false;
    final word = words[index];
    if (isWordSeenForList(word, _seen)) return false;
    if (stage == 'ALL') {
      return words.take(index).any((item) => !isWordSeenForList(item, _seen));
    }
    if (stage == 'LEARNING') {
      return _page > 1 ||
          words.take(index).any((item) => !isWordSeenForList(item, _seen));
    }
    return false;
  }

  Widget _buildSearchField({required String hint, required String label}) =>
      Semantics(
        textField: true,
        label: label,
        child: TextField(
          key: const ValueKey('topic-word-search'),
          controller: _searchController,
          onChanged: (value) => setState(() => _searchQuery = value),
          decoration: InputDecoration(
            hintText: hint,
            prefixIcon: const Icon(Icons.search),
            suffixIcon: _searchQuery.isEmpty
                ? null
                : IconButton(
                    tooltip: context.l10n.learnClearSearch,
                    constraints: const BoxConstraints(
                      minWidth: 48,
                      minHeight: 48,
                    ),
                    onPressed: () {
                      _searchController.clear();
                      setState(() => _searchQuery = '');
                    },
                    icon: const Icon(Icons.close),
                  ),
          ),
        ),
      );

  Widget _buildParentView(ParentTopicContext ctx) {
    final scheme = Theme.of(context).colorScheme;
    final children = ctx.children;
    final totalWords = children.fold<int>(
      0,
      (sum, item) => sum + item.effectiveTotal,
    );
    final rememberedWords = children.fold<int>(
      0,
      (sum, item) => sum + item.remembered,
    );
    final completedCount = children.where((c) => c.completed).length;
    final fraction = totalWords <= 0 ? 0.0 : rememberedWords / totalWords;
    final percent = (fraction * 100).round();

    final nextChild = children.cast<GroupedTopicItem?>().firstWhere(
      (c) => c != null && !c.completed,
      orElse: () => children.isNotEmpty ? children.first : null,
    );

    final filtered = children.where((child) {
      final matchesFilter = switch (_parentFilter) {
        _ParentChildFilter.all => true,
        _ParentChildFilter.learning => child.enrolled && !child.completed,
        _ParentChildFilter.unseen => !child.enrolled && !child.completed,
        _ParentChildFilter.completed => child.completed,
      };
      if (!matchesFilter) return false;
      final needle = normalizeViSearch(_searchQuery);
      if (needle.isEmpty) return true;
      return normalizeViSearch(child.name).contains(needle) ||
          normalizeViSearch(child.shortTitle).contains(needle) ||
          (child.description != null &&
              normalizeViSearch(child.description!).contains(needle));
    }).toList();

    return CustomScrollView(
      controller: _scroll,
      slivers: learningSlivers([
        AppCard(
          key: const ValueKey('parent-topic-header'),
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TopicBreadcrumbBar(
                onOpenDictionary: () => openRoot(context, '/learn?tab=0'),
              ),
              const SizedBox(height: 12),
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  TopicProgressRing(
                    fraction: fraction,
                    semanticsLabel: context.l10n
                        .learnTopicGroupProgressP0RememberedP1Of(
                          ctx.parent.name,
                          rememberedWords,
                          totalWords,
                          percent,
                        ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Semantics(
                          header: true,
                          child: Heading(ctx.parent.name, size: 20),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          context.l10n.learnP0P1RememberedP2(
                            rememberedWords,
                            totalWords,
                            percent,
                          ),
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 8),
                        TopicMultiProgressBar(
                          total: totalWords,
                          remembered: rememberedWords,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 12,
                runSpacing: 6,
                children: [
                  Text(
                    context.l10n.learnP0Subtopics(children.length),
                    style: TextStyle(
                      fontSize: 13,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  Text(
                    context.l10n.learnP0Signs(totalWords),
                    style: TextStyle(
                      fontSize: 13,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  Text(
                    context.l10n.learnP0P1Complete(
                      completedCount,
                      children.length,
                    ),
                    style: TextStyle(
                      fontSize: 13,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
              if (ctx.parent.description != null) ...[
                const SizedBox(height: 8),
                BodyText(ctx.parent.description!),
              ],
              if (nextChild != null) ...[
                const SizedBox(height: 14),
                Container(
                  key: const ValueKey('parent-continue-context'),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: scheme.surfaceContainerLow,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: scheme.outlineVariant),
                  ),
                  child: Row(
                    children: [
                      ExcludeSemantics(
                        child: Container(
                          width: 32,
                          height: 32,
                          decoration: BoxDecoration(
                            color: scheme.primaryContainer,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          alignment: Alignment.center,
                          child: Icon(
                            Icons.menu_book_outlined,
                            size: 18,
                            color: scheme.onPrimaryContainer,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              context.l10n.learnNextLesson,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: scheme.onSurfaceVariant,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              nextChild.shortTitle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: scheme.onSurface,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                AppButton(
                  context.l10n.learnContinueLearningVariant2,
                  key: const ValueKey('learn-start'),
                  icon: Icons.arrow_forward_rounded,
                  semanticLabel: context.l10n.learnContinueLearningP0(
                    nextChild.shortTitle,
                  ),
                  busy: _busy,
                  onPressed: _busy
                      ? null
                      : () => _startOrContinue(
                          targetTopicId: nextChild.id,
                          enrolled: nextChild.enrolled,
                        ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 14),
        _buildSearchField(
          hint: context.l10n.learnSearchP0Subtopics(children.length),
          label: context.l10n.learnSearchSubtopics,
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            ChoiceChip(
              materialTapTargetSize: MaterialTapTargetSize.padded,
              label: Text(context.l10n.learnAllP0(children.length)),
              selected: _parentFilter == _ParentChildFilter.all,
              onSelected: (_) =>
                  setState(() => _parentFilter = _ParentChildFilter.all),
            ),
            ChoiceChip(
              materialTapTargetSize: MaterialTapTargetSize.padded,
              label: Text(context.l10n.learnLearning),
              selected: _parentFilter == _ParentChildFilter.learning,
              onSelected: (_) =>
                  setState(() => _parentFilter = _ParentChildFilter.learning),
            ),
            ChoiceChip(
              materialTapTargetSize: MaterialTapTargetSize.padded,
              label: Text(context.l10n.learnNotStudied),
              selected: _parentFilter == _ParentChildFilter.unseen,
              onSelected: (_) =>
                  setState(() => _parentFilter = _ParentChildFilter.unseen),
            ),
            ChoiceChip(
              materialTapTargetSize: MaterialTapTargetSize.padded,
              label: Text(context.l10n.learnCompleteP0(completedCount)),
              selected: _parentFilter == _ParentChildFilter.completed,
              onSelected: (_) =>
                  setState(() => _parentFilter = _ParentChildFilter.completed),
            ),
          ],
        ),
        const SizedBox(height: 14),
        if (filtered.isEmpty)
          EmptyView(
            title: context.l10n.learnNoMatchingSubtopicsFound,
            description: context.l10n.learnClearTheSearchOrSelectAll,
            icon: Icons.search_off_outlined,
            action: OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () {
                _searchController.clear();
                setState(() {
                  _searchQuery = '';
                  _parentFilter = _ParentChildFilter.all;
                });
              },
              child: Text(context.l10n.learnViewAllSubtopics),
            ),
          )
        else
          LearningCardSliver(
            preferDesktop: true,
            itemCount: filtered.length,
            itemBuilder: (context, index) {
              final child = filtered[index];
              return _buildChildTopicCard(
                child,
                isNext: nextChild != null && child.id == nextChild.id,
              );
            },
          ),
      ], padding: pageInsets(context)),
    );
  }

  Widget _buildChildTopicCard(GroupedTopicItem child, {required bool isNext}) {
    final scheme = Theme.of(context).colorScheme;
    final total = child.effectiveTotal;
    final remembered = child.remembered;
    final percent = total <= 0 ? 0 : ((remembered / total) * 100).round();
    final statusStage = child.completed
        ? WordDisplayStage.remembered
        : child.enrolled
        ? WordDisplayStage.learning
        : WordDisplayStage.unseen;
    final statusLabel = child.completed
        ? context.l10n.learnComplete
        : child.enrolled
        ? context.l10n.learnLearning
        : context.l10n.learnNotStudied;

    return Semantics(
      button: true,
      label: context.l10n.learnTopicP0OfP1P2P3P4Variant2(
        child.orderIndex,
        child.groupSize,
        child.shortTitle,
        difficultyLabel(child.difficulty, context: context),
        total,
        statusLabel,
        remembered,
        total,
      ),
      child: AppCard(
        key: ValueKey('parent-child-${child.id}'),
        padding: const EdgeInsets.all(14),
        borderColor: isNext ? scheme.primary : null,
        onTap: () => _openChildTopic(child.id),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (child.imageUrl != null)
                  SignPhoto(
                    child.imageUrl,
                    word: child.shortTitle,
                    width: 60,
                    height: 72,
                    fit: BoxFit.cover,
                  )
                else
                  TopicChildOrderBadge(
                    orderIndex: child.orderIndex,
                    completed: child.completed,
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
                            context.l10n.learnTopicP0P1(
                              child.orderIndex,
                              child.groupSize,
                            ),
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                          TopicDifficultyBadge(child.difficulty),
                          if (isNext)
                            SignVoiceBadge(
                              context.l10n.learnNext,
                              color: scheme.primary,
                            ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        child.shortTitle,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            context.l10n.learnP0Words(total),
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: scheme.primary,
                            ),
                          ),
                          TopicStatusChip(
                            statusStage,
                            labelOverride: statusLabel,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TopicMultiProgressBar(
              total: total,
              remembered: remembered,
              review: child.progress?.review ?? 0,
              inProgress: child.enrolled && !child.completed ? 1 : 0,
              height: 6,
            ),
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Flexible(
                  child: Text(
                    context.l10n.learnRememberedP0P1Words(remembered, total),
                    style: TextStyle(
                      fontSize: 12,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ),
                Text(
                  '$percent%',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: scheme.onSurface,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildWordCard(
    LearningRecord word, {
    required int number,
    required bool enrolled,
    required bool isNext,
    required bool locked,
  }) {
    final scheme = Theme.of(context).colorScheme;
    final id = '${word['_id']}';
    final name = '${word['word'] ?? ''}';
    final displayStage = deriveWordDisplayStage(word, _seen);
    final numberText = number.toString().padLeft(2, '0');
    final hasDef = hasLearningDefinition(word['definition'] as String?);
    final stageDesc = enrolled
        ? ', ${displayStageLabels(context)[displayStage]}'
        : '';
    final lockDesc = locked
        ? context.l10n.learnUnlocksAfterThePreviousLessonTapTo
        : '';

    return Semantics(
      button: true,
      label: context.l10n.learnLessonP0P1P2P3TapFor(
        number,
        name,
        stageDesc,
        lockDesc,
      ),
      child: AppCard(
        key: ValueKey('learning-word-$id'),
        padding: const EdgeInsets.all(12),
        borderColor: isNext ? scheme.primary : null,
        onTap: () => showLearningWord(context, word),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 72),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ExcludeSemantics(
                child: SignPhoto(
                  word['thumbnailUrl'] as String?,
                  word: name,
                  width: 82,
                  height: 64,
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
                          numberText,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                        Text(
                          name,
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        if (isNext)
                          SignVoiceBadge(
                            context.l10n.learnNext,
                            color: scheme.primary,
                          ),
                      ],
                    ),
                    if (hasDef) ...[
                      const SizedBox(height: 4),
                      Text(
                        '${word['definition']}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 13,
                          height: 1.4,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                      AiDraftBadge(word['contentSource'] as String?),
                    ],
                    if (enrolled) ...[
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          TopicStatusChip(displayStage),
                          if (locked)
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.lock_outline,
                                  size: 14,
                                  color: scheme.onSurfaceVariant,
                                ),
                                const SizedBox(width: 4),
                                Flexible(
                                  child: Text(
                                    context
                                        .l10n
                                        .learnUnlocksAfterThePreviousLessonPreview,
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: scheme.onSurfaceVariant,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
              const ExcludeSemantics(child: Icon(Icons.chevron_right)),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _buildTopicBody(LearningPage data) {
    final scheme = Theme.of(context).colorScheme;
    final topicName = context.l10n.learnP0(
      data.topic['name'] ?? context.l10n.learnSignTopic,
    );
    final total = (data.summary['total'] as num? ?? data.total).toInt();
    final remembered = (data.summary['remembered'] as num? ?? 0).toInt();
    final learners = (data.topic['learnerCount'] as num? ?? 0).toInt();
    final fraction = total <= 0 ? 0.0 : remembered / total;
    final percent = (fraction * 100).round();

    final parsedHierarchy = parseTopicHierarchy(topicName);
    final ctx = _categoryContext;
    final childCtx = ctx is ChildTopicContext ? ctx : null;

    final serverUnseen = (data.summary['unseen'] as num?)?.toInt();
    final serverLearning = (data.summary['learning'] as num?)?.toInt();
    final inProgressOnPage = data.items
        .where(
          (w) => deriveWordDisplayStage(w, _seen) == WordDisplayStage.learning,
        )
        .length;
    final unseenOnPage = data.items
        .where(
          (w) => deriveWordDisplayStage(w, _seen) == WordDisplayStage.unseen,
        )
        .length;
    final learningAllCount = serverUnseen != null && serverLearning != null
        ? serverLearning
        : data.items.length;
    final learningUnseenCount = serverUnseen ?? unseenOnPage;
    final learningInProgressCount =
        serverUnseen != null && serverLearning != null
        ? (serverLearning - serverUnseen).clamp(0, serverLearning)
        : inProgressOnPage;
    final displayHeading =
        childCtx?.shortTitle ??
        (parsedHierarchy.group != null
            ? parsedHierarchy.shortTitle
            : topicName);

    final nextLesson = data.enrolled ? _nextLesson(data) : null;
    final ctaLabel = !data.enrolled
        ? context.l10n.learnStartLearning
        : context.l10n.learnContinueLearningVariant2;

    final offset = (_page - 1) * data.pageSize;
    final indexedWords = <(int, LearningRecord)>[];
    for (var i = 0; i < data.items.length; i++) {
      final word = data.items[i];
      if (!matchesTopicWord(word, _searchQuery)) continue;
      if (stage == 'LEARNING') {
        final ds = deriveWordDisplayStage(word, _seen);
        if (_learningSubFilter == _LearningSubFilter.unseen &&
            ds != WordDisplayStage.unseen) {
          continue;
        }
        if (_learningSubFilter == _LearningSubFilter.inProgress &&
            ds != WordDisplayStage.learning) {
          continue;
        }
      }
      indexedWords.add((i, word));
    }

    return [
      AppCard(
        key: const ValueKey('topic-header-card'),
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TopicBreadcrumbBar(
              onOpenDictionary: () => openRoot(context, '/learn?tab=0'),
              parentName: childCtx?.parent.name ?? parsedHierarchy.group,
              onOpenParent: childCtx != null
                  ? () => _openSiblingTopic(childCtx.parent.id)
                  : null,
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                TopicProgressRing(
                  fraction: data.enrolled ? fraction : 0,
                  semanticsLabel: data.enrolled
                      ? context.l10n.learnTopicProgressRememberedP0OfP1Words(
                          remembered,
                          total,
                          percent,
                        )
                      : context.l10n.learnTopicNotStartedP0Signs(total),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          displayHeading,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        data.enrolled
                            ? context.l10n.learnP0P1RememberedP2(
                                remembered,
                                total,
                                percent,
                              )
                            : context.l10n.learnP0WordsP1LearnersEnrolled(
                                total,
                                learners,
                              ),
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
            const SizedBox(height: 12),
            LinearProgressIndicator(
              key: const ValueKey('topic-summary-progress'),
              value: data.enrolled ? fraction.clamp(0.0, 1.0) : 0,
              minHeight: 6,
              borderRadius: BorderRadius.circular(6),
              color: fraction >= 1
                  ? stageToneColor(context, WordDisplayStage.remembered)
                  : scheme.primary,
              backgroundColor: scheme.outlineVariant.withValues(alpha: .45),
              semanticsLabel: context.l10n.learnRecallProgress,
              semanticsValue: '$percent%',
            ),
            const SizedBox(height: 12),
            Tooltip(
              message: nextLesson == null
                  ? ctaLabel
                  : context.l10n.learnLessonsP0P1(
                      nextLesson.number,
                      nextLesson.word,
                    ),
              child: AppButton(
                ctaLabel,
                key: const ValueKey('learn-start'),
                icon: Icons.play_arrow_rounded,
                compact: true,
                busy: _busy,
                onPressed: _busy || total == 0
                    ? null
                    : () => _startOrContinue(enrolled: data.enrolled),
              ),
            ),
            if (accountId != null && total > 0)
              TopicOfflineChip(topicId: widget.topicId, wordCount: total),
            if (childCtx != null || parsedHierarchy.explicitIndex != null) ...[
              const SizedBox(height: 4),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      childCtx != null
                          ? context.l10n.learnTopicP0P1(
                              childCtx.index,
                              childCtx.total,
                            )
                          : context.l10n.learnTopicP0P1(
                              parsedHierarchy.explicitIndex.toString(),
                              parsedHierarchy.explicitTotal.toString(),
                            ),
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                    ),
                    onPressed: childCtx?.prev == null
                        ? null
                        : () => _openSiblingTopic(childCtx!.prev!.id),
                    child: Semantics(
                      label: childCtx?.prev == null
                          ? context.l10n.learnPreviousTopic
                          : context.l10n.learnPreviousTopicP0(
                              childCtx!.prev!.name,
                            ),
                      child: Text(context.l10n.learnPrevious),
                    ),
                  ),
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                    ),
                    onPressed: childCtx?.next == null
                        ? null
                        : () => _openSiblingTopic(childCtx!.next!.id),
                    child: Semantics(
                      label: childCtx?.next == null
                          ? context.l10n.learnNextTopic
                          : context.l10n.learnNextTopicP0(childCtx!.next!.name),
                      child: Text(context.l10n.learnNextVariant2),
                    ),
                  ),
                ],
              ),
            ],
            if (data.enrolled) ...[
              const SizedBox(height: 8),
              DecoratedBox(
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: scheme.outlineVariant),
                ),
                child: IntrinsicHeight(
                  child: Row(
                    key: const ValueKey('topic-stage-segments'),
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final key in topicStageOrder) ...[
                        if (key != topicStageOrder.first)
                          VerticalDivider(
                            width: 1,
                            thickness: 1,
                            color: scheme.outlineVariant,
                          ),
                        Expanded(
                          child: TextButton(
                            key: ValueKey('topic-stage-$key'),
                            style: TextButton.styleFrom(
                              minimumSize: const Size(48, 56),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 2,
                                vertical: 8,
                              ),
                              foregroundColor: stage == key
                                  ? scheme.onPrimaryContainer
                                  : scheme.onSurfaceVariant,
                              backgroundColor: stage == key
                                  ? scheme.primaryContainer
                                  : null,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10),
                              ),
                            ),
                            onPressed: _busy ? null : () => _selectStage(key),
                            child: Semantics(
                              selected: stage == key,
                              label: context.l10n.learnP0P1WordsVariant2(
                                topicStageLabels(context)[key]!,
                                _stageCount(data, key),
                              ),
                              child: ExcludeSemantics(
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(
                                      topicStageLabels(context)[key]!,
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                    Text(
                                      '${_stageCount(data, key)}',
                                      style: const TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
            const SizedBox(height: 4),
            TopicStageLegendPanel(
              expanded: _legendExpanded,
              onToggle: () =>
                  setState(() => _legendExpanded = !_legendExpanded),
              explanation: Text(
                data.enrolled
                    ? stageExplanations(context)[stage] ??
                          stageExplanations(context)['ALL']!
                    : context.l10n.learnViewEachLessonThenPractiseWithVideos,
                key: ValueKey('stage-explanation-$stage'),
                style: TextStyle(
                  fontSize: 13,
                  height: 1.45,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ),
          ],
        ),
      ),
      if (data.enrolled && stage == 'REVIEW' && data.items.isNotEmpty) ...[
        const SizedBox(height: 12),
        AppButton(
          context.l10n.learnRecallMeaning,
          onPressed: _busy ? null : () => _openQuiz(choice: false),
        ),
        const SizedBox(height: 8),
        AppButton(
          context.l10n.learnWatchVideoAndChooseAnAnswer,
          secondary: true,
          onPressed: _busy ? null : () => _openQuiz(choice: true),
        ),
        if (_quizError case final message?) ...[
          const SizedBox(height: 8),
          Semantics(liveRegion: true, child: Notice(message)),
          if (_resumeRecall)
            TextButton(
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: _busy ? null : () => _openQuiz(choice: false),
              child: Text(context.l10n.learnContinueRecallReview),
            ),
        ],
      ],
      if (data.items.isNotEmpty) ...[
        const SizedBox(height: 14),
        _buildSearchField(
          hint: data.pages > 1
              ? context.l10n.learnFilterPageP0P1(_page, data.pages)
              : context.l10n.learnSearchSignsInTopic,
          label: context.l10n.learnSearchWordsInTopic,
        ),
        if (_searchQuery.trim().isNotEmpty && data.pages > 1)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              context.l10n.learnFilteringPageP0P1ChangePageTo(
                _page,
                data.pages,
              ),
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ),
        if (data.enrolled && stage == 'LEARNING') ...[
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              ChoiceChip(
                materialTapTargetSize: MaterialTapTargetSize.padded,
                label: Text(context.l10n.learnAllP0(learningAllCount)),
                selected: _learningSubFilter == _LearningSubFilter.all,
                onSelected: (_) =>
                    _selectLearningSubFilter(_LearningSubFilter.all),
              ),
              ChoiceChip(
                materialTapTargetSize: MaterialTapTargetSize.padded,
                label: Text(
                  context.l10n.learnNotStudiedP0(learningUnseenCount),
                ),
                selected: _learningSubFilter == _LearningSubFilter.unseen,
                onSelected: (_) =>
                    _selectLearningSubFilter(_LearningSubFilter.unseen),
              ),
              ChoiceChip(
                materialTapTargetSize: MaterialTapTargetSize.padded,
                label: Text(
                  context.l10n.learnOpenedP0(learningInProgressCount),
                ),
                selected: _learningSubFilter == _LearningSubFilter.inProgress,
                onSelected: (_) =>
                    _selectLearningSubFilter(_LearningSubFilter.inProgress),
              ),
            ],
          ),
        ],
      ],
      const SizedBox(height: 14),
      if (data.items.isEmpty)
        stage == 'REVIEW'
            ? TopicReviewEmptyState(
                rememberedCount: remembered,
                onContinueLearning: () =>
                    _startOrContinue(enrolled: data.enrolled),
                onViewAllWords: () => _selectStage('ALL'),
              )
            : EmptyView(
                title: context.l10n.learnNoWordsLeftInThisSection,
                description:
                    context.l10n.learnChooseAnotherFilterToKeepLearningOr,
              )
      else if (indexedWords.isEmpty)
        EmptyView(
          title: context.l10n.learnNoMatchingSignsFound,
          description: context.l10n.learnTryAnotherKeywordOrClearTheSelected,
          icon: Icons.search_off_outlined,
          action: OutlinedButton(
            style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () {
              _searchController.clear();
              setState(() {
                _searchQuery = '';
                _learningSubFilter = _LearningSubFilter.all;
              });
            },
            child: Text(context.l10n.learnClearFilters),
          ),
        )
      else
        LearningCardSliver(
          preferDesktop: true,
          itemCount: indexedWords.length,
          itemBuilder: (context, index) {
            final (i, word) = indexedWords[index];
            return _buildWordCard(
              word,
              number: offset + i + 1,
              enrolled: data.enrolled,
              isNext: nextLesson != null && nextLesson.id == '${word['_id']}',
              locked: _isRowLocked(data.items, i, data.enrolled),
            );
          },
        ),
      if (data.pages > 1)
        LearningPager(
          page: _page,
          pages: data.pages,
          busy: _busy,
          onPage: _changePage,
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final ctx = _categoryContext;
    final data = controller.data;
    final title = switch (ctx) {
      ParentTopicContext(:final parent) => parent.name,
      ChildTopicContext(:final current) =>
        '${data?.topic['name'] ?? current.name}',
      null => context.l10n.learnP0(
        data?.topic['name'] ?? context.l10n.learnSignTopic,
      ),
    };

    Widget body;
    if (ctx is ParentTopicContext) {
      body = _buildParentView(ctx);
    } else if (controller.loading && data == null) {
      body = ListView(
        padding: pageInsets(context),
        children: const [LearningLoadingSkeleton(rows: 4)],
      );
    } else if (controller.error != null && data == null) {
      body = ListView(
        padding: pageInsets(context),
        children: [
          AppCard(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Semantics(
                  liveRegion: true,
                  child: Notice(learningMessage(context, controller.error!)),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: _initialize,
                      icon: const Icon(Icons.refresh, size: 18),
                      label: Text(context.l10n.retry),
                    ),
                    if (accountId != null)
                      OutlinedButton.icon(
                        key: const ValueKey('topic-error-open-offline'),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () => openOfflineLibrary(
                          context,
                          topicId: widget.topicId,
                        ),
                        icon: const Icon(
                          Icons.download_for_offline_outlined,
                          size: 18,
                        ),
                        label: Text(context.l10n.learnOpenOfflineLearning),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      );
    } else if (data != null &&
        data.items.isEmpty &&
        (data.summary['total'] as num? ?? data.total) == 0 &&
        _loadingTree) {
      body = ListView(
        padding: pageInsets(context),
        children: const [LearningLoadingSkeleton(rows: 3)],
      );
    } else if (data != null) {
      body = CustomScrollView(
        controller: _scroll,
        slivers: learningSlivers([
          if (controller.error != null)
            LoadErrorNotice(
              error: learningMessage(context, controller.error!),
              cached: true,
              onRetry: _refresh,
            ),
          if (controller.loading)
            const Padding(
              padding: EdgeInsets.only(bottom: 12),
              child: LinearProgressIndicator(),
            ),
          ..._buildTopicBody(data),
        ], padding: pageInsets(context)),
      );
    } else {
      body = ListView(
        padding: pageInsets(context),
        children: [
          EmptyView(
            title: context.l10n.learnNoTopicDataYet,
            description: context.l10n.learnTryReloadingInAFewMinutes,
          ),
        ],
      );
    }

    return AppPage(
      title: title,
      contentMaxWidth: 960,
      actions: [
        TopicOfflineButton(
          topicId: widget.topicId,
          wordCount: controller.data?.total ?? 0,
        ),
        IconButton(
          tooltip: context.l10n.refresh,
          onPressed: controller.loading || _busy ? null : _refresh,
          icon: const Icon(Icons.refresh),
        ),
      ],
      scroll: false,
      padding: EdgeInsets.zero,
      child: body,
    );
  }
}

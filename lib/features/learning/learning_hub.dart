import '../../l10n/l10n.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/learning/first_run_store.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import 'learning_page_controller.dart';
import 'learning_card_sliver.dart';
import 'learning_widgets.dart';
import 'offline_topic_screen.dart';
import 'topic_lesson_widgets.dart';
import 'personal_word_form.dart';
import 'learning_assistant_card.dart';
import 'collection_widgets.dart';
import 'topic_hierarchy.dart';
import 'topic_word_list_widgets.dart';
import 'mistakes_screen.dart';

enum _HubProgressFilter { all, learning, notStarted }

class LearningHub extends StatefulWidget {
  const LearningHub({
    super.key,
    this.initialTab = 0,
    this.personalOnly = false,
  });
  final bool personalOnly;
  final int initialTab;
  @override
  State<LearningHub> createState() => _LearningHubState();
}

class _LearningHubState extends State<LearningHub> {
  late int tab = widget.initialTab;
  late int _loadedTab = widget.initialTab;
  String query = '';
  int assistantRevision = 0;
  late final LearningPageController controller;
  int get page => controller.page;
  String? get error => controller.error;
  bool get loading => controller.loading;
  LearningPage? get data => _loadedTab == tab ? controller.data : null;
  final search = TextEditingController();
  Timer? _warmup;
  Timer? _searchDebounce;
  List<CategoryTreeNode> _categoryNodes = const [];
  Map<String, TopicProgressEntry> _progressByTopicId = const {};
  final Set<String> _expandedGroups = {};
  final Set<String> _expandedGroupPreviews = {};
  bool _initializedExpanded = false;
  String? _selectedGroupKey;
  _HubProgressFilter _hubFilter = _HubProgressFilter.all;
  String _treeSearch = '';
  LearningPage? _learnerProgress;
  bool _learnerProgressFailed = false;
  int _progressRequest = 0;

  bool get _useCategoryTree => tab == 0 && hasCategoryHierarchy(_categoryNodes);

  @override
  void didUpdateWidget(LearningHub oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialTab != widget.initialTab ||
        oldWidget.personalOnly != widget.personalOnly) {
      _warmup?.cancel();
      _searchDebounce?.cancel();
      tab = widget.initialTab;
      query = '';
      _treeSearch = '';
      _selectedGroupKey = null;
      _hubFilter = _HubProgressFilter.all;
      search.clear();
      load(page: 1);
    }
  }

  LearningService get service => context.read<LearningService>();
  @override
  void initState() {
    super.initState();
    final source = service;
    controller = LearningPageController(
      cachedPage: (page) => source.cachedPage(
        ['topics', 'progress', 'my-words'][tab],
        {'page': '$page', if (tab == 1) 'stage': 'ALL' else 'search': query},
      ),
      loadPage: (page) => switch (tab) {
        0 => source.topics(page: page, search: query),
        1 => source.progress(page: page),
        _ => source.myWords(page: page, search: query),
      },
      errorMessage: 'Chưa tải được nội dung. Hãy thử lại.',
    )..addListener(_onPageChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        load();
        unawaited(_loadLearnerProgress());
        unawaited(_loadCategoryTree());
      }
    });
  }

  Future<void> _loadLearnerProgress() async {
    final request = ++_progressRequest;
    try {
      // Use the account-wide summary, never a catalog page or warmup cache.
      final progress = await service.progress();
      if (mounted && request == _progressRequest) {
        setState(() {
          _learnerProgress = progress;
          _learnerProgressFailed = false;
        });
      }
    } catch (_) {
      if (mounted && request == _progressRequest) {
        setState(() => _learnerProgressFailed = true);
      }
    }
  }

  Future<void> _loadCategoryTree() async {
    final admin = context.read<AdminWorkspaceService?>();
    if (admin == null) return;
    try {
      final raw = await admin.activeCategories();
      if (!mounted) return;
      final nodes = decodeCategoryTreeNodes(raw);
      if (!hasCategoryHierarchy(nodes)) return;
      setState(() => _categoryNodes = nodes);
      unawaited(_loadAllProgress());
    } catch (_) {
      // Fall back silently to paginated topics when categories tree is unavailable.
    }
  }

  Future<void> _loadAllProgress() async {
    try {
      final rows = await service.progressSummary();
      final merged = decodeTopicProgressMap(rows);
      if (mounted) {
        setState(() => _progressByTopicId = merged);
      }
    } catch (_) {
      // Progress enrichment is best-effort only.
    }
  }

  @override
  void dispose() {
    _warmup?.cancel();
    _searchDebounce?.cancel();
    controller.dispose();
    search.dispose();
    super.dispose();
  }

  void _onPageChanged() {
    if (!controller.loading && controller.error == null) _loadedTab = tab;
    setState(() {});
    if (controller.loading || controller.error != null) return;
    _warmup?.cancel();
    if (tab != 1) return;
    final source = service;
    _warmup = Timer(const Duration(milliseconds: 800), () async {
      try {
        await source.topics();
      } catch (_) {
        /* Prefetch must never block navigation or show errors. */
      }
    });
  }

  Future<void> load({int? page, bool force = false, bool background = false}) {
    if (force) {
      service.invalidatePages();
      unawaited(_loadCategoryTree());
    }
    if (force || background) {
      setState(() => assistantRevision++);
      unawaited(_loadLearnerProgress());
    }
    return controller.load(page: page, background: background);
  }

  Future<void> openTopic(String id, {bool study = false}) async {
    await pushAppRoute(context, '/learn/topic/$id${study ? '?study=1' : ''}');
    if (mounted) {
      load(background: true);
      if (_useCategoryTree) unawaited(_loadAllProgress());
    }
  }

  Future<void> assistantAction(LearningRecord action) async {
    final topicId = action['topicId'];
    final kind = action['kind'];
    final route = switch (kind) {
      'review' => '/learn/topic/$topicId?stage=REVIEW',
      'practice' || 'lesson' =>
        '/learn/topic/$topicId?study=1&page=${action['page']}&word=${action['entryId']}${kind == 'practice' ? '&step=camera' : ''}',
      'explore' => '/learn',
      _ => '/learn/insights',
    };
    await pushAppRoute(context, route);
    if (mounted) load(background: true);
  }

  Future<void> edit([LearningRecord? word]) async {
    if (await editPersonalWord(context, service, word: word) && mounted) {
      load(page: 1);
    }
  }

  Future<void> remove(LearningRecord word) async {
    if (!await confirm(
      context,
      title: context.l10n.learnDeleteP0(word['word']),
      destructive: true,
      message: context.l10n.learnThisWordWillBeRemovedFromYour,
    )) {
      return;
    }
    try {
      await service.deleteWord('${word['_id']}');
      if (mounted) load();
    } catch (_) {
      if (mounted) {
        toast(context, context.l10n.learnUnableToDeleteTheWordPleaseTry);
      }
    }
  }

  Map? topicProgress(LearningRecord topic) {
    final cached = service.cachedPage('progress', {
      'page': '1',
      'stage': 'ALL',
    });
    for (final row in cached?.items ?? <LearningRecord>[]) {
      if ((row['topic'] as Map?)?['_id'] == topic['_id']) {
        return row['summary'] as Map?;
      }
    }
    return null;
  }

  Widget _topicCardVisual({
    required String? imageUrl,
    required String title,
    required int orderIndex,
    required double width,
    required double height,
    bool completed = false,
    bool avatar = false,
  }) {
    final trimmed = imageUrl?.trim() ?? '';
    if (trimmed.isNotEmpty) {
      return SignPhoto(
        trimmed,
        word: title,
        width: width,
        height: height,
        fit: BoxFit.cover,
      );
    }
    final isDark = Theme.of(context).brightness == Brightness.dark;
    const lightPalettes = [
      (Color(0xFFE3EDFF), Color(0xFFD3E6FF), Color(0xFF1D4ED8)),
      (Color(0xFFE2F5F0), Color(0xFFCDF0E6), Color(0xFF0F766E)),
      (Color(0xFFEFE8FF), Color(0xFFE2D7FF), Color(0xFF6D28D9)),
      (Color(0xFFFEF2E0), Color(0xFFFCE5C5), Color(0xFFB45309)),
      (Color(0xFFE4F3FC), Color(0xFFCFE9FA), Color(0xFF0369A1)),
      (Color(0xFFFDEBF1), Color(0xFFF9D9E5), Color(0xFFBE185D)),
    ];
    const darkPalettes = [
      (Color(0xFF1D2B4A), Color(0xFF15213A), Color(0xFF93C5FD)),
      (Color(0xFF12312E), Color(0xFF0D2522), Color(0xFF7DE2D1)),
      (Color(0xFF2A1F45), Color(0xFF201736), Color(0xFFC4B5FD)),
      (Color(0xFF382814), Color(0xFF2B1E0E), Color(0xFFFCD34D)),
      (Color(0xFF142C3D), Color(0xFF0E202E), Color(0xFF7DD3FC)),
      (Color(0xFF3A1D2A), Color(0xFF2D1520), Color(0xFFF9A8D4)),
    ];
    final palette = completed
        ? (isDark
              ? (
                  const Color(0xFF10322B),
                  const Color(0xFF0B2620),
                  const Color(0xFF6EE7B7),
                )
              : (
                  const Color(0xFFDCF5EC),
                  const Color(0xFFC6EEDF),
                  const Color(0xFF047857),
                ))
        : (isDark
              ? darkPalettes
              : lightPalettes)[(orderIndex - 1).clamp(0, 999999) % 6];
    final step = orderIndex.toString().padLeft(2, '0');
    final initials = topicInitials(title);

    return ExcludeSemantics(
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [palette.$1, palette.$2],
          ),
          border: Border.all(
            color: Theme.of(context).colorScheme.outlineVariant
                .withValues(alpha: 0.7),
          ),
        ),
        child: avatar
            ? Icon(
                [
                  Icons.chat_bubble_outline,
                  Icons.people_outline,
                  Icons.favorite_outline,
                  Icons.home_outlined,
                  Icons.school_outlined,
                  Icons.public,
                ][(orderIndex - 1) % 6],
                color: palette.$3,
              )
            : FittedBox(
                fit: BoxFit.scaleDown,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (completed)
                      Icon(
                        Icons.check_circle_outline,
                        size: 15,
                        color: palette.$3,
                      )
                    else
                      Text(
                        step,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: palette.$3.withValues(alpha: 0.8),
                        ),
                      ),
                    const SizedBox(height: 2),
                    Text(
                      initials,
                      style: TextStyle(
                        fontSize: width < 72 ? 16 : 20,
                        fontWeight: FontWeight.w800,
                        color: palette.$3,
                      ),
                    ),
                  ],
                ),
              ),
      ),
    );
  }

  Widget topicCard(LearningRecord topic) => Padding(
    padding: const EdgeInsets.only(bottom: 2),
    child: AppCard(
      padding: const EdgeInsets.all(16),
      onTap: () => openTopic('${topic['_id']}'),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minHeight: isDesktopLayout(context) ? 150 : 112,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _topicCardVisual(
              imageUrl: topic['imageUrl'] as String?,
              title: '${topic['name'] ?? ''}',
              orderIndex: ((topic['sortOrder'] as num?)?.toInt() ?? 1).clamp(
                1,
                999,
              ),
              width: 92,
              height: 112,
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${topic['name']}',
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    context.l10n.learnP0Words(topic['wordCount']),
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.primary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 5),
                  if ((topic['learnerCount'] as num? ?? 0) > 0)
                    Row(
                      children: [
                        const Icon(Icons.people_outline, size: 16),
                        const SizedBox(width: 5),
                        Expanded(
                          child: Text(
                            context.l10n.learnP0LearnersEnrolled(
                              topic['learnerCount'] ?? 0,
                            ),
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                      ],
                    ),
                  const SizedBox(height: 8),
                  if (topic['enrolled'] == true)
                    SignVoiceBadge(context.l10n.learnLearning),
                  if (topicProgress(topic) case final counts?) ...[
                    const SizedBox(height: 8),
                    ThemeGradientProgressBar(
                      value: (counts['total'] as num? ?? 0) == 0
                          ? 0
                          : ((counts['remembered'] as num? ?? 0) /
                                    (counts['total'] as num))
                                .clamp(0, 1)
                                .toDouble(),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      context.l10n.learnRememberedP0P1Words(
                        counts['remembered'] ?? 0,
                        counts['total'],
                      ),
                      style: const TextStyle(fontSize: 13),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
  Widget progressCard(LearningRecord item) {
    final topic = LearningRecord.from(item['topic'] as Map);
    final counts = LearningRecord.from(item['summary'] as Map);
    final total = (counts['total'] as num? ?? 0).toInt();
    final remembered = (counts['remembered'] as num? ?? 0).toInt();
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: AppCard(
        onTap: () => openTopic('${topic['_id']}', study: true),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(Icons.auto_stories_outlined),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    '${topic['name']}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 17,
                    ),
                  ),
                ),
                const Icon(Icons.chevron_right),
              ],
            ),
            const SizedBox(height: 16),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: ThemeGradientProgressBar(
                value: total == 0 ? 0 : remembered / total,
                minHeight: 8,
                borderRadius: BorderRadius.circular(8),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              context.l10n.learnRememberedP0P1WordsVariant2(remembered, total),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                SignVoiceBadge(
                  context.l10n.learnP0Learning(counts['learning'] ?? 0),
                  color: lessonToneColor(context, 'info'),
                ),
                SignVoiceBadge(
                  context.l10n.learnP0ToReview(counts['review'] ?? 0),
                  color: lessonToneColor(context, 'review'),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextButton.icon(
              onPressed: () => openTopic('${topic['_id']}', study: true),
              icon: const Icon(Icons.play_arrow_rounded),
              label: Text(context.l10n.learnContinueLearning),
            ),
          ],
        ),
      ),
    );
  }

  Widget personalCard(LearningRecord word) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: AppCard(
      padding: const EdgeInsets.all(12),
      onTap: () => showLearningWord(context, word),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SignPhoto(
            word['imageUrl'] as String?,
            word: '${word['word']}',
            width: 76,
            height: 90,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${word['word']}',
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  '${word['definition']}',
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                ),
                AiDraftBadge(word['contentSource'] as String?),
              ],
            ),
          ),
          PopupMenuButton<String>(
            tooltip: context.l10n.learnOptionsForWordP0(word['word']),
            onSelected: (v) => v == 'edit' ? edit(word) : remove(word),
            itemBuilder: (_) => [
              PopupMenuItem(value: 'edit', child: Text(context.l10n.learnEdit)),
              PopupMenuItem(
                value: 'delete',
                child: Text(context.l10n.learnDeleteWord),
              ),
            ],
          ),
        ],
      ),
    ),
  );

  Widget _treeChildCard(GroupedTopicItem item) {
    final scheme = Theme.of(context).colorScheme;
    final total = item.effectiveTotal;
    final remembered = item.remembered;
    final percent = total <= 0 ? 0 : ((remembered / total) * 100).round();
    final showProgress = item.enrolled || remembered > 0;
    final statusStage = item.completed
        ? WordDisplayStage.remembered
        : WordDisplayStage.learning;
    final statusLabel = item.completed
        ? context.l10n.learnComplete
        : context.l10n.learnLearning;

    return Semantics(
      button: true,
      label: context.l10n.learnTopicP0OfP1P2P3P4(
        item.orderIndex,
        item.groupSize,
        item.shortTitle,
        difficultyLabel(item.difficulty, context: context),
        total,
        showProgress
            ? context.l10n.learnP0RememberedP1OfP2Words(
                statusLabel,
                remembered,
                total,
              )
            : '',
      ),
      child: AppCard(
        key: ValueKey('hub-tree-child-${item.id}'),
        padding: const EdgeInsets.all(14),
        onTap: () => openTopic(item.id),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _topicCardVisual(
                  imageUrl: item.imageUrl,
                  title: item.shortTitle,
                  orderIndex: item.orderIndex,
                  width: 60,
                  height: 72,
                  completed: item.completed,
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
                              item.orderIndex,
                              item.groupSize,
                            ),
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                          TopicDifficultyBadge(item.difficulty),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        item.shortTitle,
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
                          if (showProgress)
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
            if (showProgress) ...[
              const SizedBox(height: 10),
              TopicMultiProgressBar(
                total: total,
                remembered: remembered,
                review: item.progress?.review ?? 0,
                inProgress: item.enrolled && !item.completed ? 1 : 0,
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
          ],
        ),
      ),
    );
  }

  List<Widget> _buildCategoryTreeSection() {
    final metaById = <String, LearningRecord>{
      for (final row in data?.items ?? const <LearningRecord>[])
        if (row['_id'] is String) normalizeTopicId('${row['_id']}'): row,
    };
    final allGroups = buildCategoryTree(
      _categoryNodes,
      progress: _progressByTopicId,
      metaById: metaById,
    );
    if (!_initializedExpanded && allGroups.isNotEmpty) {
      _initializedExpanded = true;
      _expandedGroups.add(allGroups.first.key);
    }

    final totalSubTopics = allGroups.fold<int>(
      0,
      (sum, group) => sum + group.items.length,
    );
    final needle = normalizeViSearch(_treeSearch);
    final filteredGroups = <TopicGroup>[];
    for (final group in allGroups) {
      if (_selectedGroupKey != null && group.key != _selectedGroupKey) continue;
      final groupMatchesName =
          needle.isNotEmpty && normalizeViSearch(group.label).contains(needle);
      final items = group.items.where((item) {
        final matchesStatus = switch (_hubFilter) {
          _HubProgressFilter.all => true,
          _HubProgressFilter.learning => item.enrolled || item.remembered > 0,
          _HubProgressFilter.notStarted =>
            !item.enrolled && item.remembered == 0,
        };
        if (!matchesStatus) return false;
        if (needle.isEmpty || groupMatchesName) return true;
        return normalizeViSearch(item.name).contains(needle) ||
            normalizeViSearch(item.shortTitle).contains(needle) ||
            (item.description != null &&
                normalizeViSearch(item.description!).contains(needle));
      }).toList();
      if (items.isNotEmpty) {
        filteredGroups.add(
          TopicGroup(
            key: group.key,
            label: group.label,
            parentId: group.parentId,
            description: group.description,
            isGrouped: group.isGrouped,
            items: items,
            totalWords: group.totalWords,
            rememberedWords: group.rememberedWords,
            enrolledCount: group.enrolledCount,
            completedCount: group.completedCount,
          ),
        );
      }
    }

    return [
      SingleChildScrollView(
        key: const ValueKey('hub-parent-chip-rail'),
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            ChoiceChip(
              materialTapTargetSize: MaterialTapTargetSize.padded,
              label: Text(context.l10n.learnAllGroupsP0(totalSubTopics)),
              selected: _selectedGroupKey == null,
              onSelected: (_) => setState(() => _selectedGroupKey = null),
            ),
            for (final group in allGroups) ...[
              const SizedBox(width: 8),
              ChoiceChip(
                materialTapTargetSize: MaterialTapTargetSize.padded,
                label: Text('${group.label} (${group.items.length})'),
                selected: _selectedGroupKey == group.key,
                onSelected: (_) => setState(() {
                  _selectedGroupKey = group.key;
                  _expandedGroups.add(group.key);
                }),
              ),
            ],
          ],
        ),
      ),
      const SizedBox(height: 4),
      SizedBox(
        width: double.infinity,
        child: SegmentedButton<_HubProgressFilter>(
          key: const ValueKey('hub-status-filter'),
          showSelectedIcon: false,
          style: SegmentedButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
            textStyle: const TextStyle(fontSize: 12),
          ),
          segments: [
            ButtonSegment(
              value: _HubProgressFilter.all,
              label: Text(context.l10n.learnAll),
            ),
            ButtonSegment(
              value: _HubProgressFilter.learning,
              label: Text(context.l10n.learnLearning),
            ),
            ButtonSegment(
              value: _HubProgressFilter.notStarted,
              label: Text(context.l10n.learnNotStarted),
            ),
          ],
          selected: {_hubFilter},
          onSelectionChanged: (value) =>
              setState(() => _hubFilter = value.single),
        ),
      ),
      const SizedBox(height: 12),
      if (filteredGroups.isEmpty)
        EmptyView(
          title: context.l10n.learnNoMatchingTopicsFound,
          description: context.l10n.learnClearTheSearchOrSelectAllGroups,
          icon: Icons.search_off_outlined,
          action: OutlinedButton(
            style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () {
              search.clear();
              setState(() {
                _treeSearch = '';
                _selectedGroupKey = null;
                _hubFilter = _HubProgressFilter.all;
              });
            },
            child: Text(context.l10n.learnClearFilters),
          ),
        )
      else
        for (final group in filteredGroups)
          _buildTreeGroup(
            group,
            needle,
            imageUrl: allGroups
                .firstWhere((source) => source.key == group.key)
                .imageUrl,
          ),
    ];
  }

  Widget _buildTreeGroup(TopicGroup group, String needle, {String? imageUrl}) {
    final scheme = Theme.of(context).colorScheme;
    final avatarOrder = group.key.runes.fold(0, (sum, rune) => sum + rune) % 6 + 1;
    final expanded = needle.isNotEmpty || _expandedGroups.contains(group.key);
    const previewCap = 6;
    final shouldCap =
        _selectedGroupKey == null &&
        needle.isEmpty &&
        _hubFilter == _HubProgressFilter.all &&
        !_expandedGroupPreviews.contains(group.key) &&
        group.items.length > previewCap;
    final visibleCount = shouldCap ? previewCap : group.items.length;
    final hiddenCount = group.items.length - visibleCount;
    return SliverMainAxisGroup(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: Semantics(
              button: true,
              expanded: expanded,
              label: context.l10n.learnTopicGroupP0P1SubtopicsP2Words(
                group.label,
                group.items.length,
                group.totalWords,
                group.rememberedWords,
                group.totalWords,
              ),
              child: AppCard(
                key: ValueKey('hub-tree-group-${group.key}'),
                padding: const EdgeInsets.all(14),
                onTap: () {
                  if (group.parentId != null) {
                    openTopic(group.parentId!);
                  } else {
                    setState(
                      () => expanded
                          ? _expandedGroups.remove(group.key)
                          : _expandedGroups.add(group.key),
                    );
                  }
                },
                child: Column(
                  key: group.parentId == null
                      ? null
                      : ValueKey('hub-open-parent-${group.parentId}'),
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: _topicCardVisual(
                            imageUrl: imageUrl,
                            title: group.label,
                            orderIndex: avatarOrder,
                            width: 48,
                            height: 48,
                            avatar: true,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                group.label,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                context.l10n.learnP0SubtopicsP1Words(
                                  group.items.length,
                                  group.totalWords,
                                ),
                                style: TextStyle(
                                  fontSize: 13,
                                  color: scheme.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Semantics(
                          expanded: expanded,
                          child: IconButton(
                            key: ValueKey('hub-expand-${group.key}'),
                            tooltip: context.l10n.learnP0GroupsP1(
                              expanded
                                  ? context.l10n.learnShowLess
                                  : context.l10n.learnExpand,
                              group.label,
                            ),
                            constraints: const BoxConstraints(
                              minWidth: 48,
                              minHeight: 48,
                            ),
                            onPressed: () => setState(() {
                              if (_expandedGroups.contains(group.key)) {
                                _expandedGroups.remove(group.key);
                              } else {
                                _expandedGroups.add(group.key);
                              }
                            }),
                            icon: Icon(
                              expanded
                                  ? Icons.expand_more
                                  : Icons.chevron_right,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TopicMultiProgressBar(
                      total: group.totalWords,
                      remembered: group.rememberedWords,
                      height: 6,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        if (expanded) ...[
          LearningCardSliver(
            preferDesktop: true,
            itemCount: visibleCount,
            itemBuilder: (context, index) => _treeChildCard(group.items[index]),
          ),
          if (hiddenCount > 0)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: Center(
                  child: OutlinedButton(
                    key: ValueKey('hub-show-more-${group.key}'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: () =>
                        setState(() => _expandedGroupPreviews.add(group.key)),
                    child: Text(
                      context.l10n.learnShowP0MoreSubtopics(hiddenCount),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ],
    );
  }

  StarterTopicSuggestion? _starterTopic(
    bool treeMode,
    List<TopicGroup> treeGroups,
  ) {
    if (widget.personalOnly ||
        tab != 0 ||
        query.isNotEmpty ||
        _treeSearch.isNotEmpty) {
      return null;
    }
    final progress = _learnerProgress;
    if (_learnerProgressFailed ||
        progress == null ||
        progress.degraded ||
        progress.summary['total'] != 0 ||
        progress.summary['sentenceReview'] != 0) {
      return null;
    }
    if (treeMode) {
      for (final group in treeGroups) {
        for (final item in group.items) {
          if (item.id.isNotEmpty &&
              item.name.isNotEmpty &&
              item.effectiveTotal > 0) {
            return StarterTopicSuggestion(
              id: item.id,
              name: item.name,
              wordCount: item.effectiveTotal,
            );
          }
        }
      }
      return null;
    }
    final items = data?.items;
    if (items == null || items.isEmpty) return null;
    return pickStarterTopicRecord(items);
  }

  Future<void> _openLearningOptions() async {
    final signedIn = context.read<AuthProvider?>()?.user?.id != null;
    final desktop = isDesktopLayout(context);
    final selected = desktop
        ? await showDialog<String>(
            context: context,
            builder: (panelContext) => Dialog(
              backgroundColor: Theme.of(panelContext).colorScheme.surface,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(20),
                side: BorderSide(
                  color: Theme.of(panelContext).colorScheme.outlineVariant,
                ),
              ),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: 440,
                  maxHeight: MediaQuery.sizeOf(panelContext).height * 0.8,
                ),
                child: _LearningOptionsSheet(
                  signedIn: signedIn,
                  showHandle: false,
                ),
              ),
            ),
          )
        : await showModalBottomSheet<String>(
            context: context,
            isScrollControlled: true,
            useSafeArea: true,
            backgroundColor: Theme.of(context).colorScheme.surface,
            shape: const RoundedRectangleBorder(
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
            ),
            builder: (sheetContext) => ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: MediaQuery.sizeOf(sheetContext).height * 0.78,
              ),
              child: _LearningOptionsSheet(signedIn: signedIn),
            ),
          );
    if (!mounted || selected == null) return;
    if (selected == 'offline') {
      openOfflineLibrary(context);
    } else if (selected == 'mistakes') {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => MistakesScreen(service: service),
        ),
      );
    } else {
      pushAppRoute(context, selected);
    }
  }

  @override
  Widget build(BuildContext context) {
    final treeMode = _useCategoryTree;
    final treeGroups = treeMode
        ? buildCategoryTree(_categoryNodes, progress: _progressByTopicId)
        : const <TopicGroup>[];
    final starterTopic = _starterTopic(treeMode, treeGroups);
    final totalSubTopics = treeGroups.fold<int>(
      0,
      (sum, g) => sum + g.items.length,
    );
    final scheme = Theme.of(context).colorScheme;
    final learningMenu = Tooltip(
      message: context.l10n.learnLearningOptions,
      child: OutlinedButton(
        key: const ValueKey('learning-menu'),
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          backgroundColor: scheme.surfaceContainerHigh,
          foregroundColor: scheme.onSurface,
          side: BorderSide(color: scheme.outlineVariant),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        onPressed: _openLearningOptions,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.tune_rounded, size: 19, color: scheme.primary),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                context.l10n.learnLearningOptions,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurface,
                ),
              ),
            ),
            const SizedBox(width: 6),
            Icon(
              Icons.keyboard_arrow_down_rounded,
              size: 20,
              color: scheme.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
    return AppPage(
      title: widget.personalOnly
          ? context.l10n.learnPrivateCards
          : tab == 1
          ? context.l10n.learnLearning
          : context.l10n.learnExploreSigns,
      showBack: widget.personalOnly,
      tabIndex: widget.personalOnly ? null : 1,
      actions: [
        IconButton(
          tooltip: context.l10n.learnPublicDictionary,
          onPressed: () => pushAppRoute(context, '/dictionary/browse'),
          icon: const Icon(Icons.menu_book_outlined),
        ),
        IconButton(
          tooltip: context.l10n.refresh,
          onPressed: loading ? null : () => load(force: true),
          icon: const Icon(Icons.refresh),
        ),
        IconButton(
          tooltip: context.l10n.learnFavouriteSigns,
          onPressed: () => pushAppRoute(context, 'S24'),
          icon: const Icon(Icons.favorite_border),
        ),
      ],
      scroll: false,
      padding: EdgeInsets.zero,
      child: CustomScrollView(
        key: PageStorageKey('learning-hub-$tab'),
        slivers: learningSlivers([
          Align(alignment: Alignment.centerLeft, child: learningMenu),
          const SizedBox(height: 12),
          if (!widget.personalOnly) LearningTabs(selected: tab),
          if (!widget.personalOnly) const OfflineDiscoveryBanner(),
          if (!widget.personalOnly && tab == 0 && _learnerProgressFailed) ...[
            Semantics(
              liveRegion: true,
              child: Notice(
                context.l10n.learnUnableToLoadStatisticsPleaseTryAgain,
              ),
            ),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                key: const ValueKey('hub-progress-retry'),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: _loadLearnerProgress,
                child: Text(context.l10n.retry),
              ),
            ),
          ],
          if (!widget.personalOnly && tab == 0 && starterTopic != null) ...[
            const SizedBox(height: 12),
            AppCard(
              key: const ValueKey('hub-first-lesson-card'),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    context.l10n.learnSuggestedFirstLesson,
                    style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      color: Theme.of(context).colorScheme.primary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              context.l10n.learnStartWithP0(starterTopic.name),
                              style: Theme.of(context).textTheme.titleSmall
                                  ?.copyWith(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              context.l10n.learnP0SignsLearnWithoutACamera(
                                starterTopic.wordCount,
                              ),
                              style: Theme.of(context).textTheme.bodySmall
                                  ?.copyWith(
                                    color: Theme.of(context)
                                        .colorScheme
                                        .onSurfaceVariant,
                                  ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        key: const ValueKey('hub-first-lesson-cta'),
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(48, 48),
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                        ),
                        onPressed: () => openTopic(starterTopic.id),
                        child: Text(context.l10n.learnStart),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 12),
          Heading(
            [
              context.l10n.learnLearnSignsByTopic,
              context.l10n.learnTopicsInProgress,
              context.l10n.learnYourPersonalWordCollection,
            ][tab],
            size: 20,
          ),
          const SizedBox(height: 8),
          BodyText(
            treeMode
                ? context.l10n.learnP0SubtopicsP1Groups(
                    totalSubTopics,
                    treeGroups.length,
                  )
                : [
                    context.l10n.learnChooseAFamiliarTopicViewImagesAnd,
                    context.l10n.learnContinueYourLessonsAndReviewOnTime,
                    context.l10n.learnCreateWordsAddSignPhotosAndExample,
                  ][tab],
          ),
          const SizedBox(height: 12),
          if (tab != 1)
            TextField(
              controller: search,
              onChanged: (value) {
                if (treeMode) {
                  setState(() => _treeSearch = value);
                  return;
                }
                _searchDebounce?.cancel();
                _searchDebounce = Timer(const Duration(milliseconds: 350), () {
                  if (mounted) {
                    query = value.trim();
                    load(page: 1);
                  }
                });
              },
              decoration: InputDecoration(
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 12,
                ),
                hintText: tab == 0
                    ? context.l10n.learnFindATopicYouLike
                    : context.l10n.learnSearchMyWords,
                prefixIcon: const Icon(Icons.search),
                suffixIcon: treeMode && _treeSearch.isNotEmpty
                    ? IconButton(
                        tooltip: context.l10n.learnClearSearch,
                        constraints: const BoxConstraints(
                          minWidth: 48,
                          minHeight: 48,
                        ),
                        icon: const Icon(Icons.close),
                        onPressed: () {
                          search.clear();
                          setState(() => _treeSearch = '');
                        },
                      )
                    : IconButton(
                        tooltip: context.l10n.learnSearch,
                        icon: const Icon(Icons.arrow_forward),
                        onPressed: () {
                          if (treeMode) {
                            setState(() => _treeSearch = search.text);
                            return;
                          }
                          _searchDebounce?.cancel();
                          query = search.text.trim();
                          load(page: 1);
                        },
                      ),
              ),
              onSubmitted: (v) {
                if (treeMode) {
                  setState(() => _treeSearch = v);
                  return;
                }
                _searchDebounce?.cancel();
                query = v.trim();
                load(page: 1);
              },
            ),
          if (error != null) ...[
            Semantics(
              liveRegion: true,
              child: Notice(
                data != null
                    ? context.l10n.learnUnableToRefreshContentShowingTheLoaded
                    : context.l10n.learnUnableToLoadContentPleaseTryAgain,
              ),
            ),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: loading ? null : () => load(force: true),
                  child: Text(context.l10n.retry),
                ),
                if (context.read<AuthProvider?>()?.user?.id != null)
                  OutlinedButton.icon(
                    key: const ValueKey('hub-error-open-offline'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: () => openOfflineLibrary(context),
                    icon: const Icon(
                      Icons.download_for_offline_outlined,
                      size: 18,
                    ),
                    label: Text(context.l10n.learnOpenOfflineLearning),
                  ),
              ],
            ),
          ],
          if (treeMode) ...[
            const SizedBox(height: 12),
            ..._buildCategoryTreeSection(),
          ],
          if (tab == 2) ...[
            const SizedBox(height: 12),
            AppButton(
              context.l10n.learnCreateNewWord,
              icon: Icons.add,
              onPressed: () => edit(),
            ),
          ],
          if (tab == 1) ...[
            if (data?.items.isNotEmpty == true) ...[
              Heading(context.l10n.learnContinueLearning, size: 18),
              const SizedBox(height: 8),
              progressCard(
                data!.items.firstWhere((item) {
                  final counts = item['summary'] as Map? ?? {};
                  return (counts['remembered'] as num? ?? 0) <
                      (counts['total'] as num? ?? 0);
                }, orElse: () => data!.items.first),
              ),
            ],
            if ((data?.summary['review'] as num? ?? 0) > 0) ...[
              const SizedBox(height: 10),
              _StudyingReviewStrip(
                dueCount: (data!.summary['review'] as num).toInt(),
                onReview: () {
                  final dueRow = data!.items.cast<LearningRecord?>().firstWhere(
                    (row) =>
                        ((row?['summary'] as Map?)?['review'] as num? ?? 0) > 0,
                    orElse: () =>
                        data!.items.isNotEmpty ? data!.items.first : null,
                  );
                  final topicId = (dueRow?['topic'] as Map?)?['_id'] as String?;
                  if (topicId != null && topicId.isNotEmpty) {
                    pushAppRoute(context, '/learn/topic/$topicId?stage=REVIEW');
                  }
                },
              ),
            ],
            if ((data?.summary['sentenceReview'] as num? ?? 0) > 0)
              TextButton.icon(
                onPressed: () async {
                  await pushAppRoute(context, sentenceReviewRoute());
                  if (mounted) load();
                },
                icon: const Icon(Icons.chat_bubble_outline),
                label: Text(
                  context.l10n.learnReviewP0DueSentences(
                    data!.summary['sentenceReview'],
                  ),
                ),
              ),
            const SizedBox(height: 12),
            if (data != null)
              LearningAssistantCard(
                key: ValueKey('assistant-$assistantRevision'),
                load: service.assistant,
                onAction: assistantAction,
                initiallyCollapsed: true,
              ),
            const SizedBox(height: 12),
            LearningSummary(data?.summary ?? {}, compact: true),
            const SizedBox(height: 16),
            Heading(context.l10n.learnYourTopics, size: 18),
          ],
          if (!treeMode) ...[
            const SizedBox(height: 20),
            if (loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 8),
                child: LearningLoadingSkeleton(rows: 3),
              ),
            if (!loading && error == null && data?.items.isEmpty == true)
              EmptyView(
                title: query.isNotEmpty
                    ? context.l10n.learnNoResultsFound
                    : [
                        context.l10n.learnNoTopicsYet,
                        context.l10n.learnNoTopicsInThisSectionYet,
                        context.l10n.learnYourListIsEmpty,
                      ][tab],
                description: query.isNotEmpty
                    ? context.l10n.learnTryAShorterKeywordOrAnotherTopic
                    : tab == 1
                    ? context.l10n.learnChooseATopicInExploreAndTap
                    : tab == 2
                    ? context.l10n.learnTapCreateNewWordToAddYour
                    : context.l10n.learnTopicsWithPublishedWordsWillAppearHere,
                icon: tab == 2
                    ? Icons.bookmark_add_outlined
                    : Icons.auto_stories_outlined,
                action: query.isNotEmpty
                    ? AppButton(
                        context.l10n.learnClearSearch,
                        icon: Icons.search_off,
                        onPressed: () {
                          _searchDebounce?.cancel();
                          search.clear();
                          query = '';
                          load(page: 1);
                        },
                      )
                    : tab == 1
                    ? TextButton(
                        onPressed: () =>
                            replaceAppRoute(context, '/learn?tab=0'),
                        child: Text(context.l10n.learnExploreTopics),
                      )
                    : tab == 2
                    ? AppButton(
                        context.l10n.learnCreateNewWord,
                        icon: Icons.add,
                        onPressed: () => edit(),
                      )
                    : AppButton(
                        context.l10n.learnReloadTopics,
                        icon: Icons.refresh,
                        onPressed: () => load(force: true),
                      ),
              ),
            if (!loading && data != null) ...[
              LearningCardSliver(
                itemCount: data!.items.length,
                itemBuilder: (context, index) {
                  final item = data!.items[index];
                  return switch (tab) {
                    0 => topicCard(item),
                    1 => progressCard(item),
                    _ => personalCard(item),
                  };
                },
              ),
              if (data!.pages > 1)
                LearningPager(
                  page: page,
                  pages: data!.pages,
                  onPage: (v) {
                    load(page: v);
                  },
                ),
              if (data!.pages > 1)
                Text(
                  tab == 2
                      ? context.l10n.learnP0OfYourWords10WordsPage(data!.total)
                      : context.l10n.learnP0Topics10TopicsPage(data!.total),
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
            ],
          ],
        ], padding: pageInsets(context)),
      ),
    );
  }
}

class _LearningOptionsSheet extends StatelessWidget {
  const _LearningOptionsSheet({
    required this.signedIn,
    this.showHandle = true,
  });

  final bool signedIn;
  final bool showHandle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final options =
        <
          ({
            Key key,
            String value,
            IconData icon,
            Color accent,
            String title,
            String description,
          })
        >[
          if (signedIn)
            (
              key: const ValueKey('learning-option-offline'),
              value: 'offline',
              icon: Icons.download_for_offline_outlined,
              accent: isDark ? const Color(0xFF5EEAD4) : AppColors.teal,
              title: context.l10n.offlineLearning,
              description: context.l10n.learnOfflineLearningOptionDesc,
            ),
          (
            key: const ValueKey('learning-option-mistakes'),
            value: 'mistakes',
            icon: Icons.book_outlined,
            accent: isDark ? const Color(0xFFFCD34D) : const Color(0xFFB45309),
            title: context.l10n.learnMistakesNotebook,
            description: context.l10n.learnMistakesOptionDesc,
          ),
          (
            key: const ValueKey('learning-option-history'),
            value: '/learn/history',
            icon: Icons.history,
            accent: scheme.primary,
            title: context.l10n.learnLearningHistory,
            description: context.l10n.learnLearningHistoryOptionDesc,
          ),
          (
            key: const ValueKey('learning-option-insights'),
            value: '/learn/insights',
            icon: Icons.bar_chart_outlined,
            accent: isDark ? const Color(0xFFC4B5FD) : AppColors.purple,
            title: context.l10n.learnStatisticsGoals,
            description: context.l10n.learnStatisticsGoalsOptionDesc,
          ),
        ];

    return Semantics(
      namesRoute: true,
      label: context.l10n.learnLearningOptions,
      child: SafeArea(
        top: false,
        child: Padding(
          key: const ValueKey('learning-options-sheet'),
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (showHandle) ...[
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: scheme.outlineVariant,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
              ],
              Row(
                children: [
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.only(left: 4),
                      child: Text(
                        context.l10n.learnLearningOptions,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  IconButton(
                    key: const ValueKey('learning-options-close'),
                    tooltip: context.l10n.learnClose,
                    constraints: const BoxConstraints(
                      minWidth: 48,
                      minHeight: 48,
                    ),
                    icon: const Icon(Icons.close_rounded, size: 20),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Flexible(
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (var i = 0; i < options.length; i++) ...[
                        if (i > 0) const SizedBox(height: 10),
                        _LearningOptionTile(
                          key: options[i].key,
                          icon: options[i].icon,
                          accent: options[i].accent,
                          title: options[i].title,
                          description: options[i].description,
                          onTap: () => Navigator.pop(context, options[i].value),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LearningOptionTile extends StatelessWidget {
  const _LearningOptionTile({
    super.key,
    required this.icon,
    required this.accent,
    required this.title,
    required this.description,
    required this.onTap,
  });

  final IconData icon;
  final Color accent;
  final String title;
  final String description;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      child: Material(
        color: scheme.surfaceContainerHigh,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: scheme.outlineVariant.withValues(alpha: 0.7)),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 62),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              child: Row(
                children: [
                  ExcludeSemantics(
                    child: Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: accent.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(11),
                      ),
                      child: Icon(icon, size: 20, color: accent),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          description,
                          style: TextStyle(
                            fontSize: 12.5,
                            height: 1.3,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  ExcludeSemantics(
                    child: Icon(
                      Icons.chevron_right_rounded,
                      size: 20,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _StudyingReviewStrip extends StatelessWidget {
  const _StudyingReviewStrip({required this.dueCount, required this.onReview});

  final int dueCount;
  final VoidCallback onReview;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final button = FilledButton(
      key: const ValueKey('studying-review-cta'),
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      onPressed: onReview,
      child: Text(context.l10n.learnReviewP0DueWords(dueCount)),
    );
    final info = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(
            color: scheme.primaryContainer,
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(
            Icons.history_rounded,
            size: 18,
            color: scheme.onPrimaryContainer,
          ),
        ),
        const SizedBox(width: 10),
        Flexible(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                context.l10n.learnYouHaveP0WordsDueForReview(dueCount),
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSurface,
                ),
              ),
              Text(
                context.l10n.learnReviewBrieflyToStrengthenYourSignsAnd,
                style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
              ),
            ],
          ),
        ),
      ],
    );
    return AppCard(
      key: const ValueKey('studying-review-callout'),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      child: LayoutBuilder(
        builder: (context, constraints) {
          if (constraints.maxWidth >= 520) {
            return Row(
              children: [
                Expanded(child: info),
                const SizedBox(width: 12),
                button,
              ],
            );
          }
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              info,
              const SizedBox(height: 10),
              Align(alignment: Alignment.centerRight, child: button),
            ],
          );
        },
      ),
    );
  }
}

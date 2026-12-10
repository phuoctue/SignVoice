import '../../core/navigation.dart';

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
import 'today_queue_card.dart';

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
        unawaited(_loadCategoryTree());
      }
    });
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
    if (tab > 1) return;
    final source = service;
    _warmup = Timer(const Duration(milliseconds: 800), () async {
      try {
        if (tab == 0) {
          await source.progress();
          if (mounted && tab == 0) setState(() {});
        } else {
          await source.topics();
        }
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
      title: 'Xóa “${word['word']}”?',
      destructive: true,
      message: 'Từ này sẽ được xóa khỏi danh sách riêng của bạn.',
    )) {
      return;
    }
    try {
      await service.deleteWord('${word['_id']}');
      if (mounted) load();
    } catch (_) {
      if (mounted) toast(context, 'Chưa xóa được từ. Hãy thử lại.');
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
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (completed)
                Icon(Icons.check_circle_outline, size: 15, color: palette.$3)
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
                    '${topic['wordCount']} từ',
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
                            '${topic['learnerCount'] ?? 0} người đã tham gia',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                      ],
                    ),
                  const SizedBox(height: 8),
                  if (topic['enrolled'] == true)
                    const SignVoiceBadge('Đang học'),
                  if (topicProgress(topic) case final counts?) ...[
                    const SizedBox(height: 8),
                    LinearProgressIndicator(
                      value: (counts['total'] as num? ?? 0) == 0
                          ? 0
                          : ((counts['remembered'] as num? ?? 0) /
                                    (counts['total'] as num))
                                .clamp(0, 1)
                                .toDouble(),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Đã nhớ ${counts['remembered'] ?? 0}/${counts['total']} từ',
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
              child: LinearProgressIndicator(
                value: total == 0 ? 0 : remembered / total,
                minHeight: 8,
              ),
            ),
            const SizedBox(height: 8),
            Text('Đã nhớ $remembered / $total từ'),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                SignVoiceBadge(
                  '${counts['learning'] ?? 0} đang học',
                  color: lessonToneColor(context, 'info'),
                ),
                SignVoiceBadge(
                  '${counts['review'] ?? 0} ôn tập',
                  color: lessonToneColor(context, 'review'),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextButton.icon(
              onPressed: () => openTopic('${topic['_id']}', study: true),
              icon: const Icon(Icons.play_arrow_rounded),
              label: const Text('Tiếp tục học'),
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
            tooltip: 'Tùy chọn từ ${word['word']}',
            onSelected: (v) => v == 'edit' ? edit(word) : remove(word),
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'edit', child: Text('Chỉnh sửa')),
              PopupMenuItem(value: 'delete', child: Text('Xóa từ')),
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
    final statusLabel = item.completed ? 'Hoàn thành' : 'Đang học';

    return Semantics(
      button: true,
      label:
          'Chủ đề ${item.orderIndex} trên ${item.groupSize}, ${item.shortTitle}, ${difficultyLabel(item.difficulty)}, $total từ${showProgress ? ', $statusLabel, đã nhớ $remembered trên $total từ' : ''}',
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
                            'Chủ đề ${item.orderIndex}/${item.groupSize}',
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
                            '$total từ',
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
                      'Đã nhớ $remembered/$total từ',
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
              label: Text('Tất cả nhóm ($totalSubTopics)'),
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
          segments: const [
            ButtonSegment(value: _HubProgressFilter.all, label: Text('Tất cả')),
            ButtonSegment(
              value: _HubProgressFilter.learning,
              label: Text('Đang học'),
            ),
            ButtonSegment(
              value: _HubProgressFilter.notStarted,
              label: Text('Chưa bắt đầu'),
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
          title: 'Chưa tìm thấy chủ đề phù hợp',
          description: 'Thử xóa từ khóa hoặc chuyển về bộ lọc Tất cả nhóm.',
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
            child: const Text('Xóa bộ lọc'),
          ),
        )
      else
        for (final group in filteredGroups) _buildTreeGroup(group, needle),
    ];
  }

  Widget _buildTreeGroup(TopicGroup group, String needle) {
    final scheme = Theme.of(context).colorScheme;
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
              label:
                  'Nhóm chủ đề ${group.label}, ${group.items.length} chủ đề con, ${group.totalWords} từ, đã nhớ ${group.rememberedWords} trên ${group.totalWords} từ',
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
                        Icon(
                          Icons.layers_outlined,
                          size: 20,
                          color: scheme.primary,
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
                                '${group.items.length} chủ đề con · ${group.totalWords} từ',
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
                            tooltip:
                                '${expanded ? 'Thu gọn' : 'Mở rộng'} nhóm ${group.label}',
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
                    child: Text('Xem thêm $hiddenCount chủ đề con'),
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
    if (treeMode) {
      final anyEnrolled = treeGroups.any(
        (group) => group.items.any((item) => item.enrolled || item.remembered > 0),
      );
      if (anyEnrolled) return null;
      for (final group in treeGroups) {
        for (final item in group.items) {
          if (item.id.isNotEmpty && item.name.isNotEmpty && item.effectiveTotal > 0) {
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
    if (items.any((item) => item['enrolled'] == true)) return null;
    final cachedProgress = service.cachedPage('progress', {
      'page': '1',
      'stage': 'ALL',
    });
    if ((cachedProgress?.summary['total'] as num? ?? 0) > 0 ||
        (cachedProgress?.summary['sentenceReview'] as num? ?? 0) > 0) {
      return null;
    }
    return pickStarterTopicRecord(items);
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

    return AppPage(
      title: widget.personalOnly
          ? 'Thẻ riêng'
          : tab == 1
          ? 'Đang học'
          : 'Khám phá ký hiệu',
      showBack: widget.personalOnly,
      tabIndex: widget.personalOnly ? null : 1,
      actions: [
        PopupMenuButton<String>(
          tooltip: 'Tùy chọn học tập',
          color: Theme.of(context).colorScheme.surfaceContainerHigh,
          surfaceTintColor: Colors.transparent,
          elevation: 8,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          constraints: const BoxConstraints(minWidth: 224, maxWidth: 280),
          menuPadding: const EdgeInsets.symmetric(vertical: 4),
          style: const ButtonStyle(tapTargetSize: MaterialTapTargetSize.padded),
          onSelected: (value) {
            if (value == 'expand') {
              setState(() {
                if (treeGroups.every((g) => _expandedGroups.contains(g.key))) {
                  _expandedGroups.clear();
                } else {
                  _expandedGroups.addAll(treeGroups.map((g) => g.key));
                }
              });
            } else if (value == 'offline') {
              openOfflineLibrary(context);
            } else {
              pushAppRoute(context, value);
            }
          },
          itemBuilder: (_) {
            final signedIn = context.read<AuthProvider?>()?.user?.id != null;
            final collapsed = treeGroups.every(
              (g) => _expandedGroups.contains(g.key),
            );
            final scheme = Theme.of(context).colorScheme;
            Widget row(IconData icon, String label) => Row(
              children: [
                Icon(icon, size: 20, color: scheme.onSurfaceVariant),
                const SizedBox(width: 12),
                Flexible(
                  child: Text(
                    label,
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
              ],
            );
            return [
              if (treeMode) ...[
                PopupMenuItem(
                  value: 'expand',
                  height: 48,
                  child: row(
                    collapsed ? Icons.unfold_less : Icons.unfold_more,
                    collapsed ? 'Thu gọn tất cả' : 'Mở rộng tất cả',
                  ),
                ),
                const PopupMenuDivider(height: 1),
              ],
              if (signedIn) ...[
                PopupMenuItem(
                  value: 'offline',
                  height: 48,
                  child: row(
                    Icons.download_for_offline_outlined,
                    'Học ngoại tuyến',
                  ),
                ),
                const PopupMenuDivider(height: 1),
              ],
              PopupMenuItem(
                value: '/learn/history',
                height: 48,
                child: row(Icons.history, 'Lịch sử học tập'),
              ),
              const PopupMenuDivider(height: 1),
              PopupMenuItem(
                value: '/learn/insights',
                height: 48,
                child: row(Icons.bar_chart_outlined, 'Thống kê & mục tiêu'),
              ),
            ];
          },
        ),
        IconButton(
          tooltip: 'Từ điển công khai',
          onPressed: () => pushAppRoute(context, '/dictionary/browse'),
          icon: const Icon(Icons.menu_book_outlined),
        ),
        IconButton(
          tooltip: 'Làm mới',
          onPressed: loading ? null : () => load(force: true),
          icon: const Icon(Icons.refresh),
        ),
        IconButton(
          tooltip: 'Ký hiệu yêu thích',
          onPressed: () => pushAppRoute(context, 'S24'),
          icon: const Icon(Icons.favorite_border),
        ),
      ],
      scroll: false,
      padding: EdgeInsets.zero,
      child: CustomScrollView(
        key: PageStorageKey('learning-hub-$tab'),
        slivers: learningSlivers([
          if (!widget.personalOnly) LearningTabs(selected: tab),
          if (!widget.personalOnly) const OfflineDiscoveryBanner(),
          if (!widget.personalOnly && tab == 0 && starterTopic == null) ...[
            const SizedBox(height: 12),
            TodayQueueCard(service: service),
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
                    'Gợi ý bài học đầu tiên',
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
                              'Bắt đầu với: ${starterTopic.name}',
                              style: Theme.of(context).textTheme.titleSmall
                                  ?.copyWith(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${starterTopic.wordCount} ký hiệu · Học không cần camera',
                              style: Theme.of(context).textTheme.bodySmall
                                  ?.copyWith(
                                    color: Theme.of(
                                      context,
                                    ).colorScheme.onSurfaceVariant,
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
                        child: const Text('Bắt đầu'),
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
              'Học ký hiệu theo chủ đề',
              'Chủ đề đang học',
              'Bộ từ mang dấu ấn của bạn',
            ][tab],
            size: 20,
          ),
          const SizedBox(height: 8),
          BodyText(
            treeMode
                ? '$totalSubTopics chủ đề nhỏ · ${treeGroups.length} nhóm'
                : [
                    'Chọn một chủ đề gần gũi. Xem ảnh, video và học từng nhóm 10 từ.',
                    'Tiếp tục bài học và ôn tập đúng lúc.',
                    'Tự tạo từ, thêm ảnh ký hiệu và câu ví dụ. Danh sách được lưu riêng theo tài khoản.',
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
                    ? 'Tìm chủ đề bạn quan tâm...'
                    : 'Tìm trong từ của tôi...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: treeMode && _treeSearch.isNotEmpty
                    ? IconButton(
                        tooltip: 'Xóa tìm kiếm',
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
                        tooltip: 'Tìm kiếm',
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
                    ? 'Chưa làm mới được nội dung. Đang hiển thị danh sách đã tải.'
                    : 'Chưa tải được nội dung. Hãy thử lại.',
              ),
            ),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                TextButton(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: loading ? null : () => load(force: true),
                  child: const Text('Thử lại'),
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
                    label: const Text('Mở học ngoại tuyến'),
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
            AppButton('Tạo từ mới', icon: Icons.add, onPressed: () => edit()),
          ],
          if (tab == 1) ...[
            if (data?.items.isNotEmpty == true) ...[
              const Heading('Tiếp tục học', size: 18),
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
                  'Ôn ${data!.summary['sentenceReview']} câu đến hạn',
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
            const Heading('Chủ đề của bạn', size: 18),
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
                    ? 'Chưa tìm thấy kết quả'
                    : [
                        'Chưa có chủ đề',
                        'Chưa có chủ đề trong mục này',
                        'Danh sách của bạn đang trống',
                      ][tab],
                description: query.isNotEmpty
                    ? 'Thử từ khóa ngắn hơn hoặc tìm tên chủ đề khác.'
                    : tab == 1
                    ? 'Chọn một chủ đề trong Khám phá và bấm Bắt đầu học.'
                    : tab == 2
                    ? 'Bấm Tạo từ mới để thêm thẻ học đầu tiên.'
                    : 'Các chủ đề có từ đã xuất bản sẽ xuất hiện tại đây.',
                icon: tab == 2
                    ? Icons.bookmark_add_outlined
                    : Icons.auto_stories_outlined,
                action: query.isNotEmpty
                    ? AppButton(
                        'Xóa tìm kiếm',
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
                        child: const Text('Khám phá chủ đề'),
                      )
                    : tab == 2
                    ? AppButton(
                        'Tạo từ mới',
                        icon: Icons.add,
                        onPressed: () => edit(),
                      )
                    : AppButton(
                        'Tải lại chủ đề',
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
                      ? '${data!.total} từ của bạn · 10 từ/trang'
                      : '${data!.total} chủ đề · 10 chủ đề/trang',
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
      child: Text('Ôn $dueCount từ đến hạn'),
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
                'Bạn có $dueCount từ đến hạn ôn tập',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSurface,
                ),
              ),
              Text(
                'Ôn nhanh để củng cố ký hiệu và cập nhật lịch nhắc.',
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

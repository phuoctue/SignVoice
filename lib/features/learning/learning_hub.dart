import '../../core/navigation.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import 'learning_page_controller.dart';
import 'learning_widgets.dart';
import 'personal_word_form.dart';
import 'learning_analysis_card.dart';
import 'collection_widgets.dart';
import 'topic_hierarchy.dart';
import 'topic_word_list_widgets.dart';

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
  String query = '';
  bool coaching = false;
  bool analyzing = false;
  int analysisRequest = 0;
  String? analysisError;
  LearningRecord? analysis;
  late final LearningPageController controller;
  int get page => controller.page;
  String? get error => controller.error;
  bool get loading => controller.loading;
  LearningPage? get data => controller.data;
  LearningRecord? advice;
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
      advice = null;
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
    analysisRequest++;
    controller.dispose();
    search.dispose();
    super.dispose();
  }

  void _onPageChanged() {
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
    analysisRequest++;
    setState(() {
      analysis = null;
      analysisError = null;
      analyzing = false;
    });
    return controller.load(page: page, background: background);
  }

  Future<void> openTopic(String id, {bool study = false}) async {
    await pushAppRoute(context, '/learn/topic/$id${study ? '?study=1' : ''}');
    if (mounted) {
      load(background: true);
      if (_useCategoryTree) unawaited(_loadAllProgress());
    }
  }

  Future<void> coach() async {
    setState(() => coaching = true);
    try {
      final result = await service.coach();
      if (mounted) setState(() => advice = result);
    } catch (_) {
      if (mounted) {
        toast(context, 'Chưa lấy được gợi ý. Tiến độ của bạn vẫn được lưu.');
      }
    } finally {
      if (mounted) setState(() => coaching = false);
    }
  }

  Future<void> analyze() async {
    final current = ++analysisRequest;
    setState(() {
      analyzing = true;
      analysisError = null;
    });
    try {
      final result = await service.analyzeProgress();
      if (mounted && current == analysisRequest) {
        setState(() => analysis = result);
      }
    } catch (e) {
      if (mounted && current == analysisRequest) {
        setState(
          () => analysisError = e is ApiException
              ? e.message
              : 'Chưa phân tích được tiến độ. Dữ liệu học tập vẫn được lưu.',
        );
      }
    } finally {
      if (mounted && current == analysisRequest) {
        setState(() => analyzing = false);
      }
    }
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
        : (isDark ? darkPalettes : lightPalettes)[(orderIndex - 1).clamp(
                  0,
                  999999,
                ) %
                6];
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
            color: Theme.of(
              context,
            ).colorScheme.outlineVariant.withValues(alpha: 0.7),
          ),
        ),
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
                SignVoiceBadge('${counts['learning'] ?? 0} đang học'),
                SignVoiceBadge(
                  '${counts['review'] ?? 0} ôn tập',
                  color: learningColors['REVIEW']!,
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
    final scheme = Theme.of(context).colorScheme;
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

    final allExpanded =
        filteredGroups.isNotEmpty &&
        filteredGroups.every((g) => _expandedGroups.contains(g.key));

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
      const SizedBox(height: 10),
      Wrap(
        spacing: 8,
        runSpacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          ChoiceChip(
            materialTapTargetSize: MaterialTapTargetSize.padded,
            label: const Text('Tất cả'),
            selected: _hubFilter == _HubProgressFilter.all,
            onSelected: (_) =>
                setState(() => _hubFilter = _HubProgressFilter.all),
          ),
          ChoiceChip(
            materialTapTargetSize: MaterialTapTargetSize.padded,
            label: const Text('Đang học'),
            selected: _hubFilter == _HubProgressFilter.learning,
            onSelected: (_) =>
                setState(() => _hubFilter = _HubProgressFilter.learning),
          ),
          ChoiceChip(
            materialTapTargetSize: MaterialTapTargetSize.padded,
            label: const Text('Chưa bắt đầu'),
            selected: _hubFilter == _HubProgressFilter.notStarted,
            onSelected: (_) =>
                setState(() => _hubFilter = _HubProgressFilter.notStarted),
          ),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(48, 48),
              padding: const EdgeInsets.symmetric(horizontal: 12),
            ),
            onPressed: filteredGroups.isEmpty
                ? null
                : () => setState(() {
                    if (allExpanded) {
                      _expandedGroups.clear();
                    } else {
                      _expandedGroups.addAll(filteredGroups.map((g) => g.key));
                    }
                  }),
            icon: Icon(
              allExpanded ? Icons.unfold_less : Icons.unfold_more,
              size: 18,
            ),
            label: Text(allExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả'),
          ),
        ],
      ),
      const SizedBox(height: 16),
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
        for (final group in filteredGroups) ...[
          Builder(
            builder: (context) {
              final expanded =
                  needle.isNotEmpty || _expandedGroups.contains(group.key);
              return Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: AppCard(
                  key: ValueKey('hub-tree-group-${group.key}'),
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Semantics(
                        button: true,
                        expanded: expanded,
                        label:
                            'Nhóm chủ đề ${group.label}, ${group.items.length} chủ đề con, ${group.totalWords} từ, đã nhớ ${group.rememberedWords} trên ${group.totalWords} từ',
                        child: InkWell(
                          borderRadius: BorderRadius.circular(12),
                          onTap: () => setState(() {
                            if (_expandedGroups.contains(group.key)) {
                              _expandedGroups.remove(group.key);
                            } else {
                              _expandedGroups.add(group.key);
                            }
                          }),
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(minHeight: 48),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                vertical: 4,
                                horizontal: 2,
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.center,
                                children: [
                                  Icon(
                                    expanded
                                        ? Icons.expand_more
                                        : Icons.chevron_right,
                                    color: scheme.onSurfaceVariant,
                                  ),
                                  const SizedBox(width: 6),
                                  Icon(
                                    Icons.layers_outlined,
                                    size: 18,
                                    color: scheme.primary,
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          group.label,
                                          style: const TextStyle(
                                            fontSize: 16,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          '${group.items.length} chủ đề con · ${group.totalWords} từ · ${group.rememberedWords}/${group.totalWords} đã nhớ (${group.percent}%)',
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: scheme.onSurfaceVariant,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      TopicMultiProgressBar(
                        total: group.totalWords,
                        remembered: group.rememberedWords,
                        height: 6,
                      ),
                      if (group.parentId != null) ...[
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerRight,
                          child: OutlinedButton.icon(
                            key: ValueKey('hub-open-parent-${group.parentId}'),
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(48, 48),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                            ),
                            onPressed: () => openTopic(group.parentId!),
                            icon: const Icon(Icons.arrow_forward, size: 16),
                            label: const Text('Mở nhóm'),
                          ),
                        ),
                      ],
                      if (expanded) ...[
                        const SizedBox(height: 12),
                        Builder(
                          builder: (context) {
                            const previewCap = 6;
                            final shouldCap =
                                _selectedGroupKey == null &&
                                needle.isEmpty &&
                                _hubFilter == _HubProgressFilter.all &&
                                !_expandedGroupPreviews.contains(group.key) &&
                                group.items.length > previewCap;
                            final visibleItems = shouldCap
                                ? group.items.take(previewCap).toList()
                                : group.items;
                            final hiddenCount =
                                group.items.length - visibleItems.length;
                            return Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                AdaptiveCardGrid(
                                  preferDesktop: true,
                                  children: [
                                    for (final item in visibleItems)
                                      _treeChildCard(item),
                                  ],
                                ),
                                if (hiddenCount > 0) ...[
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    alignment: WrapAlignment.center,
                                    children: [
                                      OutlinedButton(
                                        key: ValueKey(
                                          'hub-show-more-${group.key}',
                                        ),
                                        style: OutlinedButton.styleFrom(
                                          minimumSize: const Size(48, 48),
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 14,
                                          ),
                                        ),
                                        onPressed: () => setState(
                                          () => _expandedGroupPreviews.add(
                                            group.key,
                                          ),
                                        ),
                                        child: Text(
                                          'Xem thêm $hiddenCount chủ đề con',
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ],
                            );
                          },
                        ),
                      ],
                    ],
                  ),
                ),
              );
            },
          ),
        ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    final treeMode = _useCategoryTree;
    final treeGroups = treeMode
        ? buildCategoryTree(_categoryNodes, progress: _progressByTopicId)
        : const <TopicGroup>[];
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
    child: ListView(
      key: PageStorageKey('learning-hub-$tab'),
      padding: pageInsets(context),
      children: [
        if (!widget.personalOnly) LearningTabs(selected: tab),
        const SizedBox(height: 24),
        Heading(
          [
            'Học ký hiệu theo chủ đề',
            'Chủ đề đang học',
            'Bộ từ mang dấu ấn của bạn',
          ][tab],
          size: 23,
        ),
        const SizedBox(height: 8),
        BodyText(
          treeMode
              ? 'Khám phá $totalSubTopics chủ đề nhỏ trong ${treeGroups.length} nhóm lớn — mỗi chủ đề khoảng 10–15 ký hiệu để dễ học mỗi ngày.'
              : [
                  'Chọn một chủ đề gần gũi. Xem ảnh, video và học từng nhóm 10 từ.',
                  'Xem mẫu ký hiệu để luyện tập, rồi làm bài ôn theo lịch giãn cách 1–30 ngày.',
                  'Tự tạo từ, thêm ảnh ký hiệu và câu ví dụ. Danh sách được lưu riêng theo tài khoản.',
                ][tab],
        ),
        const SizedBox(height: 18),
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
        if (treeMode) ...[
          const SizedBox(height: 12),
          ..._buildCategoryTreeSection(),
        ],
        if (tab == 2) ...[
          const SizedBox(height: 12),
          AppButton('Tạo từ mới', icon: Icons.add, onPressed: () => edit()),
        ],
        if (tab == 1) ...[
          LearningSummary(data?.summary ?? {}),
          if ((data?.summary['review'] as num? ?? 0) > 0) ...[
            const SizedBox(height: 10),
            _StudyingReviewStrip(
              dueCount: (data!.summary['review'] as num).toInt(),
              onReview: () {
                final dueRow = data!.items.cast<LearningRecord?>().firstWhere(
                  (row) =>
                      ((row?['summary'] as Map?)?['review'] as num? ?? 0) > 0,
                  orElse: () => data!.items.isNotEmpty ? data!.items.first : null,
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
              label: Text('Ôn ${data!.summary['sentenceReview']} câu đến hạn'),
            ),
          const SizedBox(height: 12),
          if (!isDesktopLayout(context))
            TextButton.icon(
              onPressed: () => pushAppRoute(context, '/learn/history'),
              icon: const Icon(Icons.history),
              label: const Text('Lịch sử học tập'),
            ),
          if (!isDesktopLayout(context))
            TextButton.icon(
              onPressed: () => pushAppRoute(context, '/learn/insights'),
              icon: const Icon(Icons.bar_chart_outlined),
              label: const Text('Thống kê & mục tiêu'),
            ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              AppButton(
                'Phân tích tiến độ cá nhân',
                compact: isDesktopLayout(context),
                icon: Icons.analytics_outlined,
                busy: analyzing,
                onPressed: analyzing || coaching || loading ? null : analyze,
              ),
              AppButton(
                'Gợi ý ôn tập',
                compact: isDesktopLayout(context),
                icon: Icons.auto_awesome_outlined,
                secondary: true,
                busy: coaching,
                onPressed: coaching || analyzing ? null : coach,
              ),
            ],
          ),
          if (analysisError != null) ...[
            const SizedBox(height: 12),
            Notice(analysisError!),
          ],
          if (analysis != null || advice != null) ...[
            const SizedBox(height: 12),
            LearningAnalysisCard(result: analysis, advice: advice),
          ],
        ],
        if (!treeMode) ...[
          const SizedBox(height: 20),
          if (loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 8),
              child: LearningLoadingSkeleton(rows: 3),
            ),
          if (error != null) ...[
            Notice(error!),
            TextButton(onPressed: load, child: const Text('Thử lại')),
          ],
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
              action: tab == 1
                  ? TextButton(
                      onPressed: () => replaceAppRoute(context, '/learn?tab=0'),
                      child: const Text('Khám phá chủ đề'),
                    )
                  : null,
            ),
          if (!loading && error == null && data != null) ...[
            AdaptiveCardGrid(
              children: [
                for (final item in data!.items)
                  switch (tab) {
                    0 => topicCard(item),
                    1 => progressCard(item),
                    _ => personalCard(item),
                  },
              ],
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
      ],
    ),
  );
  }
}

class _StudyingReviewStrip extends StatelessWidget {
  const _StudyingReviewStrip({
    required this.dueCount,
    required this.onReview,
  });

  final int dueCount;
  final VoidCallback onReview;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final button = FilledButton(
      key: const ValueKey('studying-review-cta'),
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 44),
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
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13,
                  color: scheme.onSurfaceVariant,
                ),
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

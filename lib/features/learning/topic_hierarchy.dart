import 'package:flutter/widgets.dart';

import '../../l10n/l10n.dart';
import '../../services/learning/learning_service.dart';

enum WordDisplayStage { unseen, learning, remembered, review }

const topicStageOrder = ['ALL', 'LEARNING', 'REMEMBERED', 'REVIEW'];

Map<String, String> topicStageLabels(BuildContext context) => {
  'ALL': context.l10n.learnAll,
  'LEARNING': context.l10n.learnLearning,
  'REMEMBERED': context.l10n.learnRemembered,
  'REVIEW': context.l10n.learnNeedsReview,
};

Map<WordDisplayStage, String> displayStageLabels(BuildContext context) => {
  WordDisplayStage.unseen: context.l10n.learnNotStudied,
  WordDisplayStage.learning: context.l10n.learnLearning,
  WordDisplayStage.remembered: context.l10n.learnRemembered,
  WordDisplayStage.review: context.l10n.learnNeedsReview,
};

Map<String, String> stageExplanations(BuildContext context) => {
  'ALL': context.l10n.learnAllSignsInThisTopicGroupedAs,
  'LEARNING': context.l10n.learnWordsNotYetRememberedAnswerCorrectlyOn,
  'REMEMBERED': context.l10n.learnRememberedWordsWithAutomaticSpacedReviewAfter,
  'REVIEW': context.l10n.learnWordsDueForSpacedReviewToday,
};

List<({WordDisplayStage stage, String label, String description})>
stageLegendItems(BuildContext context) => [
  (
    stage: WordDisplayStage.unseen,
    label: context.l10n.learnNotStudied,
    description: context.l10n.learnWordsYouHaveNeverOpenedOrPractised,
  ),
  (
    stage: WordDisplayStage.learning,
    label: context.l10n.learnLearning,
    description: context.l10n.learnWordsOpenedButNotAnsweredCorrectlyOn,
  ),
  (
    stage: WordDisplayStage.remembered,
    label: context.l10n.learnRemembered,
    description: context.l10n.learnWordsAnsweredCorrectlyOnTheFirstPractice,
  ),
  (
    stage: WordDisplayStage.review,
    label: context.l10n.learnNeedsReview,
    description: context.l10n.learnRememberedWordsDueForPeriodicSpacedReview,
  ),
];

/// Splits backend LEARNING into UNSEEN ("Chưa học") vs LEARNING ("Đang học")
/// using existing progress/cameraStatus fields plus locally stored seen IDs.
WordDisplayStage deriveWordDisplayStage(
  LearningRecord word,
  Set<String> seenIds,
) {
  final authoritative = switch (word['displayStage']) {
    'UNSEEN' => WordDisplayStage.unseen,
    'LEARNING' => WordDisplayStage.learning,
    'REMEMBERED' => WordDisplayStage.remembered,
    'REVIEW' => WordDisplayStage.review,
    _ => null,
  };
  if (authoritative != null) return authoritative;
  final stage = '${word['stage'] ?? 'LEARNING'}';
  if (stage == 'REMEMBERED') return WordDisplayStage.remembered;
  if (stage == 'REVIEW') return WordDisplayStage.review;
  final id = '${word['_id'] ?? ''}';
  final hasProgress = word['progress'] is Map;
  final camera = '${word['cameraStatus'] ?? ''}';
  if (hasProgress ||
      seenIds.contains(id) ||
      camera == 'PASSED' ||
      camera == 'BYPASSED' || camera == 'NOT_APPLICABLE') {
    return WordDisplayStage.learning;
  }
  return WordDisplayStage.unseen;
}

bool isWordSeenForList(LearningRecord word, Set<String> seenIds) =>
    deriveWordDisplayStage(word, seenIds) != WordDisplayStage.unseen;

const _viAccentMap = {
  'à': 'a', 'á': 'a', 'ạ': 'a', 'ả': 'a', 'ã': 'a',
  'â': 'a', 'ầ': 'a', 'ấ': 'a', 'ậ': 'a', 'ẩ': 'a', 'ẫ': 'a',
  'ă': 'a', 'ằ': 'a', 'ắ': 'a', 'ặ': 'a', 'ẳ': 'a', 'ẵ': 'a',
  'è': 'e', 'é': 'e', 'ẹ': 'e', 'ẻ': 'e', 'ẽ': 'e',
  'ê': 'e', 'ề': 'e', 'ế': 'e', 'ệ': 'e', 'ể': 'e', 'ễ': 'e',
  'ì': 'i', 'í': 'i', 'ị': 'i', 'ỉ': 'i', 'ĩ': 'i',
  'ò': 'o', 'ó': 'o', 'ọ': 'o', 'ỏ': 'o', 'õ': 'o',
  'ô': 'o', 'ồ': 'o', 'ố': 'o', 'ộ': 'o', 'ổ': 'o', 'ỗ': 'o',
  'ơ': 'o', 'ờ': 'o', 'ớ': 'o', 'ợ': 'o', 'ở': 'o', 'ỡ': 'o',
  'ù': 'u', 'ú': 'u', 'ụ': 'u', 'ủ': 'u', 'ũ': 'u',
  'ư': 'u', 'ừ': 'u', 'ứ': 'u', 'ự': 'u', 'ử': 'u', 'ữ': 'u',
  'ỳ': 'y', 'ý': 'y', 'ỵ': 'y', 'ỷ': 'y', 'ỹ': 'y',
  'đ': 'd',
};

String normalizeViSearch(String value) {
  final lower = value.trim().toLowerCase();
  if (lower.isEmpty) return '';
  final buffer = StringBuffer();
  var prevSpace = false;
  for (var i = 0; i < lower.length; i++) {
    final ch = lower[i];
    if (ch == ' ' || ch == '\t' || ch == '\n' || ch == '\r') {
      if (!prevSpace) {
        buffer.write(' ');
        prevSpace = true;
      }
      continue;
    }
    prevSpace = false;
    buffer.write(_viAccentMap[ch] ?? ch);
  }
  return buffer.toString();
}

bool matchesTopicWord(LearningRecord word, String query) {
  final needle = normalizeViSearch(query);
  if (needle.isEmpty) return true;
  if (normalizeViSearch('${word['word'] ?? ''}').contains(needle)) return true;
  final def = '${word['definition'] ?? ''}';
  if (def.isNotEmpty && normalizeViSearch(def).contains(needle)) return true;
  final aliases = word['aliases'];
  if (aliases is List) {
    for (final alias in aliases) {
      if (alias is String && normalizeViSearch(alias).contains(needle)) {
        return true;
      }
    }
  }
  return false;
}

class CategoryTreeNode {
  const CategoryTreeNode({
    required this.id,
    required this.name,
    this.slug = '',
    this.description,
    this.imageUrl,
    this.sortOrder = 0,
    this.wordCount = 0,
    this.parentId,
  });

  final String id;
  final String name;
  final String slug;
  final String? description;
  final String? imageUrl;
  final int sortOrder;
  final int wordCount;
  final String? parentId;
}

String topicInitials(String title) {
  final words = title
      .replaceAll(RegExp(r'[^\p{L}\p{N}\s]+', unicode: true), ' ')
      .trim()
      .split(RegExp(r'\s+'))
      .where((w) => RegExp(r'\p{L}', unicode: true).hasMatch(w))
      .toList();
  if (words.length >= 2) {
    return '${words[0][0]}${words[1][0]}'.toUpperCase();
  }
  if (words.length == 1) {
    final w = words[0];
    return (w.length >= 2 ? w.substring(0, 2) : w).toUpperCase();
  }
  return 'KH';
}

final _objectIdPattern = RegExp(r'^[a-f\d]{24}$', caseSensitive: false);

List<CategoryTreeNode> decodeCategoryTreeNodes(List<Map<String, dynamic>> raw) {
  final nodes = <CategoryTreeNode>[];
  for (final item in raw) {
    final rawId = item['_id'];
    final rawName = item['name'];
    if (rawId is! String || rawId.trim().isEmpty) continue;
    if (rawName is! String || rawName.trim().isEmpty) continue;
    final id = _objectIdPattern.hasMatch(rawId)
        ? rawId.toLowerCase()
        : rawId.trim();
    String? parentId;
    final rawParent = item['parentId'];
    if (rawParent is String && rawParent.trim().isNotEmpty) {
      parentId = _objectIdPattern.hasMatch(rawParent)
          ? rawParent.toLowerCase()
          : rawParent.trim();
    } else if (rawParent is Map && rawParent['_id'] is String) {
      final pid = '${rawParent['_id']}'.trim();
      if (pid.isNotEmpty) {
        parentId = _objectIdPattern.hasMatch(pid) ? pid.toLowerCase() : pid;
      }
    }
    final sortOrder = (item['sortOrder'] as num?)?.toInt() ?? 0;
    final wordCount = ((item['wordCount'] as num?)?.toInt() ?? 0).clamp(
      0,
      1 << 30,
    );
    final descRaw = item['description'];
    final description = descRaw is String && descRaw.trim().isNotEmpty
        ? descRaw.trim()
        : null;
    final imgRaw = item['imageUrl'];
    final imageUrl = imgRaw is String && imgRaw.trim().isNotEmpty
        ? imgRaw.trim()
        : null;
    nodes.add(
      CategoryTreeNode(
        id: id,
        name: rawName.trim(),
        slug: item['slug'] is String ? item['slug'] as String : '',
        description: description,
        imageUrl: imageUrl,
        sortOrder: sortOrder,
        wordCount: wordCount,
        parentId: parentId,
      ),
    );
  }
  nodes.sort(_compareCategoryNodes);
  return nodes;
}

int _compareCategoryNodes(CategoryTreeNode a, CategoryTreeNode b) {
  final order = a.sortOrder.compareTo(b.sortOrder);
  if (order != 0) return order;
  return normalizeViSearch(a.name).compareTo(normalizeViSearch(b.name));
}

bool hasCategoryHierarchy(List<CategoryTreeNode> nodes) =>
    nodes.any((node) => node.parentId != null && node.parentId!.isNotEmpty);

class TopicHierarchy {
  const TopicHierarchy({
    this.group,
    required this.shortTitle,
    this.explicitIndex,
    this.explicitTotal,
  });

  final String? group;
  final String shortTitle;
  final int? explicitIndex;
  final int? explicitTotal;
}

final _fractionPattern = RegExp(r'\s*\((\d{1,3})\s*/\s*(\d{1,3})\)\s*$');
final _delimiterPattern = RegExp(r'^(.+?)\s*(?:—|–|:|\||/|\s-\s)\s*(.+)$');
final _partParenPattern = RegExp(
  r'^(.+?)\s*\(((?:phần|bài|nhóm|mục|chủ đề)\s*\d+|#?\d+)\)\s*$',
  caseSensitive: false,
);

TopicHierarchy parseTopicHierarchy(String rawName) {
  final trimmed = rawName.trim();
  if (trimmed.isEmpty) return const TopicHierarchy(shortTitle: '');

  var working = trimmed;
  int? explicitIndex;
  int? explicitTotal;

  final fraction = _fractionPattern.firstMatch(working);
  if (fraction != null) {
    final idx = int.tryParse(fraction.group(1) ?? '');
    final total = int.tryParse(fraction.group(2) ?? '');
    if (idx != null && total != null && idx >= 1 && total >= idx) {
      explicitIndex = idx;
      explicitTotal = total;
      working = working.substring(0, fraction.start).trim();
    }
  }

  final delim = _delimiterPattern.firstMatch(working);
  if (delim != null) {
    final group = delim.group(1)!.trim();
    final shortTitle = delim.group(2)!.trim();
    if (group.length >= 2 && shortTitle.isNotEmpty) {
      return TopicHierarchy(
        group: group,
        shortTitle: shortTitle,
        explicitIndex: explicitIndex,
        explicitTotal: explicitTotal,
      );
    }
  }

  final paren = _partParenPattern.firstMatch(working);
  if (paren != null) {
    final group = paren.group(1)!.trim();
    final part = paren.group(2)!.trim();
    if (group.length >= 2) {
      final numMatch = RegExp(r'\d+').firstMatch(part);
      final parsedIdx = int.tryParse(numMatch?.group(0) ?? '');
      return TopicHierarchy(
        group: group,
        shortTitle: RegExp(r'^\d+$').hasMatch(part) ? 'Phần $part' : part,
        explicitIndex:
            explicitIndex ??
            (parsedIdx != null && parsedIdx >= 1 ? parsedIdx : null),
        explicitTotal: explicitTotal,
      );
    }
  }

  return TopicHierarchy(
    shortTitle: working,
    explicitIndex: explicitIndex,
    explicitTotal: explicitTotal,
  );
}

enum TopicDifficulty { basic, intermediate, advanced }

String difficultyLabel(
  TopicDifficulty difficulty, {
  BuildContext? context,
}) => switch (difficulty) {
  TopicDifficulty.basic =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi'))).learnBeginner,
  TopicDifficulty.intermediate =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnIntermediate,
  TopicDifficulty.advanced =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi'))).learnAdvanced,
};

final _advancedHint = RegExp(
  r'\b(nang cao|chuyen sau|mo rong nang cao|phuc tap)\b',
);
final _intermediateHint = RegExp(r'\b(trung cap|mo rong|van dung)\b');
final _basicHint = RegExp(r'\b(co ban|nhap mon|lam quen|chao hoi|so dem)\b');

TopicDifficulty deriveTopicDifficulty(
  int orderIndex,
  int groupSize,
  int wordCount,
  String name,
) {
  final normalized = normalizeViSearch(name);
  if (_advancedHint.hasMatch(normalized)) return TopicDifficulty.advanced;
  if (_intermediateHint.hasMatch(normalized)) {
    return TopicDifficulty.intermediate;
  }
  if (_basicHint.hasMatch(normalized)) return TopicDifficulty.basic;
  if (groupSize >= 3) {
    final ratio = orderIndex / groupSize;
    if (ratio <= 0.34) return TopicDifficulty.basic;
    if (ratio <= 0.67) return TopicDifficulty.intermediate;
    return TopicDifficulty.advanced;
  }
  if (wordCount <= 15) return TopicDifficulty.basic;
  if (wordCount <= 40) return TopicDifficulty.intermediate;
  return TopicDifficulty.advanced;
}

class TopicProgressEntry {
  const TopicProgressEntry({
    required this.remembered,
    required this.total,
    this.learning = 0,
    this.review = 0,
    this.unseen,
    this.enrolled,
    this.isCompleted,
  });

  final int remembered;
  final int total;
  final int learning;
  final int review;
  final int? unseen;
  final bool? enrolled;
  final bool? isCompleted;

  double get fraction => total <= 0 ? 0 : (remembered / total).clamp(0.0, 1.0);
  int get percent => (fraction * 100).round();
  bool get completed =>
      isCompleted ?? (enrolled != false && total > 0 && remembered >= total);
}

Map<String, TopicProgressEntry> decodeTopicProgressMap(
  Iterable<LearningRecord> rows,
) {
  final result = <String, TopicProgressEntry>{};
  for (final row in rows) {
    final topic = row['topic'];
    final summary = row['summary'];
    if (topic is! Map || summary is! Map) continue;
    final rawId = topic['_id'];
    if (rawId is! String || rawId.isEmpty) continue;
    final id = _objectIdPattern.hasMatch(rawId) ? rawId.toLowerCase() : rawId;
    result[id] = TopicProgressEntry(
      remembered: (summary['remembered'] as num? ?? 0).toInt(),
      total: (summary['total'] as num? ?? 0).toInt(),
      learning: (summary['learning'] as num? ?? 0).toInt(),
      review: (summary['review'] as num? ?? 0).toInt(),
      unseen: (summary['unseen'] as num?)?.toInt(),
      enrolled: row['enrolled'] as bool?,
      isCompleted: row['completed'] as bool?,
    );
  }
  return result;
}

class GroupedTopicItem {
  const GroupedTopicItem({
    required this.id,
    required this.name,
    required this.shortTitle,
    required this.wordCount,
    required this.orderIndex,
    required this.groupSize,
    required this.difficulty,
    this.description,
    this.enrolled = false,
    this.learnerCount = 0,
    this.imageUrl,
    this.progress,
  });

  final String id;
  final String name;
  final String shortTitle;
  final int wordCount;
  final int orderIndex;
  final int groupSize;
  final TopicDifficulty difficulty;
  final String? description;
  final bool enrolled;
  final int learnerCount;
  final String? imageUrl;
  final TopicProgressEntry? progress;

  int get effectiveTotal => progress?.total ?? wordCount;
  int get remembered => progress?.remembered ?? 0;
  bool get completed =>
      progress?.completed ??
      (effectiveTotal > 0 && remembered >= effectiveTotal);
}

class TopicGroup {
  const TopicGroup({
    required this.key,
    required this.label,
    required this.items,
    required this.totalWords,
    required this.rememberedWords,
    required this.enrolledCount,
    required this.completedCount,
    this.parentId,
    this.description,
    this.coverImageUrl,
    this.isGrouped = true,
  });

  final String key;
  final String label;
  final String? parentId;
  final String? description;
  final String? coverImageUrl;
  final bool isGrouped;
  final List<GroupedTopicItem> items;
  final int totalWords;
  final int rememberedWords;
  final int enrolledCount;
  final int completedCount;

  String? get imageUrl {
    for (final item in items) {
      if (item.imageUrl?.trim().isNotEmpty ?? false) return item.imageUrl;
    }
    return coverImageUrl?.trim().isNotEmpty ?? false ? coverImageUrl : null;
  }

  double get fraction =>
      totalWords <= 0 ? 0 : (rememberedWords / totalWords).clamp(0.0, 1.0);
  int get percent => (fraction * 100).round();
}

List<TopicGroup> buildCategoryTree(
  List<CategoryTreeNode> nodes, {
  Map<String, TopicProgressEntry> progress = const {},
  Map<String, LearningRecord> metaById = const {},
}) {
  if (nodes.isEmpty) return const [];
  final byId = {for (final node in nodes) node.id: node};
  final childrenByParent = <String, List<CategoryTreeNode>>{};
  for (final node in nodes) {
    final pid = node.parentId;
    if (pid != null && pid.isNotEmpty) {
      childrenByParent.putIfAbsent(pid, () => []).add(node);
    }
  }

  final groups = <TopicGroup>[];
  final standalone = <CategoryTreeNode>[];

  for (final node in nodes) {
    if (node.parentId != null && byId.containsKey(node.parentId)) continue;
    final children =
        (childrenByParent[node.id] ?? []).where((c) => c.wordCount > 0).toList()
          ..sort(_compareCategoryNodes);
    if (children.isNotEmpty) {
      var totalWords = 0;
      var rememberedWords = 0;
      var enrolledCount = 0;
      var completedCount = 0;
      final items = <GroupedTopicItem>[];
      for (var i = 0; i < children.length; i++) {
        final child = children[i];
        final orderIndex = i + 1;
        final meta = metaById[child.id];
        final prog = progress[child.id];
        final enrolled =
            prog?.enrolled ?? (meta?['enrolled'] == true || prog != null);
        final effectiveTotal = prog?.total ?? child.wordCount;
        final remembered = prog?.remembered ?? 0;
        totalWords += effectiveTotal;
        rememberedWords += remembered;
        if (enrolled) enrolledCount++;
        if (prog?.completed ??
            (effectiveTotal > 0 && remembered >= effectiveTotal)) {
          completedCount++;
        }
        final parsed = parseTopicHierarchy(child.name);
        items.add(
          GroupedTopicItem(
            id: child.id,
            name: child.name,
            shortTitle: parsed.shortTitle.isNotEmpty
                ? parsed.shortTitle
                : child.name,
            wordCount: child.wordCount,
            orderIndex: orderIndex,
            groupSize: children.length,
            difficulty: deriveTopicDifficulty(
              orderIndex,
              children.length,
              child.wordCount,
              child.name,
            ),
            description: child.description,
            enrolled: enrolled,
            learnerCount: (meta?['learnerCount'] as num? ?? 0).toInt(),
            imageUrl: [meta?['imageUrl'], child.imageUrl]
                .whereType<String>().where((image) => image.trim().isNotEmpty).firstOrNull,
            progress: prog,
          ),
        );
      }
      groups.add(
        TopicGroup(
          key: node.id,
          parentId: node.id,
          label: node.name,
          description: node.description,
          coverImageUrl: node.imageUrl,
          isGrouped: true,
          items: items,
          totalWords: totalWords,
          rememberedWords: rememberedWords,
          enrolledCount: enrolledCount,
          completedCount: completedCount,
        ),
      );
    } else if (node.wordCount > 0) {
      standalone.add(node);
    }
  }

  if (standalone.isNotEmpty) {
    var totalWords = 0;
    var rememberedWords = 0;
    var enrolledCount = 0;
    var completedCount = 0;
    final items = <GroupedTopicItem>[];
    for (var i = 0; i < standalone.length; i++) {
      final node = standalone[i];
      final meta = metaById[node.id];
      final prog = progress[node.id];
      final enrolled =
          prog?.enrolled ?? (meta?['enrolled'] == true || prog != null);
      final effectiveTotal = prog?.total ?? node.wordCount;
      final remembered = prog?.remembered ?? 0;
      totalWords += effectiveTotal;
      rememberedWords += remembered;
      if (enrolled) enrolledCount++;
      if (prog?.completed ??
          (effectiveTotal > 0 && remembered >= effectiveTotal)) {
        completedCount++;
      }
      items.add(
        GroupedTopicItem(
          id: node.id,
          name: node.name,
          shortTitle: node.name,
          wordCount: node.wordCount,
          orderIndex: i + 1,
          groupSize: standalone.length,
          difficulty: deriveTopicDifficulty(
            i + 1,
            1,
            node.wordCount,
            node.name,
          ),
          description: node.description,
          enrolled: enrolled,
          learnerCount: (meta?['learnerCount'] as num? ?? 0).toInt(),
          imageUrl: [meta?['imageUrl'], node.imageUrl]
              .whereType<String>().where((image) => image.trim().isNotEmpty).firstOrNull,
          progress: prog,
        ),
      );
    }
    groups.add(
      TopicGroup(
        key: '__other__',
        label: groups.isNotEmpty ? 'Chủ đề độc lập' : 'Tất cả chủ đề',
        isGrouped: groups.isNotEmpty,
        items: items,
        totalWords: totalWords,
        rememberedWords: rememberedWords,
        enrolledCount: enrolledCount,
        completedCount: completedCount,
      ),
    );
  }

  return groups;
}

sealed class CategoryTopicContext {
  const CategoryTopicContext();
}

class ParentTopicContext extends CategoryTopicContext {
  const ParentTopicContext({required this.parent, required this.children});

  final CategoryTreeNode parent;
  final List<GroupedTopicItem> children;
}

class ChildTopicContext extends CategoryTopicContext {
  const ChildTopicContext({
    required this.current,
    required this.parent,
    required this.shortTitle,
    required this.index,
    required this.total,
    this.prev,
    this.next,
  });

  final CategoryTreeNode current;
  final CategoryTreeNode parent;
  final String shortTitle;
  final int index;
  final int total;
  final CategoryTreeNode? prev;
  final CategoryTreeNode? next;
}

CategoryTopicContext? resolveCategoryContext(
  String topicId,
  List<CategoryTreeNode> nodes, {
  Map<String, TopicProgressEntry> progress = const {},
}) {
  if (nodes.isEmpty) return null;
  final normalizedId = _objectIdPattern.hasMatch(topicId)
      ? topicId.toLowerCase()
      : topicId;
  final byId = {for (final node in nodes) node.id: node};
  final current = byId[normalizedId];
  if (current == null) return null;

  final directChildren =
      nodes
          .where((node) => node.parentId == normalizedId && node.wordCount > 0)
          .toList()
        ..sort(_compareCategoryNodes);

  if (directChildren.isNotEmpty) {
    final children = <GroupedTopicItem>[];
    for (var i = 0; i < directChildren.length; i++) {
      final child = directChildren[i];
      final orderIndex = i + 1;
      final prog = progress[child.id];
      final parsed = parseTopicHierarchy(child.name);
      children.add(
        GroupedTopicItem(
          id: child.id,
          name: child.name,
          shortTitle: parsed.shortTitle.isNotEmpty
              ? parsed.shortTitle
              : child.name,
          wordCount: child.wordCount,
          orderIndex: orderIndex,
          groupSize: directChildren.length,
          difficulty: deriveTopicDifficulty(
            orderIndex,
            directChildren.length,
            child.wordCount,
            child.name,
          ),
          description: child.description,
          imageUrl: child.imageUrl,
          enrolled: prog?.enrolled ?? (prog != null),
          progress: prog,
        ),
      );
    }
    return ParentTopicContext(parent: current, children: children);
  }

  final parentId = current.parentId;
  if (parentId != null && byId.containsKey(parentId)) {
    final parent = byId[parentId]!;
    final siblings =
        nodes
            .where((node) => node.parentId == parent.id && node.wordCount > 0)
            .toList()
          ..sort(_compareCategoryNodes);
    final idx = siblings.indexWhere((s) => s.id == normalizedId);
    if (idx >= 0) {
      final parsed = parseTopicHierarchy(current.name);
      return ChildTopicContext(
        current: current,
        parent: parent,
        shortTitle: parsed.shortTitle.isNotEmpty
            ? parsed.shortTitle
            : current.name,
        index: idx + 1,
        total: siblings.length,
        prev: idx > 0 ? siblings[idx - 1] : null,
        next: idx < siblings.length - 1 ? siblings[idx + 1] : null,
      );
    }
  }
  return null;
}

/// Normalizes topicId lookup keys consistently across ObjectIds and test IDs.
String normalizeTopicId(String id) =>
    _objectIdPattern.hasMatch(id) ? id.toLowerCase() : id;

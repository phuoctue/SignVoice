import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../l10n/l10n.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import '../learning/topic_learning_screen.dart';
import 'classroom_service.dart';

Color _hwTone(BuildContext context, String tone) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (tone) {
    'done' => dark ? const Color(0xFF4ADE80) : const Color(0xFF166534),
    'review' || 'progress' =>
      dark ? const Color(0xFFFBBF24) : const Color(0xFF92400E),
    'late' => dark ? const Color(0xFFF87171) : const Color(0xFFB91C1C),
    'muted' => dark ? const Color(0xFF94A3B8) : const Color(0xFF475569),
    _ => Theme.of(context).colorScheme.primary,
  };
}

String homeworkStatusLabel(BuildContext context, String status) {
  final t = context.l10n;
  return switch (status) {
    'DONE' => t.hwStatusDone,
    'DONE_LATE' => t.hwStatusDoneLate,
    'IN_PROGRESS' => t.hwStatusInProgress,
    'LATE' => t.hwStatusLate,
    _ => t.hwStatusNotStarted,
  };
}

String homeworkItemStateLabel(BuildContext context, String state) {
  final t = context.l10n;
  return switch (state) {
    'DONE' => t.hwStudentItemDone,
    'NEEDS_REVIEW' => t.hwStudentItemReview,
    'UNAVAILABLE' => t.hwStudentItemUnavailable,
    _ => t.hwStudentItemTodo,
  };
}

String homeworkErrorMessage(BuildContext context, Object error) {
  final t = context.l10n;
  if (error is ApiException) {
    if (error.statusCode == 404 || error.statusCode == 501) {
      return t.hwNotReady;
    }
    if (error.code == 'CONSENT_VERSION_MISMATCH') {
      return t.classConsentChanged;
    }
    if (error.statusCode == 429 || error.code == 'CLASS_RATE_LIMITED') {
      return t.rateLimited;
    }
  }
  return t.hwLoadFailed;
}

Color _statusColor(BuildContext context, String status) => switch (status) {
  'DONE' => _hwTone(context, 'done'),
  'DONE_LATE' => _hwTone(context, 'progress'),
  'IN_PROGRESS' => _hwTone(context, 'primary'),
  'LATE' => _hwTone(context, 'late'),
  _ => _hwTone(context, 'muted'),
};

Color _itemStateColor(BuildContext context, String state) => switch (state) {
  'DONE' => _hwTone(context, 'done'),
  'NEEDS_REVIEW' => _hwTone(context, 'review'),
  'UNAVAILABLE' => _hwTone(context, 'muted'),
  _ => _hwTone(context, 'primary'),
};

Widget _hwPill(
  BuildContext context, {
  required String text,
  required Color color,
}) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
    decoration: BoxDecoration(
      color: color.withValues(alpha: dark ? 0.16 : 0.11),
      borderRadius: BorderRadius.circular(20),
      border: Border.all(color: color.withValues(alpha: dark ? 0.4 : 0.3)),
    ),
    child: Text(
      text,
      style: TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w700,
        color: color,
      ),
    ),
  );
}

class ClassHomeworkSection extends StatefulWidget {
  const ClassHomeworkSection({
    super.key,
    required this.classId,
    required this.service,
    this.learningService,
    this.pageSize = 50,
    this.refreshToken = 0,
  });

  final String classId;
  final ClassroomService service;
  final LearningService? learningService;
  final int pageSize;
  final int refreshToken;

  @override
  State<ClassHomeworkSection> createState() => _ClassHomeworkSectionState();
}

class _ClassHomeworkSectionState extends State<ClassHomeworkSection> {
  StudentHomeworkFilter _filter = StudentHomeworkFilter.todo;
  List<StudentAssignment> _items = const [];
  StudentAssignmentsSummary? _summary;
  String? _nextCursor;
  bool _loading = true;
  bool _loadingMore = false;
  Object? _error;
  Object? _moreError;
  int _generation = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_loadInitial());
  }

  @override
  void didUpdateWidget(ClassHomeworkSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.classId != widget.classId ||
        oldWidget.refreshToken != widget.refreshToken) {
      unawaited(_loadInitial());
    }
  }

  Future<void> _loadInitial() async {
    final generation = ++_generation;
    if (mounted) {
      setState(() {
        _loading = true;
        _loadingMore = false;
        _error = null;
        _moreError = null;
        _summary = null;
      });
    }
    try {
      final result = await widget.service.myAssignments(
        classId: widget.classId,
        limit: widget.pageSize,
      );
      if (!mounted || generation != _generation) return;
      setState(() {
        _items = result.items
            .where((item) => item.classId == null || item.classId == widget.classId)
            .toList();
        _nextCursor = result.nextCursor;
        _summary = result.summary;
        _error = null;
      });
    } catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() {
        _error = error;
        _items = const [];
        _summary = null;
        _nextCursor = null;
      });
    } finally {
      if (mounted && generation == _generation) {
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _loadMore() async {
    final cursor = _nextCursor;
    if (_loading || _loadingMore || cursor == null) return;
    final generation = _generation;
    setState(() {
      _loadingMore = true;
      _moreError = null;
    });
    try {
      final result = await widget.service.myAssignments(
        classId: widget.classId,
        limit: widget.pageSize,
        cursor: cursor,
      );
      if (!mounted || generation != _generation) return;
      final existing = _items.map((item) => item.id).toSet();
      final appended = [
        ..._items,
        for (final item in result.items)
          if ((item.classId == null || item.classId == widget.classId) &&
              existing.add(item.id))
            item,
      ];
      setState(() {
        _items = appended;
        _nextCursor = result.nextCursor == cursor ? null : result.nextCursor;
        if (result.summary != null) _summary = result.summary;
      });
    } catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() => _moreError = error);
    } finally {
      if (mounted && generation == _generation) {
        setState(() => _loadingMore = false);
      }
    }
  }

  Future<void> _openDetail(StudentAssignment item) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => AssignmentDetailScreen(
          classId: item.classId ?? widget.classId,
          assignmentId: item.id,
          service: widget.service,
          learningService: widget.learningService,
        ),
      ),
    );
    if (mounted) unawaited(_loadInitial());
  }

  Widget _filterChip(
    BuildContext context, {
    required StudentHomeworkFilter value,
    required String label,
    required int? count,
  }) {
    final selected = _filter == value;
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? scheme.primaryContainer : scheme.surfaceContainerHigh,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? scheme.primary : scheme.outlineVariant,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: ValueKey('hw-filter-${widget.classId}-${value.name}'),
          onTap: () => setState(() => _filter = value),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: selected
                          ? scheme.onPrimaryContainer
                          : scheme.onSurface,
                    ),
                  ),
                  if (count != null) ...[
                    const SizedBox(width: 6),
                    Text(
                      '$count',
                      key: ValueKey(
                        'hw-filter-count-${widget.classId}-${value.name}',
                      ),
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: selected
                            ? scheme.onPrimaryContainer
                            : scheme.onSurfaceVariant,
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

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final allLoaded = !_loading && _error == null && _nextCursor == null;
    final todoCount =
        _summary?.todo ??
        (allLoaded
            ? _items
                  .where(
                    (i) =>
                        studentAssignmentBucket(i.my.status) ==
                        StudentHomeworkFilter.todo,
                  )
                  .length
            : null);
    final overdueCount =
        _summary?.overdue ??
        (allLoaded
            ? _items
                  .where(
                    (i) =>
                        studentAssignmentBucket(i.my.status) ==
                        StudentHomeworkFilter.overdue,
                  )
                  .length
            : null);
    final doneCount =
        _summary?.done ??
        (allLoaded
            ? _items
                  .where(
                    (i) =>
                        studentAssignmentBucket(i.my.status) ==
                        StudentHomeworkFilter.done,
                  )
                  .length
            : null);
    final activeCount = switch (_filter) {
      StudentHomeworkFilter.todo => todoCount,
      StudentHomeworkFilter.overdue => overdueCount,
      StudentHomeworkFilter.done => doneCount,
    };
    final visible = filterStudentAssignments(_items, _filter);
    final showEmpty =
        visible.isEmpty && (_nextCursor == null || activeCount == 0);
    final showMoreHint =
        visible.isEmpty && _nextCursor != null && activeCount != 0;

    return Column(
      key: ValueKey('class-homework-${widget.classId}'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            ExcludeSemantics(
              child: Icon(
                Icons.assignment_outlined,
                size: 18,
                color: scheme.primary,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Semantics(
                header: true,
                child: Heading(t.hwStudentSection, size: 15),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _filterChip(
              context,
              value: StudentHomeworkFilter.todo,
              label: t.hwStudentTodo,
              count: todoCount,
            ),
            _filterChip(
              context,
              value: StudentHomeworkFilter.overdue,
              label: t.hwStudentOverdue,
              count: overdueCount,
            ),
            _filterChip(
              context,
              value: StudentHomeworkFilter.done,
              label: t.hwStudentDone,
              count: doneCount,
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (_loading) ...[
          const LinearProgressIndicator(),
          const SizedBox(height: 6),
          BodyText(t.hwLoading),
        ] else if (_error != null) ...[
          Semantics(
            liveRegion: true,
            child: Notice(
              homeworkErrorMessage(context, _error!),
              color: scheme.error,
              icon: Icons.error_outline_rounded,
            ),
          ),
          const SizedBox(height: 8),
          AppButton(
            t.retry,
            key: ValueKey('hw-retry-${widget.classId}'),
            secondary: true,
            icon: Icons.refresh_rounded,
            onPressed: _loadInitial,
          ),
        ] else ...[
          if (showEmpty)
            BodyText(t.hwStudentEmpty)
          else if (showMoreHint) ...[
            BodyText(
              t.hwMorePagesHint,
              key: ValueKey('hw-more-hint-${widget.classId}'),
            ),
            const SizedBox(height: 8),
          ] else
            for (final item in visible) ...[
              _AssignmentRowCard(
                item: item,
                onTap: () => _openDetail(item),
              ),
              const SizedBox(height: 8),
            ],
          if (_moreError != null) ...[
            Semantics(
              liveRegion: true,
              child: Notice(
                homeworkErrorMessage(context, _moreError!),
                color: scheme.error,
                icon: Icons.error_outline_rounded,
              ),
            ),
            const SizedBox(height: 8),
          ],
          if (_nextCursor != null)
            AppButton(
              t.hwLoadMore,
              key: ValueKey('hw-load-more-${widget.classId}'),
              secondary: true,
              busy: _loadingMore,
              icon: Icons.expand_more_rounded,
              onPressed: _loadingMore ? null : _loadMore,
            ),
        ],
      ],
    );
  }
}

class _AssignmentRowCard extends StatelessWidget {
  const _AssignmentRowCard({required this.item, required this.onTap});

  final StudentAssignment item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final statusColor = _statusColor(context, item.my.status);
    return Material(
      color: scheme.surfaceContainerHigh,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: scheme.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        key: ValueKey('hw-card-${item.id}'),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    Text(
                      item.title,
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    _hwPill(
                      context,
                      text: homeworkStatusLabel(context, item.my.status),
                      color: statusColor,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  t.hwDueAt(formatHomeworkDueAt(item.dueAt)),
                  style: TextStyle(
                    fontSize: 12.5,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(6),
                        child: LinearProgressIndicator(
                          value: item.my.percent / 100,
                          minHeight: 7,
                          color: statusColor,
                          backgroundColor: scheme.surfaceContainerHighest,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Text(
                      '${item.my.percent}% · ${item.my.done}/${item.my.total}',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: scheme.onSurface,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class AssignmentDetailScreen extends StatefulWidget {
  const AssignmentDetailScreen({
    super.key,
    required this.assignmentId,
    this.classId,
    this.service,
    this.learningService,
  });

  final String? classId;
  final String assignmentId;
  final ClassroomService? service;
  final LearningService? learningService;

  @override
  State<AssignmentDetailScreen> createState() => _AssignmentDetailScreenState();
}

class _AssignmentDetailScreenState extends State<AssignmentDetailScreen> {
  late final ClassroomService _service = widget.service ?? ClassroomService();
  StudentAssignmentDetail? _detail;
  String? _resolvedClassId;
  bool _loading = true;
  bool _notFound = false;
  Object? _error;
  String? _openingItemId;
  String? _openError;
  int _generation = 0;

  @override
  void initState() {
    super.initState();
    _resolvedClassId = widget.classId;
    unawaited(_load());
  }

  Future<void> _load() async {
    final generation = ++_generation;
    if (mounted) {
      setState(() {
        _loading = true;
        _notFound = false;
        _error = null;
        _openError = null;
      });
    }
    try {
      var classId = _resolvedClassId;
      if (classId == null) {
        classId = await _service.findAssignmentClassId(widget.assignmentId);
        if (!mounted || generation != _generation) return;
        if (classId == null) {
          setState(() {
            _notFound = true;
            _detail = null;
          });
          return;
        }
        _resolvedClassId = classId;
      }
      final detail = await _service.assignmentDetail(
        classId,
        widget.assignmentId,
      );
      if (!mounted || generation != _generation) return;
      setState(() {
        _detail = detail;
        _error = null;
        _notFound = false;
      });
    } catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() => _error = error);
    } finally {
      if (mounted && generation == _generation) {
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _openItem(AssignmentSnapshotItem item) async {
    if (_openingItemId != null || item.state == 'UNAVAILABLE') return;
    setState(() {
      _openingItemId = item.refId;
      _openError = null;
    });
    try {
      final topicId = await _service.resolveWordTopicId(item.refId);
      if (!mounted) return;
      if (topicId == null) {
        setState(() => _openError = context.l10n.hwOpenItemFailed);
        return;
      }
      final screen = TopicLearningScreen(
        topicId: topicId,
        study: true,
        initialPage: 1,
        initialWordId: item.refId,
        assignmentId: widget.assignmentId,
      );
      final learning = widget.learningService;
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => learning == null
              ? screen
              : Provider<LearningService>.value(value: learning, child: screen),
        ),
      );
      if (mounted) unawaited(_load());
    } catch (_) {
      if (mounted) {
        setState(() => _openError = context.l10n.hwOpenItemFailed);
      }
    } finally {
      if (mounted) setState(() => _openingItemId = null);
    }
  }

  IconData _itemIcon(String state) => switch (state) {
    'DONE' => Icons.check_circle_outline_rounded,
    'NEEDS_REVIEW' => Icons.refresh_rounded,
    'UNAVAILABLE' => Icons.block_rounded,
    _ => Icons.menu_book_outlined,
  };

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final detail = _detail;
    final nextItem = detail == null ? null : continueAssignmentItem(detail.items);

    return AppPage(
      title: detail?.assignment.title ?? t.hwStudentViewDetail,
      allowTwoLineTitle: true,
      contentMaxWidth: 760,
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 20),
      actions: [
        IconButton(
          tooltip: t.refresh,
          onPressed: _loading ? null : _load,
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_loading) ...[
            const LinearProgressIndicator(),
            const SizedBox(height: 10),
            BodyText(t.hwLoading),
          ] else if (_error != null) ...[
            Semantics(
              liveRegion: true,
              child: Notice(
                homeworkErrorMessage(context, _error!),
                color: scheme.error,
                icon: Icons.error_outline_rounded,
              ),
            ),
            const SizedBox(height: 10),
            AppButton(
              t.retry,
              icon: Icons.refresh_rounded,
              onPressed: _load,
            ),
          ] else if (_notFound || detail == null) ...[
            Semantics(
              liveRegion: true,
              child: Notice(
                t.hwUnavailable,
                color: scheme.error,
                icon: Icons.error_outline_rounded,
              ),
            ),
            const SizedBox(height: 10),
            AppButton(
              t.retry,
              icon: Icons.refresh_rounded,
              onPressed: _load,
            ),
          ] else ...[
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      Heading(detail.assignment.title, size: 18),
                      _hwPill(
                        context,
                        text: homeworkStatusLabel(
                          context,
                          detail.assignment.my.status,
                        ),
                        color: _statusColor(
                          context,
                          detail.assignment.my.status,
                        ),
                      ),
                    ],
                  ),
                  if (detail.assignment.teacherName?.isNotEmpty == true) ...[
                    const SizedBox(height: 6),
                    BodyText(
                      '${t.classTeacher}: ${detail.assignment.teacherName}',
                    ),
                  ],
                  const SizedBox(height: 6),
                  BodyText(
                    t.hwDueAt(formatHomeworkDueAt(detail.assignment.dueAt)),
                  ),
                  if (detail.assignment.my.activeSeconds > 0) ...[
                    const SizedBox(height: 4),
                    BodyText(
                      t.hwActiveTimeEstimate(
                        formatHomeworkActiveSeconds(
                          detail.assignment.my.activeSeconds,
                          minShort: t.hwMinShort,
                          secShort: t.hwSecShort,
                        ),
                      ),
                    ),
                  ],
                  if (detail.assignment.instructions?.isNotEmpty == true) ...[
                    const SizedBox(height: 10),
                    BodyText(
                      detail.assignment.instructions!,
                      color: scheme.onSurface,
                    ),
                  ],
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: LinearProgressIndicator(
                            value: detail.assignment.my.percent / 100,
                            minHeight: 8,
                            color: _statusColor(
                              context,
                              detail.assignment.my.status,
                            ),
                            backgroundColor: scheme.surfaceContainerHighest,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Text(
                        '${detail.assignment.my.percent}% · ${detail.assignment.my.done}/${detail.assignment.my.total}',
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w700,
                          color: scheme.onSurface,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  AppButton(
                    t.hwStudentContinue,
                    key: const Key('hw-continue-btn'),
                    icon: Icons.play_arrow_rounded,
                    busy: _openingItemId != null,
                    onPressed: nextItem == null || _openingItemId != null
                        ? null
                        : () => _openItem(nextItem),
                  ),
                ],
              ),
            ),
            if (_openError case final message?) ...[
              const SizedBox(height: 12),
              Semantics(
                liveRegion: true,
                child: Notice(
                  message,
                  color: scheme.error,
                  icon: Icons.error_outline_rounded,
                ),
              ),
            ],
            const SizedBox(height: 14),
            Semantics(
              header: true,
              child: Heading(t.hwStudentItemsTitle, size: 16),
            ),
            const SizedBox(height: 8),
            for (final item in detail.items) ...[
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Material(
                  color: item.state == 'UNAVAILABLE'
                      ? scheme.surfaceContainerLow
                      : scheme.surfaceContainerHigh,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                    side: BorderSide(color: scheme.outlineVariant),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    key: ValueKey('hw-item-${item.refId}'),
                    onTap: item.state == 'UNAVAILABLE' || _openingItemId != null
                        ? null
                        : () => _openItem(item),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 52),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        child: Row(
                          children: [
                            ExcludeSemantics(
                              child: Icon(
                                _itemIcon(item.state),
                                size: 20,
                                color: _itemStateColor(context, item.state),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                item.title,
                                style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                  color: item.state == 'UNAVAILABLE'
                                      ? scheme.onSurfaceVariant
                                      : scheme.onSurface,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            _hwPill(
                              context,
                              text: homeworkItemStateLabel(context, item.state),
                              color: _itemStateColor(context, item.state),
                            ),
                            if (item.state != 'UNAVAILABLE') ...[
                              const SizedBox(width: 6),
                              if (_openingItemId == item.refId)
                                const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              else
                                ExcludeSemantics(
                                  child: Icon(
                                    Icons.chevron_right_rounded,
                                    color: scheme.onSurfaceVariant,
                                  ),
                                ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

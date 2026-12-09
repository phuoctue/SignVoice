import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';

class LearningAssistantCard extends StatefulWidget {
  const LearningAssistantCard({
    super.key,
    required this.load,
    required this.onAction,
    this.initiallyCollapsed = false,
  });
  final bool initiallyCollapsed;
  final Future<LearningRecord> Function() load;
  final Future<void> Function(LearningRecord) onAction;
  @override
  State<LearningAssistantCard> createState() => _LearningAssistantCardState();
}

class _LearningAssistantCardState extends State<LearningAssistantCard> {
  LearningRecord? data;
  bool loading = true, failed = false, expanded = false;
  static const expansionKey = 'signvoice.assistant.expanded';
  Future<void> _restoreExpansion() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getBool(expansionKey);
      if (mounted) {
        setState(() => expanded = saved ?? !widget.initiallyCollapsed);
      }
      if (saved == null) await prefs.setBool(expansionKey, false);
    } catch (_) {}
  }

  Future<void> _toggle() async {
    setState(() => expanded = !expanded);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(expansionKey, expanded);
    } catch (_) {}
  }

  @override
  void initState() {
    super.initState();
    _load();
    _restoreExpansion();
  }

  Future<void> _load() async {
    setState(() {
      loading = true;
      failed = false;
    });
    try {
      final result = await widget.load();
      if (mounted) setState(() => data = result);
    } catch (_) {
      if (mounted) setState(() => failed = true);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  String _sentence(String text) =>
      RegExp(r'^[^.!?…]+[.!?…]?').firstMatch(text)?.group(0)?.trim() ?? '';

  (String, IconData) _actionStyle(String kind) => switch (kind) {
    'review' => ('Ôn đúng lúc', Icons.history_rounded),
    'practice' => ('Luyện ký hiệu', Icons.videocam_outlined),
    'lesson' => ('Tiếp tục bài học', Icons.menu_book_rounded),
    'goal' => ('Mục tiêu của bạn', Icons.flag_outlined),
    'explore' => ('Khám phá chủ đề', Icons.explore_outlined),
    _ => ('Nhìn lại tiến độ', Icons.insights_rounded),
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final weekly = data?['weekly'] as Map? ?? {};
    final actions = (data?['actions'] as List? ?? [])
        .whereType<Map>()
        .take(3)
        .toList();
    final text = '${weekly['text'] ?? ''}';
    final goal = RegExp(r'\b\d+/\d+\s+(?:từ|phút)').firstMatch(text)?.group(0);
    final trend = RegExp(r'(?:tăng|giảm) \d+ (?:từ|phút)')
        .firstMatch(text)
        ?.group(0);
    final stats = [
      goal,
      trend,
      RegExp(r'\b\d+ từ đến hạn').firstMatch(text)?.group(0),
    ].whereType<String>().toList();
    if (stats.length < 3) stats.add('${actions.length} gợi ý');
    if (stats.length < 2) {
      final review = actions.where((a) => a['kind'] == 'review').firstOrNull;
      final lesson = actions.where((a) => a['kind'] == 'lesson').firstOrNull;
      if (review?['count'] != null) {
        stats.add('${review!['count']} từ cần ôn');
      } else if (lesson?['lesson'] != null) {
        stats.add('Bài ${lesson!['lesson']}');
      } else {
        final goalAction = actions
            .where((a) => a['kind'] == 'goal')
            .firstOrNull;
        final goalStat = RegExp(r'\b\d+/\d+\s+(?:từ|phút)')
            .firstMatch('${goalAction?['detail'] ?? ''}')
            ?.group(0);
        if (goalStat != null) stats.add(goalStat);
      }
    }
    final summary =
        goal != null && trend != null && _sentence(text).contains(',')
        ? '${_sentence(text).split(',').first}.'
        : _sentence(text);
    final complete =
        actions.isEmpty ||
        (actions.every(
              (a) => !['review', 'practice', 'lesson'].contains(a['kind']),
            ) &&
            actions.any(
              (a) =>
                  a['kind'] == 'goal' &&
                  RegExp(
                    r'còn 0|đã đạt mục tiêu',
                    caseSensitive: false,
                  ).hasMatch('${a['detail']}'),
            ));
    final small = theme.textTheme.bodySmall?.copyWith(
      color: scheme.onSurfaceVariant,
      height: 1.5,
    );
    Widget heading(String title) => Semantics(
      header: true,
      child: Text(
        title,
        style: theme.textTheme.labelLarge?.copyWith(
          color: scheme.onSurfaceVariant,
        ),
      ),
    );
    Widget skeleton(double width, double height) => Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(6),
      ),
    );
    return AppCard(
      key: const ValueKey('learning-assistant'),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            button: true,
            expanded: expanded,
            child: InkWell(
              onTap: _toggle,
              borderRadius: BorderRadius.circular(12),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Row(
                    children: [
                      Icon(
                        Icons.auto_awesome_outlined,
                        color: scheme.primary,
                        size: 22,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Trợ lý học tập',
                              style: theme.textTheme.titleSmall?.copyWith(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            Text(
                              loading
                                  ? 'Đang chuẩn bị kế hoạch học…'
                                  : actions
                                        .map(
                                          (a) => a['kind'] == 'review'
                                              ? 'Ôn ${a['count'] ?? ''} từ đến hạn'
                                              : RegExp(
                                                      r'còn \d+ từ[^.!]*',
                                                      caseSensitive: false,
                                                    )
                                                    .firstMatch(
                                                      '${a['detail']}',
                                                    )
                                                    ?.group(0),
                                        )
                                        .whereType<String>()
                                        .join(' · '),
                              style: small,
                            ),
                          ],
                        ),
                      ),
                      AnimatedRotation(
                        turns: expanded ? .5 : 0,
                        duration: MediaQuery.disableAnimationsOf(context)
                            ? Duration.zero
                            : const Duration(milliseconds: 180),
                        child: const Icon(Icons.expand_more),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          _AssistantExpansion(
            child: expanded
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              weekly['source'] == 'ai'
                                  ? 'Nhận xét có AI hỗ trợ'
                                  : 'Tổng hợp từ dữ liệu học tập',
                              style: small,
                            ),
                          ),
                          IconButton(
                            tooltip: 'Cập nhật',
                            onPressed: loading ? null : _load,
                            icon: const Icon(Icons.refresh_rounded),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      if (loading)
                        Semantics(
                          liveRegion: true,
                          child: Column(
                            children: [
                              // Keep a readable status alongside the decorative skeleton.
                              Text('Đang chuẩn bị kế hoạch học…', style: small),
                              for (var i = 0; i < 3; i++)
                                Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 14,
                                  ),
                                  child: Row(
                                    children: [
                                      skeleton(28, 28),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            FractionallySizedBox(
                                              widthFactor: .65,
                                              child: skeleton(
                                                double.infinity,
                                                12,
                                              ),
                                            ),
                                            const SizedBox(height: 8),
                                            skeleton(double.infinity, 12),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        ),
                      if (failed)
                        Semantics(
                          liveRegion: true,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Chưa tải được trợ lý học tập. Hãy thử lại.',
                                style: small,
                              ),
                              TextButton(
                                onPressed: _load,
                                style: TextButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                ),
                                child: const Text('Thử lại'),
                              ),
                            ],
                          ),
                        ),
                      if (!loading && !failed && data != null) ...[
                        heading('Hôm nay nên làm'),
                        if (complete)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Icon(
                                  Icons.check_circle_outline_rounded,
                                  color: scheme.primary,
                                  size: 22,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    'Hôm nay bạn đã hoàn thành mục tiêu!',
                                    style: theme.textTheme.bodyMedium,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        for (final (index, action) in actions.indexed) ...[
                          if (index > 0) const Divider(height: 1),
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: LayoutBuilder(
                              builder: (context, constraints) {
                                final (title, icon) = _actionStyle(
                                  '${action['kind']}',
                                );
                                final button = TextButton(
                                  onPressed: () => widget.onAction(
                                    LearningRecord.from(action),
                                  ),
                                  style: TextButton.styleFrom(
                                    minimumSize: const Size(48, 48),
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 14,
                                      vertical: 10,
                                    ),
                                    foregroundColor: scheme.primary,
                                    backgroundColor: scheme.primary.withValues(
                                      alpha: .1,
                                    ),
                                    shape: const StadiumBorder(),
                                  ),
                                  child: Text(
                                    '${action['label']}',
                                    textAlign: TextAlign.center,
                                  ),
                                );
                                final copy = Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      title,
                                      style: theme.textTheme.bodyMedium
                                          ?.copyWith(
                                            fontWeight: FontWeight.w600,
                                          ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text('${action['detail']}', style: small),
                                  ],
                                );
                                final stacked =
                                    constraints.maxWidth < 600 ||
                                    MediaQuery.textScalerOf(context).scale(14) >
                                        20;
                                return Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Padding(
                                      padding: const EdgeInsets.only(top: 3),
                                      child: Icon(
                                        icon,
                                        color: scheme.primary,
                                        size: 20,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: stacked
                                          ? Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                copy,
                                                const SizedBox(height: 8),
                                                button,
                                              ],
                                            )
                                          : Row(
                                              children: [
                                                Expanded(child: copy),
                                                const SizedBox(width: 16),
                                                ConstrainedBox(
                                                  constraints:
                                                      const BoxConstraints(
                                                        maxWidth: 240,
                                                      ),
                                                  child: button,
                                                ),
                                              ],
                                            ),
                                    ),
                                  ],
                                );
                              },
                            ),
                          ),
                        ],
                        const Divider(height: 16),
                        heading('Tuần này'),
                        const SizedBox(height: 6),
                        Text(summary, style: small),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final stat in stats)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: scheme.surfaceContainerHighest,
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Text(
                                  stat,
                                  style: theme.textTheme.labelSmall,
                                ),
                              ),
                          ],
                        ),
                      ],
                    ],
                  )
                : const SizedBox(width: double.infinity),
          ),
        ],
      ),
    );
  }
}

class _AssistantExpansion extends StatelessWidget {
  const _AssistantExpansion({required this.child});
  final Widget child;

  @override
  // Zero-duration AnimatedSize can invalidate its own layout during expansion.
  Widget build(BuildContext context) => MediaQuery.disableAnimationsOf(context)
      ? child
      : AnimatedSize(
          duration: const Duration(milliseconds: 200),
          alignment: Alignment.topCenter,
          child: child,
        );
}

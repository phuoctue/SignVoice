import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../services/api/user_error.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';
import 'topic_practice_screen.dart';
import 'sentence_mistakes_section.dart';

class MistakesScreen extends StatefulWidget {
  const MistakesScreen({super.key, required this.service});
  final LearningService service;
  @override
  State<MistakesScreen> createState() => _MistakesScreenState();
}

class _MistakesScreenState extends State<MistakesScreen> {
  MistakesPage? data;
  bool loading = true, opening = false, unresolvedOnly = true;
  String? error, practiceError;
  int page = 1, request = 0;
  List<Map<String, dynamic>> get visible =>
      data?.items
          .where((row) => !unresolvedOnly || row['resolved'] == false)
          .toList() ??
      [];
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final ticket = ++request;
    setState(() {
      loading = true;
      error = null;
      practiceError = null;
    });
    try {
      final result = await widget.service.mistakes(page: page);
      if (mounted && ticket == request) setState(() => data = result);
    } catch (_) {
      if (mounted && ticket == request) {
        setState(() => error = 'Chưa tải được sổ lỗi. Hãy thử lại.');
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  Future<void> practice() async {
    if (opening || visible.isEmpty) return;
    final ids = visible.map((row) => row['entryId'] as String).toList();
    setState(() {
      opening = true;
      practiceError = null;
    });
    try {
      final session = await widget.service.startMistakesPractice(
        entryIds: ids,
        limit: ids.length,
      );
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => TopicPracticeScreen(
            topicId: '',
            page: 1,
            service: widget.service,
            initialSession: session,
            mistakesEntryIds: ids,
          ),
        ),
      );
      if (mounted) await load();
    } catch (e) {
      if (mounted) {
        setState(
          () => practiceError = userError(
            e,
            fallback: 'Chưa mở được bài luyện. Hãy tải lại sổ lỗi và thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => opening = false);
    }
  }

  @override
  Widget build(BuildContext context) => AppPage(
    title: 'Sổ lỗi',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Các từ đã trả lời sai trong ${data?.windowDays ?? 90} ngày gần nhất.',
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final value in [(true, 'Chưa khắc phục'), (false, 'Tất cả')])
              ChoiceChip(
                label: Text(value.$2),
                selected: unresolvedOnly == value.$1,
                padding: const EdgeInsets.symmetric(vertical: 12),
                materialTapTargetSize: MaterialTapTargetSize.padded,
                onSelected: opening
                    ? null
                    : (_) => setState(() => unresolvedOnly = value.$1),
              ),
          ],
        ),
        const SizedBox(height: 12),
        if (loading)
          const Center(
            child: CircularProgressIndicator(semanticsLabel: 'Đang tải sổ lỗi'),
          )
        else if (error != null)
          NotebookError(message: error!, onRetry: load)
        else if (data != null) ...[
          Text('${data!.total} từ · ${data!.unresolved} chưa khắc phục'),
          const SizedBox(height: 8),
          if (data!.total == 0)
            const Text('Chưa có từ nào trong sổ lỗi.')
          else if (visible.isEmpty)
            const Text(
              'Không có từ phù hợp trên trang này. Hãy chọn trang khác hoặc xem tất cả.',
            ),
          for (final row in visible)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      row['word'] as String,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 4),
                    Text('Chủ đề: ${row['topicName']}'),
                    Text(
                      'Sai ${row['misses']}/${row['attempts']} lượt · ${row['missRate']}%',
                    ),
                    Text(
                      'Lần sai gần nhất: ${DateFormat('dd/MM/yyyy HH:mm').format(DateTime.parse(row['lastWrongAt'] as String).toLocal())}',
                    ),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Chip(
                        label: Text(
                          row['resolved'] == true
                              ? 'Đã khắc phục'
                              : 'Cần ôn thêm',
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (visible.isNotEmpty) ...[
            Text('Luyện ${visible.length} từ đang hiển thị trên trang này.'),
            const SizedBox(height: 8),
            FilledButton(
              style: notebookButtonStyle,
              onPressed: opening ? null : practice,
              child: Text(opening ? 'Đang mở bài luyện…' : 'Luyện các từ này'),
            ),
          ],
          if (practiceError != null) ...[
            const SizedBox(height: 8),
            Semantics(liveRegion: true, child: Text(practiceError!)),
            TextButton(
              style: notebookButtonStyle,
              onPressed: opening ? null : load,
              child: const Text('Tải lại sổ lỗi'),
            ),
          ],
          const SizedBox(height: 12),
          NotebookPager(
            page: page,
            pages: data!.pagination.totalPages,
            onPage: opening
                ? null
                : (value) {
                    page = value;
                    load();
                  },
          ),
        ],
        SentenceMistakesSection(service: widget.service),
      ],
    ),
  );
}

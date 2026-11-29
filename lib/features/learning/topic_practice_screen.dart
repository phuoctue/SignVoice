import 'dart:math';

import 'package:flutter/material.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_widgets.dart';
import 'practice_model.dart';

typedef PracticeSubmission = ({String id, List<PracticeResult> results});

class TopicPracticeScreen extends StatefulWidget {
  const TopicPracticeScreen({
    super.key,
    required this.questions,
    required this.media,
    required this.save,
    this.pending,
    this.coverageNotice,
  });

  final List<PracticeQuestion> questions;
  final Map<String, LearningRecord> media;
  final Future<LearningRecord> Function(PracticeSubmission) save;
  final PracticeSubmission? pending;
  final String? coverageNotice;

  @override
  State<TopicPracticeScreen> createState() => _TopicPracticeScreenState();
}

class _TopicPracticeScreenState extends State<TopicPracticeScreen> {
  late final queue = [...widget.questions];
  final results = <String, PracticeResult>{};
  final scroll = ScrollController();
  late final String practiceId = widget.pending?.id ?? _newPracticeId();
  PracticeSummary? summary;
  LearningRecord? saved;
  int cursor = 0;
  int? selection;
  bool checked = false, saving = false;

  String _newPracticeId() {
    final random = Random.secure();
    return 'prac_${List.generate(16, (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0')).join()}';
  }

  @override
  void initState() {
    super.initState();
    if (widget.pending case final pending?) {
      summary = summarizePracticeResults(pending.results);
    }
  }

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  void check(PracticeQuestion question) {
    if (checked || selection == null) return;
    final id = question.target.id;
    setState(() {
      checked = true;
      results[id] = PracticeResult(
        id,
        question.direction,
        correct: selection == question.correctIndex,
        attempts: (results[id]?.attempts ?? 0) + 1,
      );
    });
  }

  void retry({bool atEnd = false}) {
    setState(() {
      if (atEnd) {
        final remaining = retryIncorrectQuestions(queue.sublist(cursor), [
          queue[cursor].target.id,
        ]);
        queue.replaceRange(cursor, queue.length, remaining);
      }
      checked = false;
      selection = null;
    });
    top();
  }

  void top() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && scroll.hasClients) scroll.jumpTo(0);
  });

  void advance() {
    if (cursor + 1 == queue.length) {
      setState(() => summary = summarizePracticeResults(results.values));
      top();
      submit();
      return;
    }
    setState(() {
      cursor++;
      checked = false;
      selection = null;
    });
    top();
  }

  Future<void> submit() async {
    if (saving || saved != null) return;
    setState(() => saving = true);
    try {
      final result = await widget.save((
        id: practiceId,
        results: summary!.payload,
      ));
      if (mounted) setState(() => saved = result);
    } catch (_) {
      // The same submission stays available for retry.
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget video(PracticeWord word, String label) => LearningWordContent(
    {...widget.media[word.id]!, 'word': label},
    key: ValueKey('practice-video-${queue[cursor].target.id}-${word.id}'),
    showMeaning: false,
    hideQuizLabels: true,
    showFrames: false,
    previewHeight: 176,
  );

  List<Widget> questionView(PracticeQuestion question) {
    final wordToVideo = question.direction == PracticeDirection.wordToVideo;
    final selected = selection;
    final isCorrect = selection == question.correctIndex;
    final canRetry = (results[question.target.id]?.attempts ?? 0) < 5;
    final colors = Theme.of(context).colorScheme;
    return [
      Semantics(
        header: true,
        child: Heading('Câu ${cursor + 1} / ${queue.length}', size: 18),
      ),
      const SizedBox(height: 8),
      LinearProgressIndicator(value: (cursor + 1) / queue.length),
      if (widget.coverageNotice case final notice?) ...[
        const SizedBox(height: 8),
        BodyText(notice),
      ],
      const SizedBox(height: 16),
      if (wordToVideo) ...[
        const BodyText('Chọn video thể hiện từ sau'),
        const SizedBox(height: 4),
        Heading(question.target.label, size: 24),
      ] else ...[
        const Heading('Ký hiệu này có nghĩa là gì?', size: 24),
        const SizedBox(height: 12),
        video(question.target, 'câu hỏi'),
      ],
      const SizedBox(height: 12),
      for (final (index, choice) in question.choices.indexed)
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Semantics(
            selected: selection == index,
            child: OutlinedButton(
              key: ValueKey('practice-choice-$index'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 48),
                alignment: Alignment.centerLeft,
                backgroundColor: selected == index
                    ? colors.primaryContainer
                    : null,
                foregroundColor: selected == index
                    ? colors.onPrimaryContainer
                    : null,
                disabledBackgroundColor: selected == index
                    ? colors.primaryContainer
                    : null,
                disabledForegroundColor: selected == index
                    ? colors.onPrimaryContainer
                    : null,
              ),
              onPressed: checked
                  ? null
                  : () => setState(() => selection = index),
              child: Text(
                wordToVideo
                    ? 'Video ${String.fromCharCode(65 + index)}'
                    : choice.label,
              ),
            ),
          ),
        ),
      if (wordToVideo && selected != null) ...[
        const SizedBox(height: 8),
        video(
          question.choices[selected],
          'lựa chọn ${String.fromCharCode(65 + selected)}',
        ),
      ],
      const SizedBox(height: 12),
      if (!checked)
        AppButton(
          'Kiểm tra',
          onPressed: selection == null ? null : () => check(question),
        )
      else ...[
        Semantics(
          liveRegion: true,
          child: Notice(
            isCorrect
                ? 'Chính xác!'
                : canRetry
                ? 'Chưa đúng. Hãy quan sát ký hiệu và thử lại.'
                : 'Chưa đúng sau 5 lần thử. Bạn có thể chuyển sang câu khác.',
          ),
        ),
        const SizedBox(height: 12),
        if (isCorrect)
          AppButton(
            cursor + 1 == queue.length ? 'Xem kết quả' : 'Câu tiếp theo',
            onPressed: advance,
          )
        else ...[
          if (canRetry) ...[
            AppButton('Thử lại câu này', onPressed: retry),
            if (cursor + 1 < queue.length)
              TextButton(
                onPressed: () => retry(atEnd: true),
                child: const Text('Xếp cuối lượt'),
              ),
          ],
          TextButton(onPressed: advance, child: const Text('Bỏ qua câu này')),
        ],
      ],
    ];
  }

  List<Widget> resultView(PracticeSummary summary) {
    final updates = (saved?['updated'] as List? ?? []).whereType<Map>();
    final promoted = updates.where((row) => row['promoted'] == true).length;
    final needsReview = updates.where((row) => row['stage'] == 'REVIEW').length;
    return [
      Semantics(
        header: true,
        child: const Heading('Kết quả luyện tập', size: 24),
      ),
      const SizedBox(height: 12),
      AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Heading(
              '${summary.score} / ${summary.total} từ đúng ngay lần đầu',
              size: 20,
            ),
            const SizedBox(height: 8),
            const BodyText(
              'Từ đang học được ghi nhớ khi trả lời đúng ngay lần đầu.',
            ),
            if (promoted > 0) BodyText('$promoted từ chuyển sang Đã nhớ.'),
            if (needsReview > 0) BodyText('$needsReview từ vẫn Cần ôn.'),
          ],
        ),
      ),
      const SizedBox(height: 12),
      if (saving)
        Semantics(
          liveRegion: true,
          child: const Notice('Đang lưu kết quả luyện tập…'),
        )
      else if (saved == null) ...[
        Semantics(
          liveRegion: true,
          child: const Notice(
            'Chưa lưu được kết quả. Điểm được giữ lại để bạn thử lưu lại.',
          ),
        ),
        const SizedBox(height: 12),
        AppButton('Thử lưu lại', onPressed: submit),
      ] else ...[
        Semantics(
          liveRegion: true,
          child: const Notice('Đã lưu kết quả luyện tập.'),
        ),
        const SizedBox(height: 12),
        AppButton(
          'Tiếp tục học',
          onPressed: () => Navigator.pop(context, true),
        ),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !saving,
    child: AppPage(
      title: 'Luyện tập',
      contentMaxWidth: 650,
      onBack: () {
        if (!saving) Navigator.pop(context);
      },
      scroll: false,
      padding: EdgeInsets.zero,
      child: SingleChildScrollView(
        controller: scroll,
        padding: pageInsets(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: summary == null
              ? questionView(queue[cursor])
              : resultView(summary!),
        ),
      ),
    ),
  );
}

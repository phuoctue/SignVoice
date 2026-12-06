import 'camera_practice/coach.dart';

import 'package:flutter/material.dart';

import '../../services/api/api_client.dart';

typedef SupportLoader = Future<Map<String, dynamic>> Function(
  String path,
  Map<String, dynamic> body,
);
Future<Map<String, dynamic>> loadLearningSupport(
  String path,
  Map<String, dynamic> body,
) async {
  final response = await ApiClient.instance
      .post('/learning/support/$path', body: body)
      .timeout(const Duration(milliseconds: 6500));
  return Map<String, dynamic>.from(response['data'] as Map);
}

String supportTip(List<String> reasons) => reasons.contains('LOW_FPS')
    ? 'Tốc độ khung hình thấp; hãy đóng bớt ứng dụng và tăng ánh sáng phía trước.'
    : reasons.any(
        (r) => [
          'HAND_GAP',
          'OUT_OF_FRAME',
          'HAND_COVERAGE',
          'NO_HANDS',
        ].contains(r),
      )
    ? 'Hãy giữ tay trong khung hình suốt động tác rồi thử lại.'
    : 'Hãy xem lại video mẫu ở tốc độ chậm rồi thử lại.';
const tutorSuggestions = <String, String>{
  'difference': 'Khác từ cùng chủ đề chỗ nào?',
  'example': 'Cho ví dụ câu dùng từ này',
  'memory': 'Mẹo nhớ ký hiệu này',
  'usage': 'Từ này dùng khi nào?',
  'related': 'Từ trái nghĩa hoặc gần nghĩa?',
  'quick': 'Ghi nhớ trong 30 giây bằng cách nào?',
};

class LearningAttemptAdvice extends StatefulWidget {
  const LearningAttemptAdvice({
    super.key,
    required this.word,
    required this.reasons,
    this.bestScore,
    this.components,
    this.previousComponents,
    this.adviceVariant = 0,
    this.loader = loadLearningSupport,
  });
  final String word;
  final List<String> reasons;
  final double? bestScore;
  final Map<String, dynamic>? components, previousComponents;
  final int adviceVariant;
  final SupportLoader loader;
  @override
  State<LearningAttemptAdvice> createState() => _LearningAttemptAdviceState();
}

class _LearningAttemptAdviceState extends State<LearningAttemptAdvice> {
  late final Future<Map<String, dynamic>> answer;
  @override
  void initState() {
    super.initState();
    answer = widget
        .loader('coach', {
          'word': widget.word,
          if (widget.components?.isNotEmpty == true) 'components': widget.components,
          if (widget.previousComponents != null)
            'previousComponents': widget.previousComponents,
          'adviceVariant': widget.adviceVariant,
          'reasons': widget.reasons.take(12).toList(),
          if (widget.bestScore != null) 'bestScore': widget.bestScore,
        })
        .timeout(const Duration(milliseconds: 6500))
        .catchError(
          (_) => <String, dynamic>{
            'text': widget.components?.isNotEmpty != true
                ? supportTip(widget.reasons)
                : componentAdvice(
                    widget.components!,
                    previous: widget.previousComponents,
                    variant: widget.adviceVariant,
                    reasons: widget.reasons,
                  ),
            'source': 'rules',
          },
        );
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(14),
      child: Semantics(
        liveRegion: true,
        child: FutureBuilder<Map<String, dynamic>>(
          future: answer,
          builder: (context, snapshot) {
            final data = snapshot.data;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Lời khuyên',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                if (data == null)
                  const LinearProgressIndicator(
                    semanticsLabel: 'Đang chuẩn bị lời khuyên',
                  )
                else ...[
                  Text(
                    data['source'] == 'ai' ? 'AI' : 'Gợi ý theo dữ liệu',
                    style: Theme.of(context).textTheme.labelSmall,
                  ),
                  Text('${data['text']}'),
                ],
              ],
            );
          },
        ),
      ),
    ),
  );
}

class SignTutorButton extends StatelessWidget {
  const SignTutorButton({
    super.key,
    required this.entryId,
    required this.word,
    this.definition = '',
    this.example = '',
    this.topic = '',
    this.siblings = const [],
    this.loader = loadLearningSupport,
  });
  final String entryId, word;
  final String definition, example;
  final String topic;
  final List<Map<String, String>> siblings;
  final SupportLoader loader;
  @override
  Widget build(BuildContext context) => FilledButton.tonalIcon(
    style: FilledButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      shape: const StadiumBorder(),
    ),
    icon: const Icon(Icons.auto_awesome_outlined, size: 18),
    label: const Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(child: Text('Hỏi trợ lý', style: TextStyle(fontSize: 12))),
        SizedBox(width: 8),
        Text('• AI', style: TextStyle(fontSize: 10)),
      ],
    ),
    onPressed: () => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * .9,
      ),
      builder: (context) => _TutorSheet(
        entryId: entryId,
        word: word,
        definition: definition,
        example: example,
        loader: loader,
        topic: topic,
        siblings: siblings,
      ),
    ),
  );
}

class _TutorSheet extends StatefulWidget {
  const _TutorSheet({
    required this.entryId,
    required this.word,
    required this.loader,
    required this.definition,
    required this.example,
    required this.topic,
    required this.siblings,
  });
  final String entryId, word;
  final String definition, example;
  final String topic;
  final List<Map<String, String>> siblings;
  final SupportLoader loader;
  @override
  State<_TutorSheet> createState() => _TutorSheetState();
}

class _TutorSheetState extends State<_TutorSheet> {
  final question = TextEditingController();
  bool busy = false;
  Map<String, dynamic>? answer;
  @override
  void dispose() {
    question.dispose();
    super.dispose();
  }

  Future<void> ask(Map<String, dynamic> body) async {
    setState(() {
      busy = true;
      answer = null;
    });
    try {
      final value = await widget
          .loader('entries/${widget.entryId}/tutor', body)
          .timeout(const Duration(milliseconds: 6500));
      if (mounted) {
        setState(() => answer = value);
      }
    } catch (_) {
      if (mounted) {
        setState(() => answer = {'text': _fallback(body), 'source': 'rules'});
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  String _fallback(Map<String, dynamic> body) {
    final meaning = widget.definition.trim();
    final word = widget.word;
    if (body['question'] case final String query) {
      final tokens = query
          .toLowerCase()
          .split(RegExp(r'\s+'))
          .where((t) => t.length > 2);
      final matches =
          [
                {'word': word, 'definition': meaning},
                ...widget.siblings,
              ]
              .where(
                (r) => tokens.any(
                  (t) => '${r['word']} ${r['definition']}'
                      .toLowerCase()
                      .contains(t),
                ),
              )
              .take(2);
      if (matches.isNotEmpty) {
        return matches
            .map((r) => '“${r['word']}”: ${r['definition']}')
            .join(' ');
      }
    }
    return switch (body['suggested']) {
      'example' =>
        widget.example.trim().isNotEmpty
            ? widget.example
            : meaning.isNotEmpty
            ? 'Từ điển chưa lưu câu ví dụ. Để luyện nghĩa, hoàn thành câu: “$word” có nghĩa là $meaning'
            : 'Chưa có câu ví dụ; hãy nhờ giáo viên cung cấp một câu đúng ngữ cảnh.',
      'difference' =>
        widget.siblings.isNotEmpty
            ? [
                '“$word”: $meaning',
                ...widget.siblings
                    .take(2)
                    .map((r) => '“${r['word']}”: ${r['definition']}'),
              ].join(' ')
            : 'Chưa tải được nghĩa từ cùng chủ đề để so sánh. ${meaning.isNotEmpty ? '“$word”: $meaning' : 'Hãy mở từ điển để đối chiếu nghĩa.'}',
      'memory' =>
        'Gắn “$word” với ${widget.topic.isNotEmpty ? 'chủ đề ${widget.topic}' : 'một tình huống quen thuộc'}. ${meaning.isNotEmpty ? 'Tự nhắc: $meaning ' : ''}Xem mẫu, luyện với camera rồi ôn lại vào ngày mai.',
      'related' =>
        'Chưa tải được từ gần nghĩa hoặc trái nghĩa của “$word”. Hãy đối chiếu trong từ điển; cùng chủ đề không có nghĩa là đồng nghĩa.',
      'quick' =>
        'Trong 30 giây: đọc nghĩa “$word” (10 giây), xem mẫu (10 giây), che mẫu và nhớ lại (10 giây). Ôn lại vào ngày mai.',
      _ => meaning.isNotEmpty ? '“$word” dùng với nghĩa: $meaning' : 'Chưa tìm thấy dữ liệu khớp câu hỏi; hãy mở từ điển hoặc xem video mẫu.',
    };
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(
      16,
      16,
      16,
      16 + MediaQuery.viewInsetsOf(context).bottom,
    ),
    child: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Hỏi về “${widget.word}”',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              IconButton(
                tooltip: 'Đóng trợ lý',
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                onPressed: () => Navigator.pop(context),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const Text(
            'Trả lời theo từ điển. Xem video mẫu để quan sát cách thực hiện.',
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final item in tutorSuggestions.entries)
                ActionChip(
                  label: Text(item.value),
                  onPressed: busy ? null : () => ask({'suggested': item.key}),
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            controller: question,
            maxLength: 200,
            maxLines: 2,
            decoration: const InputDecoration(
              labelText: 'Câu hỏi về từ đang học',
              border: OutlineInputBorder(),
            ),
          ),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: busy
                ? null
                : () {
                    if (question.text.trim().isNotEmpty) {
                      ask({'question': question.text.trim()});
                    }
                  },
            child: const Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.send_rounded, size: 18),
                SizedBox(width: 8),
                Text('Gửi câu hỏi'),
              ],
            ),
          ),
          Semantics(
            liveRegion: true,
            child: busy
                ? const LinearProgressIndicator(
                    semanticsLabel: 'Đang tìm câu trả lời',
                  )
                : answer == null
                ? const SizedBox.shrink()
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        answer!['source'] == 'ai'
                            ? 'Nguồn: AI'
                            : 'Nguồn: từ điển',
                      ),
                      Text('${answer!['text']}'),
                    ],
                  ),
          ),
        ],
      ),
    ),
  );
}

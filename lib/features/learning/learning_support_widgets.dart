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
};

class LearningAttemptAdvice extends StatefulWidget {
  const LearningAttemptAdvice({
    super.key,
    required this.word,
    required this.reasons,
    this.bestScore,
    this.loader = loadLearningSupport,
  });
  final String word;
  final List<String> reasons;
  final double? bestScore;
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
          'reasons': widget.reasons.take(12).toList(),
          if (widget.bestScore != null) 'bestScore': widget.bestScore,
        })
        .timeout(const Duration(milliseconds: 6500))
        .catchError(
          (_) => <String, dynamic>{
            'text': supportTip(widget.reasons),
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
                  Text(
                    '${data['text']}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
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
    this.loader = loadLearningSupport,
  });
  final String entryId, word;
  final String definition, example;
  final SupportLoader loader;
  @override
  Widget build(BuildContext context) => OutlinedButton.icon(
    style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
    icon: const Icon(Icons.chat_bubble_outline),
    label: const Text('Hỏi trợ lý'),
    onPressed: () => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (context) => _TutorSheet(
        entryId: entryId,
        word: word,
        definition: definition,
        example: example,
        loader: loader,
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
  });
  final String entryId, word;
  final String definition, example;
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
        setState(
          () => answer = {
            'text':
                body['suggested'] == 'example' &&
                    widget.example.trim().isNotEmpty
                ? widget.example
                : body['suggested'] == 'usage' &&
                      widget.definition.trim().isNotEmpty
                ? widget.definition
                : body['suggested'] == 'memory'
                ? 'Hãy liên hệ nghĩa của từ với tình huống sử dụng rồi xem lại video mẫu.'
                : 'Mình chưa có thông tin về phần này, bạn hãy xem video mẫu.',
            'source': 'rules',
          },
        );
      }
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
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
          for (final item in tutorSuggestions.entries)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                ),
                onPressed: busy ? null : () => ask({'suggested': item.key}),
                child: Text(item.value),
              ),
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
            child: const Text('Gửi câu hỏi'),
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
                        answer!['source'] == 'ai' ? 'AI' : 'Gợi ý theo dữ liệu',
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

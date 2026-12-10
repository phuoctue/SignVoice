import '../../l10n/l10n.dart';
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

String supportTip(List<String> reasons, {BuildContext? context}) =>
    reasons.contains('LOW_FPS')
    ? (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
          .learnFrameRateIsLowCloseOtherApps
    : reasons.any(
        (r) => [
          'HAND_GAP',
          'OUT_OF_FRAME',
          'HAND_COVERAGE',
          'NO_HANDS',
        ].contains(r),
      )
    ? (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
          .learnKeepYourHandsInTheFrameThroughout
    : (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
          .learnReviewTheSampleVideoSlowlyThenTry;
Map<String, String> tutorSuggestions(AppLocalizations copy) => <String, String>{
  'difference': copy.learnHowIsItDifferentFromWordsIn,
  'example': copy.learnGiveAnExampleSentenceUsingThisWord,
  'memory': copy.learnTipsToRememberThisSign,
  'usage': copy.learnWhenIsThisWordUsed,
  'related': copy.learnRelatedOrOppositeWords,
  'quick': copy.learnHowCanIRememberItIn30,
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
          if (widget.components?.isNotEmpty == true)
            'components': widget.components,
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
                ? mounted
                      ? supportTip(widget.reasons, context: context)
                      : supportTip(widget.reasons)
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
                Text(
                  context.l10n.learnAdvice,
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                if (data == null)
                  LinearProgressIndicator(
                    semanticsLabel: context.l10n.learnPreparingAdvice,
                  )
                else ...[
                  Text(
                    data['source'] == 'ai'
                        ? 'AI'
                        : context.l10n.learnDataBasedSuggestions,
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

class SignTutorButton extends StatefulWidget {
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
  State<SignTutorButton> createState() => _SignTutorButtonState();
}

class _SignTutorButtonState extends State<SignTutorButton> {
  late final conversation = _TutorConversation(widget);

  @override
  void dispose() {
    conversation.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FloatingActionButton(
    heroTag: null,
    shape: const CircleBorder(),
    tooltip: context.l10n.learnAskAssistant,
    child: const Icon(Icons.chat_bubble_outline_rounded),
    onPressed: () {
      conversation.copy = context.l10n;
      final size = MediaQuery.sizeOf(context);
      if (size.width >= 840) {
        showGeneralDialog<void>(
          context: context,
          barrierDismissible: true,
          barrierLabel: context.l10n.learnCloseAssistant,
          pageBuilder: (context, _, _) => Align(
            alignment: Alignment.centerRight,
            child: SizedBox(
              width: 420,
              height: double.infinity,
              child: Material(
                child: SafeArea(child: _TutorSheet(conversation)),
              ),
            ),
          ),
        );
      } else {
        showModalBottomSheet<void>(
          context: context,
          isScrollControlled: true,
          useSafeArea: true,
          showDragHandle: true,
          builder: (context) => Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.viewInsetsOf(context).bottom,
            ),
            child: SizedBox(
              height: (size.height * .75).clamp(
                0,
                size.height - MediaQuery.viewInsetsOf(context).bottom,
              ),
              child: _TutorSheet(conversation),
            ),
          ),
        );
      }
    },
  );
}

class _TutorMessage {
  _TutorMessage(
    this.text, {
    this.user = false,
    this.source,
    this.retryBody,
    this.error,
  });
  final String text;
  final bool user;
  final String? source, error;
  final Map<String, dynamic>? retryBody;
}

// Owned by the lesson launcher so closing the panel does not discard the chat.
class _TutorConversation extends ChangeNotifier {
  _TutorConversation(this.widget);
  final SignTutorButton widget;
  AppLocalizations copy = lookupAppLocalizations(const Locale('vi'));
  final messages = <_TutorMessage>[];
  bool busy = false, _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  Future<void> ask(Map<String, dynamic> body, {_TutorMessage? retry}) async {
    if (busy || _disposed) return;
    if (retry != null) {
      messages.remove(retry);
    } else {
      messages.add(
        _TutorMessage(
          '${body['question'] ?? tutorSuggestions(copy)[body['suggested']]}',
          user: true,
        ),
      );
    }
    busy = true;
    notifyListeners();
    try {
      final value = await widget
          .loader('entries/${widget.entryId}/tutor', body)
          .timeout(const Duration(milliseconds: 6500));
      if (!_disposed) {
        messages.add(
          _TutorMessage('${value['text']}', source: '${value['source']}'),
        );
      }
    } catch (error) {
      if (!_disposed) {
        messages.add(
          _TutorMessage(
            _fallback(body),
            source: 'rules',
            retryBody: body,
            error: copy.learnUnableToConnectToTheAssistantYou,
          ),
        );
      }
    } finally {
      busy = false;
      if (!_disposed) notifyListeners();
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
            ? copy.learnNoExampleSentenceIsSavedToPractise(word, meaning)
            : copy.learnNoExampleSentenceYetAskYourTeacher,
      'difference' =>
        widget.siblings.isNotEmpty
            ? [
                '“$word”: $meaning',
                ...widget.siblings
                    .take(2)
                    .map((r) => '“${r['word']}”: ${r['definition']}'),
              ].join(' ')
            : copy.learnUnableToLoadMeaningsFromThisTopic(
                meaning.isNotEmpty
                    ? '“$word”: $meaning'
                    : 'Hãy mở từ điển để đối chiếu nghĩa.',
              ),
      'memory' => copy.learnAssociateP0WithP1P2WatchThe(
        word,
        widget.topic.isNotEmpty
            ? 'chủ đề ${widget.topic}'
            : 'một tình huống quen thuộc',
        meaning.isNotEmpty ? 'Tự nhắc: $meaning ' : '',
      ),
      'related' => copy.learnUnableToLoadRelatedOrOppositeWords(word),
      'quick' => copy.learnIn30SecondsReadTheMeaningOf(word),
      _ =>
        meaning.isNotEmpty
            ? copy.learnP0IsUsedToMeanP1(word, meaning)
            : copy.learnNoMatchingInformationFoundOpenTheDictionary,
    };
  }
}

class _TutorSheet extends StatefulWidget {
  const _TutorSheet(this.conversation);
  final _TutorConversation conversation;
  @override
  State<_TutorSheet> createState() => _TutorSheetState();
}

class _TutorSheetState extends State<_TutorSheet> {
  final question = TextEditingController();
  final scroll = ScrollController();
  _TutorConversation get chat => widget.conversation;

  @override
  void initState() {
    super.initState();
    chat.addListener(_changed);
    _scrollToLatest();
  }

  void _scrollToLatest() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && scroll.hasClients) {
      scroll.animateTo(
        0,
        duration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : const Duration(milliseconds: 180),
        curve: Curves.easeOut,
      );
    }
  });

  void _changed() {
    setState(() {});
    _scrollToLatest();
  }

  @override
  void dispose() {
    chat.removeListener(_changed);
    question.dispose();
    scroll.dispose();
    super.dispose();
  }

  void _send() {
    final text = question.text.trim();
    if (chat.busy || text.isEmpty) return;
    question.clear();
    chat.ask({'question': text});
  }

  Widget _bubble(_TutorMessage message) {
    final scheme = Theme.of(context).colorScheme;
    return Align(
      alignment: message.user ? Alignment.centerRight : Alignment.centerLeft,
      child: FractionallySizedBox(
        widthFactor: .88,
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 6),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: message.user
                ? scheme.primaryContainer
                : scheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(16),
            border: message.error != null
                ? Border.all(color: scheme.error)
                : null,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                message.text,
                style: TextStyle(
                  color: message.user
                      ? scheme.onPrimaryContainer
                      : scheme.onSurface,
                ),
              ),
              if (!message.user) ...[
                const SizedBox(height: 6),
                Text(
                  message.source == 'ai'
                      ? context.l10n.learnSourceAI
                      : context.l10n.learnSourceDictionary,
                  style: Theme.of(context).textTheme.labelSmall,
                ),
              ],
              if (message.error != null) ...[
                const SizedBox(height: 8),
                Text(message.error!, style: TextStyle(color: scheme.error)),
                TextButton(
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: chat.busy
                      ? null
                      : () => chat.ask(message.retryBody!, retry: message),
                  child: Text(context.l10n.retry),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(16, 0, 16, 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                context.l10n.learnAskAboutP0(chat.widget.word),
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ),
            IconButton(
              tooltip: context.l10n.learnCloseAssistant,
              onPressed: () => Navigator.pop(context),
              icon: const Icon(Icons.close),
            ),
          ],
        ),
        Expanded(
          child: ListView(
            key: const ValueKey('tutor-messages'),
            controller: scroll,
            reverse: true,
            children: [
              if (chat.messages.isEmpty)
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 16),
                  child: Text(context.l10n.learnWhatWouldYouLikeToKnowAbout),
                ),
              for (final message in chat.messages) _bubble(message),
              if (chat.busy)
                Align(
                  alignment: Alignment.centerLeft,
                  child: Semantics(
                    liveRegion: true,
                    child: Padding(
                      key: ValueKey('tutor-typing'),
                      padding: EdgeInsets.all(12),
                      child: Text(context.l10n.learnTheAssistantIsAnswering),
                    ),
                  ),
                ),
            ].reversed.toList(),
          ),
        ),
        SingleChildScrollView(
          key: const ValueKey('tutor-suggestions'),
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final item in tutorSuggestions(context.l10n).entries)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ActionChip(
                    label: Text(item.value),
                    onPressed: chat.busy
                        ? null
                        : () => chat.ask({'suggested': item.key}),
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: TextField(
                controller: question,
                maxLength: 200,
                maxLines: 2,
                minLines: 1,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _send(),
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  labelText: context.l10n.learnQuestionAboutThisWord,
                  border: OutlineInputBorder(),
                  counterStyle: TextStyle(fontSize: 11),
                ),
              ),
            ),
            const SizedBox(width: 8),
            IconButton.filled(
              tooltip: context.l10n.learnSendQuestion,
              style: IconButton.styleFrom(shape: const CircleBorder()),
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              onPressed: chat.busy || question.text.trim().isEmpty
                  ? null
                  : _send,
              icon: const Icon(Icons.send_rounded),
            ),
          ],
        ),
      ],
    ),
  );
}

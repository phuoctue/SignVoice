import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'learning_localizations.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';
import 'learning_widgets.dart';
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
  final selectedIds = <String>{};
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
      if (mounted && ticket == request) {
        setState(() {
          data = result;
          final ids = visible.map((row) => row['entryId']).toSet();
          selectedIds.removeWhere((id) => !ids.contains(id));
        });
      }
    } catch (_) {
      if (mounted && ticket == request) {
        setState(
          () => error = context.l10n.learnUnableToLoadMistakesPleaseTryAgain,
        );
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  Future<void> practice() async {
    if (opening || visible.isEmpty) return;
    final ids = visible
        .map((row) => row['entryId'] as String)
        .where((id) => selectedIds.isEmpty || selectedIds.contains(id))
        .toList();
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
          () => practiceError = learningError(
            context,
            e,
            fallback: context.l10n.learnUnableToOpenPracticeReloadMistakesAnd,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => opening = false);
    }
  }

  @override
  Widget build(BuildContext context) => AppPage(
    title: context.l10n.learnMistakesNotebook,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (context.l10n.localeName == 'en')
          Text(context.l10n.learnVietnameseContent),
        Text(
          context.l10n.learnWordsAnsweredIncorrectlyInTheLastP0(
            data?.windowDays ?? 90,
          ),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final value in [
              (true, context.l10n.learnUnresolved),
              (false, context.l10n.learnAll),
            ])
              ChoiceChip(
                label: Text(value.$2),
                selected: unresolvedOnly == value.$1,
                padding: const EdgeInsets.symmetric(vertical: 12),
                materialTapTargetSize: MaterialTapTargetSize.padded,
                onSelected: opening
                    ? null
                    : (_) => setState(() {
                        if (unresolvedOnly != value.$1) selectedIds.clear();
                        unresolvedOnly = value.$1;
                      }),
              ),
          ],
        ),
        const SizedBox(height: 12),
        if (loading)
          Center(
            child: CircularProgressIndicator(
              semanticsLabel: context.l10n.learnLoadingMistakes,
            ),
          )
        else if (error != null)
          NotebookError(message: error!, onRetry: load)
        else if (data != null) ...[
          Text(
            context.l10n.learnP0WordsP1Unresolved(
              data!.total,
              data!.unresolved,
            ),
          ),
          const SizedBox(height: 8),
          if (data!.total == 0)
            Text(context.l10n.learnNoWordsInYourMistakesNotebookYet)
          else if (visible.isEmpty)
            Text(context.l10n.learnNoMatchingWordsOnThisPageChoose),
          for (final row in visible)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text(
                        row['word'] as String,
                        semanticsLabel: context.l10n.learnSelectMistakeWord(
                          row['word'] as String,
                        ),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      value: selectedIds.contains(row['entryId']),
                      onChanged: opening
                          ? null
                          : (checked) => setState(() {
                              final id = row['entryId'] as String;
                              if (checked == true) {
                                selectedIds.add(id);
                              } else {
                                selectedIds.remove(id);
                              }
                            }),
                    ),
                    const SizedBox(height: 4),
                    Text(context.l10n.learnTopicP0Variant2(row['topicName'])),
                    if (context.l10n.localeName == 'en') LearningMeaning(row),
                    Text(
                      context.l10n.learnIncorrectP0P1AttemptsP2(
                        row['misses'],
                        row['attempts'],
                        row['missRate'],
                      ),
                    ),
                    Text(
                      context.l10n.learnLastIncorrectAttemptP0(
                        DateFormat('dd/MM/yyyy HH:mm').format(
                          DateTime.parse(row['lastWrongAt'] as String)
                              .toLocal(),
                        ),
                      ),
                    ),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Chip(
                        label: Text(
                          row['resolved'] == true
                              ? context.l10n.learnResolved
                              : context.l10n.learnNeedsMoreReview,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (visible.isNotEmpty) ...[
            Text(context.l10n.learnChooseMistakeWords),
            if (selectedIds.isNotEmpty)
              Semantics(
                liveRegion: true,
                child: Text(
                  context.l10n.learnSelectedMistakeWords(selectedIds.length),
                ),
              ),
            Text(
              context.l10n.learnPractiseTheP0WordsShownOnThis(
                selectedIds.isEmpty ? visible.length : selectedIds.length,
              ),
            ),
            const SizedBox(height: 8),
            FilledButton(
              style: notebookButtonStyle,
              onPressed: opening ? null : practice,
              child: Text(
                opening
                    ? context.l10n.learnOpeningPractice
                    : selectedIds.isNotEmpty
                    ? context.l10n.learnPractiseSelectedMistakeWords
                    : context.l10n.learnPractiseTheseWords,
              ),
            ),
          ],
          if (practiceError != null) ...[
            const SizedBox(height: 8),
            Semantics(liveRegion: true, child: Text(practiceError!)),
            TextButton(
              style: notebookButtonStyle,
              onPressed: opening ? null : load,
              child: Text(context.l10n.learnReloadMistakes),
            ),
          ],
          const SizedBox(height: 12),
          NotebookPager(
            page: page,
            pages: data!.pagination.totalPages,
            onPage: opening
                ? null
                : (value) {
                    selectedIds.clear();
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

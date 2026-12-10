import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';
import 'sentence_unit_screen.dart';

class SentenceMistakesSection extends StatefulWidget {
  const SentenceMistakesSection({super.key, required this.service});
  final LearningService service;
  @override
  State<SentenceMistakesSection> createState() =>
      _SentenceMistakesSectionState();
}

class _SentenceMistakesSectionState extends State<SentenceMistakesSection> {
  SentenceMistakesPage? data;
  int page = 1, request = 0;
  bool loading = true;
  String? error;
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
      data = null;
    });
    try {
      final result = await widget.service.sentenceMistakes(page: page);
      if (mounted && ticket == request) {
        final lastPage = result.pagination.totalPages < 1
            ? 1
            : result.pagination.totalPages;
        if (page > lastPage) {
          page = lastPage;
          await load();
          return;
        }
        setState(() => data = result);
      }
    } catch (_) {
      if (mounted && ticket == request) {
        setState(
          () => error = context.l10n.learnUnableToLoadSentenceMistakesPleaseTry,
        );
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  Future<void> practice(Map<String, dynamic> row) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => SentenceUnitScreen(
          topicId: row['topicId'] as String,
          initialUnitId: row['unitId'] as String,
          initialContentVersion: row['contentVersion'] as int,
        ),
      ),
    );
    if (mounted) await load();
  }

  String reason(Object? value) => value == 'VERSION_CHANGED'
      ? context.l10n.learnTheContentVersionChanged
      : value == 'PROGRESS_RESET'
      ? context.l10n.learnProgressHasBeenReset
      : context.l10n.learnTheSentenceOrTopicWasArchivedOr;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: 24),
      Text(
        context.l10n.learnSentenceMistakes7Days,
        style: Theme.of(context).textTheme.titleLarge,
      ),
      const SizedBox(height: 8),
      Text(context.l10n.learnOnlyServerScoredAnswersFromTheLast),
      const SizedBox(height: 12),
      if (loading)
        Center(
          child: CircularProgressIndicator(
            semanticsLabel: context.l10n.learnLoadingSentenceMistakes,
          ),
        ),
      if (error != null) NotebookError(message: error!, onRetry: load),
      if (data != null) ...[
        Semantics(
          liveRegion: true,
          child: Text(
            context.l10n.learnP0SentencesNeedReviewP1ResolvedP2(
              data!.unresolved,
              data!.resolved,
              data!.unavailable,
            ),
          ),
        ),
        if (data!.pagination.total == 0)
          Text(context.l10n.learnNoSentenceMistakesInTheLast7),
        for (final row in data!.items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: AppCard(
              padding: const EdgeInsets.all(14),
              child: DefaultTextStyle.merge(
                style: row['available'] == true
                    ? const TextStyle()
                    : TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      row['title'] as String,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    Text(row['topicName'] as String),
                    Text(
                      [
                        if ((row['exerciseTypes'] as List).contains(
                          'WATCH_AND_PICK_MEANING',
                        ))
                          context.l10n.learnUnderstandMeaning,
                        if ((row['exerciseTypes'] as List).contains(
                          'ARRANGE_SIGNS',
                        ))
                          context.l10n.learnSort,
                      ].join(' · '),
                    ),
                    Text(
                      context.l10n.learnVersionP0(row['contentVersion']),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      row['available'] != true
                          ? context.l10n.learnUnavailable
                          : row['resolved'] == true
                          ? context.l10n.learnResolved
                          : context.l10n.learnNeedsMoreReview,
                    ),
                    Text(
                      context.l10n.learnIncorrectP0P1Attempts(
                        row['misses'],
                        row['attempts'],
                      ),
                    ),
                    if (row['available'] == true)
                      FilledButton(
                        style: notebookButtonStyle,
                        onPressed: () => practice(row),
                        child: Text(context.l10n.learnPractiseSentenceAgain),
                      )
                    else
                      Text(reason(row['unavailableReason'])),
                  ],
                ),
              ),
            ),
          ),
        if (data!.pagination.totalPages > 1)
          NotebookPager(
            page: page,
            pages: data!.pagination.totalPages,
            onPage: (value) {
              page = value;
              load();
            },
          ),
        Text(context.l10n.learnP0SentenceItemsIn7Days(data!.pagination.total)),
        TextButton(
          style: notebookButtonStyle,
          onPressed: load,
          child: Text(context.l10n.learnRefreshSentenceMistakes),
        ),
      ],
    ],
  );
}

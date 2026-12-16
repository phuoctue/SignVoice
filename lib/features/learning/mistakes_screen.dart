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
        final lastPage = result.pagination.totalPages < 1
            ? 1
            : result.pagination.totalPages;
        if (page > lastPage) {
          page = lastPage;
          selectedIds.clear();
          await load();
          return;
        }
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

  Widget _statChip(
    BuildContext context,
    String label, {
    bool highlight = false,
  }) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final color = highlight ? scheme.primary : scheme.onSurfaceVariant;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: highlight
            ? color.withValues(alpha: dark ? 0.16 : 0.11)
            : scheme.surfaceContainerHigh,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: highlight
              ? color.withValues(alpha: dark ? 0.42 : 0.3)
              : scheme.outlineVariant,
        ),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: highlight ? color : scheme.onSurface,
        ),
      ),
    );
  }

  Widget _statusPill(BuildContext context, bool resolved) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final color = resolved
        ? (dark ? const Color(0xFF5EEAD4) : const Color(0xFF0F766E))
        : (dark ? const Color(0xFFFCD34D) : const Color(0xFFB45309));
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? 0.16 : 0.11),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.withValues(alpha: dark ? 0.38 : 0.3)),
      ),
      child: Text(
        resolved
            ? context.l10n.learnResolved
            : context.l10n.learnNeedsMoreReview,
        style: TextStyle(
          fontSize: 11.5,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final mutedStyle = TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant);
    return AppPage(
      title: context.l10n.learnMistakesNotebook,
      actions: [
        IconButton(
          key: const ValueKey('mistakes-refresh'),
          tooltip: context.l10n.refresh,
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          onPressed: loading || opening ? null : load,
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (context.l10n.localeName == 'en') ...[
            Text(context.l10n.learnVietnameseContent, style: mutedStyle),
            const SizedBox(height: 6),
          ],
          Wrap(
            key: const ValueKey('mistakes-stat-chips'),
            spacing: 6,
            runSpacing: 6,
            children: [
              _statChip(
                context,
                context.l10n.learnLastP0Days(data?.windowDays ?? 90),
              ),
              if (data != null) ...[
                _statChip(context, context.l10n.learnP0Words(data!.total)),
                _statChip(
                  context,
                  context.l10n.learnP0UnresolvedChip(data!.unresolved),
                  highlight: data!.unresolved > 0,
                ),
              ],
            ],
          ),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: SegmentedButton<bool>(
              key: const ValueKey('mistakes-filter'),
              showSelectedIcon: false,
              style: SegmentedButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              ),
              segments: [
                ButtonSegment(
                  value: true,
                  label: Text(context.l10n.learnUnresolved),
                ),
                ButtonSegment(value: false, label: Text(context.l10n.learnAll)),
              ],
              selected: {unresolvedOnly},
              onSelectionChanged: opening
                  ? null
                  : (value) => setState(() {
                      final next = value.single;
                      if (unresolvedOnly != next) selectedIds.clear();
                      unresolvedOnly = next;
                    }),
            ),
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
            if (data!.total == 0)
              Text(
                context.l10n.learnNoWordsInYourMistakesNotebookYet,
                style: TextStyle(fontSize: 13.5, color: scheme.onSurfaceVariant),
              )
            else if (visible.isEmpty)
              Text(
                context.l10n.learnNoMatchingWordsOnThisPageChoose,
                style: TextStyle(fontSize: 13.5, color: scheme.onSurfaceVariant),
              ),
            for (final row in visible)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: AppCard(
                  padding: const EdgeInsets.fromLTRB(10, 6, 12, 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 48),
                        child: CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          visualDensity: VisualDensity.standard,
                          controlAffinity: ListTileControlAffinity.leading,
                          title: Text(
                            row['word'] as String,
                            semanticsLabel: context.l10n.learnSelectMistakeWord(
                              row['word'] as String,
                            ),
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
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
                      ),
                      Padding(
                        padding: const EdgeInsets.only(left: 12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (context.l10n.localeName == 'en') ...[
                              LearningMeaning(row),
                              const SizedBox(height: 2),
                            ],
                            Wrap(
                              spacing: 8,
                              runSpacing: 4,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                _statusPill(context, row['resolved'] == true),
                                Text(
                                  '${row['topicName']} · ${context.l10n.learnIncorrectP0P1AttemptsP2(row['misses'], row['attempts'], row['missRate'])}',
                                  style: mutedStyle,
                                ),
                                Text(
                                  DateFormat('dd/MM/yyyy HH:mm').format(
                                    DateTime.parse(
                                      row['lastWrongAt'] as String,
                                    ).toLocal(),
                                  ),
                                  style: mutedStyle,
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            if (visible.isNotEmpty) ...[
              const SizedBox(height: 4),
              if (selectedIds.isNotEmpty)
                Semantics(
                  liveRegion: true,
                  child: Text(
                    context.l10n.learnSelectedMistakeWords(selectedIds.length),
                    style: mutedStyle,
                  ),
                )
              else
                Text(
                  context.l10n.learnPractiseTheP0WordsShownOnThis(
                    visible.length,
                  ),
                  style: mutedStyle,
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
            if (data!.pagination.totalPages > 1) ...[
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
          ],
          SentenceMistakesSection(service: widget.service),
        ],
      ),
    );
  }
}

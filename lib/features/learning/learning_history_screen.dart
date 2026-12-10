import 'learning_localizations.dart';

import 'dart:async';

import 'package:intl/intl.dart';

import '../../l10n/l10n.dart';
import '../profile/session_format.dart';

import 'package:shared_preferences/shared_preferences.dart';

import 'collection_widgets.dart';

import '../../core/navigation.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_widgets.dart';

String learningEventLabel(
  Object? kind, {
  BuildContext? context,
}) => switch (kind) {
  'TOPIC_STARTED' =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnStartTopic,
  'SELF_RATED' =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnSelfAssessment,
  'QUIZ_REVIEWED' =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnReviewVariant2,
  'PRACTICE' =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi'))).learnPractice,
  _ =>
    (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnSavedStatus,
};

String? learningEventResult(
  Object? kind,
  Object? score,
  Object? applied, {
  BuildContext? context,
}) {
  if (kind != 'PRACTICE' || score == null) return null;
  final copy = context?.l10n ?? lookupAppLocalizations(const Locale('vi'));
  return '${score == 10 ? copy.learnPracticePassed : copy.learnPracticeNotPassed}${applied == false ? copy.learnProgressNotUpdated : ''}';
}

class LearningHistoryScreen extends StatefulWidget {
  const LearningHistoryScreen({super.key, this.entryId});
  final String? entryId;
  @override
  State<LearningHistoryScreen> createState() => _LearningHistoryScreenState();
}

class _LearningHistoryScreenState extends State<LearningHistoryScreen> {
  final search = TextEditingController();
  int page = 1, request = 0, pageSize = 10;
  Timer? debounce;
  bool loading = true;
  String query = '';
  String? error;
  LearningPage? data;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) restoreSize();
    });
  }

  Future<void> restoreSize() async {
    await load();
  }

  Future<void> changeSize(int value) async {
    setState(() {
      pageSize = value;
      page = 1;
    });
    load();
    try {
      await (await SharedPreferences.getInstance()).setInt(
        'learning.history.pageSize',
        value,
      );
    } catch (_) {}
  }

  @override
  void didUpdateWidget(LearningHistoryScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.entryId != widget.entryId) {
      debounce?.cancel();
      page = 1;
      query = '';
      search.clear();
      load();
    }
  }

  @override
  void dispose() {
    request++;
    debounce?.cancel();
    search.dispose();
    super.dispose();
  }

  Future<void> load() async {
    final current = ++request;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final result = await context.read<LearningService>().history(
        page: page,
        pageSize: pageSize,
        search: query,
        entryId: widget.entryId,
      );
      if (!mounted || current != request) return;
      if (page > result.pages) {
        page = result.pages;
        await load();
        return;
      }
      setState(() => data = result);
    } catch (e) {
      if (mounted && current == request) {
        setState(
          () => error = e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToLoadHistoryPleaseTryAgain,
        );
      }
    } finally {
      if (mounted && current == request) setState(() => loading = false);
    }
  }

  void find() {
    debounce?.cancel();
    query = search.text.trim();
    page = 1;
    load();
  }

  String time(Object? value) {
    final date = DateTime.tryParse('$value')?.toLocal();
    if (date == null) return context.l10n.unknownTime;
    return formatSessionTime(
      date.toIso8601String(),
      locale: Localizations.localeOf(context).languageCode,
    );
  }

  Widget record(LearningRecord item) {
    final word = '${item['word'] ?? ''}';
    final kind = '${item['kind']}';
    final label = learningEventLabel(kind, context: context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SignVoiceBadge(label),
            const SizedBox(height: 10),
            Text(
              word.isNotEmpty ? word : '${item['topicName']}',
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            if (word.isNotEmpty) BodyText('${item['topicName']}'),
            if (item['stage'] != null)
              BodyText(
                learningLabelsFor(context)[item['stage']] ?? '${item['stage']}',
              ),
            if (kind == 'QUIZ_REVIEWED') ...[
              BodyText(
                item['score'] == 10
                    ? context.l10n.learnRecognitionMatchedTheTargetWord
                    : context.l10n.learnRecognitionDidNotMatchTheTargetWord,
              ),
              if (item['applied'] == false)
                BodyText(context.l10n.learnProgressWasNotUpdated),
            ],
            if (learningEventResult(
                  kind,
                  item['score'],
                  item['applied'],
                  context: context,
                )
                case final result?)
              BodyText(result),
            const SizedBox(height: 8),
            Text(
              time(item['createdAt']),
              style: Theme.of(context).textTheme.bodySmall,
            ),
            if (item['entryId'] != null && widget.entryId == null)
              TextButton(
                onPressed: () => pushAppRoute(
                  context,
                  '/learn/history?entryId=${item['entryId']}',
                ),
                child: Text(context.l10n.learnHistoryForThisWord),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AppPage(
    title: context.l10n.learnLearningHistory,
    actions: [
      IconButton(
        tooltip: context.l10n.refresh,
        onPressed: loading ? null : load,
        icon: const Icon(Icons.refresh),
      ),
    ],
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (isDesktopLayout(context)) ...[
          const LearningTabs(selected: 4),
          const SizedBox(height: 24),
        ],
        BodyText(context.l10n.learnViewRecordedWordsStudyTimesAndReview),
        const SizedBox(height: 16),
        if (isDesktopLayout(context))
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Text(context.l10n.learnItemsPerPage),
              const SizedBox(width: 8),
              DropdownButton<int>(
                value: pageSize,
                items: [10, 20, 50]
                    .map(
                      (n) => DropdownMenuItem(
                        value: n,
                        child: Text(
                          NumberFormat.decimalPattern(
                            Localizations.localeOf(context).languageCode,
                          ).format(n),
                        ),
                      ),
                    )
                    .toList(),
                onChanged: loading
                    ? null
                    : (n) {
                        if (n != null) changeSize(n);
                      },
              ),
            ],
          ),

        TextField(
          controller: search,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: context.l10n.learnSearchWordsOrTopics,
            prefixIcon: const Icon(Icons.search),
            suffixIcon: IconButton(
              tooltip: context.l10n.learnSearch,
              onPressed: find,
              icon: const Icon(Icons.arrow_forward),
            ),
          ),
          onChanged: (_) {
            debounce?.cancel();
            debounce = Timer(const Duration(milliseconds: 350), find);
          },
          onSubmitted: (_) => find(),
        ),
        if (widget.entryId != null)
          TextButton(
            onPressed: () => replaceAppRoute(context, '/learn/history'),
            child: Text(context.l10n.learnViewAllHistory),
          ),
        const SizedBox(height: 16),
        if (loading) const LinearProgressIndicator(),
        if (error != null) ...[
          Notice(error!),
          TextButton(onPressed: load, child: Text(context.l10n.retry)),
        ],
        if (!loading && error == null && data?.items.isEmpty == true)
          EmptyView(
            title: query.isEmpty
                ? context.l10n.learnNoLearningHistoryYet
                : context.l10n.learnNoRecordsFound,
            description: context.l10n.learnStudyAndReviewAttemptsWillAppearHere,
            icon: Icons.history,
          ),
        if (!loading && error == null && data != null) ...[
          if (isDesktopLayout(context) &&
              MediaQuery.textScalerOf(context).scale(1) < 1.6 &&
              data!.items.isNotEmpty)
            LayoutBuilder(
              builder: (context, constraints) => SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: ConstrainedBox(
                  constraints: BoxConstraints(minWidth: constraints.maxWidth),
                  child: DataTable(
                    showCheckboxColumn: false,
                    columnSpacing: 24,
                    dataRowMinHeight: 64,
                    dataRowMaxHeight: 88,
                    columns: [
                      DataColumn(label: Text(context.l10n.learnWordTopic)),
                      DataColumn(label: Text(context.l10n.learnActivity)),
                      DataColumn(label: Text(context.l10n.learnStatus)),
                      DataColumn(label: Text(context.l10n.learnTime)),
                    ],
                    rows: [
                      for (final item in data!.items)
                        DataRow(
                          onSelectChanged:
                              item['entryId'] == null || widget.entryId != null
                              ? null
                              : (_) => pushAppRoute(
                                  context,
                                  '/learn/history?entryId=${item['entryId']}',
                                ),
                          cells: [
                            DataCell(
                              SizedBox(
                                width: 200,
                                child: Text(
                                  '${item['word'] ?? item['topicName'] ?? ''}',
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ),
                            DataCell(
                              Text(
                                learningEventLabel(
                                  item['kind'],
                                  context: context,
                                ),
                              ),
                            ),
                            DataCell(
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  SignVoiceBadge(
                                    learningLabelsFor(context)[item['stage']] ??
                                        context.l10n.learnNotAssessed,
                                    color:
                                        learningColors[item['stage']] ??
                                        Theme.of(context).colorScheme.primary,
                                  ),
                                  if (learningEventResult(
                                        item['kind'],
                                        item['score'],
                                        item['applied'],
                                        context: context,
                                      )
                                      case final result?)
                                    Text(result),
                                ],
                              ),
                            ),
                            DataCell(Text(time(item['createdAt']))),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
            )
          else
            for (final item in data!.items) record(item),
          if (data!.pages > 1)
            LearningPager(
              page: page,
              pages: data!.pages,
              onPage: (value) {
                page = value;
                load();
              },
            ),
          if (data!.pages > 1)
            Text(
              context.l10n.historySummary(data!.total, data!.pageSize),
              textAlign: TextAlign.center,
            ),
          const SizedBox(height: 12),
          BodyText(context.l10n.learnSavedStatusIsTheLatestWordUpdate),
        ],
      ],
    ),
  );
}

import '../../l10n/l10n.dart';
import 'learning_localizations.dart';
import '../../core/navigation.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../services/api/api_exception.dart';
import '../../providers/auth_provider.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'collection_widgets.dart';
import 'learning_activity_chart.dart';
import 'learning_widgets.dart';
import 'topic_lesson_widgets.dart';
import 'learning_daily_goals.dart';
import 'learning_day_sheet.dart';

class LearningInsightsScreen extends StatefulWidget {
  const LearningInsightsScreen({super.key});
  @override
  State<LearningInsightsScreen> createState() => _LearningInsightsScreenState();
}

class _LearningInsightsScreenState extends State<LearningInsightsScreen>
    with WidgetsBindingObserver {
  int days = 7, page = 1, request = 0;
  bool loading = true;
  bool refreshing = false;
  DateTime? lastSynced;
  String? syncError;
  String? error;
  LearningRecord? data;
  LearningService get service => context.read<LearningService>();
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) load();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    request++;
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted && !refreshing) {
      load(silent: data != null);
    }
  }

  Future<void> load({bool silent = false}) async {
    final current = ++request;
    refreshing = true;
    setState(() {
      if (!silent || data == null) loading = true;
      error = null;
    });
    try {
      final result = await service.insights(days: days, page: page);
      if (!mounted || current != request) return;
      final weak = LearningPage.fromJson(
        LearningRecord.from(result['weakWords'] as Map),
      );
      if (page > weak.pages) {
        page = weak.pages;
        await load(silent: silent);
        return;
      }
      setState(() {
        data = result;
        syncError = null;
        lastSynced = DateTime.now();
      });
    } catch (e) {
      if (mounted && current == request) {
        setState(() {
          final message = e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToLoadStatisticsPleaseTryAgain;
          if (silent && data != null) {
            syncError = message;
          } else {
            error = message;
          }
        });
      }
    } finally {
      if (mounted && current == request) {
        setState(() {
          loading = false;
          refreshing = false;
        });
      }
    }
  }

  Future<void> showDay(LearningRecord day) async {
    final activeService = service;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => LearningDaySheet(
        date: '${day['date']}',
        service: activeService,
        initialKind: (day['learned'] as num? ?? 0) > 0 ? 'learned' : 'reviewed',
      ),
    );
    if (mounted) await load(silent: true);
  }

  Future<void> editGoals(Map goals) async {
    final activeService = service;
    final owner = context.read<AuthProvider>().user?.id;
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _GoalDialog(
        goals: goals,
        onSave: (fresh, review) async {
          if (!mounted || context.read<AuthProvider>().user?.id != owner) {
            throw ApiException(
              message: context.l10n.learnYourAccountChangedReopenYourGoals,
            );
          }
          await activeService.saveGoals(newWords: fresh, reviewWords: review);
        },
      ),
    );
    if (saved == true && mounted) await load();
  }

  Future<void> open(String route) async {
    await pushAppRoute(context, route);
    if (mounted) await load();
  }

  @override
  Widget build(BuildContext context) {
    final result = data;
    final today = result?['today'] as Map? ?? {};
    final goals =
        result?['goals'] as Map? ?? {'newWords': 5, 'reviewWords': 10};
    final activity = (result?['activity'] as List? ?? [])
        .map((row) => LearningRecord.from(row as Map))
        .toList();
    final weak = LearningPage.fromJson(
      LearningRecord.from(result?['weakWords'] as Map? ?? {}),
    );
    return AppPage(
      title: context.l10n.learnStatisticsGoals,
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
          if (context.l10n.localeName == 'en')
            Text(context.l10n.learnVietnameseContent),
          if (isDesktopLayout(context)) ...[
            const LearningTabs(selected: 3),
            const SizedBox(height: 24),
          ],
          BodyText(context.l10n.learnLearningActivityUsesVietnamTimeUTC7),
          const SizedBox(height: 16),
          if (loading) const LinearProgressIndicator(),
          if (error != null) ...[
            Notice(error!),
            TextButton(onPressed: load, child: Text(context.l10n.retry)),
          ],
          if (!loading && error == null && result != null) ...[
            LearningDailyGoals(
              today: today,
              goals: goals,
              onEdit: () => editGoals(goals),
              lastSynced: lastSynced,
              syncError: syncError,
            ),
            const SizedBox(height: 18),
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Heading(context.l10n.learnStudyAndReviewActivity, size: 21),
                  const SizedBox(height: 12),
                  DecoratedBox(
                    decoration: BoxDecoration(
                      border: Border.all(
                        color: Theme.of(context).colorScheme.outlineVariant,
                      ),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: DropdownButtonHideUnderline(
                        child: DropdownButton<int>(
                          value: days,
                          isExpanded: true,
                          items: [
                            for (final range in [7, 30])
                              DropdownMenuItem(
                                value: range,
                                child: Text(context.l10n.learnP0Days(range)),
                              ),
                          ],
                          onChanged: (value) {
                            if (value != null && value != days) {
                              days = value;
                              page = 1;
                              load();
                            }
                          },
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  LearningActivityChart(
                    key: ValueKey(days),
                    days: activity,
                    onDaySelected: showDay,
                  ),
                  const SizedBox(height: 12),
                  BodyText(
                    context.l10n.learnStudyCountsSelfAssessedWordsReviewCounts,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),
            Heading(context.l10n.learnWordsToStrengthen, size: 22),
            const SizedBox(height: 8),
            BodyText(context.l10n.learnAfterSubmittingACameraQuizWordsThat),
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: Text(context.l10n.learnHowDoesWordReinforcementWork),
              children: [
                BodyText(context.l10n.learn1OpenAStudiedTopicSelectNeeds),
              ],
            ),
            const SizedBox(height: 12),
            if (weak.items.isEmpty)
              EmptyView(
                title: context.l10n.learnNoWordsToStrengthenYet,
                description:
                    context.l10n.learnNoSubmittedCameraQuizzesOrUnmatchedWords,
                icon: Icons.task_alt,
                action: AppButton(
                  context.l10n.learnOpenTopicsInProgress,
                  icon: Icons.school_outlined,
                  onPressed: () => open('/learn?tab=1'),
                ),
              ),
            for (final word in weak.items)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: AppCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Heading('${word['word']}', size: 19),
                      BodyText('${word['topicName']}'),
                      if (context.l10n.localeName == 'en')
                        LearningMeaning(word),
                      const SizedBox(height: 8),
                      BodyText(
                        context.l10n.learnP0P1UnmatchedAttemptsP2(
                          word['misses'],
                          word['attempts'],
                          word['missRate'],
                        ),
                      ),
                      BodyText(
                        word['latestMatched'] == true
                            ? context.l10n.learnLatestAttemptMatched
                            : context.l10n.learnLatestAttemptDidNotMatch,
                      ),
                      const SizedBox(height: 8),
                      SignVoiceBadge(
                        word['latestMatched'] == true
                            ? context.l10n.learnMatchedOnLatestAttempt
                            : context.l10n.learnMorePracticeRecommended,
                        color: word['latestMatched'] == true
                            ? lessonToneColor(context, 'pass')
                            : lessonToneColor(context, 'retry'),
                      ),
                      Wrap(
                        spacing: 6,
                        children: [
                          TextButton(
                            onPressed: () => showLearningWord(context, word),
                            child: Text(context.l10n.learnViewSign),
                          ),
                          TextButton(
                            onPressed: () =>
                                open('/learn/topic/${word['topicId']}?study=1'),
                            child: Text(context.l10n.learnOpenTopic),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            if (weak.pages > 1)
              LearningPager(
                page: page,
                pages: weak.pages,
                onPage: (value) {
                  page = value;
                  load();
                },
              ),
            if (weak.total > 0)
              Text(
                context.l10n.learnP0Words10WordsPage(weak.total),
                textAlign: TextAlign.center,
              ),
          ],
        ],
      ),
    );
  }
}

class _GoalDialog extends StatefulWidget {
  const _GoalDialog({required this.goals, required this.onSave});
  final Map goals;
  final Future<void> Function(int newWords, int reviewWords) onSave;
  @override
  State<_GoalDialog> createState() => _GoalDialogState();
}

class _GoalDialogState extends State<_GoalDialog> {
  final form = GlobalKey<FormState>();
  late final fresh = TextEditingController(
    text: '${widget.goals['newWords'] ?? 5}',
  );
  late final review = TextEditingController(
    text: '${widget.goals['reviewWords'] ?? 10}',
  );
  bool saving = false;
  String? error;
  @override
  void dispose() {
    fresh.dispose();
    review.dispose();
    super.dispose();
  }

  String? validate(String? value, int max) {
    final count = int.tryParse(value ?? '');
    return count == null || count < 1 || count > max
        ? context.l10n.learnEnterAWholeNumberFrom1To(max)
        : null;
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await widget.onSave(int.parse(fresh.text), int.parse(review.text));
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToSaveGoalsPleaseTryAgain,
        );
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !saving,
    child: AlertDialog(
      title: Text(context.l10n.learnDailyGoals),
      content: SingleChildScrollView(
        child: Form(
          key: form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                controller: fresh,
                enabled: !saving,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: context.l10n.learnNewWordsDay,
                ),
                validator: (v) => validate(v, 100),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: review,
                enabled: !saving,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: context.l10n.learnWordSentenceReviewsPerDay,
                ),
                validator: (v) => validate(v, 200),
              ),
              if (error != null) ...[
                const SizedBox(height: 12),
                Notice(error!),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: saving ? null : () => Navigator.pop(context),
          child: Text(context.l10n.cancel),
        ),
        TextButton(
          onPressed: saving ? null : save,
          child: Text(saving ? context.l10n.saving : context.l10n.save),
        ),
      ],
    ),
  );
}

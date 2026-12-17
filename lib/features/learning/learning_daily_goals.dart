import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../widgets/ui.dart';
import 'topic_lesson_widgets.dart';

class LearningDailyGoals extends StatelessWidget {
  const LearningDailyGoals({
    super.key,
    required this.today,
    required this.goals,
    required this.onEdit,
    this.lastSynced,
    this.syncError,
    this.onEditLabel,
  });
  final Map today, goals;
  final String? onEditLabel;
  final VoidCallback onEdit;
  final DateTime? lastSynced;
  final String? syncError;
  @override
  Widget build(BuildContext context) {
    int count(Map value, String key) => (value[key] as num? ?? 0).toInt();
    final fresh = count(today, 'newWords'), review = count(today, 'reviewed');
    final freshTarget = count(goals, 'newWords'),
        reviewTarget = count(goals, 'reviewWords');
    final complete =
        fresh >= freshTarget &&
        review >= reviewTarget &&
        freshTarget > 0 &&
        reviewTarget > 0;
    final duration = MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : const Duration(milliseconds: 500);
    final date = '${today['date'] ?? ''}';
    String two(int value) => '$value'.padLeft(2, '0');
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Heading(context.l10n.learnTodaySGoals, size: 22),
                  BodyText(date.split('-').reversed.join('/')),
                ],
              ),
              TextButton.icon(
                onPressed: onEdit,
                icon: const Icon(Icons.tune_rounded),
                label: Text(onEditLabel ?? context.l10n.learnChangeGoals),
              ),
            ],
          ),
          const SizedBox(height: 14),
          _GoalTile(
            key: const ValueKey('goal-new'),
            day: date,
            done: fresh,
            target: freshTarget,
            label: context.l10n.learnStudied,
            suffix: context.l10n.learnNewWords,
            completedLabel: context.l10n.learnStudyGoalComplete,
            icon: Icons.auto_stories_rounded,
          ),
          const SizedBox(height: 12),
          _GoalTile(
            key: const ValueKey('goal-review'),
            day: date,
            done: review,
            target: reviewTarget,
            label: context.l10n.learnReviewed,
            suffix: context.l10n.learnWordsSentences,
            completedLabel: context.l10n.learnReviewGoalComplete,
            icon: Icons.replay_rounded,
          ),
          const SizedBox(height: 12),
          AnimatedSwitcher(
            duration: duration,
            child: complete
                ? Container(
                    key: const ValueKey('goals-complete'),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: lessonToneColor(context, 'pass').withAlpha(22),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Text(
                      context.l10n.learnYouCompletedBothGoalsToday,
                      style: TextStyle(
                        color: lessonToneColor(context, 'pass'),
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  )
                : const SizedBox.shrink(),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Icon(
                syncError == null
                    ? Icons.sync_rounded
                    : Icons.cloud_off_rounded,
                size: 16,
                color: syncError == null
                    ? Theme.of(context).colorScheme.primary
                    : lessonToneColor(context, 'retry'),
              ),
              Text(
                syncError == null
                    ? context.l10n.learnUpdated
                    : context.l10n.learnShowingFiguresFromTheLastUpdate,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              if (lastSynced != null)
                Text(
                  '· ${two(lastSynced!.hour)}:${two(lastSynced!.minute)}:${two(lastSynced!.second)}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
            ],
          ),
          if (syncError != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Notice(syncError!),
            ),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(context.l10n.learnHowGoalsAreCounted),
            children: [
              BodyText(context.l10n.learnNewWordsCountWhenProgressIsFirst),
            ],
          ),
        ],
      ),
    );
  }
}

class _GoalTile extends StatelessWidget {
  const _GoalTile({
    super.key,
    required this.day,
    required this.done,
    required this.target,
    required this.label,
    required this.suffix,
    required this.completedLabel,
    required this.icon,
  });
  final String day, label, suffix, completedLabel;
  final int done, target;
  final IconData icon;
  @override
  Widget build(BuildContext context) {
    final complete = target > 0 && done >= target;
    final color = complete
        ? lessonToneColor(context, 'pass')
        : Theme.of(context).colorScheme.primary;
    final ratio = target > 0 ? (done / target).clamp(0.0, 1.0) : 0.0;
    final duration = MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : const Duration(milliseconds: 650);
    return Semantics(
      liveRegion: true,
      label: context.l10n.learnP0P1OutOfP2P3(label, done, target, suffix),
      child: AnimatedContainer(
        duration: duration,
        curve: Curves.easeOutCubic,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: color.withAlpha(14),
          border: Border.all(color: color.withAlpha(60)),
          borderRadius: BorderRadius.circular(18),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                AnimatedSwitcher(
                  duration: duration,
                  transitionBuilder: (child, animation) =>
                      ScaleTransition(scale: animation, child: child),
                  child: Icon(
                    complete ? Icons.check_circle_rounded : icon,
                    key: ValueKey(complete),
                    color: color,
                    size: 34,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: AnimatedSwitcher(
                    duration: duration,
                    layoutBuilder: (current, previous) => Stack(
                      alignment: Alignment.centerLeft,
                      children: [...previous, ?current],
                    ),
                    transitionBuilder: (child, animation) => FadeTransition(
                      opacity: animation,
                      child: SlideTransition(
                        position: Tween<Offset>(
                          begin: const Offset(0, .15),
                          end: Offset.zero,
                        ).animate(animation),
                        child: child,
                      ),
                    ),
                    child: Text(
                      '$label $done/$target $suffix',
                      key: ValueKey('$day:$done/$target'),
                      style: TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w800,
                        color: color,
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TweenAnimationBuilder<double>(
              duration: duration,
              curve: Curves.easeOutCubic,
              tween: Tween(begin: 0, end: ratio),
              builder: (context, value, _) => ClipRRect(
                borderRadius: BorderRadius.circular(20),
                child: complete
                    ? LinearProgressIndicator(
                        minHeight: 9,
                        value: value,
                        color: color,
                        backgroundColor: color.withAlpha(24),
                      )
                    : ThemeGradientProgressBar(
                        minHeight: 9,
                        value: value,
                        borderRadius: BorderRadius.circular(20),
                      ),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              complete
                  ? completedLabel
                  : context.l10n.learnP0WordsLeftToFinish(target - done),
              style: TextStyle(color: color, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}

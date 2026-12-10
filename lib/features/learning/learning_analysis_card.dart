import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';

class LearningAnalysisCard extends StatefulWidget {
  const LearningAnalysisCard({super.key, this.result, this.advice});
  final LearningRecord? result;
  final LearningRecord? advice;

  @override
  State<LearningAnalysisCard> createState() => _LearningAnalysisCardState();
}

class _LearningAnalysisCardState extends State<LearningAnalysisCard> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final result = widget.result;
    final advice = widget.advice;
    if (result == null && advice == null) return const SizedBox.shrink();

    final scheme = Theme.of(context).colorScheme;
    final summary = result?['summary'] as Map? ?? {};
    int count(String key) => (summary[key] as num? ?? 0).toInt();
    final percent = count('rememberedPercent').clamp(0, 100);
    final topicCount = count('topicCount');
    final allTopics = (result?['topics'] as List? ?? []).cast<Map>();
    final focusTopics = allTopics.take(3).toList();
    final analysisText = '${result?['analysis'] ?? ''}'.trim();
    final adviceText = '${advice?['advice'] ?? ''}'.trim();
    final primaryTip = adviceText.isNotEmpty ? adviceText : analysisText;
    final secondaryTip =
        adviceText.isNotEmpty &&
            analysisText.isNotEmpty &&
            adviceText != analysisText
        ? analysisText
        : '';
    final hasDetails = allTopics.isNotEmpty || secondaryTip.isNotEmpty;

    return AppCard(
      key: const ValueKey('learning-insight-card'),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            result != null
                ? context.l10n.learnRememberedP0P1WordsP2P3(
                    count('remembered'),
                    count('total'),
                    percent,
                    topicCount > 0
                        ? context.l10n.learnP0Topics(topicCount)
                        : '',
                  )
                : context.l10n.learnReviewSuggestions,
            style: TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 15,
              color: scheme.onSurface,
            ),
          ),
          if (focusTopics.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final topic in focusTopics) _FocusTopicChip(topic: topic),
              ],
            ),
          ],
          if (primaryTip.isNotEmpty) ...[
            const SizedBox(height: 8),
            BodyText(primaryTip),
          ],
          if (hasDetails) ...[
            const SizedBox(height: 6),
            Semantics(
              button: true,
              expanded: _expanded,
              child: InkWell(
                key: const ValueKey('learning-insight-details-toggle'),
                borderRadius: BorderRadius.circular(8),
                onTap: () => setState(() => _expanded = !_expanded),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 40),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        _expanded
                            ? context.l10n.learnShowLess
                            : context.l10n.learnViewDetails,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: scheme.primary,
                        ),
                      ),
                      const SizedBox(width: 4),
                      Icon(
                        _expanded
                            ? Icons.keyboard_arrow_up_rounded
                            : Icons.keyboard_arrow_down_rounded,
                        size: 18,
                        color: scheme.primary,
                      ),
                    ],
                  ),
                ),
              ),
            ),
            if (_expanded) ...[
              const SizedBox(height: 6),
              if (secondaryTip.isNotEmpty) ...[
                BodyText(secondaryTip),
                const SizedBox(height: 6),
              ],
              for (final topic in allTopics.take(5))
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: BodyText(
                    context.l10n.learnP0RememberedP1P2WordsP3P4(
                      topic['name'],
                      topic['remembered'],
                      topic['total'],
                      topic['rememberedPercent'],
                      ((topic['review'] as num? ?? 0) > 0)
                          ? context.l10n.learnP0WordsNeedReview(topic['review'])
                          : '',
                    ),
                  ),
                ),
            ],
          ],
        ],
      ),
    );
  }
}

class _FocusTopicChip extends StatelessWidget {
  const _FocusTopicChip({required this.topic});
  final Map topic;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final name = '${topic['name'] ?? ''}'.trim();
    final review = (topic['review'] as num? ?? 0).toInt();
    final stat = review > 0
        ? context.l10n.learnP0NeedReview(review)
        : '${topic['remembered'] ?? 0}/${topic['total'] ?? 0}';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Text.rich(
        TextSpan(
          text: name,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w600,
            color: scheme.onSurface,
          ),
          children: [
            TextSpan(
              text: ' · $stat',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w500,
                color: scheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
        softWrap: true,
      ),
    );
  }
}

import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import 'reward_visual.dart';

/// Hero presentation for an earned reward: gradient tier card, artwork halo on
/// the left, structured hierarchy (title, tier chip, one-line requirement),
/// expandable quote-style congratulation message, date caption, and clear pill
/// equip/voucher actions.
class RewardHeroCard extends StatefulWidget {
  const RewardHeroCard({
    super.key,
    required this.grant,
    required this.busy,
    this.revealedCode,
    this.onEquip,
    this.onReveal,
    this.onCopy,
  });

  final Map grant;
  final bool busy;
  final String? revealedCode;
  final void Function(String id, bool equipped)? onEquip;
  final ValueChanged<String>? onReveal;
  final ValueChanged<String>? onCopy;

  @override
  State<RewardHeroCard> createState() => _RewardHeroCardState();
}

class _RewardHeroCardState extends State<RewardHeroCard> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final grant = widget.grant;
    final tier = grant['tier'];
    final glow = rewardTierColor(tier);
    final accent = rewardTierAccent(tier, theme.brightness);
    final name = context.l10n.learnP0(grant['name'] ?? context.l10n.rewards);
    final description = (grant['description'] as String?)?.trim() ?? '';
    final message = (grant['message'] as String?)?.trim() ?? '';
    final grantedDate = grant['grantedAt'] == null
        ? null
        : '${grant['grantedAt']}'.split('T').first;
    final equippable = const [
      'TITLE',
      'AVATAR_FRAME',
      'AVATAR_PICTURE',
    ].contains(grant['kind']);
    final equipped = grant['equipped'] == true;
    final isVoucher = grant['kind'] == 'VOUCHER_CODE';
    final id = '${grant['_id'] ?? ''}';

    return Container(
      key: ValueKey('reward-hero-$id'),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: dark
              ? [
                  Color.alphaBlend(glow.withValues(alpha: .22), scheme.surface),
                  Color.alphaBlend(glow.withValues(alpha: .06), scheme.surface),
                ]
              : [
                  Color.alphaBlend(glow.withValues(alpha: .20), scheme.surface),
                  scheme.surface,
                ],
        ),
        border: Border.all(
          color: accent.withValues(alpha: dark ? .45 : .32),
          width: 1.2,
        ),
      ),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 72,
                height: 72,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      glow.withValues(alpha: dark ? .28 : .24),
                      glow.withValues(alpha: 0),
                    ],
                  ),
                ),
                child: RewardVisual(item: grant, size: 64),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(height: 6),
                    RewardTierChip(tier: tier),
                    if (description.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        description,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          if (message.isNotEmpty) ...[
            const SizedBox(height: 10),
            _QuoteMessage(
              message: message,
              accent: accent,
              expanded: _expanded,
              onToggle: () => setState(() => _expanded = !_expanded),
            ),
          ],
          if (isVoucher) ...[
            const SizedBox(height: 10),
            _voucherArea(context, id),
          ],
          if (grantedDate != null || equippable) ...[
            const SizedBox(height: 12),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 8,
              children: [
                if (grantedDate != null)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.calendar_today_outlined,
                        size: 13,
                        color: scheme.onSurfaceVariant,
                      ),
                      const SizedBox(width: 5),
                      Flexible(
                        child: Text(
                          context.l10n.restEarnedP0(grantedDate),
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ),
                    ],
                  ),
                if (equippable)
                  _EquipPillButton(
                    rewardName: name,
                    equipped: equipped,
                    enabled: !widget.busy && widget.onEquip != null,
                    accent: accent,
                    onPressed: () => widget.onEquip!(id, !equipped),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _voucherArea(BuildContext context, String id) {
    final scheme = Theme.of(context).colorScheme;
    final code = widget.revealedCode;
    if (code != null) {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: scheme.surfaceContainerHighest.withValues(alpha: .55),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 6,
          children: [
            Semantics(
              liveRegion: true,
              child: SelectableText(
                code,
                style: Theme.of(context).textTheme.titleSmall
                    ?.copyWith(fontWeight: FontWeight.w700, letterSpacing: .6),
              ),
            ),
            FilledButton.tonalIcon(
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, 48),
                shape: const StadiumBorder(),
              ),
              onPressed: widget.onCopy == null
                  ? null
                  : () => widget.onCopy!(code),
              icon: const Icon(Icons.copy_outlined, size: 18),
              label: Text(context.l10n.restCopy),
            ),
          ],
        ),
      );
    }
    return Align(
      alignment: Alignment.centerLeft,
      child: FilledButton.tonalIcon(
        style: FilledButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: const StadiumBorder(),
        ),
        onPressed: widget.busy || widget.onReveal == null
            ? null
            : () => widget.onReveal!(id),
        icon: const Icon(Icons.confirmation_number_outlined, size: 18),
        label: Text(context.l10n.restRevealVoucher),
      ),
    );
  }
}

class _QuoteMessage extends StatelessWidget {
  const _QuoteMessage({
    required this.message,
    required this.accent,
    required this.expanded,
    required this.onToggle,
  });

  final String message;
  final Color accent;
  final bool expanded;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final style = theme.textTheme.bodyMedium?.copyWith(
      fontStyle: FontStyle.italic,
      height: 1.4,
      color: scheme.onSurface.withValues(alpha: .9),
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        final textWidth = (constraints.maxWidth - 26).clamp(
          80.0,
          double.infinity,
        );
        final painter = TextPainter(
          text: TextSpan(text: message, style: style),
          maxLines: 3,
          textDirection: Directionality.of(context),
          textScaler: MediaQuery.textScalerOf(context),
        )..layout(maxWidth: textWidth);
        final overflows = painter.didExceedMaxLines;

        return Container(
          decoration: BoxDecoration(
            color: scheme.surfaceContainerHighest.withValues(
              alpha: dark ? .35 : .5,
            ),
            borderRadius: BorderRadius.circular(12),
            border: Border(left: BorderSide(color: accent, width: 3)),
          ),
          padding: const EdgeInsets.fromLTRB(12, 9, 10, 9),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                message,
                style: style,
                maxLines: expanded ? null : 3,
                overflow: expanded
                    ? TextOverflow.visible
                    : TextOverflow.ellipsis,
              ),
              if (overflows || expanded)
                Align(
                  alignment: Alignment.centerRight,
                  child: Semantics(
                    button: true,
                    expanded: expanded,
                    child: TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        visualDensity: VisualDensity.standard,
                      ),
                      onPressed: onToggle,
                      child: Text(
                        expanded
                            ? context.l10n.learnShowLess
                            : context.l10n.learnShowMore,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

class _EquipPillButton extends StatelessWidget {
  const _EquipPillButton({
    required this.rewardName,
    required this.equipped,
    required this.enabled,
    required this.accent,
    required this.onPressed,
  });

  final String rewardName;
  final bool equipped;
  final bool enabled;
  final Color accent;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    if (equipped) {
      return Semantics(
        button: true,
        toggled: true,
        label: context.l10n.restUsingP0TapToRemove(rewardName),
        child: Tooltip(
          message: context.l10n.restTapToRemove,
          child: FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: const StadiumBorder(),
              backgroundColor: scheme.primary,
              foregroundColor: scheme.onPrimary,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            ),
            onPressed: enabled ? onPressed : null,
            icon: const Icon(Icons.check_circle_rounded, size: 18),
            label: Text(context.l10n.restInUse),
          ),
        ),
      );
    }
    return Semantics(
      button: true,
      toggled: false,
      label: context.l10n.restEquipP0(rewardName),
      child: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: const StadiumBorder(),
          side: BorderSide(color: accent.withValues(alpha: .7)),
          foregroundColor: accent,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        ),
        onPressed: enabled ? onPressed : null,
        icon: const Icon(Icons.auto_awesome_outlined, size: 18),
        label: Text(context.l10n.restEquip),
      ),
    );
  }
}

/// Compact streak banner with Material flame icon, large tabular day count,
/// linear progress bar toward the next milestone, and encouraging 0-day state.
class StreakProgressStrip extends StatelessWidget {
  const StreakProgressStrip({
    super.key,
    required this.days,
    this.nextName,
    this.nextThreshold = 0,
  });

  final int days;
  final String? nextName;
  final int nextThreshold;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final active = days > 0;
    final flameColor = active
        ? (dark ? const Color(0xffffb454) : const Color(0xffd97706))
        : scheme.onSurfaceVariant;
    final hasNext = nextThreshold > 0 && (nextName ?? '').isNotEmpty;
    final remaining = hasNext
        ? (nextThreshold - days).clamp(0, nextThreshold)
        : 0;
    final ratio = hasNext
        ? (days / nextThreshold).clamp(0.0, 1.0)
        : (active ? 1.0 : 0.0);

    return Container(
      key: const Key('rewards-streak-strip'),
      decoration: BoxDecoration(
        color: dark
            ? Color.alphaBlend(
                flameColor.withValues(alpha: active ? .12 : .05),
                scheme.surface,
              )
            : Color.alphaBlend(
                flameColor.withValues(alpha: active ? .09 : .04),
                scheme.surface,
              ),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: active
              ? flameColor.withValues(alpha: dark ? .4 : .3)
              : scheme.outlineVariant,
        ),
      ),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: flameColor.withValues(alpha: dark ? .18 : .14),
                ),
                child: Icon(
                  Icons.local_fire_department_rounded,
                  color: flameColor,
                  size: 24,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      context.l10n.restLearningStreak,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: scheme.onSurfaceVariant,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    Wrap(
                      crossAxisAlignment: WrapCrossAlignment.end,
                      spacing: 5,
                      children: [
                        Text(
                          '$days',
                          style: theme.textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.w800,
                            height: 1.1,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                        Text(
                          context.l10n.restStreakDayUnit(days),
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: scheme.onSurfaceVariant,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (hasNext)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: scheme.surfaceContainerHighest.withValues(
                      alpha: dark ? .5 : .8,
                    ),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    context.l10n.restStreakProgressDays(days, nextThreshold),
                    style: theme.textTheme.labelMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ),
            ],
          ),
          if (hasNext) ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: ratio,
                minHeight: 8,
                backgroundColor: scheme.surfaceContainerHighest,
                valueColor: AlwaysStoppedAnimation<Color>(
                  active ? flameColor : scheme.primary,
                ),
                semanticsLabel: context.l10n.restProgressP0(nextName),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              context.l10n.restP0MoreDaysToEarnP1(remaining, nextName),
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurfaceVariant,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (!active) ...[
              const SizedBox(height: 2),
              Text(
                context.l10n.restCompleteALessonTodayToStartANew,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
          ] else ...[
            const SizedBox(height: 8),
            Text(
              active
                  ? context.l10n.restWonderfulYouReBuildingASteadyLearningHabit
                  : context.l10n.restCompleteALessonTodayToLightUpYour,
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/ui.dart';
import 'reward_celebration.dart';
import 'reward_hero_card.dart';
import 'reward_management_panel.dart';
import 'reward_roadmap_timeline.dart';

class RewardsScreen extends StatefulWidget {
  const RewardsScreen({super.key});
  @override
  State<RewardsScreen> createState() => _RewardsScreenState();
}

class _RewardsScreenState extends State<RewardsScreen> {
  Map? data;
  final codes = <String, String>{};
  String? message;
  int? epoch;
  bool busy = false;
  bool managing = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = AppScope.of(context);
    if (epoch != state.accountEpoch) {
      epoch = state.accountEpoch;
      data = null;
      codes.clear();
      message = null;
      busy = false;
      managing = false;
      load();
    }
  }

  Future<void> load() async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    if (state.guest || state.service == null) return;
    try {
      final result = await state.service!.api.get('/rewards');
      if (!mounted || !state.isCurrent(owner)) return;
      setState(() {
        data = result['data'] as Map?;
        message = null;
      });
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(
          () => message = context.l10n.restUnableToLoadRewardsPleaseRetry,
        );
      }
    }
  }

  Future<void> reveal(String id) async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    setState(() {
      busy = true;
      message = null;
    });
    try {
      final result = await state.service!.api.post(
        '/rewards/$id/reveal',
        body: {},
      );
      if (!mounted || !state.isCurrent(owner)) return;
      final code = (result['data'] as Map?)?['code'];
      if (code is String) setState(() => codes[id] = code);
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(
          () => message = context.l10n.restUnableToRevealCodePleaseRetry,
        );
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  Future<void> equip(String id, bool equipped) async {
    final state = AppScope.of(context),
        owner = AppScope.of(context).accountEpoch;
    setState(() => busy = true);
    try {
      await state.service!.api.post(
        '/rewards/$id/equip',
        body: {'equipped': equipped},
      );
      if (!mounted || !state.isCurrent(owner)) return;
      await load();
      await state.loadRewardEquipment();
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = context.l10n.restUnableToEquipPleaseRetry);
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  Future<void> copy(String code) async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    try {
      await Clipboard.setData(ClipboardData(text: code));
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = context.l10n.restCopied);
      }
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(
          () => message = context.l10n.restSelectTheCodeToCopyItManually,
        );
      }
    }
  }

  Future<void> seen() async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    final fresh = ((data?['grants'] as List?) ?? [])
        .whereType<Map>()
        .where((row) => row['seenAt'] == null)
        .toList();
    setState(() => busy = true);
    try {
      for (final grant in fresh) {
        if (!state.isCurrent(owner)) return;
        await state.service!.api.post(
          '/rewards/${grant['_id']}/seen',
          body: {},
        );
      }
      if (!mounted || !state.isCurrent(owner)) return;
      setState(() {
        for (final grant in fresh) {
          grant['seenAt'] = 'seen';
        }
      });
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => message = context.l10n.restUnableToSavePleaseRetry);
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final canManage =
        context.watch<AuthProvider>().can('rewards:write') && !state.guest;
    return AppPage(
      title: context.l10n.rewards,
      actions: [
        if (canManage)
          TextButton(
            onPressed: () {
              setState(() => managing = !managing);
              if (!managing) load();
            },
            child: Text(
              managing ? context.l10n.restPersonal : context.l10n.restManage,
            ),
          ),
      ],
      child: RewardCelebrationHost(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (canManage && managing)
              const RewardManagementPanel()
            else ...[
              if (state.guest)
                Text(context.l10n.restSignInToEarnLearningRewards)
              else if (data != null)
                RewardsView(
                  data: data!,
                  codes: codes,
                  busy: busy,
                  onReveal: (id) => reveal(id),
                  onCopy: (code) => copy(code),
                  onSeen: () => seen(),
                  onEquip: equip,
                )
              else if (message == null)
                const Center(child: CircularProgressIndicator()),
              if (message != null) ...[
                const SizedBox(height: 8),
                Semantics(liveRegion: true, child: Text(message!)),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    onPressed: busy ? null : load,
                    child: Text(context.l10n.restReload),
                  ),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class RewardsView extends StatelessWidget {
  const RewardsView({
    super.key,
    required this.data,
    required this.codes,
    required this.busy,
    required this.onReveal,
    required this.onCopy,
    required this.onSeen,
    this.onEquip,
  });
  final Map data;
  final Map<String, String> codes;
  final bool busy;
  final ValueChanged<String> onReveal, onCopy;
  final VoidCallback onSeen;
  final void Function(String, bool)? onEquip;

  @override
  Widget build(BuildContext context) {
    if (data['enabled'] != true) {
      return Text(context.l10n.restRewardsAreTemporarilyDisabled);
    }
    final days = (data['streakDays'] as num? ?? 0).toInt();
    final next = data['next'] as Map?;
    final threshold = (next?['threshold'] as num? ?? 0).toInt();
    final nextName = next?['name'] as String?;
    final grants = ((data['grants'] as List?) ?? [])
        .whereType<Map>()
        .where((r) => r['status'] != 'REVOKED' && r['kind'] != 'GOAL')
        .toList();
    final catalog = ((data['catalog'] as List?) ?? [])
        .whereType<Map>()
        .where(
          (r) =>
              r['kind'] != 'GOAL' &&
              ((r['criteria'] as Map?)?['type'] ?? 'STREAK_DAYS') ==
                  'STREAK_DAYS',
        )
        .toList();
    final milestones =
        catalog
            .map(
              (r) =>
                  ((r['criteria'] as Map?)?['threshold'] as num? ?? 0).toInt(),
            )
            .where((d) => d > 0)
            .toSet()
            .toList()
          ..sort();
    final fresh = grants.where((r) => r['seenAt'] == null).length;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                context.l10n.restYourAchievements,
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
            if (grants.isNotEmpty)
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: scheme.primaryContainer,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  context.l10n.restP0Earned(grants.length),
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: scheme.onPrimaryContainer,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 10),
        if (fresh > 0) ...[
          Semantics(
            liveRegion: true,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: scheme.primaryContainer.withValues(alpha: .55),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: scheme.primary.withValues(alpha: .35),
                ),
              ),
              child: Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 6,
                children: [
                  Text(
                    context.l10n.restYouEarnedP0Rewards(fresh),
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  FilledButton.tonal(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      shape: const StadiumBorder(),
                    ),
                    onPressed: busy ? null : onSeen,
                    child: Text(context.l10n.restClaimViewRewards),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
        ],
        _AchievementTabs(
          grants: grants,
          builder: (selected) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final grant in selected)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: RewardHeroCard(
                    grant: grant,
                    busy: busy,
                    revealedCode: codes['${grant['_id']}'],
                    onEquip: onEquip,
                    onReveal: onReveal,
                    onCopy: onCopy,
                  ),
                ),
            ],
          ),
        ),
        if (grants.isEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(
              context.l10n.restLearnEveryDayToEarnYourFirstReward,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
          ),
        const SizedBox(height: 10),
        StreakProgressStrip(
          days: days,
          nextName: nextName,
          nextThreshold: threshold,
        ),
        if (milestones.isNotEmpty) ...[
          const SizedBox(height: 16),
          RewardRoadmapTimeline(
            days: days,
            milestones: milestones,
            catalog: catalog,
            nextThreshold: threshold,
          ),
        ],
      ],
    );
  }
}

class _AchievementTabs extends StatefulWidget {
  const _AchievementTabs({required this.grants, required this.builder});
  final List<Map> grants;
  final Widget Function(List<Map>) builder;
  @override
  State<_AchievementTabs> createState() => _AchievementTabsState();
}

class _AchievementTabsState extends State<_AchievementTabs> {
  String? selected;
  Map<String, String> get kinds => {
    'BADGE': context.l10n.restBadges,
    'TITLE': context.l10n.restTitles,
    'AVATAR_FRAME': context.l10n.restAvatarFrames,
    'AVATAR_PICTURE': context.l10n.restPictures,
  };

  @override
  Widget build(BuildContext context) {
    final kind =
        selected ??
        widget.grants
            .where((g) => kinds.containsKey(g['kind']))
            .firstOrNull?['kind'] ??
        'BADGE';
    final scheme = Theme.of(context).colorScheme;
    final filtered = widget.grants
        .where((g) => g['kind'] == kind || g['kind'] == 'VOUCHER_CODE')
        .toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final entry in kinds.entries)
              Builder(
                builder: (context) {
                  final count = widget.grants
                      .where((g) => g['kind'] == entry.key)
                      .length;
                  final isSelected = kind == entry.key;
                  return ChoiceChip(
                    selected: isSelected,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    showCheckmark: false,
                    label: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(entry.value),
                        if (count > 0) ...[
                          const SizedBox(width: 5),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 1,
                            ),
                            decoration: BoxDecoration(
                              color: isSelected
                                  ? scheme.primary.withValues(alpha: .2)
                                  : scheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              '$count',
                              style: Theme.of(context).textTheme.labelSmall
                                  ?.copyWith(fontWeight: FontWeight.w700),
                            ),
                          ),
                        ],
                      ],
                    ),
                    onSelected: (_) => setState(() => selected = entry.key),
                  );
                },
              ),
          ],
        ),
        const SizedBox(height: 10),
        if (!widget.grants.any((g) => g['kind'] == kind) &&
            widget.grants.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(
              context.l10n.restNoAchievementsOfThisTypeYetKeepLearning,
              style: Theme.of(context).textTheme.bodyMedium
                  ?.copyWith(color: scheme.onSurfaceVariant),
            ),
          ),
        widget.builder(filtered),
      ],
    );
  }
}

import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../core/app_state.dart';
import 'reward_visual.dart';

/// Mount once below AppScope after login (for example around the home content).
class RewardCelebrationHost extends StatefulWidget {
  const RewardCelebrationHost({super.key, required this.child});
  final Widget child;
  @override
  State<RewardCelebrationHost> createState() => _RewardCelebrationHostState();
}

class _RewardCelebrationHostState extends State<RewardCelebrationHost> {
  static final _active = Expando<Object>();
  AppState? state;
  int? epoch;
  DialogRoute<String>? dialog;
  String? error;
  bool running = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final current = AppScope.of(context);
    state = current;
    if (epoch == current.accountEpoch) return;
    epoch = current.accountEpoch;
    error = null;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _dismiss();
      if (mounted) _load();
    });
  }

  void _dismiss() {
    final route = dialog;
    dialog = null;
    if (route?.isActive == true) route!.navigator?.removeRoute(route);
  }

  @override
  void dispose() {
    _dismiss();
    if (state != null && identical(_active[state!], this)) {
      _active[state!] = null;
    }
    super.dispose();
  }

  Future<void> _load() async {
    final account = state!, owner = epoch!;
    if (running ||
        account.guest ||
        account.accountId == null ||
        account.service == null ||
        _active[account] != null) {
      return;
    }
    running = true;
    _active[account] = this;
    bool valid() => mounted && account.isCurrent(owner) && epoch == owner;
    try {
      final response = await account.service!.api.get('/rewards/unseen');
      if (!valid()) return;
      final items = ((response['data'] as Map?)?['items'] as List? ?? [])
          .whereType<Map>()
          .where((r) => r['kind'] != 'GOAL' && r['status'] != 'REVOKED');
      for (final item in items) {
        if (!mounted || !valid()) return;
        final id = '${item['id'] ?? item['_id'] ?? ''}';
        if (id.isEmpty) continue;
        final route = dialog = DialogRoute<String>(
          context: context,
          barrierDismissible: false,
          builder: (_) => RewardCelebrationDialog(item: item),
        );
        final action = await Navigator.of(context).push(route);
        if (identical(dialog, route)) dialog = null;
        if (!valid() || action == null) return;
        // A failed acknowledgement leaves the reward unseen and available to retry.
        await account.service!.api.post('/rewards/$id/seen', body: {});
        if (!valid()) return;
        if (action == 'equip') {
          await account.service!.api.post(
            '/rewards/$id/equip',
            body: {'equipped': true},
          );
          if (!valid()) return;
          await account.loadRewardEquipment();
        }
      }
    } catch (_) {
      if (valid()) {
        setState(() => error = context.l10n.restUnableToSaveRewardPleaseRetry);
      }
    } finally {
      running = false;
      if (identical(_active[account], this)) _active[account] = null;
      if (mounted && epoch != owner) _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final notice = Semantics(
      liveRegion: true,
      child: TextButton(
        onPressed: () {
          setState(() => error = null);
          _load();
        },
        child: Text(error ?? ''),
      ),
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        if (!constraints.hasBoundedHeight) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [if (error != null) notice, widget.child],
          );
        }
        return Stack(
          fit: StackFit.passthrough,
          clipBehavior: Clip.none,
          children: [
            widget.child,
            if (error != null)
              Positioned(
                top: 8,
                left: 8,
                right: 8,
                child: Material(
                  borderRadius: BorderRadius.circular(12),
                  color: Theme.of(context).colorScheme.errorContainer,
                  child: notice,
                ),
              ),
          ],
        );
      },
    );
  }
}

class RewardCelebrationDialog extends StatelessWidget {
  const RewardCelebrationDialog({super.key, required this.item});
  final Map item;
  @override
  Widget build(BuildContext context) {
    final color = rewardTierColor(item['tier']);
    return PopScope(
      canPop: false,
      child: AlertDialog(
        scrollable: true,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(28),
          side: BorderSide(color: color),
        ),
        title: Text(context.l10n.restAMilestoneToBeProudOf),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TweenAnimationBuilder<double>(
              tween: Tween(begin: .92, end: 1),
              duration: MediaQuery.disableAnimationsOf(context)
                  ? Duration.zero
                  : const Duration(milliseconds: 260),
              builder: (_, value, child) =>
                  Transform.scale(scale: value, child: child),
              child: Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      color.withValues(alpha: .24),
                      color.withValues(alpha: 0),
                    ],
                  ),
                ),
                child: RewardVisual(item: item, size: 128),
              ),
            ),
            const SizedBox(height: 12),
            RewardTierChip(tier: item['tier']),
            const SizedBox(height: 12),
            Text(
              '${item['name']}',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 12),
            Semantics(
              liveRegion: true,
              child: Text(
                context.l10n.learnP0(
                  item['message'] ??
                      context.l10n.restCongratulationsOnYourNewReward,
                ),
                textAlign: TextAlign.center,
              ),
            ),
          ],
        ),
        actions: [
          if ([
            'TITLE',
            'AVATAR_FRAME',
            'AVATAR_PICTURE',
          ].contains(item['kind']))
            OutlinedButton(
              onPressed: () => Navigator.pop(context, 'equip'),
              child: Text(context.l10n.restUseNow),
            ),
          FilledButton(
            onPressed: () => Navigator.pop(context, 'seen'),
            child: Text(context.l10n.restWonderful),
          ),
        ],
      ),
    );
  }
}

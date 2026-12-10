import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/app_state.dart';
import '../../widgets/user_avatar.dart';
import 'reward_visual.dart';

class AvatarRewardPicker extends StatefulWidget {
  const AvatarRewardPicker({super.key});
  @override
  State<AvatarRewardPicker> createState() => _AvatarRewardPickerState();
}

class _AvatarRewardPickerState extends State<AvatarRewardPicker> {
  Map? data;
  int? epoch;
  bool busy = false, collapsed = false;
  String? preferenceKey;
  int _preferenceRevision = 0;
  bool? _storedCollapsed;
  String? error;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = AppScope.of(context);
    if (epoch != state.accountEpoch) {
      epoch = state.accountEpoch;
      data = null;
      error = null;
      busy = false;
      collapsed = false;
      _storedCollapsed = null;
      _preferenceRevision++;
      preferenceKey =
          'rewards.avatar.collapsed.${state.accountId ?? state.accountEpoch}';
      _readCollapsed(state.accountEpoch);
      load();
    }
  }

  Future<void> _readCollapsed(int owner) async {
    final key = preferenceKey!, revision = _preferenceRevision;
    final prefs = await SharedPreferences.getInstance();
    if (mounted &&
        epoch == owner &&
        preferenceKey == key &&
        revision == _preferenceRevision) {
      _storedCollapsed = prefs.getBool(key);
      setState(
        () => collapsed =
            prefs.getBool(key) ??
            (AppScope.of(context).rewardEquipment
                    .any((row) => row['kind'] == 'AVATAR_PICTURE') ||
                ((data?['grants'] as List?) ?? []).whereType<Map>().any(
                  (r) =>
                      r['kind'] == 'AVATAR_PICTURE' &&
                      r['equipped'] == true &&
                      r['status'] != 'REVOKED',
                )),
      );
    }
  }

  Future<void> _collapse(bool value) async {
    final key = preferenceKey!;
    _preferenceRevision++;
    _storedCollapsed = value;
    setState(() => collapsed = value);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(key, value);
  }

  Future<void> load() async {
    final state = AppScope.of(context), owner = stateEpoch;
    try {
      final result = await state.service!.api.get('/rewards');
      if (mounted && state.isCurrent(owner)) {
        setState(() {
          data = result['data'] as Map?;
          error = null;
          if (_storedCollapsed == null &&
              ((data?['grants'] as List?) ?? []).whereType<Map>().any(
                (r) =>
                    r['kind'] == 'AVATAR_PICTURE' &&
                    r['equipped'] == true &&
                    r['status'] != 'REVOKED',
              )) {
            collapsed = true;
          }
        });
      }
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => error = context.l10n.restUnableToLoadAvatars);
      }
    }
  }

  int get stateEpoch => epoch!;
  Future<void> select(String key) async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    setState(() => busy = true);
    try {
      final saved = await state.saveSettings({'avatarPicture': key});
      if (!saved) throw StateError('save');
      if (!mounted || !state.isCurrent(owner)) return;
      await state.loadRewardEquipment();
      await load();
      if (mounted && state.isCurrent(owner)) await _collapse(true);
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(
          () => error = context.l10n.restUnableToChangeAvatarPleaseRetry,
        );
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final grants = ((data?['grants'] as List?) ?? [])
        .whereType<Map>()
        .where((g) => g['status'] != 'REVOKED')
        .toList();
    final pictures = ((data?['catalog'] as List?) ?? [])
        .whereType<Map>()
        .where((r) => r['kind'] == 'AVATAR_PICTURE')
        .toList();
    final earned = pictures
        .where((p) => grants.any((g) => g['definitionId'] == p['_id']))
        .length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          expanded: !collapsed,
          child: TextButton(
            key: const Key('avatar-picker-toggle'),
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 56),
              padding: const EdgeInsets.symmetric(vertical: 8),
            ),
            onPressed: () => _collapse(!collapsed),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        context.l10n.restEarnedAvatars,
                        style: TextStyle(fontWeight: FontWeight.bold),
                      ),
                      Text(context.l10n.restP024Earned(earned)),
                    ],
                  ),
                ),
                Icon(collapsed ? Icons.expand_more : Icons.expand_less),
              ],
            ),
          ),
        ),
        if (!collapsed) ...[
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final picture in pictures)
                Builder(
                  builder: (context) {
                    final grant = grants
                        .where((g) => g['definitionId'] == picture['_id'])
                        .firstOrNull;
                    final selected = grant?['equipped'] == true;
                    final requirement = context.l10n.learnP0(
                      picture['description'] ??
                          context.l10n.restKeepLearningToUnlock,
                    );
                    return Tooltip(
                      message: grant == null
                          ? requirement
                          : '${picture['name']}',
                      child: Semantics(
                        selected: selected,
                        label: context.l10n.restP0P1(
                          picture['name'],
                          grant == null
                              ? requirement
                              : selected
                              ? context.l10n.restInUse
                              : context.l10n.restEarned,
                        ),
                        child: SizedBox(
                          width: 96,
                          height: 168,
                          child: OutlinedButton(
                            key: ValueKey(
                              'avatar-pick-${picture['avatarKey']}',
                            ),
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.all(6),
                              side: BorderSide(
                                width: selected ? 2 : 1,
                                color: selected
                                    ? Theme.of(context).colorScheme.primary
                                    : Theme.of(context)
                                          .colorScheme
                                          .outlineVariant,
                              ),
                            ),
                            onPressed: grant == null || busy
                                ? null
                                : () => select('${picture['avatarKey']}'),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Opacity(
                                  opacity: grant == null ? .35 : 1,
                                  child: RewardAvatarPicture(
                                    avatarKey: '${picture['avatarKey']}',
                                    size: 48,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '${picture['name']}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                Text(
                                  grant == null
                                      ? requirement
                                      : selected
                                      ? context.l10n.restInUse
                                      : context.l10n.restEarned,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  textAlign: TextAlign.center,
                                ),
                                Text(
                                  rewardTierLabel(context, picture['tier']),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    );
                  },
                ),
            ],
          ),
          TextButton(
            onPressed: busy ? null : () => select(''),
            child: Text(context.l10n.restUseDefaultAvatarColor),
          ),
        ],
        if (error != null) Semantics(liveRegion: true, child: Text(error!)),
      ],
    );
  }
}

import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../../widgets/user_avatar.dart';

const rewardTiers = {
  'COMMON': 'Thường',
  'RARE': 'Hiếm',
  'EPIC': 'Sử thi',
  'LEGEND': 'Huyền thoại',
};

Color rewardTierColor(Object? tier) => switch (tier) {
  'LEGEND' => const Color(0xffffc45c),
  'EPIC' => const Color(0xffc5a0ff),
  'RARE' => const Color(0xff74c9ff),
  _ => const Color(0xff70d9bb),
};

/// Theme-aware foreground accent for tier text, borders, and icons so light
/// mode maintains WCAG contrast while dark mode keeps luminous tier colours.
Color rewardTierAccent(Object? tier, Brightness brightness) {
  if (brightness == Brightness.dark) return rewardTierColor(tier);
  return switch (tier) {
    'LEGEND' => const Color(0xff9a5800),
    'EPIC' => const Color(0xff6b38d4),
    'RARE' => const Color(0xff0b66a8),
    _ => const Color(0xff0f766e),
  };
}

class RewardVisual extends StatelessWidget {
  const RewardVisual({super.key, required this.item, this.size = 56});
  final Map item;
  final double size;
  @override
  Widget build(BuildContext context) => Semantics(
    image: true,
    label: context.l10n.restRewardIllustrationP0(
      item['name'] ?? context.l10n.rewards,
    ),
    excludeSemantics: true,
    child: _visual(context),
  );

  Widget _visual(BuildContext context) {
    if (item['kind'] == 'AVATAR_PICTURE') {
      return RewardAvatarPicture(
        avatarKey: '${item['avatarKey'] ?? 'avatar-01'}',
        size: size,
      );
    }
    if (item['kind'] == 'AVATAR_FRAME') {
      return UserAvatar(
        name: 'S',
        url: '',
        color: Theme.of(context).colorScheme.primaryContainer,
        radius: size / 2,
        frameStyle: item['frameStyle'] as String?,
        accountId: 'reward-preview',
      );
    }
    final icon = '${item['icon'] ?? ''}';
    final accent = rewardTierAccent(item['tier'], Theme.of(context).brightness);
    final fallback = Center(
      child: icon.isEmpty || RegExp(r'^badge-\d{2}$').hasMatch(icon)
          ? Icon(
              Icons.workspace_premium_outlined,
              size: size * .65,
              color: accent,
            )
          : Text(
              icon,
              maxLines: 1,
              style: TextStyle(fontSize: size * .5),
              overflow: TextOverflow.ellipsis,
            ),
    );
    return SizedBox(
      width: size,
      height: size,
      child: RegExp(r'^badge-\d{2}$').hasMatch(icon)
          ? SvgPicture.asset(
              'assets/rewards/badges/$icon.svg',
              placeholderBuilder: (_) => fallback,
              errorBuilder: (_, _, _) => fallback,
            )
          : fallback,
    );
  }
}

class RewardTierChip extends StatelessWidget {
  const RewardTierChip({super.key, required this.tier, this.compact = false});
  final Object? tier;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final brightness = Theme.of(context).brightness;
    final accent = rewardTierAccent(tier, brightness);
    final glow = rewardTierColor(tier);
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 7 : 9,
        vertical: compact ? 2 : 4,
      ),
      decoration: BoxDecoration(
        color: glow.withValues(
          alpha: brightness == Brightness.dark ? .16 : .18,
        ),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(
          color: accent.withValues(
            alpha: brightness == Brightness.dark ? .45 : .3,
          ),
        ),
      ),
      child: Text(
        rewardTierLabel(context, tier),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          color: accent,
          fontSize: compact ? 11 : 12,
          fontWeight: FontWeight.w700,
          height: 1.2,
        ),
      ),
    );
  }
}

String rewardTierLabel(BuildContext context, Object? tier) => switch (tier) {
  'RARE' => context.l10n.restRare,
  'EPIC' => context.l10n.restEpic,
  'LEGEND' => context.l10n.restLegendary,
  _ => context.l10n.restCommon,
};

String? rewardKindLabel(BuildContext context, Object? kind) => switch (kind) {
  'AVATAR_FRAME' => context.l10n.restRewardAvatarFrame,
  'AVATAR_PICTURE' => context.l10n.restRewardAvatarPicture,
  'BADGE' => context.l10n.restBadges,
  'TITLE' => context.l10n.restTitles,
  'VOUCHER_CODE' => context.l10n.restRewardVoucher,
  _ => null,
};

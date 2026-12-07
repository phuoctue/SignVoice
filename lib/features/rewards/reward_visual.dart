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

class RewardVisual extends StatelessWidget {
  const RewardVisual({super.key, required this.item, this.size = 56});
  final Map item;
  final double size;
  @override
  Widget build(BuildContext context) {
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
    final fallback = Center(
      child: icon.isEmpty || RegExp(r'^badge-\d{2}$').hasMatch(icon)
          ? Icon(
              Icons.workspace_premium_outlined,
              size: size * .65,
              color: rewardTierColor(item['tier']),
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
  const RewardTierChip({super.key, required this.tier});
  final Object? tier;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
    decoration: BoxDecoration(
      color: rewardTierColor(tier).withValues(alpha: .12),
      borderRadius: BorderRadius.circular(10),
    ),
    child: Text(
      rewardTiers[tier] ?? 'Thường',
      style: TextStyle(
        color: rewardTierColor(tier),
        fontWeight: FontWeight.w700,
      ),
    ),
  );
}

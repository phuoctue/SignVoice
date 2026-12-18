import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'avatar_with_frame.dart';

import '../services/api/api_config.dart';
import '../core/app_state.dart';
import '../core/app_theme_models.dart';
import '../core/theme.dart';
import '../services/user/avatar_image_cache.dart';

const avatarColors = [
  AppColors.blue,
  AppColors.teal,
  AppColors.purple,
  AppColors.green,
];

class UserAvatar extends StatefulWidget {
  const UserAvatar({
    super.key,
    required this.name,
    required this.url,
    required this.color,
    this.radius = 42,
    this.preview,
    this.accountId,
    this.frameStyle,
    this.emoji,
    this.title,
  });
  final String name, url;
  final Color color;
  final double radius;
  final Uint8List? preview;
  final String? accountId;
  final String? frameStyle, emoji, title;
  @override
  State<UserAvatar> createState() => _UserAvatarState();
}

class _UserAvatarState extends State<UserAvatar> {
  static const _retryDelays = [
    Duration(seconds: 3),
    Duration(seconds: 10),
    Duration(seconds: 30),
  ];
  Future<Uint8List>? _loading;
  Timer? _retry;
  int _failures = 0;

  void _forget() {
    _retry?.cancel();
    _retry = null;
    _loading = null;
    _failures = 0;
  }

  /// A failed read is never kept: it is tried again a few times, and again on
  /// the next mount or when the url changes.
  Future<Uint8List> _load(String accountId, String url) {
    final future = _loading = avatarImages.load(accountId, url);
    future.then<void>(
      (_) => _failures = 0,
      onError: (Object _) {
        if (!mounted || !identical(_loading, future)) return;
        if (_failures >= _retryDelays.length) return;
        _retry = Timer(_retryDelays[_failures++], () {
          if (mounted && identical(_loading, future)) {
            setState(() => _loading = null);
          }
        });
      },
    );
    return future;
  }

  @override
  void didUpdateWidget(UserAvatar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url ||
        oldWidget.accountId != widget.accountId) {
      _forget();
    }
  }

  @override
  void dispose() {
    _retry?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final UserAvatar(:name, :url, :color, :radius, :preview, :accountId) =
        widget;
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    final picture = scope?.notifier?.rewardEquipment
        .where((item) => item['kind'] == 'AVATAR_PICTURE')
        .firstOrNull?['avatarKey'];
    final ownPicture =
        preview == null &&
        picture is String &&
        (accountId == null || accountId == scope?.notifier?.accountId);
    Widget avatar(Uint8List? cached, {bool useNetwork = true}) => Semantics(
      label: 'Ảnh đại diện ${name.trim()}',
      image: true,
      child: Tooltip(
        message: widget.title ?? '',
        child: AvatarWithFrame(
          size: radius * 2,
          frameStyle: widget.frameStyle,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              CircleAvatar(
                radius: radius,
                backgroundColor: color,
                foregroundImage: preview != null || cached != null
                    ? MemoryImage((preview ?? cached)!)
                    : url.isEmpty || !useNetwork
                    ? null
                    : NetworkImage(ApiConfig.avatarMediaUrl(url)),
                onForegroundImageError:
                    preview == null &&
                        cached == null &&
                        (url.isEmpty || !useNetwork)
                    ? null
                    : (_, _) {},
                child: ownPicture
                    ? RewardAvatarPicture(avatarKey: picture, size: radius * 2)
                    : Text(
                        name.isEmpty ? 'S' : name.characters.first,
                        style: TextStyle(
                          fontSize: radius * .7,
                          color: contrastRatio(Colors.white, color) >= 4.5
                              ? Colors.white
                              : AppColors.ink,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
    if (preview == null &&
        picture is String &&
        (accountId == null || accountId == scope?.notifier?.accountId)) {
      return avatar(null, useNetwork: false);
    }
    final cached = avatarImages.peek(accountId, url);
    if (preview != null ||
        cached != null ||
        !avatarImages.accepts(accountId, url)) {
      return avatar(cached);
    }
    final loading = _loading ?? _load(accountId!, url);
    return FutureBuilder<Uint8List>(
      future: loading,
      builder: (_, snapshot) => avatar(snapshot.data, useNetwork: false),
    );
  }
}

// Bundled art uses the stable avatar keys; native artwork remains a safe fallback.
class RewardAvatarPicture extends StatelessWidget {
  const RewardAvatarPicture({
    super.key,
    required this.avatarKey,
    this.size = 56,
  });
  final String avatarKey;
  final double size;
  static const symbols = [
    Icons.front_hand,
    Icons.pets,
    Icons.eco,
    Icons.rocket_launch,
    Icons.star,
    Icons.public,
    Icons.visibility,
    Icons.favorite,
    Icons.landscape,
    Icons.water,
    Icons.verified,
    Icons.nightlight_round,
    Icons.cruelty_free,
    Icons.cloud,
    Icons.wb_sunny,
    Icons.menu_book,
    Icons.bubble_chart,
    Icons.local_florist,
    Icons.flutter_dash,
    Icons.workspace_premium,
    Icons.diamond,
    Icons.face,
    Icons.navigation,
    Icons.satellite_alt,
  ];
  @override
  Widget build(BuildContext context) {
    final i = ((int.tryParse(avatarKey.split('-').last) ?? 1) - 1).clamp(0, 23);
    return Semantics(
      image: true,
      label: 'Ảnh đại diện phần thưởng ${i + 1}',
      child: SvgPicture.asset(
        'assets/avatars/$avatarKey.svg',
        width: size,
        height: size,
        placeholderBuilder: (_) => _fallback(i),
        errorBuilder: (_, _, _) => _fallback(i),
      ),
    );
  }

  Widget _fallback(int i) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      gradient: LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          [const Color(0xff71cfb5), const Color(0xff247e90)],
          [const Color(0xff8dbbff), const Color(0xff6352b9)],
          [const Color(0xffa6d77c), const Color(0xff287f68)],
          [const Color(0xffc39bf0), const Color(0xff495bbb)],
          [const Color(0xffffd57b), const Color(0xffe9845f)],
          [const Color(0xff7ee5db), const Color(0xff3058ab)],
        ][i % 6],
      ),
    ),
    child: Icon(symbols[i], size: size * .56, color: const Color(0xfffff4d8)),
  );
}

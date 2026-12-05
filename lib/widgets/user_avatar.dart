import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../services/api/api_config.dart';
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
  Future<Uint8List>? _loading;
  @override
  void didUpdateWidget(UserAvatar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url ||
        oldWidget.accountId != widget.accountId) {
      _loading = null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final UserAvatar(:name, :url, :color, :radius, :preview, :accountId) =
        widget;
    Widget avatar(Uint8List? cached, {bool useNetwork = true}) => Semantics(
      label: 'Ảnh đại diện ${name.trim()}',
      image: true,
      child: Tooltip(
        message: widget.title ?? '',
        child: Container(
          padding: widget.frameStyle == null
              ? EdgeInsets.zero
              : const EdgeInsets.all(3),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: widget.frameStyle == null
                ? null
                : LinearGradient(
                    colors: switch (widget.frameStyle) {
                      'silver' => [
                        const Color(0xff8e9dab),
                        const Color(0xfff3f7ff),
                      ],
                      'gold' => [
                        const Color(0xffe6a21c),
                        const Color(0xfffff1a0),
                      ],
                      'emerald' => [
                        const Color(0xff059669),
                        const Color(0xff99f6cf),
                      ],
                      'sapphire' => [
                        const Color(0xff2563eb),
                        const Color(0xffa5e7ff),
                      ],
                      'ruby' => [
                        const Color(0xffbe123c),
                        const Color(0xfffda4af),
                      ],
                      'rainbow' => [
                        Colors.red,
                        Colors.amber,
                        Colors.green,
                        Colors.blue,
                        Colors.purple,
                      ],
                      'legend' => [
                        Colors.amber,
                        const Color(0xfffef3c7),
                        Colors.deepPurpleAccent,
                        Colors.lightBlueAccent,
                      ],
                      _ => [const Color(0xffb66e36), const Color(0xfff3ce96)],
                    },
                  ),
          ),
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
                child: Text(
                  name.isEmpty ? 'S' : name.characters.first,
                  style: TextStyle(
                    fontSize: radius * .7,
                    color: Colors.white,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              if (widget.emoji != null)
                Positioned(
                  right: -3,
                  bottom: -3,
                  child: Text(
                    widget.emoji!,
                    style: TextStyle(fontSize: radius * .6),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    final cached = avatarImages.peek(accountId, url);
    if (preview != null ||
        cached != null ||
        !avatarImages.accepts(accountId, url)) {
      return avatar(cached);
    }
    _loading ??= avatarImages.load(accountId!, url);
    return FutureBuilder<Uint8List>(
      future: _loading,
      builder: (_, snapshot) => avatar(snapshot.data, useNetwork: false),
    );
  }
}

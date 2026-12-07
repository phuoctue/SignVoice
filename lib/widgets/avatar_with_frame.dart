import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// The total size includes all ornaments; the portrait uses the central 70%.
class AvatarWithFrame extends StatelessWidget {
  const AvatarWithFrame({
    super.key,
    required this.child,
    this.size = 84,
    this.frameStyle,
  });
  final Widget child;
  final double size;
  final String? frameStyle;

  @override
  Widget build(BuildContext context) {
    final framed = frameStyle != null && frameStyle!.isNotEmpty;
    final portrait = framed ? size * .70 : size;
    final fallback = IgnorePointer(
      child: Container(
        key: const Key('avatar-frame-fallback'),
        margin: EdgeInsets.all(size * .10),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(
            color: switch (frameStyle) {
              'silver' || 'crystal' => Colors.blueGrey.shade200,
              'emerald' || 'laurel' => Colors.tealAccent,
              'ruby' || 'flame' || 'phoenix' => Colors.redAccent,
              'sapphire' || 'galaxy' => Colors.lightBlueAccent,
              'aurora' || 'rainbow' => Colors.purpleAccent,
              _ => Colors.amber,
            },
            width: (size * .04).clamp(1.0, 5.0),
          ),
        ),
      ),
    );
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.center,
        children: [
          SizedBox(
            width: portrait,
            height: portrait,
            child: FittedBox(child: child),
          ),
          if (framed)
            Positioned.fill(
              child: ExcludeSemantics(
                child: SvgPicture.asset(
                  'assets/rewards/frames/$frameStyle.svg',
                  fit: BoxFit.contain,
                  clipBehavior: Clip.none,
                  allowDrawingOutsideViewBox: true,
                  placeholderBuilder: (_) => fallback,
                  errorBuilder: (_, _, _) => fallback,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

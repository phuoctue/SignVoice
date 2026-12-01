import 'package:flutter/material.dart';

/// Lazy, variable-height rows keep large text and long topic names readable.
class LearningCardSliver extends StatelessWidget {
  const LearningCardSliver({
    super.key,
    required this.itemCount,
    required this.itemBuilder,
    this.preferDesktop = false,
  });

  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final bool preferDesktop;

  @override
  Widget build(BuildContext context) => SliverLayoutBuilder(
    builder: (context, constraints) {
      final columns =
          preferDesktop &&
              constraints.crossAxisExtent >= 720 &&
              MediaQuery.textScalerOf(context).scale(1) < 1.6
          ? ((constraints.crossAxisExtent + 16) / 376).floor().clamp(1, 3)
          : 1;
      return SliverList.builder(
        itemCount: (itemCount / columns).ceil(),
        itemBuilder: (context, row) => Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var column = 0; column < columns; column++) ...[
                if (column > 0) const SizedBox(width: 16),
                Expanded(
                  child: row * columns + column < itemCount
                      ? itemBuilder(context, row * columns + column)
                      : const SizedBox.shrink(),
                ),
              ],
            ],
          ),
        ),
      );
    },
  );
}

/// Headers and lazy card sections share one viewport, without shrink wrapping.
List<Widget> learningSlivers(
  List<Widget> sections, {
  required EdgeInsets padding,
}) {
  final slivers = <Widget>[
    for (final section in sections)
      if (section is SliverMainAxisGroup)
        ...section.children
      else if (section is LearningCardSliver)
        section
      else
        SliverToBoxAdapter(child: section),
  ];
  return [
    SliverToBoxAdapter(child: SizedBox(height: padding.top)),
    for (final sliver in slivers)
      SliverPadding(
        padding: EdgeInsets.only(left: padding.left, right: padding.right),
        sliver: sliver,
      ),
    SliverToBoxAdapter(child: SizedBox(height: padding.bottom)),
  ];
}

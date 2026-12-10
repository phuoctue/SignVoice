import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

final notebookButtonStyle = FilledButton.styleFrom(
  minimumSize: const Size(48, 48),
  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
);

class NotebookError extends StatelessWidget {
  const NotebookError({super.key, required this.onRetry, this.message});
  final VoidCallback onRetry;
  final String? message;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Semantics(
        liveRegion: true,
        child: Text(
          message ?? context.l10n.learnUnableToLoadDataPleaseTryAgain,
        ),
      ),
      const SizedBox(height: 8),
      OutlinedButton.icon(
        style: notebookButtonStyle,
        onPressed: onRetry,
        icon: const Icon(Icons.refresh),
        label: Text(context.l10n.retry),
      ),
    ],
  );
}

class NotebookPager extends StatelessWidget {
  const NotebookPager({
    super.key,
    required this.page,
    required this.pages,
    required this.onPage,
  });
  final int page, pages;
  final ValueChanged<int>? onPage;
  @override
  Widget build(BuildContext context) => Column(
    children: [
      Text('Trang $page/${pages == 0 ? 1 : pages}'),
      Wrap(
        spacing: 8,
        children: [
          TextButton(
            style: notebookButtonStyle,
            onPressed: page <= 1 || onPage == null
                ? null
                : () => onPage!(page - 1),
            child: Text(context.l10n.learnPreviousPage),
          ),
          TextButton(
            style: notebookButtonStyle,
            onPressed: page >= pages || onPage == null
                ? null
                : () => onPage!(page + 1),
            child: Text(context.l10n.learnNextPage),
          ),
        ],
      ),
    ],
  );
}

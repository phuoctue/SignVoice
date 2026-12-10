import '../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../l10n/localized_error.dart';
import 'ui.dart';

class LoadErrorNotice extends StatelessWidget {
  const LoadErrorNotice({
    super.key,
    required this.error,
    required this.onRetry,
    this.cached = false,
  });
  final Object error;
  final VoidCallback? onRetry;
  final bool cached;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Semantics(
        liveRegion: true,
        child: Notice(
          context.l10n.learnP0P1(
            error is String
                ? error as String
                : localizedUserError(context, error),
            cached ? ' ${context.l10n.restCachedData}' : '',
          ),
        ),
      ),
      TextButton(onPressed: onRetry, child: Text(context.l10n.retry)),
    ],
  );
}

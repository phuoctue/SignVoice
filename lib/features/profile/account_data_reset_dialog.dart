import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../l10n/localized_error.dart';

class AccountDataResetDialog extends StatefulWidget {
  const AccountDataResetDialog({super.key, required this.submit});
  final Future<void> Function() submit;
  @override
  State<AccountDataResetDialog> createState() => _AccountDataResetDialogState();
}

class _AccountDataResetDialogState extends State<AccountDataResetDialog> {
  String word = '';
  String? error;
  bool busy = false;

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      title: Text(context.l10n.restConfirmDeleteLearningAndPersonalData),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              context
                  .l10n
                  .restDeleteFavoritesConversationsLookupHistoryLearningProgressNotes,
            ),
            const SizedBox(height: 12),
            TextField(
              enabled: !busy,
              onChanged: (value) => setState(() => word = value),
              decoration: InputDecoration(
                labelText: context.l10n.restTypeXAToConfirm,
              ),
            ),
            if (error != null)
              Text(
                error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context, false),
          child: Text(context.l10n.cancel),
        ),
        FilledButton(
          onPressed: busy || word != 'XÓA'
              ? null
              : () async {
                  setState(() {
                    busy = true;
                    error = null;
                  });
                  try {
                    await widget.submit();
                    if (context.mounted) Navigator.pop(context, true);
                  } catch (failure) {
                    if (mounted) {
                      setState(() {
                        busy = false;
                        error = localizedUserError(context, failure);
                      });
                    }
                  }
                },
          child: Text(
            busy
                ? context.l10n.restDeleting
                : error != null
                ? context.l10n.retry
                : context.l10n.restDeleteData,
          ),
        ),
      ],
    ),
  );
}

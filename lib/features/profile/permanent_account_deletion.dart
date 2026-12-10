import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/app_state.dart';
import '../../l10n/localized_error.dart';

class PermanentDeletionDialog extends StatefulWidget {
  const PermanentDeletionDialog({
    super.key,
    required this.local,
    required this.submit,
  });
  final bool local;
  final Future<void> Function(String?) submit;
  @override
  State<PermanentDeletionDialog> createState() =>
      _PermanentDeletionDialogState();
}

class _PermanentDeletionDialogState extends State<PermanentDeletionDialog> {
  final password = TextEditingController(),
      confirmation = TextEditingController();
  bool busy = false;
  String? error;
  @override
  void dispose() {
    password.dispose();
    confirmation.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      title: Text(context.l10n.restPermanentlyDeleteAccount),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              context.l10n.restAfter7DaysYourProfileSettingsSessionsLearning,
            ),
            const SizedBox(height: 12),
            Text(context.l10n.restDuringThe7DayWaitingPeriodOtherSessions),
            const SizedBox(height: 12),
            if (widget.local)
              TextField(
                controller: password,
                obscureText: true,
                enabled: !busy,
                autofillHints: const [AutofillHints.password],
                decoration: InputDecoration(
                  labelText: context.l10n.currentPassword,
                ),
              )
            else
              Text(context.l10n.restYouMustSignInAgainWithin10Minutes),
            const SizedBox(height: 12),
            TextField(
              controller: confirmation,
              enabled: !busy,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                labelText: context.l10n.restTypeXAToConfirm,
              ),
            ),
            if (error != null)
              Semantics(
                liveRegion: true,
                child: Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          autofocus: true,
          onPressed: busy ? null : () => Navigator.pop(context),
          child: Text(context.l10n.cancel),
        ),
        FilledButton(
          onPressed: busy || confirmation.text != 'XÓA'
              ? null
              : () async {
                  if (widget.local && password.text.isEmpty) {
                    setState(
                      () => error =
                          context.l10n.restPleaseEnterYourCurrentPassword,
                    );
                    return;
                  }
                  setState(() {
                    busy = true;
                    error = null;
                  });
                  try {
                    await widget.submit(widget.local ? password.text : null);
                    if (context.mounted) Navigator.pop(context);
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
                ? context.l10n.restSubmitting
                : context.l10n.restRequestDeletionAfter7Days,
          ),
        ),
      ],
    ),
  );
}

class DeletionStatusBanner extends StatefulWidget {
  const DeletionStatusBanner({super.key, required this.state});
  final AppState state;
  @override
  State<DeletionStatusBanner> createState() => _DeletionStatusBannerState();
}

class _DeletionStatusBannerState extends State<DeletionStatusBanner> {
  Timer? timer;
  int readSequence = 0;
  bool busy = false;
  String? error;
  @override
  void initState() {
    super.initState();
    timer = Timer.periodic(const Duration(minutes: 1), (_) => _refresh());
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> _refresh() async {
    final state = widget.state, epoch = widget.state.accountEpoch;
    if (busy || state.service == null) return;
    final sequence = ++readSequence;
    try {
      final status = await state.service!.deletionStatus();
      if (mounted && state.isCurrent(epoch) && sequence == readSequence) {
        state.setDeletionRequest(status);
      }
    } catch (_) {
      /* Keep the last known pending banner until a successful refresh. */
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.state, status = state.deletionRequest;
    if (status == null) return const SizedBox.shrink();
    final date = DateTime.tryParse('${status['scheduledPurgeAt']}')?.toLocal();
    final remaining = (status['remainingSeconds'] as num?)?.toDouble() ?? 0;
    final days = (remaining / 86400).ceil();
    final when = date == null
        ? context.l10n.restTheScheduledDate
        : context.l10n.localeName == 'en'
        ? DateFormat.yMd(context.l10n.localeName).add_Hm().format(date)
        : '${date.day}/${date.month}/${date.year} ${date.hour}:${date.minute.toString().padLeft(2, '0')}';
    return Material(
      color: Theme.of(context).colorScheme.secondaryContainer,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Semantics(
                liveRegion: true,
                child: Text(
                  context.l10n.restYourAccountWillBePermanentlyDeletedOnP0(
                    when,
                    days,
                  ),
                ),
              ),
              if (error != null)
                Semantics(liveRegion: true, child: Text(error!)),
              TextButton(
                onPressed: busy || state.service == null
                    ? null
                    : () async {
                        final epoch = state.accountEpoch;
                        readSequence++;
                        setState(() {
                          busy = true;
                          error = null;
                        });
                        try {
                          final result = await state.service!.cancelDeletion();
                          if (mounted && state.isCurrent(epoch)) {
                            state.setDeletionRequest(result);
                          }
                        } catch (failure) {
                          if (mounted) {
                            setState(
                              () =>
                                  error = localizedUserError(context, failure),
                            );
                          }
                        } finally {
                          if (mounted) setState(() => busy = false);
                        }
                      },
                child: Text(
                  busy
                      ? context.l10n.restCanceling
                      : context.l10n.restCancelRequest,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import 'dart:convert';
import 'dart:async';

import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/ui.dart';
import 'session_format.dart';
import 'account_data_reset_dialog.dart';
import 'permanent_account_deletion.dart';
import '../../services/user/data_export.dart';
import '../../l10n/localized_error.dart';
import '../../widgets/load_error_notice.dart';

class AccountDataActions extends StatefulWidget {
  const AccountDataActions({
    super.key,
    this.exportFile = exportUserData,
    this.saveFile = saveUserData,
  });
  final Future<String> Function(String) exportFile;
  final Future<String> Function(String) saveFile;
  @override
  State<AccountDataActions> createState() => _AccountDataActionsState();
}

class _AccountDataActionsState extends State<AccountDataActions> {
  bool busy = false;
  bool sessionsOpen = false;
  String? error, message;
  List<Map<String, dynamic>>? sessions;
  Future<void> Function(AppState, int)? _retry;
  Completer<void>? _exportAbort;
  int? _exportEpoch;

  void _cancelExport() {
    final pending = _exportAbort;
    if (pending != null && !pending.isCompleted) pending.complete();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_exportEpoch != null &&
        _exportEpoch != AppScope.of(context).accountEpoch) {
      _cancelExport();
      busy = false;
      error = message = null;
      _retry = null;
    }
  }

  @override
  void dispose() {
    _cancelExport();
    super.dispose();
  }

  Future<void> _export(AppState state, int epoch, {required bool save}) async {
    final abort = Completer<void>();
    _exportAbort = abort;
    _exportEpoch = epoch;
    try {
      final data = await state.service!.exportData(abortTrigger: abort.future);
      if (!mounted || !state.isCurrent(epoch) || abort.isCompleted) return;
      final content = const JsonEncoder.withIndent('  ').convert(data);
      final result = await (save ? widget.saveFile : widget.exportFile)(
        content,
      );
      if (mounted && state.isCurrent(epoch) && !abort.isCompleted) {
        setState(
          () => message = context.l10n.localeName != 'en'
              ? result
              : result.startsWith('Đã lưu tệp JSON: ')
              ? context.l10n.restJsonFileSavedP0(
                  result.substring('Đã lưu tệp JSON: '.length),
                )
              : context.l10n.restJsonSharingOpenedChooseAnAppToShare,
        );
      }
    } catch (_) {
      if (!abort.isCompleted) rethrow;
    } finally {
      if (!abort.isCompleted) abort.complete();
      if (identical(_exportAbort, abort)) {
        _exportAbort = null;
        _exportEpoch = null;
      }
    }
  }

  Future<void> _run(
    Future<void> Function(AppState state, int epoch) task,
  ) async {
    final state = AppScope.of(context),
        epoch = AppScope.of(context).accountEpoch;
    setState(() {
      _retry = task;
      busy = true;
      error = null;
      message = null;
    });
    try {
      await task(state, epoch);
    } catch (failure) {
      if (mounted && state.isCurrent(epoch)) {
        setState(() => error = localizedUserError(context, failure));
      }
    } finally {
      if (mounted && state.isCurrent(epoch)) setState(() => busy = false);
    }
  }

  Future<bool> _confirm(
    AppState state,
    int epoch,
    String title,
    String text,
  ) async {
    final result = await confirm(context, title: title, message: text);
    return result && mounted && state.isCurrent(epoch);
  }

  void _toggleSessions() {
    if (sessionsOpen) {
      setState(() => sessionsOpen = false);
      return;
    }
    _run((state, epoch) async {
      final result = await state.service!.sessions();
      if (mounted && state.isCurrent(epoch)) {
        setState(() {
          sessions = result;
          sessionsOpen = true;
        });
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final copy = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    if (state.service == null) {
      return Notice(context.l10n.restDataActionsRequireAServerConnection);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (busy) ...[
          const LinearProgressIndicator(),
          if (_exportAbort != null)
            TextButton(
              onPressed: _cancelExport,
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              child: Text(context.l10n.restCancelExport),
            ),
          const SizedBox(height: 12),
        ],
        if (error != null) ...[
          LoadErrorNotice(
            error: error!,
            onRetry: busy || _retry == null ? null : () => _run(_retry!),
          ),
          const SizedBox(height: 12),
        ],
        if (message != null) ...[
          Notice(
            message!,
            color: AppColors.green,
            icon: Icons.check_circle_outline,
          ),
          const SizedBox(height: 12),
        ],
        _SessionsToggleTile(
          expanded: sessionsOpen,
          enabled: !busy,
          onTap: _toggleSessions,
        ),
        IconTile(
          icon: Icons.save_alt,
          title: context.l10n.restSaveJSONFile,
          subtitle: context.l10n.restSaveToTheAppSDocumentsFolderOn,
          onTap: busy
              ? null
              : () => _run((state, epoch) async {
                  await _export(state, epoch, save: true);
                }),
        ),
        IconTile(
          icon: Icons.download_outlined,
          title: context.l10n.restExportPersonalData,
          subtitle: context
              .l10n
              .restIncludesProgressAndSentenceExercisesLargeExportsMay,
          onTap: busy
              ? null
              : () => _run((state, epoch) async {
                  await _export(state, epoch, save: false);
                }),
        ),
        const SizedBox(height: 8),
        IconTile(
          icon: Icons.delete_outline,
          title: context.l10n.restDeleteLearningAndPersonalData,
          color: AppColors.red,
          onTap: busy
              ? null
              : () async {
                  final epoch = state.accountEpoch;
                  final deleted = await showDialog<bool>(
                    context: context,
                    barrierDismissible: false,
                    builder: (_) => AccountDataResetDialog(
                      submit: () async {
                        if (!state.isCurrent(epoch)) {
                          throw StateError(
                            context.l10n.restTheAccountHasChanged,
                          );
                        }
                        if (!await state.clearPersistedData()) {
                          throw StateError(
                            localizedStoredError(copy, state.error) ??
                                copy.restUnableToDeleteData,
                          );
                        }
                      },
                    ),
                  );
                  if (mounted && state.isCurrent(epoch) && deleted == true) {
                    setState(
                      () => message =
                          context.l10n.restDataDeletedYouAreStillSignedIn,
                    );
                  }
                },
        ),
        if (sessionsOpen) ...[
          const SizedBox(height: 8),
          if (sessions == null || sessions!.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 4, vertical: 4),
              child: BodyText(context.l10n.restNoActiveSessions),
            )
          else
            for (var i = 0; i < sessions!.length; i++) ...[
              if (i > 0) const SizedBox(height: 8),
              _SessionCard(
                session: sessions![i],
                busy: busy,
                surfaceTint: scheme.surfaceContainerHighest.withAlpha(80),
                onRevoke: () => _run((state, epoch) async {
                  final session = sessions![i];
                  if (!await _confirm(
                    state,
                    epoch,
                    context.l10n.restRevokeSession,
                    context.l10n.restThisDeviceWillNeedToSignInAgain,
                  )) {
                    return;
                  }
                  final current = await state.service!.revokeSession(
                    '${session['_id']}',
                  );
                  if (!context.mounted || !state.isCurrent(epoch)) return;
                  if (current) {
                    await context.read<AuthProvider>().logout();
                    if (context.mounted) {
                      openRoot(context, 'S05');
                    }
                  } else {
                    final result = await state.service!.sessions();
                    if (context.mounted && state.isCurrent(epoch)) {
                      setState(() {
                        sessions = result;
                        message = context.l10n.restSessionRevoked;
                      });
                    }
                  }
                }),
              ),
            ],
        ],
        const SizedBox(height: 8),
        IconTile(
          icon: Icons.history,
          title: context.l10n.restDeleteConversationHistory,
          onTap: busy
              ? null
              : () => _run((state, epoch) async {
                  if (!await _confirm(
                    state,
                    epoch,
                    context.l10n.restDeleteHistory,
                    context
                        .l10n
                        .restAllConversationsForThisAccountWillBeDeleted,
                  )) {
                    return;
                  }
                  if (!await state.clearHistory()) {
                    throw StateError(
                      localizedStoredError(copy, state.error) ??
                          copy.restProfileHistoryDeleteError,
                    );
                  }
                  if (context.mounted && state.isCurrent(epoch)) {
                    setState(
                      () =>
                          message = context.l10n.restConversationHistoryDeleted,
                    );
                  }
                }),
        ),
        const SizedBox(height: 8),
        IconTile(
          icon: Icons.person_remove_outlined,
          title: context.l10n.restPermanentlyDeleteAccount,
          color: AppColors.red,
          onTap: busy
              ? null
              : () async {
                  final epoch = state.accountEpoch;
                  await showDialog<bool>(
                    context: context,
                    builder: (_) => PermanentDeletionDialog(
                      local: state.accountType == 'LOCAL',
                      submit: (password) async {
                        if (!state.isCurrent(epoch)) {
                          throw StateError(
                            context.l10n.restTheAccountHasChanged,
                          );
                        }
                        final status = await state.service!.requestDeletion(
                          password: password,
                        );
                        if (!context.mounted || !state.isCurrent(epoch)) return;
                        state.setDeletionRequest(status);
                      },
                    ),
                  );
                },
        ),
      ],
    );
  }
}

class _SessionsToggleTile extends StatelessWidget {
  const _SessionsToggleTile({
    required this.expanded,
    required this.enabled,
    required this.onTap,
  });

  final bool expanded;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AppCard(
      padding: EdgeInsets.zero,
      color: expanded ? scheme.primary.withAlpha(15) : null,
      borderColor: expanded ? scheme.primary.withAlpha(90) : null,
      onTap: enabled ? onTap : null,
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        leading: Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(
            color: AppColors.blue.withAlpha(20),
            borderRadius: BorderRadius.circular(12),
          ),
          child: const Icon(Icons.devices_outlined, color: AppColors.blue),
        ),
        title: Text(
          context.l10n.restSignInSessions,
          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
        trailing: Icon(
          expanded ? Icons.keyboard_arrow_down : Icons.chevron_right,
          size: 20,
        ),
      ),
    );
  }
}

class _SessionCard extends StatelessWidget {
  const _SessionCard({
    required this.session,
    required this.busy,
    required this.surfaceTint,
    required this.onRevoke,
  });

  final Map<String, dynamic> session;
  final bool busy;
  final Color surfaceTint;
  final VoidCallback onRevoke;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isCurrent = session['current'] == true;
    final deviceLabel = formatDeviceLabel(
      session['deviceInfo']?.toString(),
      locale: context.l10n.localeName,
    );
    final timeLabel = formatSessionTime(
      session['lastUsedAt']?.toString(),
      locale: Localizations.localeOf(context).languageCode,
    );
    final maskedIp = maskSessionIp(session['ipAddress']?.toString());
    final subtitleText = timeLabel.isNotEmpty
        ? timeLabel
        : (isCurrent
              ? context.l10n.restThisDevice
              : context.l10n.restOtherDevice);

    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      color: surfaceTint,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      deviceLabel,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: scheme.onSurface,
                      ),
                    ),
                    if (isCurrent)
                      SignVoiceBadge(
                        context.l10n.restCurrent,
                        color: AppColors.green,
                      ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  context.l10n.restLastActiveP0(subtitleText),
                  style: TextStyle(
                    fontSize: 12,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                Text(
                  context.l10n.restIPP0(
                    maskedIp.isEmpty ? context.l10n.restUnknown : maskedIp,
                  ),
                  style: TextStyle(
                    fontSize: 12,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          OutlinedButton(
            onPressed: busy ? null : onRevoke,
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, 40),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              side: BorderSide(color: scheme.outlineVariant),
              textStyle: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
            child: Text(context.l10n.restRevoke),
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';

import 'dart:convert';

import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/ui.dart';
import 'session_format.dart';
import 'account_data_reset_dialog.dart';
import '../../services/user/data_export.dart';
import '../../services/api/user_error.dart';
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
        setState(() => error = userError(failure));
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
    final scheme = Theme.of(context).colorScheme;
    if (state.service == null) {
      return const Notice('Các thao tác dữ liệu cần kết nối backend.');
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (busy) ...[
          const LinearProgressIndicator(),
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
          title: 'Lưu tệp JSON',
          subtitle: 'Lưu vào Documents của ứng dụng trên thiết bị',
          onTap: busy
              ? null
              : () => _run((state, epoch) async {
                  final data = await state.service!.exportData();
                  if (!mounted || !state.isCurrent(epoch)) return;
                  final result = await widget.saveFile(
                    const JsonEncoder.withIndent('  ').convert(data),
                  );
                  if (mounted && state.isCurrent(epoch)) {
                    setState(() => message = result);
                  }
                }),
        ),
        IconTile(
          icon: Icons.download_outlined,
          title: 'Xuất dữ liệu cá nhân',
          onTap: busy
              ? null
              : () => _run((state, epoch) async {
                  final data = await state.service!.exportData();
                  if (!mounted || !state.isCurrent(epoch)) return;
                  final result = await widget.exportFile(
                    const JsonEncoder.withIndent('  ').convert(data),
                  );
                  if (mounted && state.isCurrent(epoch)) {
                    setState(() => message = result);
                  }
                }),
        ),
        const SizedBox(height: 8),
        IconTile(
          icon: Icons.delete_outline,
          title: 'Xóa dữ liệu học tập và cá nhân',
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
                          throw StateError('Tài khoản đã thay đổi.');
                        }
                        if (!await state.clearPersistedData()) {
                          throw StateError(
                            state.error ?? 'Không xóa được dữ liệu.',
                          );
                        }
                      },
                    ),
                  );
                  if (mounted && state.isCurrent(epoch) && deleted == true) {
                    setState(
                      () =>
                          message = 'Đã xóa dữ liệu. Tài khoản vẫn đăng nhập.',
                    );
                  }
                },
        ),
        if (sessionsOpen) ...[
          const SizedBox(height: 8),
          if (sessions == null || sessions!.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 4, vertical: 4),
              child: BodyText('Không có phiên hoạt động.'),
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
                    'Thu hồi phiên?',
                    'Thiết bị này sẽ phải đăng nhập lại.',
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
                        message = 'Đã thu hồi phiên đăng nhập.';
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
          title: 'Xóa lịch sử hội thoại',
          onTap: busy
              ? null
              : () => _run((state, epoch) async {
                  if (!await _confirm(
                    state,
                    epoch,
                    'Xóa lịch sử?',
                    'Chỉ toàn bộ hội thoại của tài khoản này bị xóa trên máy chủ; các dữ liệu khác được giữ nguyên.',
                  )) {
                    return;
                  }
                  if (!await state.clearHistory()) {
                    throw StateError(state.error ?? 'Không xóa được lịch sử.');
                  }
                  if (context.mounted && state.isCurrent(epoch)) {
                    setState(() => message = 'Đã xóa lịch sử hội thoại.');
                  }
                }),
        ),
        const SizedBox(height: 8),
        IconTile(
          icon: Icons.person_remove_outlined,
          title: 'Xóa tài khoản',
          color: AppColors.red,
          onTap: busy
              ? null
              : () async {
                  final epoch = state.accountEpoch;
                  await showDialog<bool>(
                    context: context,
                    builder: (_) => _DeleteAccountDialog(
                      local: state.accountType == 'LOCAL',
                      submit: (password) async {
                        if (!state.isCurrent(epoch)) {
                          throw StateError('Tài khoản đã thay đổi.');
                        }
                        await state.service!.deleteAccount(password: password);
                        if (!context.mounted || !state.isCurrent(epoch)) return;
                        await context.read<AuthProvider>().logout();
                        if (context.mounted) openRoot(context, 'S05?reason=account-deleted');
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
        title: const Text(
          'Phiên đăng nhập',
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
    final deviceLabel = formatDeviceLabel(session['deviceInfo']?.toString());
    final timeLabel = formatSessionTime(session['lastUsedAt']?.toString());
    final maskedIp = maskSessionIp(session['ipAddress']?.toString());
    final subtitleText = timeLabel.isNotEmpty
        ? timeLabel
        : (isCurrent ? 'Thiết bị hiện tại' : 'Thiết bị khác');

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
                      const SignVoiceBadge('Hiện tại', color: AppColors.green),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Hoạt động gần nhất: $subtitleText',
                  style: TextStyle(
                    fontSize: 12,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                Text(
                  'IP: ${maskedIp.isEmpty ? 'Không xác định' : maskedIp}',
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
            child: const Text('Thu hồi'),
          ),
        ],
      ),
    );
  }
}

class _DeleteAccountDialog extends StatefulWidget {
  const _DeleteAccountDialog({required this.local, required this.submit});
  final bool local;
  final Future<void> Function(String?) submit;
  @override
  State<_DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends State<_DeleteAccountDialog> {
  final password = TextEditingController();
  bool busy = false;
  String? error;
  @override
  void dispose() {
    password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      title: const Text('Xóa tài khoản?'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'Tài khoản sẽ bị đóng và bạn bị đăng xuất. Dữ liệu vẫn được giữ; quản trị viên có thể mở lại tài khoản cho bạn. '
              'Để yêu cầu xóa vĩnh viễn, liên hệ email hỗ trợ trong Hướng dẫn xóa dữ liệu (Mở bản web).',
            ),
            if (widget.local) ...[
              const SizedBox(height: 12),
              TextField(
                controller: password,
                obscureText: true,
                enabled: !busy,
                decoration: const InputDecoration(
                  labelText: 'Mật khẩu hiện tại',
                ),
              ),
            ],
            if (error != null) ...[
              const SizedBox(height: 8),
              Text(
                error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context, false),
          child: const Text('Hủy'),
        ),
        FilledButton(
          onPressed: busy
              ? null
              : () async {
                  if (widget.local && password.text.isEmpty) {
                    setState(() => error = 'Vui lòng nhập mật khẩu.');
                    return;
                  }
                  setState(() {
                    busy = true;
                    error = null;
                  });
                  try {
                    await widget.submit(widget.local ? password.text : null);
                    if (context.mounted) Navigator.pop(context, true);
                  } catch (failure) {
                    if (context.mounted) {
                      setState(() {
                        error = userError(failure);
                        busy = false;
                      });
                    }
                  }
                },
          child: Text(
            busy
                ? 'Đang xóa...'
                : error != null
                ? 'Thử lại'
                : 'Xóa tài khoản',
          ),
        ),
      ],
    ),
  );
}

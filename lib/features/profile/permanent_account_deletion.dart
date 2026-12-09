import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/app_state.dart';
import '../../services/api/user_error.dart';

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
      title: const Text('Xóa vĩnh viễn tài khoản'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'Sau 7 ngày, hồ sơ, cài đặt, phiên đăng nhập, tiến độ và lịch sử học, hội thoại, yêu thích, từ và bộ sưu tập cá nhân, ghi chú, thông báo và phần thưởng sẽ bị xóa vĩnh viễn. Nội dung từ điển công khai được giữ và gỡ tên tác giả. Không thể khôi phục sau khi đã xóa.',
            ),
            const SizedBox(height: 12),
            const Text(
              'Trong 7 ngày chờ, các phiên khác bị thu hồi. Tài khoản chỉ có thể xem dữ liệu hoặc Hủy yêu cầu. Đăng nhập lại để hủy trước khi hệ thống thực hiện xóa.',
            ),
            const SizedBox(height: 12),
            if (widget.local)
              TextField(
                controller: password,
                obscureText: true,
                enabled: !busy,
                autofillHints: const [AutofillHints.password],
                decoration: const InputDecoration(
                  labelText: 'Mật khẩu hiện tại',
                ),
              )
            else
              const Text(
                'Bạn cần đăng nhập lại trong vòng 10 phút để xác thực quyền sở hữu tài khoản.',
              ),
            const SizedBox(height: 12),
            TextField(
              controller: confirmation,
              enabled: !busy,
              onChanged: (_) => setState(() {}),
              decoration: const InputDecoration(
                labelText: 'Nhập XÓA để xác nhận',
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
          child: const Text('Hủy'),
        ),
        FilledButton(
          onPressed: busy || confirmation.text != 'XÓA'
              ? null
              : () async {
                  if (widget.local && password.text.isEmpty) {
                    setState(() => error = 'Vui lòng nhập mật khẩu hiện tại.');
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
                        error = userError(failure);
                      });
                    }
                  }
                },
          child: Text(busy ? 'Đang gửi…' : 'Yêu cầu xóa sau 7 ngày'),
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
        ? 'ngày đã hẹn'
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
                  'Tài khoản sẽ bị xóa vĩnh viễn vào $when (còn $days ngày). Tài khoản chỉ có thể xem dữ liệu hoặc hủy yêu cầu.',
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
                            setState(() => error = userError(failure));
                          }
                        } finally {
                          if (mounted) setState(() => busy = false);
                        }
                      },
                child: Text(busy ? 'Đang hủy…' : 'Hủy yêu cầu'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

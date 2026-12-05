import 'package:flutter/material.dart';
import '../../services/api/user_error.dart';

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
      title: const Text('Xóa dữ liệu học tập và cá nhân?'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'Xóa yêu thích, hội thoại, lịch sử tra cứu, tiến độ học, ghi chú, bộ sưu tập, thông báo và cài đặt. Không thể hoàn tác. Tài khoản và đăng nhập được giữ; phần thưởng trọn đời được giữ để tránh cấp trùng.',
            ),
            const SizedBox(height: 12),
            TextField(
              enabled: !busy,
              onChanged: (value) => setState(() => word = value),
              decoration: const InputDecoration(
                labelText: 'Nhập XÓA để xác nhận',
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
          child: const Text('Hủy'),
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
                        error = userError(failure);
                      });
                    }
                  }
                },
          child: Text(busy ? 'Đang xóa…' : error != null ? 'Thử lại' : 'Xóa dữ liệu'),
        ),
      ],
    ),
  );
}

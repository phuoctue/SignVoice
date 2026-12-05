import 'package:flutter/material.dart';

import '../services/api/user_error.dart';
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
          '${userError(error)}${cached ? ' Đang hiển thị dữ liệu đã lưu' : ''}',
        ),
      ),
      TextButton(onPressed: onRetry, child: const Text('Thử lại')),
    ],
  );
}

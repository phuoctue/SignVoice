import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../providers/auth_provider.dart';
import '../../services/learning/first_run_store.dart';
import '../../services/learning/learning_service.dart';

export '../../services/learning/first_run_store.dart';

Future<void> openFirstRun(
  BuildContext context, {
  bool automatic = false,
}) async {
  final auth = context.read<AuthProvider>();
  final id = auth.user?.id;
  if (!auth.isAuthenticated || auth.user?.isGuest != false || id == null) {
    return;
  }
  final service = context.read<LearningService>();
  SharedPreferences prefs;
  try {
    prefs = await SharedPreferences.getInstance();
    if (automatic && !needsFirstRun(prefs, id)) return;
    if (!automatic) await prefs.setString(firstRunKey(id), 'pending');
  } catch (_) {
    return;
  }
  if (!context.mounted || auth.user?.id != id) return;
  var closing = false;
  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    animationStyle: MediaQuery.disableAnimationsOf(context)
        ? AnimationStyle.noAnimation
        : null,
    builder: (dialogContext) => Consumer<AuthProvider>(
      builder: (_, current, _) {
        if (current.user?.id != id && !closing) {
          closing = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (dialogContext.mounted) Navigator.of(dialogContext).pop();
          });
          return const SizedBox.shrink();
        }
        return FirstRunDialog(
          saveGoal: (fresh, review) =>
              service.saveGoals(newWords: fresh, reviewWords: review),
          requestCamera: _requestCamera,
          close: () async {
            if (closing) return;
            closing = true;
            try {
              await prefs.setString(firstRunKey(id), 'done');
            } catch (_) {
              /* Skip remains available if local storage is blocked. */
            }
            if (dialogContext.mounted) Navigator.of(dialogContext).pop();
          },
        );
      },
    ),
  );
}

Future<void> _requestCamera() async {
  final cameras = await availableCameras();
  if (cameras.isEmpty) throw StateError('Camera unavailable');
  final controller = CameraController(
    cameras.first,
    ResolutionPreset.low,
    enableAudio: false,
  );
  try {
    await controller.initialize();
  } finally {
    await controller.dispose();
  }
}

class FirstRunDialog extends StatefulWidget {
  const FirstRunDialog({
    super.key,
    required this.saveGoal,
    required this.requestCamera,
    required this.close,
  });
  final Future<void> Function(int fresh, int review) saveGoal;
  final Future<void> Function() requestCamera;
  final Future<void> Function() close;
  @override
  State<FirstRunDialog> createState() => _FirstRunDialogState();
}

class _FirstRunDialogState extends State<FirstRunDialog> {
  int step = 0, goal = 1;
  bool saving = false, requestingCamera = false;
  String error = '', camera = '';
  final heading = FocusNode();
  static const titles = [
    'Chọn mục tiêu mỗi ngày',
    'Làm quen với camera',
    'Lộ trình học của bạn',
  ];
  static const goals = [(3, 5), (5, 10), (10, 20)];

  @override
  void dispose() {
    heading.dispose();
    super.dispose();
  }

  void next(int value) {
    setState(() {
      step = value;
      error = '';
    });
    heading.requestFocus();
  }

  Future<void> save() async {
    if (saving) return;
    setState(() {
      saving = true;
      error = '';
    });
    try {
      await widget.saveGoal(goals[goal].$1, goals[goal].$2);
      if (mounted && step == 0) next(1);
    } catch (_) {
      if (mounted) {
        setState(
          () => error =
              'Chưa lưu được mục tiêu. Hãy thử lại hoặc bỏ qua bước này.',
        );
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> allowCamera() async {
    if (requestingCamera) return;
    setState(() {
      requestingCamera = true;
      camera = 'Đang chờ quyền camera…';
    });
    try {
      await widget.requestCamera();
      if (mounted) {
        setState(
          () => camera = 'Camera đã sẵn sàng. Camera chỉ mở lại khi bạn bắt đầu luyện tập.',
        );
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => camera = 'Chưa mở được camera. Bạn vẫn có thể xem video mẫu và luyện tập không dùng camera.',
        );
      }
    } finally {
      if (mounted) setState(() => requestingCamera = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    const buttonStyle = ButtonStyle(
      minimumSize: WidgetStatePropertyAll(Size(48, 48)),
    );
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) widget.close();
      },
      child: AlertDialog(
        scrollable: true,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Bắt đầu cùng SignVoice · Bước ${step + 1}/3',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 12),
            Focus(
              focusNode: heading,
              child: Semantics(
                header: true,
                liveRegion: true,
                child: Text(titles[step]),
              ),
            ),
          ],
        ),
        content: SizedBox(
          width: 480,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (step == 0) ...[
                  const Text(
                    'Một chút mỗi ngày. Bạn có thể đổi mục tiêu trong Tiến độ học tập.',
                  ),
                  const SizedBox(height: 12),
                  const Text('Số từ mỗi ngày'),
                  for (var i = 0; i < goals.length; i++)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: OutlinedButton(
                        style: buttonStyle,
                        onPressed: saving
                            ? null
                            : () => setState(() => goal = i),
                        child: Semantics(
                          selected: goal == i,
                          child: Row(
                            children: [
                              Icon(
                                goal == i
                                    ? Icons.radio_button_checked
                                    : Icons.radio_button_off,
                                semanticLabel: goal == i
                                    ? 'Đã chọn'
                                    : 'Chưa chọn',
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text(
                                  '${goals[i].$1} từ mới · ${goals[i].$2} từ ôn',
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  if (error.isNotEmpty)
                    Semantics(liveRegion: true, child: Text(error)),
                ],
                if (step == 1) ...[
                  const Text(
                    'Camera giúp bạn đối chiếu động tác với video mẫu khi luyện tập.',
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Trong luyện tập bài học, hình ảnh được xử lý trên thiết bị để nhận diện các điểm chuyển động. Video camera không được tải lên; kết quả luyện tập được gửi để lưu tiến độ.',
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Bạn có thể bỏ qua và xem video mẫu. Chỉ yêu cầu quyền khi bạn chọn bên dưới.',
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton(
                    style: buttonStyle,
                    onPressed: requestingCamera ? null : allowCamera,
                    child: const Text('Cho phép camera'),
                  ),
                  Semantics(liveRegion: true, child: Text(camera)),
                ],
                if (step == 2) ...[
                  const Text(
                    'Bài học → Luyện tập',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const Text('Chọn chủ đề, xem video mẫu rồi thử nhớ ký hiệu.'),
                  const SizedBox(height: 16),
                  const Text(
                    'Camera',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const Text(
                    'Khi sẵn sàng, bật camera trong bài luyện tập để đối chiếu động tác.',
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'Ôn tập',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const Text(
                    'Trở lại mỗi ngày để ôn những từ đã học và theo dõi tiến độ.',
                  ),
                ],
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            style: buttonStyle,
            onPressed: widget.close,
            child: const Text('Bỏ qua hướng dẫn'),
          ),
          if (step > 0)
            OutlinedButton(
              style: buttonStyle,
              onPressed: () => next(step - 1),
              child: const Text('Quay lại'),
            ),
          if (step == 0)
            TextButton(
              style: buttonStyle,
              onPressed: () => next(1),
              child: const Text('Bỏ qua bước này'),
            ),
          FilledButton(
            style: buttonStyle,
            onPressed: step == 0 && saving
                ? null
                : () => step == 0
                      ? save()
                      : step == 1
                      ? next(2)
                      : widget.close(),
            child: Text(
              step == 0
                  ? saving
                        ? 'Đang lưu…'
                        : 'Lưu và tiếp tục'
                  : step == 1
                  ? 'Tiếp tục'
                  : 'Bắt đầu học',
            ),
          ),
        ],
      ),
    );
  }
}

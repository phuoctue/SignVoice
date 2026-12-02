import 'package:flutter/material.dart';

import '../../../services/learning/learning_service.dart';
import '../../../services/api/api_exception.dart';
import 'camera_api_model.dart';

class ScoringReportButton extends StatefulWidget {
  const ScoringReportButton({
    super.key,
    required this.service,
    required this.attempt,
    required this.template,
  });
  final LearningService service;
  final LearningRecord attempt;
  final SignTemplateRef? template;
  @override
  State<ScoringReportButton> createState() => _ScoringReportButtonState();
}

class _ScoringReportButtonState extends State<ScoringReportButton> {
  bool _busy = false, _sent = false;
  Future<void> _report() async {
    if (_busy || _sent) return;
    setState(() => _busy = true);
    var message = 'Đã nhận báo cáo. Cảm ơn bạn!';
    try {
      final attempt = widget.attempt;
      final hash = RegExp(r'^/sign-media/tpl/([a-f0-9]{64})\.json$')
          .firstMatch(widget.template?.url ?? '')
          ?.group(1);
      if (hash == null && attempt['outcome'] != 'BYPASS') {
        throw const FormatException('Invalid template');
      }
      await widget.service.reportScoringAttempt({
        'entryId': attempt['entryId'],
        'templateHash': widget.template?.hash ?? hash,
        if (widget.template?.hash != null) 'templateId': hash,
        'templateVersion': attempt['templateVersion'],
        'verdict': attempt['outcome'],
        'score': attempt['score'],
        'quality': attempt['quality'],
        'reasons': attempt['reasons'] ?? [],
        'client': 'app',
        'appVersion':
            '${const String.fromEnvironment('FLUTTER_BUILD_NAME', defaultValue: '1.0.0')}+${const String.fromEnvironment('FLUTTER_BUILD_NUMBER', defaultValue: '1')}',
      });
      if (!mounted) return;
      setState(() => _sent = true);
    } catch (error) {
      message = error is ApiException && error.statusCode == 429
          ? 'Bạn đã đạt giới hạn báo cáo. Vui lòng thử lại vào ngày mai.'
          : 'Chưa gửi được báo cáo. Bạn có thể thử lại.';
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) => TextButton(
    style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
    onPressed: _busy || _sent ? null : _report,
    child: Text(
      _sent
          ? 'Đã báo chấm sai'
          : _busy
          ? 'Đang gửi…'
          : 'Báo chấm sai',
    ),
  );
}

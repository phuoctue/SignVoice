import '../../../l10n/l10n.dart';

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
    this.compact = false,
  });
  final LearningService service;
  final LearningRecord attempt;
  final SignTemplateRef? template;
  final bool compact;
  @override
  State<ScoringReportButton> createState() => _ScoringReportButtonState();
}

class _ScoringReportButtonState extends State<ScoringReportButton> {
  bool _busy = false, _sent = false;
  Future<void> _report() async {
    if (_busy || _sent) return;
    setState(() => _busy = true);
    var message = context.l10n.learnReportReceivedThankYou;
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
          ? context.l10n.learnYouReachedTheReportingLimitPleaseTry
          : context.l10n.learnUnableToSendTheReportYouCan;
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final label = _sent
        ? context.l10n.learnScoringIssueReported
        : _busy
        ? context.l10n.learnSending
        : context.l10n.learnReportScoringIssue;
    if (widget.compact) {
      return IconButton(
        key: const ValueKey('camera-scoring-report-btn'),
        tooltip: label,
        constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
        onPressed: _busy || _sent ? null : _report,
        icon: Icon(_sent ? Icons.flag_rounded : Icons.flag_outlined, size: 20),
      );
    }
    return TextButton(
      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
      onPressed: _busy || _sent ? null : _report,
      child: Text(label),
    );
  }
}

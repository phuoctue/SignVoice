import '../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../services/api/api_client.dart';

const contentReportReasons = {
  'INCORRECT_CONTENT': 'Nội dung chưa chính xác',
  'INCORRECT_VIDEO': 'Video ký hiệu chưa chính xác',
  'INAPPROPRIATE': 'Nội dung không phù hợp',
  'OTHER': 'Lý do khác',
};

class ContentReportButton extends StatelessWidget {
  const ContentReportButton({super.key, required this.entryId});
  final String entryId;
  @override
  Widget build(BuildContext context) => TextButton.icon(
    icon: const Icon(Icons.flag_outlined),
    label: Text(context.l10n.restReportContent),
    onPressed: () => showDialog<void>(
      context: context,
      builder: (_) => _ReportDialog(entryId: entryId),
    ),
  );
}

class _ReportDialog extends StatefulWidget {
  const _ReportDialog({required this.entryId});
  final String entryId;
  @override
  State<_ReportDialog> createState() => _ReportDialogState();
}

class _ReportDialogState extends State<_ReportDialog> {
  final _description = TextEditingController();
  String _reason = 'INCORRECT_CONTENT';
  String? _error;
  bool _busy = false;
  @override
  void dispose() {
    _description.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_reason == 'OTHER' && _description.text.trim().isEmpty) {
      setState(() => _error = context.l10n.restPleaseEnterADescription);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ApiClient.instance.post(
        '/reports',
        body: {
          'entryId': widget.entryId,
          'reason': _reason,
          'description': _description.text.trim(),
        },
      );
      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(context.l10n.learnReportReceivedThankYou)),
        );
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = context.l10n.restUnableToSubmitReportPleaseRetry,
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: AlertDialog(
      title: Text(context.l10n.restReportContent),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DropdownButtonFormField<String>(
              initialValue: _reason,
              isExpanded: true,
              decoration: InputDecoration(labelText: context.l10n.restReason),
              items: localizedReportReasons(context).entries
                  .map(
                    (item) => DropdownMenuItem(
                      value: item.key,
                      child: Text(item.value, overflow: TextOverflow.ellipsis),
                    ),
                  )
                  .toList(),
              onChanged: _busy
                  ? null
                  : (value) => setState(() => _reason = value!),
            ),
            TextField(
              controller: _description,
              enabled: !_busy,
              maxLength: 1000,
              maxLines: 4,
              decoration: InputDecoration(
                labelText: context.l10n.restAdditionalDetails,
              ),
            ),
            if (_error != null)
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: Text(context.l10n.cancel),
        ),
        FilledButton(
          onPressed: _busy ? null : _send,
          child: Text(
            _busy ? context.l10n.restSubmitting : context.l10n.restSubmitReport,
          ),
        ),
      ],
    ),
  );
}

Map<String, String> localizedReportReasons(BuildContext context) => {
  'INCORRECT_CONTENT': context.l10n.restIncorrectContent,
  'INCORRECT_VIDEO': context.l10n.restIncorrectSignVideo,
  'INAPPROPRIATE': context.l10n.restInappropriateContent,
  'OTHER': context.l10n.restOtherReason,
};

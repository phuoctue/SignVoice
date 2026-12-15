import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'collection_widgets.dart';
import 'learning_widgets.dart' show LearningPager;

String permissionError(BuildContext context, Object error) =>
    error is ApiException && error.statusCode == 409
    ? context.l10n.collectionPermissionConflict
    : collectionError(error, context: context);

String permissionStatus(BuildContext context, String status) =>
    switch (status) {
      'PENDING' => context.l10n.collectionRequestPending,
      'APPROVED' => context.l10n.collectionRequestApproved,
      'REJECTED' => context.l10n.collectionRequestRejected,
      'REVOKED' => context.l10n.collectionRequestRevoked,
      _ => '',
    };

Color _permTone(BuildContext context, String tone) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (tone) {
    'APPROVED' => dark ? const Color(0xFF4ADE80) : const Color(0xFF166534),
    'PENDING' => dark ? const Color(0xFFFBBF24) : const Color(0xFF92400E),
    'REJECTED' => dark ? const Color(0xFFF87171) : const Color(0xFFB91C1C),
    'REVOKED' => dark ? const Color(0xFF94A3B8) : const Color(0xFF475569),
    'LEARN' => dark ? const Color(0xFF93C5FD) : const Color(0xFF1D4ED8),
    'TEACH' => dark ? const Color(0xFFC4B5FD) : const Color(0xFF6D28D9),
    _ => Theme.of(context).colorScheme.primary,
  };
}

IconData _permStatusIcon(String status) => switch (status) {
  'APPROVED' => Icons.check_circle_outline_rounded,
  'PENDING' => Icons.schedule_rounded,
  'REJECTED' => Icons.cancel_outlined,
  'REVOKED' => Icons.block_rounded,
  _ => Icons.info_outline_rounded,
};

Widget _permStatusPill(
  BuildContext context, {
  required String text,
  required Color color,
  IconData? icon,
}) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
    decoration: BoxDecoration(
      color: color.withValues(alpha: dark ? 0.16 : 0.11),
      borderRadius: BorderRadius.circular(20),
      border: Border.all(color: color.withValues(alpha: dark ? 0.4 : 0.3)),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          ExcludeSemantics(child: Icon(icon, size: 14, color: color)),
          const SizedBox(width: 5),
        ],
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ),
      ],
    ),
  );
}

RoundedRectangleBorder _permDialogShape(BuildContext context) =>
    RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(24),
      side: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
    );

Widget _permDialogHeader(
  BuildContext context, {
  required IconData icon,
  required Color color,
  required String title,
}) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return Row(
    children: [
      ExcludeSemantics(
        child: Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: color.withValues(alpha: dark ? 0.18 : 0.12),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, size: 19, color: color),
        ),
      ),
      const SizedBox(width: 12),
      Expanded(child: Heading(title, size: 18)),
    ],
  );
}

/// Permissions are edited only when publishing to discovery.
class CollectionPublishDialog extends StatefulWidget {
  const CollectionPublishDialog({
    super.key,
    required this.id,
    required this.initial,
    required this.service,
  });
  final String id;
  final LearningRecord initial;
  final LearningService service;
  @override
  State<CollectionPublishDialog> createState() =>
      _CollectionPublishDialogState();
}

class _CollectionPublishDialogState extends State<CollectionPublishDialog> {
  late LearningRecord baseline = {...widget.initial};
  late bool learn = baseline['allowSaveForLearning'] == true;
  late bool teach = baseline['allowTeaching'] == true;
  bool busy = false;
  String? error;

  Future<void> publish() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      widget.service.invalidatePages();
      final response = await widget.service.collectionRead(
        '/sign-collections/${widget.id}',
      );
      if (!mounted) return;
      final fresh = LearningRecord.from(response['collection'] as Map);
      const fields = ['allowSaveForLearning', 'allowTeaching'];
      if (fields.any(
        (key) => (fresh[key] == true) != (baseline[key] == true),
      )) {
        setState(() {
          baseline = fresh;
          learn = fresh['allowSaveForLearning'] == true;
          teach = fresh['allowTeaching'] == true;
          error = context.l10n.collectionPermissionsChanged;
        });
        return;
      }
      await widget.service.updateCollectionPermissions(
        widget.id,
        allowSaveForLearning:
            learn == (baseline['allowSaveForLearning'] == true) ? null : learn,
        allowTeaching: teach == (baseline['allowTeaching'] == true)
            ? null
            : teach,
      );
      baseline = {
        ...fresh,
        'allowSaveForLearning': learn,
        'allowTeaching': teach,
      };
      if (!mounted) return;
      final result = await widget.service.publishCollection(widget.id, true);
      if (mounted) Navigator.pop(context, result);
    } catch (e) {
      if (mounted) {
        setState(
          () => error =
              e is ApiException && e.code == 'COLLECTION_MODERATION_BLOCKED'
              ? context.l10n.collectionPublishModerationBlocked
              : e is ApiException && e.code == 'COLLECTION_EMPTY'
              ? context.l10n.collectionPublishEmpty
              : collectionError(e, context: context),
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget _switchCard({
    required String title,
    required String subtitle,
    required bool value,
    required ValueChanged<bool>? onChanged,
  }) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Material(
      color: value
          ? scheme.primary.withValues(alpha: dark ? 0.12 : 0.06)
          : scheme.surfaceContainerHigh,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: value
              ? scheme.primary.withValues(alpha: dark ? 0.5 : 0.4)
              : scheme.outlineVariant,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: SwitchListTile.adaptive(
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text(
          title,
          style: TextStyle(
            fontSize: 14.5,
            fontWeight: FontWeight.w600,
            color: scheme.onSurface,
          ),
        ),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(
            subtitle,
            style: TextStyle(
              fontSize: 12.5,
              height: 1.4,
              color: scheme.onSurfaceVariant,
            ),
          ),
        ),
        value: value,
        onChanged: onChanged,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return PopScope(
      canPop: !busy,
      child: AlertDialog(
        scrollable: true,
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        shape: _permDialogShape(context),
        title: _permDialogHeader(
          context,
          icon: Icons.public_rounded,
          color: scheme.primary,
          title: context.l10n.collectionPublishTitle,
        ),
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        content: SizedBox(
          width: 420,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BodyText(
                context.l10n.restEveryoneCanFindTheNameCoverImageDescription,
              ),
              const SizedBox(height: 14),
              _switchCard(
                title: context.l10n.collectionAllowLearn,
                subtitle: context.l10n.collectionAllowLearnHelp,
                value: learn,
                onChanged: busy
                    ? null
                    : (value) => setState(() => learn = value),
              ),
              const SizedBox(height: 10),
              _switchCard(
                title: context.l10n.collectionAllowTeach,
                subtitle: context.l10n.collectionAllowTeachHelp,
                value: teach,
                onChanged: busy
                    ? null
                    : (value) => setState(() => teach = value),
              ),
              if (error != null) ...[
                const SizedBox(height: 12),
                Semantics(
                  liveRegion: true,
                  child: Notice(
                    error!,
                    color: scheme.error,
                    icon: Icons.error_outline_rounded,
                  ),
                ),
              ],
              const SizedBox(height: 16),
              CollectionAction(
                context.l10n.restPublish,
                busy: busy,
                onPressed: busy ? null : publish,
                icon: Icons.public,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: busy ? null : () => Navigator.pop(context),
            child: Text(context.l10n.restKeepPrivate),
          ),
        ],
      ),
    );
  }
}

class CollectionLearningPermission extends StatefulWidget {
  const CollectionLearningPermission({
    super.key,
    required this.code,
    required this.service,
    required this.save,
    this.saving = false,
  });
  final String code;
  final LearningService service;
  final Future<void> Function() save;
  final bool saving;
  @override
  State<CollectionLearningPermission> createState() =>
      _CollectionLearningPermissionState();
}

class _CollectionLearningPermissionState
    extends State<CollectionLearningPermission>
    with WidgetsBindingObserver {
  LearningRecord? data;
  String? error;
  bool busy = true;
  Timer? cooldown;
  int revision = 0;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) load();
  }

  @override
  void dispose() {
    revision++;
    cooldown?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> load() async {
    final current = ++revision;
    cooldown?.cancel();
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final next = await widget.service.collectionPermissionStatus(widget.code);
      if (!mounted || revision != current) return;
      setState(() => data = next);
      final retry = DateTime.tryParse('${next['grant']?['retryAt'] ?? ''}');
      if (next['allowed'] != true &&
          retry != null &&
          retry.isAfter(DateTime.now())) {
        cooldown = Timer(retry.difference(DateTime.now()), () {
          if (mounted) load();
        });
      }
    } catch (e) {
      if (mounted && revision == current) {
        setState(() {
          data = null;
          error = permissionError(context, e);
        });
      }
    } finally {
      if (mounted && revision == current) setState(() => busy = false);
    }
  }

  Future<void> act() async {
    if (busy || widget.saving || data == null) return;
    if (data!['allowed'] == true) {
      await widget.save();
      if (mounted) await load();
      return;
    }
    final sent = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) =>
          _LearningRequestDialog(code: widget.code, service: widget.service),
    );
    if (mounted && sent == true) await load();
  }

  @override
  Widget build(BuildContext context) {
    if (data?['own'] == true) return const SizedBox.shrink();
    final scheme = Theme.of(context).colorScheme;
    final grant = data?['grant'] as Map?;
    final status = '${grant?['status'] ?? ''}';
    final retry = DateTime.tryParse('${grant?['retryAt'] ?? ''}');
    final cooling = retry?.isAfter(DateTime.now()) == true;
    final allowed = data?['allowed'] == true;
    final showStatus = status.isNotEmpty && (!allowed || status == 'APPROVED');
    final showRefresh = error != null || (!busy && data != null);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (showStatus || showRefresh)
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 6,
            children: [
              if (showStatus)
                Semantics(
                  liveRegion: true,
                  child: _permStatusPill(
                    context,
                    text: permissionStatus(context, status),
                    color: _permTone(context, status),
                    icon: _permStatusIcon(status),
                  ),
                ),
              if (showRefresh)
                TextButton.icon(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: busy || widget.saving ? null : load,
                  icon: const Icon(Icons.refresh_rounded, size: 18),
                  label: Text(context.l10n.refresh),
                ),
            ],
          ),
        if (!allowed && cooling) ...[
          const SizedBox(height: 6),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 3),
                child: ExcludeSemantics(
                  child: Icon(
                    Icons.schedule_rounded,
                    size: 16,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
              ),
              const SizedBox(width: 6),
              Expanded(child: BodyText(context.l10n.collectionRequestCooldown)),
            ],
          ),
        ],
        if (error != null) ...[
          const SizedBox(height: 8),
          Semantics(
            liveRegion: true,
            child: Notice(
              error!,
              color: scheme.error,
              icon: Icons.error_outline_rounded,
            ),
          ),
        ],
        if (showStatus || showRefresh || (!allowed && cooling) || error != null)
          const SizedBox(height: 10),
        CollectionAction(
          widget.saving
              ? context.l10n.restSavingCollection
              : allowed
              ? context.l10n.restSaveToMyCollections
              : context.l10n.collectionRequestLearn,
          busy: busy || widget.saving,
          icon: Icons.bookmark_add_outlined,
          onPressed:
              busy ||
                  widget.saving ||
                  data == null ||
                  (!allowed && (cooling || status == 'PENDING'))
              ? null
              : act,
        ),
      ],
    );
  }
}

class _LearningRequestDialog extends StatefulWidget {
  const _LearningRequestDialog({required this.code, required this.service});
  final String code;
  final LearningService service;
  @override
  State<_LearningRequestDialog> createState() => _LearningRequestDialogState();
}

class _LearningRequestDialogState extends State<_LearningRequestDialog> {
  final message = TextEditingController();
  bool busy = false;
  String? error;
  @override
  void dispose() {
    message.dispose();
    super.dispose();
  }

  Future<void> send() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.service.requestCollectionPermission(
        widget.code,
        message.text,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => error = permissionError(context, e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return PopScope(
      canPop: !busy,
      child: AlertDialog(
        scrollable: true,
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        shape: _permDialogShape(context),
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        title: _permDialogHeader(
          context,
          icon: Icons.bookmark_add_outlined,
          color: scheme.primary,
          title: context.l10n.collectionRequestLearn,
        ),
        content: SizedBox(
          width: 420,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BodyText(context.l10n.collectionRequestLearnHelp),
              const SizedBox(height: 14),
              TextField(
                controller: message,
                enabled: !busy,
                maxLength: 500,
                minLines: 2,
                maxLines: 4,
                decoration: InputDecoration(
                  labelText: context.l10n.collectionRequestMessage,
                  alignLabelWithHint: true,
                ),
              ),
              if (error != null) ...[
                const SizedBox(height: 10),
                Semantics(
                  liveRegion: true,
                  child: Notice(
                    error!,
                    color: scheme.error,
                    icon: Icons.error_outline_rounded,
                  ),
                ),
              ],
              const SizedBox(height: 14),
              CollectionAction(
                context.l10n.collectionRequestSend,
                busy: busy,
                onPressed: busy ? null : send,
                icon: Icons.send_outlined,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: busy ? null : () => Navigator.pop(context),
            child: Text(context.l10n.cancel),
          ),
        ],
      ),
    );
  }
}

class CollectionRequestsDialog extends StatefulWidget {
  const CollectionRequestsDialog({
    super.key,
    required this.id,
    required this.service,
  });
  final String id;
  final LearningService service;
  @override
  State<CollectionRequestsDialog> createState() =>
      _CollectionRequestsDialogState();
}

class _CollectionRequestsDialogState extends State<CollectionRequestsDialog>
    with WidgetsBindingObserver {
  LearningRecord? data;
  int page = 1, revision = 0;
  bool loading = true, busy = false;
  String? error;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !busy) load();
  }

  @override
  void dispose() {
    revision++;
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> load() async {
    final current = ++revision;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final next = await widget.service.collectionPermissionRequests(
        widget.id,
        page: page,
      );
      if (mounted && current == revision) setState(() => data = next);
    } catch (e) {
      if (mounted && current == revision) {
        setState(() {
          data = null;
          error = permissionError(context, e);
        });
      }
    } finally {
      if (mounted && current == revision) setState(() => loading = false);
    }
  }

  Future<void> review(LearningRecord row, bool approve) async {
    if (busy || loading) return;
    setState(() => busy = true);
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final tone = approve
        ? _permTone(context, 'APPROVED')
        : _permTone(context, 'REJECTED');
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        shape: _permDialogShape(dialogContext),
        title: _permDialogHeader(
          dialogContext,
          icon: approve ? Icons.check_circle_outline_rounded : Icons.cancel_outlined,
          color: tone,
          title: approve
              ? dialogContext.l10n.collectionRequestApprove
              : dialogContext.l10n.collectionRequestDecline,
        ),
        content: BodyText(
          '${row['teacherName']} · ${row['kind'] == 'LEARN' ? dialogContext.l10n.collectionRequestKindLearn : dialogContext.l10n.collectionRequestKindTeach}',
          color: scheme.onSurface,
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(dialogContext.l10n.cancel),
          ),
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              backgroundColor: tone.withValues(alpha: dark ? 0.18 : 0.12),
              foregroundColor: tone,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(
              dialogContext.l10n.collectionRequestConfirm,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
    if (!mounted) return;
    if (confirmed != true) {
      setState(() => busy = false);
      return;
    }
    String? failure;
    try {
      await widget.service.reviewCollectionPermission(
        '${row['id']}',
        row['version'] as int,
        approve: approve,
      );
    } catch (e) {
      if (mounted) failure = permissionError(context, e);
    }
    if (!mounted) return;
    await load();
    if (mounted) {
      setState(() {
        busy = false;
        error = failure ?? error;
      });
    }
  }

  Widget _requestRow(BuildContext context, Map row) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final status = '${row['status'] ?? ''}';
    final isLearn = row['kind'] == 'LEARN';
    final message = '${row['message'] ?? ''}';
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final approveButton = CollectionAction(
      context.l10n.collectionRequestApprove,
      icon: Icons.check_rounded,
      onPressed: busy || loading
          ? null
          : () => review(LearningRecord.from(row), true),
    );
    final declineButton = CollectionAction(
      context.l10n.collectionRequestDecline,
      outlined: true,
      icon: Icons.close_rounded,
      onPressed: busy || loading
          ? null
          : () => review(LearningRecord.from(row), false),
    );

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHigh,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              ExcludeSemantics(
                child: Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: scheme.primary.withValues(alpha: dark ? 0.16 : 0.1),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.person_outline_rounded,
                    size: 17,
                    color: scheme.primary,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  '${row['teacherName']}',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: scheme.onSurface,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _permStatusPill(
                context,
                text: isLearn
                    ? context.l10n.collectionRequestKindLearn
                    : context.l10n.collectionRequestKindTeach,
                color: _permTone(context, isLearn ? 'LEARN' : 'TEACH'),
                icon: isLearn
                    ? Icons.school_outlined
                    : Icons.cast_for_education_outlined,
              ),
              if (permissionStatus(context, status).isNotEmpty)
                _permStatusPill(
                  context,
                  text: permissionStatus(context, status),
                  color: _permTone(context, status),
                  icon: _permStatusIcon(status),
                ),
            ],
          ),
          if (message.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerHighest.withValues(
                  alpha: dark ? 0.35 : 0.5,
                ),
                borderRadius: BorderRadius.circular(12),
              ),
              child: BodyText(message, color: scheme.onSurface),
            ),
          ],
          if (status == 'PENDING') ...[
            const SizedBox(height: 12),
            if (MediaQuery.sizeOf(context).width >= 340 && textScale < 1.35)
              Row(
                children: [
                  Expanded(child: approveButton),
                  const SizedBox(width: 8),
                  Expanded(child: declineButton),
                ],
              )
            else ...[
              approveButton,
              const SizedBox(height: 8),
              declineButton,
            ],
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final rows = (data?['items'] as List? ?? []).cast<Map>();
    return PopScope(
      canPop: !busy,
      child: AlertDialog(
        scrollable: true,
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        shape: _permDialogShape(context),
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        title: _permDialogHeader(
          context,
          icon: Icons.how_to_reg_outlined,
          color: scheme.primary,
          title: context.l10n.collectionRequestsTitle,
        ),
        content: SizedBox(
          width: 480,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: loading || busy ? null : load,
                  icon: const Icon(Icons.refresh_rounded, size: 18),
                  label: Text(context.l10n.refresh),
                ),
              ),
              if (loading)
                Padding(
                  padding: const EdgeInsets.only(top: 4, bottom: 12),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: const LinearProgressIndicator(),
                  ),
                ),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Semantics(
                    liveRegion: true,
                    child: Notice(
                      error!,
                      color: scheme.error,
                      icon: Icons.error_outline_rounded,
                    ),
                  ),
                ),
              if (!loading && data != null && rows.isEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 24,
                  ),
                  decoration: BoxDecoration(
                    color: scheme.surfaceContainerHigh,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: scheme.outlineVariant),
                  ),
                  child: Column(
                    children: [
                      ExcludeSemantics(
                        child: Container(
                          width: 44,
                          height: 44,
                          decoration: BoxDecoration(
                            color: scheme.primary.withValues(
                              alpha: dark ? 0.16 : 0.1,
                            ),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(
                            Icons.inbox_outlined,
                            size: 22,
                            color: scheme.primary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      BodyText(
                        context.l10n.collectionRequestsEmpty,
                        center: true,
                      ),
                    ],
                  ),
                ),
              for (final row in rows) _requestRow(context, row),
              if ((data?['pages'] as num? ?? 1) > 1)
                LearningPager(
                  page: page,
                  busy: busy || loading,
                  pages: (data!['pages'] as num).toInt(),
                  onPage: (next) {
                    if (!busy && !loading) {
                      page = next;
                      load();
                    }
                  },
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: busy ? null : () => Navigator.pop(context),
            child: Text(context.l10n.learnClose),
          ),
        ],
      ),
    );
  }
}

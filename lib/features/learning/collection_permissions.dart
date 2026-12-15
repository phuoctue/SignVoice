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

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      scrollable: true,
      title: Text(context.l10n.collectionPublishTitle),
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(context.l10n.restEveryoneCanFindTheNameCoverImageDescription),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text(context.l10n.collectionAllowLearn),
              subtitle: Text(context.l10n.collectionAllowLearnHelp),
              value: learn,
              onChanged: busy ? null : (value) => setState(() => learn = value),
            ),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text(context.l10n.collectionAllowTeach),
              subtitle: Text(context.l10n.collectionAllowTeachHelp),
              value: teach,
              onChanged: busy ? null : (value) => setState(() => teach = value),
            ),
            if (error != null)
              Semantics(liveRegion: true, child: Notice(error!)),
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
          onPressed: busy ? null : () => Navigator.pop(context),
          child: Text(context.l10n.restKeepPrivate),
        ),
      ],
    ),
  );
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
    final grant = data?['grant'] as Map?;
    final status = '${grant?['status'] ?? ''}';
    final retry = DateTime.tryParse('${grant?['retryAt'] ?? ''}');
    final cooling = retry?.isAfter(DateTime.now()) == true;
    final allowed = data?['allowed'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (status.isNotEmpty && (!allowed || status == 'APPROVED'))
          Semantics(
            liveRegion: true,
            child: Text(permissionStatus(context, status)),
          ),
        if (!allowed && cooling) Text(context.l10n.collectionRequestCooldown),
        if (error != null) Semantics(liveRegion: true, child: Notice(error!)),
        if (error != null || (!busy && data != null))
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: busy || widget.saving ? null : load,
              icon: const Icon(Icons.refresh),
              label: Text(context.l10n.refresh),
            ),
          ),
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
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      scrollable: true,
      title: Text(context.l10n.collectionRequestLearn),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(context.l10n.collectionRequestLearnHelp),
            const SizedBox(height: 16),
            TextField(
              controller: message,
              enabled: !busy,
              maxLength: 500,
              decoration: InputDecoration(
                labelText: context.l10n.collectionRequestMessage,
              ),
            ),
            if (error != null)
              Semantics(liveRegion: true, child: Notice(error!)),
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
          onPressed: busy ? null : () => Navigator.pop(context),
          child: Text(context.l10n.cancel),
        ),
      ],
    ),
  );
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
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: Text(
          approve
              ? context.l10n.collectionRequestApprove
              : context.l10n.collectionRequestDecline,
        ),
        content: Text(
          '${row['teacherName']} · ${row['kind'] == 'LEARN' ? context.l10n.collectionRequestKindLearn : context.l10n.collectionRequestKindTeach}',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(context.l10n.cancel),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(context.l10n.collectionRequestConfirm),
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

  @override
  Widget build(BuildContext context) {
    final rows = (data?['items'] as List? ?? []).cast<Map>();
    return PopScope(
      canPop: !busy,
      child: AlertDialog(
        scrollable: true,
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        title: Text(context.l10n.collectionRequestsTitle),
        content: SizedBox(
          width: 480,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextButton.icon(
                onPressed: loading || busy ? null : load,
                icon: const Icon(Icons.refresh),
                label: Text(context.l10n.refresh),
              ),
              if (loading) const LinearProgressIndicator(),
              if (error != null)
                Semantics(liveRegion: true, child: Notice(error!)),
              if (!loading && data != null && rows.isEmpty)
                Text(context.l10n.collectionRequestsEmpty),
              for (final row in rows)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        '${row['teacherName']}',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      Text(
                        row['kind'] == 'LEARN'
                            ? context.l10n.collectionRequestKindLearn
                            : context.l10n.collectionRequestKindTeach,
                      ),
                      Text(permissionStatus(context, '${row['status']}')),
                      if ('${row['message'] ?? ''}'.isNotEmpty)
                        Text('${row['message']}'),
                      if (row['status'] == 'PENDING') ...[
                        const SizedBox(height: 8),
                        CollectionAction(
                          context.l10n.collectionRequestApprove,
                          onPressed: busy || loading
                              ? null
                              : () => review(LearningRecord.from(row), true),
                        ),
                        const SizedBox(height: 8),
                        CollectionAction(
                          context.l10n.collectionRequestDecline,
                          outlined: true,
                          onPressed: busy || loading
                              ? null
                              : () => review(LearningRecord.from(row), false),
                        ),
                      ],
                    ],
                  ),
                ),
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
            onPressed: busy ? null : () => Navigator.pop(context),
            child: Text(context.l10n.learnClose),
          ),
        ],
      ),
    );
  }
}

import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';

import 'package:flutter/scheduler.dart';
import 'package:provider/provider.dart';

import '../../core/navigation.dart';
import '../../providers/auth_provider.dart';
import '../../services/api/api_client.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/offline_topic_download.dart';
import '../../services/learning/offline_topic_store.dart';
import '../../widgets/ui.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/camera_practice_panel.dart';
import 'learning_widgets.dart';

String _megabytes(int bytes) =>
    '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';

String? offlineEventTopicId(Map<String, dynamic> event) {
  final path = event['path'];
  if (path is! String) return null;
  final match = RegExp(r'^/learning/topics/([^/]+)/').firstMatch(path);
  return match?.group(1);
}

String offlineEventKindLabel(
  Map<String, dynamic> event, {
  BuildContext? context,
}) {
  final path = event['path'];
  if (path is String && path.endsWith('/camera-attempts')) {
    return (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnCameraPracticeAttempt;
  }
  if (path is String && path.endsWith('/practice-results')) {
    return (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnWordSelfCheckResult;
  }
  return (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
      .learnTemporaryLearningResult;
}

String offlineConflictReason(
  Map<String, dynamic> event, {
  BuildContext? context,
}) {
  return switch (event['conflictStatus']) {
    409 || 422 =>
      (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
          .learnTheServerSTopicContentOrPolicy,
    404 || 410 =>
      (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
          .learnTheTopicOrWordIsNoLonger,
    400 =>
      (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
          .learnPendingSyncDataNoLongerMatchesThis,
    _ =>
      (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
          .learnLocalTemporaryResultsNoLongerMatchThe,
  };
}

String formatOfflineSyncTime(DateTime? timestamp, {BuildContext? context}) {
  if (timestamp == null) {
    return (context?.l10n ?? lookupAppLocalizations(const Locale('vi')))
        .learnNoSyncAttemptsYet;
  }
  final local = timestamp.toLocal();
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(local.hour)}:${two(local.minute)} · '
      '${two(local.day)}/${two(local.month)}/${local.year}';
}

String? _currentOwner(BuildContext context, {bool listen = true}) {
  final auth = listen
      ? context.watch<AuthProvider?>()
      : context.read<AuthProvider?>();
  final id = auth?.user?.id;
  if (id == null || id.isEmpty) return null;
  return offlineOwner(id);
}

bool _topicHasConflict(OfflineTopicStore store, String owner, String topicId) =>
    store
        .pending(owner)
        .any((e) => e['conflict'] == true && offlineEventTopicId(e) == topicId);

int _topicPendingCount(OfflineTopicStore store, String owner, String topicId) =>
    store.pending(owner).where((e) => offlineEventTopicId(e) == topicId).length;

/// Rebuilds safely even if another route constructs a LearningService during build().
class _OfflineListen extends StatefulWidget {
  const _OfflineListen({required this.listenable, required this.builder});
  final Listenable listenable;
  final WidgetBuilder builder;

  @override
  State<_OfflineListen> createState() => _OfflineListenState();
}

class _OfflineListenState extends State<_OfflineListen> {
  bool _scheduled = false;

  @override
  void initState() {
    super.initState();
    widget.listenable.addListener(_onChanged);
  }

  @override
  void didUpdateWidget(_OfflineListen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.listenable != widget.listenable) {
      oldWidget.listenable.removeListener(_onChanged);
      widget.listenable.addListener(_onChanged);
    }
  }

  @override
  void dispose() {
    widget.listenable.removeListener(_onChanged);
    super.dispose();
  }

  void _onChanged() {
    if (!mounted) return;
    if (SchedulerBinding.instance.schedulerPhase ==
        SchedulerPhase.persistentCallbacks) {
      if (_scheduled) return;
      _scheduled = true;
      SchedulerBinding.instance.addPostFrameCallback((_) {
        _scheduled = false;
        if (mounted) setState(() {});
      });
    } else {
      setState(() {});
    }
  }

  @override
  Widget build(BuildContext context) => widget.builder(context);
}

class TopicOfflineButton extends StatelessWidget {
  const TopicOfflineButton({
    super.key,
    required this.topicId,
    this.wordCount = 0,
    this.store,
  });
  final String topicId;
  final int wordCount;
  final OfflineTopicStore? store;

  @override
  Widget build(BuildContext context) {
    final activeStore = store ?? OfflineTopicStore.instance;
    final owner = _currentOwner(context);
    return _OfflineListen(
      listenable: activeStore,
      builder: (context) {
        final downloaded =
            owner != null && activeStore.hasTopic(owner, topicId);
        final hasConflict =
            owner != null && _topicHasConflict(activeStore, owner, topicId);
        final scheme = Theme.of(context).colorScheme;
        final icon = hasConflict
            ? Icons.sync_problem_outlined
            : downloaded
            ? Icons.offline_pin_outlined
            : activeStore.offline
            ? Icons.cloud_off_outlined
            : Icons.download_outlined;
        final color = hasConflict
            ? scheme.error
            : downloaded
            ? scheme.primary
            : null;
        final tooltip = hasConflict
            ? context.l10n.learnSyncConflictOpenOfflineRecovery
            : downloaded
            ? context.l10n.learnDownloadedManageDownload
            : activeStore.offline
            ? context.l10n.learnOfflineDownloadedCopy
            : context.l10n.learnDownloadForOfflineLearning;
        return IconButton(
          key: ValueKey('topic-offline-btn-$topicId'),
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          tooltip: tooltip,
          icon: Icon(icon, color: color),
          onPressed: () => openOfflineLibrary(
            context,
            topicId: topicId,
            wordCount: wordCount,
            store: store,
          ),
        );
      },
    );
  }
}

class TopicOfflineChip extends StatelessWidget {
  const TopicOfflineChip({
    super.key,
    required this.topicId,
    this.wordCount = 0,
    this.store,
    this.download,
  });
  final String topicId;
  final int wordCount;
  final OfflineTopicStore? store;
  final OfflineTopicDownload? download;

  @override
  Widget build(BuildContext context) {
    final owner = _currentOwner(context);
    if (owner == null) return const SizedBox.shrink();
    final activeStore = store ?? OfflineTopicStore.instance;
    final activeDownload = download ?? OfflineTopicDownload.instance;
    return _OfflineListen(
      listenable: Listenable.merge([activeStore, activeDownload]),
      builder: (context) {
        final downloaded = activeStore.hasTopic(owner, topicId);
        final hasConflict = _topicHasConflict(activeStore, owner, topicId);
        final pending = _topicPendingCount(activeStore, owner, topicId);
        final downloadingThis =
            activeDownload.busy && activeDownload.topicId == topicId;
        final scheme = Theme.of(context).colorScheme;

        if (downloadingThis) {
          return Padding(
            padding: const EdgeInsets.only(top: 8),
            child: OutlinedButton.icon(
              key: ValueKey('topic-offline-chip-$topicId'),
              style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => openOfflineLibrary(
                context,
                topicId: topicId,
                wordCount: wordCount,
                store: store,
                download: download,
              ),
              icon: const Icon(Icons.downloading_outlined, size: 18),
              label: Text(
                context.l10n.learnDownloadingForOfflineUseP0P1(
                  activeDownload.completed,
                  activeDownload.total,
                ),
              ),
            ),
          );
        }

        if (hasConflict) {
          return Padding(
            padding: const EdgeInsets.only(top: 8),
            child: OutlinedButton.icon(
              key: ValueKey('topic-offline-chip-$topicId'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 48),
                foregroundColor: scheme.error,
                side: BorderSide(color: scheme.error.withValues(alpha: 0.55)),
              ),
              onPressed: () => openOfflineLibrary(
                context,
                topicId: topicId,
                wordCount: wordCount,
                store: store,
                download: download,
              ),
              icon: const Icon(Icons.sync_problem_outlined, size: 18),
              label: Text(context.l10n.learnSyncConflictOpenRecovery),
            ),
          );
        }

        if (downloaded) {
          return Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.tonalIcon(
                  key: ValueKey('topic-offline-open-$topicId'),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () => openOfflineLessonForTopic(
                    context,
                    topicId,
                    store: store,
                    download: download,
                  ),
                  icon: const Icon(Icons.offline_pin_outlined, size: 18),
                  label: Text(
                    activeStore.offline
                        ? context.l10n.learnOpenOfflineWordLesson
                        : context.l10n.learnDownloadedLearnOffline,
                  ),
                ),
                OutlinedButton.icon(
                  key: ValueKey('topic-offline-manage-$topicId'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () => openOfflineLibrary(
                    context,
                    topicId: topicId,
                    wordCount: wordCount,
                    store: store,
                    download: download,
                  ),
                  icon: const Icon(Icons.tune_outlined, size: 18),
                  label: Text(
                    pending > 0
                        ? context.l10n.learnManageP0PendingSync(pending)
                        : context.l10n.learnManageDownloads,
                  ),
                ),
              ],
            ),
          );
        }

        return Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              key: ValueKey('topic-offline-chip-$topicId'),
              style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => openOfflineLibrary(
                context,
                topicId: topicId,
                wordCount: wordCount,
                store: store,
                download: download,
              ),
              icon: const Icon(Icons.download_outlined, size: 18),
              label: Text(context.l10n.learnDownloadForOfflineLearningVariant2),
            ),
          ),
        );
      },
    );
  }
}

class OfflineDiscoveryBanner extends StatelessWidget {
  const OfflineDiscoveryBanner({super.key, this.store});
  final OfflineTopicStore? store;

  @override
  Widget build(BuildContext context) {
    final owner = _currentOwner(context);
    if (owner == null) return const SizedBox.shrink();
    final activeStore = store ?? OfflineTopicStore.instance;
    return _OfflineListen(
      listenable: activeStore,
      builder: (context) {
        final topics = activeStore.topics(owner);
        final pending = activeStore.pending(owner);
        final conflicts = activeStore.conflictCount(owner);
        final lastSync = activeStore.lastSyncedAt(owner);
        if (!activeStore.offline &&
            topics.isEmpty &&
            pending.isEmpty &&
            conflicts == 0) {
          return const SizedBox.shrink();
        }
        final scheme = Theme.of(context).colorScheme;
        final isConflict = conflicts > 0;
        final isOffline = activeStore.offline;
        final title = isConflict
            ? context.l10n.learnP0OfflineSyncConflicts(conflicts)
            : isOffline
            ? context.l10n.learnOfflineP0DownloadedTopics(topics.length)
            : context.l10n.learnOfflineLearningP0DownloadedTopics(
                topics.length,
              );
        final subtitleParts = <String>[
          if (pending.isNotEmpty)
            context.l10n.learnP0ResultsPendingSync(pending.length),
          if (lastSync != null)
            context.l10n.learnSyncP0(
              formatOfflineSyncTime(lastSync, context: context),
            ),
          if (pending.isEmpty && lastSync == null)
            context.l10n.learnReadyToStudyDownloadedWordCardsOffline,
        ];
        final ctaLabel = isConflict
            ? context.l10n.learnResolveConflicts
            : context.l10n.learnOpenOfflineLearning;
        final icon = isConflict
            ? Icons.sync_problem_outlined
            : isOffline
            ? Icons.cloud_off_outlined
            : Icons.offline_pin_outlined;
        final accent = isConflict
            ? scheme.error
            : isOffline
            ? scheme.tertiary
            : scheme.primary;
        final bg = isConflict
            ? scheme.errorContainer.withValues(alpha: 0.35)
            : scheme.surfaceContainerLow;

        return Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Semantics(
            container: true,
            label: '$title. ${subtitleParts.join('. ')}',
            child: Container(
              key: const ValueKey('hub-offline-banner'),
              decoration: BoxDecoration(
                color: bg,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: isConflict
                      ? scheme.error.withValues(alpha: 0.5)
                      : scheme.outlineVariant,
                ),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ExcludeSemantics(
                        child: Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Icon(icon, size: 22, color: accent),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              title,
                              style: Theme.of(context).textTheme.titleSmall
                                  ?.copyWith(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              subtitleParts.join(' · '),
                              style: Theme.of(context).textTheme.bodySmall
                                  ?.copyWith(color: scheme.onSurfaceVariant),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: FilledButton.tonalIcon(
                      key: const ValueKey('hub-offline-banner-cta'),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: () =>
                          openOfflineLibrary(context, store: store),
                      icon: Icon(
                        isConflict
                            ? Icons.build_outlined
                            : Icons.download_for_offline_outlined,
                        size: 18,
                      ),
                      label: Text(ctaLabel),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class OfflineProfileTile extends StatelessWidget {
  const OfflineProfileTile({super.key, required this.onTap, this.store});
  final VoidCallback onTap;
  final OfflineTopicStore? store;

  @override
  Widget build(BuildContext context) {
    final owner = _currentOwner(context);
    final activeStore = store ?? OfflineTopicStore.instance;
    return _OfflineListen(
      listenable: activeStore,
      builder: (context) {
        final topics = owner == null ? const [] : activeStore.topics(owner);
        final pending = owner == null ? const [] : activeStore.pending(owner);
        final conflicts = owner == null ? 0 : activeStore.conflictCount(owner);
        final subtitle = conflicts > 0
            ? context.l10n.offlineConflicts(topics.length, conflicts)
            : topics.isNotEmpty || pending.isNotEmpty
            ? context.l10n.offlinePending(topics.length, pending.length)
            : context.l10n.offlineEmpty;
        final scheme = Theme.of(context).colorScheme;
        return IconTile(
          icon: conflicts > 0
              ? Icons.sync_problem_outlined
              : Icons.download_outlined,
          title: context.l10n.offlineLearning,
          subtitle: subtitle,
          color: conflicts > 0 ? scheme.error : scheme.primary,
          onTap: onTap,
        );
      },
    );
  }
}

void openOfflineLibrary(
  BuildContext context, {
  String? topicId,
  int wordCount = 0,
  OfflineTopicStore? store,
  OfflineTopicDownload? download,
}) {
  final id = context.read<AuthProvider?>()?.user?.id;
  if (id == null) return;
  final service = context.read<LearningService>();
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => OfflineLibraryScreen(
        owner: offlineOwner(id),
        service: service,
        topicId: topicId,
        wordCount: wordCount,
        store: store,
        download: download,
      ),
    ),
  );
}

Future<void> openOfflineLessonForTopic(
  BuildContext context,
  String topicId, {
  OfflineTopicStore? store,
  OfflineTopicDownload? download,
}) async {
  final id = context.read<AuthProvider?>()?.user?.id;
  if (id == null) return;
  final service = context.read<LearningService>();
  final activeStore = store ?? OfflineTopicStore.instance;
  final owner = offlineOwner(id);
  try {
    final topic = await activeStore.topic(owner, topicId);
    if (!context.mounted) return;
    if (topic != null) {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => OfflineLessonScreen(
            owner: owner,
            topic: topic,
            store: activeStore,
            service: service,
          ),
        ),
      );
      return;
    }
  } catch (_) {
    // Fall back to the offline library where integrity/reload guidance is shown.
  }
  if (context.mounted) {
    openOfflineLibrary(
      context,
      topicId: topicId,
      store: store,
      download: download,
    );
  }
}

class OfflineLibraryScreen extends StatefulWidget {
  const OfflineLibraryScreen({
    super.key,
    required this.owner,
    required this.service,
    this.topicId,
    this.wordCount = 0,
    this.store,
    this.download,
    this.onOpenTopic,
    this.syncSender,
  });
  final String owner;
  final LearningService service;
  final String? topicId;
  final int wordCount;
  final OfflineTopicStore? store;
  final OfflineTopicDownload? download;
  final Future<void> Function(String topicId)? onOpenTopic;
  final Future<void> Function(String path, Map<String, dynamic> body)?
  syncSender;
  @override
  State<OfflineLibraryScreen> createState() => _OfflineLibraryScreenState();
}

class _OfflineLibraryScreenState extends State<OfflineLibraryScreen>
    with WidgetsBindingObserver {
  late final store = widget.store ?? OfflineTopicStore.instance;
  late final download = widget.download ?? OfflineTopicDownload.instance;
  bool ready = false, wifiOnly = true, syncing = false, sessionClosed = false;
  Timer? retrySync;
  String? error;
  String? statusNotice;
  late final int epoch = widget.service.cameraSessionEpoch;
  AuthProvider? _auth;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.service.cameraSessionSignals.addListener(_onSessionSignal);
    retrySync = Timer.periodic(const Duration(seconds: 30), (_) {
      if (ready &&
          !sessionClosed &&
          store.pending(widget.owner).isNotEmpty &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        sync();
      }
    });
    store
        .initialize()
        .then((_) {
          if (mounted) setState(() => ready = true);
        })
        .catchError((Object _) {
          if (mounted) {
            setState(
              () => error = context.l10n.learnUnableToReadDownloadsReopenTheApp,
            );
          }
        });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final nextAuth = context.read<AuthProvider?>();
    if (!identical(_auth, nextAuth)) {
      _auth?.removeListener(_onAuthChanged);
      _auth = nextAuth;
      _auth?.addListener(_onAuthChanged);
    }
  }

  void _onSessionSignal() {
    if (widget.service.cameraSessionEpoch != epoch) {
      _handleAccountSwitch();
    }
  }

  void _onAuthChanged() {
    final currentId = _auth?.user?.id;
    final expectedOwner = currentId == null || currentId.isEmpty
        ? null
        : offlineOwner(currentId);
    if (expectedOwner != widget.owner) {
      _handleAccountSwitch();
    }
  }

  void _handleAccountSwitch() {
    if (sessionClosed || !mounted) return;
    setState(() {
      sessionClosed = true;
      error = null;
      statusNotice = null;
    });
    if (Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }
  }

  @override
  void dispose() {
    retrySync?.cancel();
    widget.service.cameraSessionSignals.removeListener(_onSessionSignal);
    _auth?.removeListener(_onAuthChanged);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && ready && !sessionClosed) sync();
  }

  Future<void> sync() async {
    if (syncing || sessionClosed) return;
    setState(() {
      syncing = true;
      statusNotice = null;
    });
    try {
      final hadPending = store.pending(widget.owner).isNotEmpty;
      final sender =
          widget.syncSender ??
          (String path, Map<String, dynamic> body) async {
            await ApiClient.instance.post(path, body: body);
          };
      await store.sync(widget.owner, (path, body) async {
        widget.service.checkCameraSession(epoch);
        await sender(path, body);
        widget.service.checkCameraSession(epoch);
      });
      if (!mounted) return;
      if (hadPending) store.setOffline(false);
      setState(() {
        error = null;
        statusNotice = hadPending
            ? context.l10n.learnPendingResultsHaveSyncedWithTheServer
            : context.l10n.learnNoResultsPendingSync;
      });
    } catch (_) {
      if (!mounted) return;
      final hasConflicts = store.conflictCount(widget.owner) > 0;
      if (!hasConflicts) store.setOffline(true);
      setState(
        () => error = hasConflicts
            ? context.l10n.learnSomeResultsConflictWithServerDataChoose
            : context.l10n.learnResultsAreStillSavedLocallyReconnectIf,
      );
    } finally {
      if (mounted) setState(() => syncing = false);
    }
  }

  Future<void> openTopic(Map<String, dynamic> summary) async {
    if (sessionClosed) return;
    try {
      widget.service.checkCameraSession(epoch);
      final topic = await store.topic(widget.owner, summary['id'] as String);
      if (!mounted) return;
      if (topic == null) {
        throw StateError(context.l10n.learnTheDownloadHasMissingOrDamagedFiles);
      }
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => OfflineLessonScreen(
            owner: widget.owner,
            topic: topic,
            store: store,
            service: widget.service,
          ),
        ),
      );
    } catch (_) {
      if (mounted) {
        setState(() => error = context.l10n.learnTheDownloadIsNotReadyOrHas);
      }
    }
  }

  Future<void> openConflictTopic(String topicId) async {
    if (sessionClosed) return;
    try {
      widget.service.checkCameraSession(epoch);
      if (widget.onOpenTopic != null) {
        await widget.onOpenTopic!(topicId);
        return;
      }
      if (!mounted) return;
      await pushAppRoute(context, '/learn/topic/$topicId');
    } catch (_) {
      if (mounted) {
        setState(
          () => error = context.l10n.learnUnableToOpenTheOnlineTopicCheck,
        );
      }
    }
  }

  Future<void> reloadTopicDownload(String topicId) async {
    if (sessionClosed || !ready || download.busy) return;
    try {
      widget.service.checkCameraSession(epoch);
      setState(() {
        error = null;
        statusNotice = null;
      });
      await download.download(
        widget.service,
        widget.owner,
        topicId,
        wifiOnly: wifiOnly,
      );
      if (mounted && download.error == null) {
        setState(() {
          statusNotice = context.l10n.learnTopicDownloadUpdatedReopenItOrTap;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => error = context.l10n.learnUnableToReloadTheTopicCheckYour,
        );
      }
    }
  }

  Future<void> updateStorage(Future<void> Function() operation) async {
    if (sessionClosed) return;
    try {
      widget.service.checkCameraSession(epoch);
      await operation();
    } catch (_) {
      if (mounted) {
        setState(
          () => error = context.l10n.learnUnableToUpdateStorageReopenThisScreen,
        );
      }
    }
  }

  String _topicNameForId(
    String? topicId,
    List<Map<String, dynamic>> downloadedTopics,
  ) {
    if (topicId == null || topicId.isEmpty) return context.l10n.learnSavedTopic;
    for (final topic in downloadedTopics) {
      if (topic['id'] == topicId) {
        final name = (topic['metadata'] as Map?)?['name'];
        if (name is String && name.trim().isNotEmpty) return name.trim();
      }
    }
    return context.l10n.learnTopicP0(topicId);
  }

  Widget _buildConflictCard(
    BuildContext context,
    Map<String, dynamic> event,
    List<Map<String, dynamic>> downloadedTopics,
  ) {
    final scheme = Theme.of(context).colorScheme;
    final eventId = event['id'] as String;
    final topicId = offlineEventTopicId(event);
    final topicName = _topicNameForId(topicId, downloadedTopics);
    return Card(
      key: ValueKey('offline-conflict-card-$eventId'),
      margin: const EdgeInsets.only(top: 12),
      color: scheme.errorContainer.withValues(alpha: 0.32),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: scheme.error.withValues(alpha: 0.45)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ExcludeSemantics(
                  child: Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Icon(
                      Icons.sync_problem_outlined,
                      size: 20,
                      color: scheme.error,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    context.l10n.learnSyncConflictP0(topicName),
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              '${offlineEventKindLabel(event, context: context)} · ${offlineConflictReason(event, context: context)}',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 4),
            Text(
              context.l10n.learnTemporaryResultsRemainOnThisDeviceOpen,
              style: Theme.of(context).textTheme.bodySmall
                  ?.copyWith(color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (topicId != null)
                  FilledButton.tonalIcon(
                    key: ValueKey('conflict-open-$eventId'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: () => openConflictTopic(topicId),
                    icon: const Icon(Icons.open_in_new, size: 18),
                    label: Text(context.l10n.learnOpenTopic),
                  ),
                if (topicId != null)
                  OutlinedButton.icon(
                    key: ValueKey('conflict-reload-$eventId'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: !ready || download.busy
                        ? null
                        : () => reloadTopicDownload(topicId),
                    icon: const Icon(Icons.refresh, size: 18),
                    label: Text(context.l10n.learnReloadTopics),
                  ),
                TextButton.icon(
                  key: ValueKey('conflict-discard-$eventId'),
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    foregroundColor: scheme.error,
                  ),
                  onPressed: () async {
                    final remove = await showDialog<bool>(
                      context: context,
                      builder: (context) => AlertDialog(
                        title: Text(
                          context.l10n.learnDiscardTheConflictingResult,
                        ),
                        content: Text(
                          context.l10n.learnDiscardOnlyThePendingResultForP0(
                            topicName,
                          ),
                        ),
                        actions: [
                          TextButton(
                            style: TextButton.styleFrom(
                              minimumSize: const Size(48, 48),
                            ),
                            onPressed: () => Navigator.pop(context, false),
                            child: Text(context.l10n.learnKeep),
                          ),
                          FilledButton(
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(48, 48),
                              backgroundColor: scheme.error,
                              foregroundColor: scheme.onError,
                            ),
                            onPressed: () => Navigator.pop(context, true),
                            child: Text(context.l10n.learnConfirmDiscard),
                          ),
                        ],
                      ),
                    );
                    if (remove == true) {
                      await updateStorage(
                        () => store.discardConflict(widget.owner, eventId),
                      );
                    }
                  },
                  icon: const Icon(Icons.delete_outline, size: 18),
                  label: Text(context.l10n.learnDiscardConflictingResult),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text(context.l10n.offlineLearning)),
      body: SafeArea(
        child: sessionClosed
            ? Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text(
                    context.l10n.learnYourAccountSessionChangedReopenThisFrom,
                    textAlign: TextAlign.center,
                  ),
                ),
              )
            : ListenableBuilder(
                listenable: Listenable.merge([store, download]),
                builder: (context, _) {
                  final downloadedTopics = store.topics(widget.owner);
                  final pendingEvents = store.pending(widget.owner);
                  final conflictEvents = pendingEvents
                      .where((e) => e['conflict'] == true)
                      .toList();
                  final lastSynced = store.lastSyncedAt(widget.owner);
                  final currentDownloaded = widget.topicId != null
                      ? downloadedTopics
                            .where((t) => t['id'] == widget.topicId)
                            .firstOrNull
                      : null;

                  return ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Card(
                        margin: EdgeInsets.zero,
                        color: scheme.surfaceContainerLow,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                          side: BorderSide(color: scheme.outlineVariant),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  ExcludeSemantics(
                                    child: Padding(
                                      padding: const EdgeInsets.only(top: 2),
                                      child: Icon(
                                        store.offline
                                            ? Icons.cloud_off_outlined
                                            : store.online == true
                                            ? Icons.cloud_done_outlined
                                            : Icons.offline_pin_outlined,
                                        color: store.offline
                                            ? scheme.tertiary
                                            : scheme.primary,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Text(
                                      store.offline
                                          ? context
                                                .l10n
                                                .learnOfflineUsingDownloadedCopy
                                          : store.online == true
                                          ? context
                                                .l10n
                                                .learnOnlineCopyOnThisDevice
                                          : context
                                                .l10n
                                                .learnCopyOnThisDeviceReadyForOffline,
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleMedium
                                          ?.copyWith(
                                            fontWeight: FontWeight.w700,
                                          ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 12),
                              Text(
                                context.l10n.learnStorageP0P1(
                                  _megabytes(store.usedBytes),
                                  _megabytes(store.maxBytes),
                                ),
                                style: Theme.of(context).textTheme.bodyMedium,
                              ),
                              const SizedBox(height: 8),
                              LinearProgressIndicator(
                                value: (store.usedBytes / store.maxBytes).clamp(
                                  0,
                                  1,
                                ),
                                minHeight: 6,
                                borderRadius: BorderRadius.circular(6),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                context.l10n.learnWhenStorageIsFullTheLeastUsed,
                                style: Theme.of(context).textTheme.bodySmall
                                    ?.copyWith(color: scheme.onSurfaceVariant),
                              ),
                              const SizedBox(height: 10),
                              Container(
                                key: const ValueKey('offline-scope-note'),
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: scheme.surfaceContainerHigh,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    ExcludeSemantics(
                                      child: Padding(
                                        padding: const EdgeInsets.only(top: 1),
                                        child: Icon(
                                          Icons.info_outline,
                                          size: 18,
                                          color: scheme.onSurfaceVariant,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        context
                                            .l10n
                                            .learnOnlyDownloadedWordCardsAreSupportedOffline,
                                        style: Theme.of(context)
                                            .textTheme
                                            .bodySmall
                                            ?.copyWith(
                                              color: scheme.onSurfaceVariant,
                                            ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      if (!ready && error == null)
                        const Padding(
                          padding: EdgeInsets.all(24),
                          child: Center(child: CircularProgressIndicator()),
                        ),
                      if (error != null || download.error != null)
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Semantics(
                            liveRegion: true,
                            child: Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: scheme.errorContainer.withValues(
                                  alpha: 0.35,
                                ),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: scheme.error.withValues(alpha: 0.45),
                                ),
                              ),
                              child: Text(error ?? download.error!),
                            ),
                          ),
                        ),
                      if (statusNotice != null &&
                          error == null &&
                          download.error == null)
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Semantics(
                            liveRegion: true,
                            child: Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: scheme.primaryContainer.withValues(
                                  alpha: 0.35,
                                ),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(statusNotice!),
                            ),
                          ),
                        ),
                      if (widget.topicId != null) ...[
                        const SizedBox(height: 16),
                        Card(
                          margin: EdgeInsets.zero,
                          color: scheme.surfaceContainerLow,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                            side: BorderSide(color: scheme.outlineVariant),
                          ),
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  context.l10n.learnDownloadForOfflineLearning,
                                  style: TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  widget.wordCount > 0
                                      ? context.l10n
                                            .learnEstimatedP0P1WordsActualSizeDepends(
                                              _megabytes(
                                                widget.wordCount *
                                                    (2 * 1024 * 1024 +
                                                        128 * 1024),
                                              ),
                                              widget.wordCount,
                                            )
                                      : context
                                            .l10n
                                            .learnAbout2MBPerWordIncludingVideos,
                                ),
                                SwitchListTile(
                                  contentPadding: EdgeInsets.zero,
                                  title: Text(
                                    context.l10n.learnDownloadOverWiFiOnly,
                                  ),
                                  value: wifiOnly,
                                  onChanged: download.busy
                                      ? null
                                      : (v) => setState(() => wifiOnly = v),
                                ),
                                if (download.busy) ...[
                                  LinearProgressIndicator(
                                    value: download.total == 0
                                        ? null
                                        : download.completed / download.total,
                                  ),
                                  const SizedBox(height: 6),
                                  Semantics(
                                    liveRegion: true,
                                    child: Text(
                                      context.l10n.learnP0P1FilesP2(
                                        download.completed,
                                        download.total,
                                        _megabytes(download.received),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  Align(
                                    alignment: Alignment.centerLeft,
                                    child: TextButton.icon(
                                      style: TextButton.styleFrom(
                                        minimumSize: const Size(48, 48),
                                      ),
                                      onPressed: download.cancel,
                                      icon: const Icon(Icons.pause),
                                      label: Text(
                                        context
                                            .l10n
                                            .learnCancelDownloadKeepForLater,
                                      ),
                                    ),
                                  ),
                                ] else
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      FilledButton.icon(
                                        style: FilledButton.styleFrom(
                                          minimumSize: const Size(48, 48),
                                        ),
                                        onPressed: !ready
                                            ? null
                                            : () => reloadTopicDownload(
                                                widget.topicId!,
                                              ),
                                        icon: const Icon(Icons.download),
                                        label: Text(
                                          context
                                              .l10n
                                              .learnDownloadResumeUpdate,
                                        ),
                                      ),
                                      if (currentDownloaded != null)
                                        OutlinedButton.icon(
                                          style: OutlinedButton.styleFrom(
                                            minimumSize: const Size(48, 48),
                                          ),
                                          onPressed: () =>
                                              openTopic(currentDownloaded),
                                          icon: const Icon(
                                            Icons.school_outlined,
                                          ),
                                          label: Text(
                                            context.l10n.learnOpenWordLessonNow,
                                          ),
                                        ),
                                    ],
                                  ),
                                const SizedBox(height: 8),
                                Text(
                                  context
                                      .l10n
                                      .learnCompletedFilesAreKeptForResumingInterrupted,
                                  style: Theme.of(context).textTheme.bodySmall
                                      ?.copyWith(
                                        color: scheme.onSurfaceVariant,
                                      ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 16),
                      Card(
                        key: const ValueKey('offline-sync-summary-card'),
                        margin: EdgeInsets.zero,
                        color: scheme.surfaceContainerLow,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                          side: BorderSide(color: scheme.outlineVariant),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                context.l10n.learnSyncResults,
                                style: Theme.of(context).textTheme.titleMedium
                                    ?.copyWith(fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                conflictEvents.isNotEmpty
                                    ? context.l10n
                                          .learnP0ResultsPendingSyncP1ConflictsTo(
                                            pendingEvents.length,
                                            conflictEvents.length,
                                          )
                                    : context.l10n.learnP0ResultsPendingSync(
                                        pendingEvents.length,
                                      ),
                                key: const ValueKey('offline-pending-count'),
                                style: Theme.of(context).textTheme.bodyMedium
                                    ?.copyWith(fontWeight: FontWeight.w600),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                context.l10n.learnLastSyncedP0(
                                  formatOfflineSyncTime(
                                    lastSynced,
                                    context: context,
                                  ),
                                ),
                                key: const ValueKey('offline-last-sync'),
                                style: Theme.of(context).textTheme.bodySmall
                                    ?.copyWith(color: scheme.onSurfaceVariant),
                              ),
                              const SizedBox(height: 12),
                              Align(
                                alignment: Alignment.centerLeft,
                                child: OutlinedButton.icon(
                                  key: const ValueKey('offline-sync-btn'),
                                  style: OutlinedButton.styleFrom(
                                    minimumSize: const Size(48, 48),
                                  ),
                                  onPressed: syncing || !ready ? null : sync,
                                  icon: const Icon(Icons.sync),
                                  label: Text(
                                    syncing
                                        ? context.l10n.learnSyncing
                                        : context.l10n.learnSyncWhenOnline,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      for (final event in conflictEvents)
                        _buildConflictCard(context, event, downloadedTopics),
                      const SizedBox(height: 20),
                      Text(
                        context.l10n.learnDownloadedTopicsP0(
                          downloadedTopics.length,
                        ),
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 8),
                      for (final topic in downloadedTopics)
                        Builder(
                          builder: (context) {
                            final id = topic['id'] as String;
                            final topicPending = pendingEvents
                                .where((e) => offlineEventTopicId(e) == id)
                                .length;
                            final topicConflicts = conflictEvents
                                .where((e) => offlineEventTopicId(e) == id)
                                .length;
                            return Card(
                              key: ValueKey('offline-topic-card-$id'),
                              margin: const EdgeInsets.only(bottom: 12),
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    Text(
                                      context.l10n.learnP0(
                                        topic['metadata']['name'] ??
                                            context.l10n.learnTopic,
                                      ),
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleMedium
                                          ?.copyWith(
                                            fontWeight: FontWeight.w700,
                                          ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      context.l10n.learnOfflineTopicSummary(
                                        (topic['words'] as List).length,
                                        topicConflicts > 0
                                            ? context.l10n
                                                  .learnOfflineConflicts(
                                                    topicConflicts,
                                                  )
                                            : topicPending > 0
                                            ? context.l10n.learnOfflinePending(
                                                topicPending,
                                              )
                                            : '',
                                      ),
                                      style: Theme.of(context)
                                          .textTheme
                                          .bodySmall
                                          ?.copyWith(
                                            color: topicConflicts > 0
                                                ? scheme.error
                                                : scheme.onSurfaceVariant,
                                          ),
                                    ),
                                    const SizedBox(height: 10),
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: [
                                        FilledButton.tonalIcon(
                                          key: ValueKey('offline-study-$id'),
                                          style: FilledButton.styleFrom(
                                            minimumSize: const Size(48, 48),
                                          ),
                                          onPressed: () => openTopic(topic),
                                          icon: const Icon(
                                            Icons.school_outlined,
                                          ),
                                          label: Text(
                                            context
                                                .l10n
                                                .learnStudyReviewOffline,
                                          ),
                                        ),
                                        OutlinedButton.icon(
                                          style: OutlinedButton.styleFrom(
                                            minimumSize: const Size(48, 48),
                                          ),
                                          onPressed: download.busy || !ready
                                              ? null
                                              : () => reloadTopicDownload(id),
                                          icon: const Icon(Icons.refresh),
                                          label: Text(context.l10n.learnUpdate),
                                        ),
                                        TextButton.icon(
                                          style: TextButton.styleFrom(
                                            minimumSize: const Size(48, 48),
                                          ),
                                          onPressed: download.busy
                                              ? null
                                              : () async {
                                                  final confirmed = await showDialog<bool>(
                                                    context: context,
                                                    builder: (context) => AlertDialog(
                                                      title: Text(
                                                        context
                                                            .l10n
                                                            .learnDeleteDownload,
                                                      ),
                                                      content: Text(
                                                        context
                                                            .l10n
                                                            .learnUnsyncedResultsRemainOnThisDevice,
                                                      ),
                                                      actions: [
                                                        TextButton(
                                                          style:
                                                              TextButton.styleFrom(
                                                                minimumSize:
                                                                    const Size(
                                                                      48,
                                                                      48,
                                                                    ),
                                                              ),
                                                          onPressed: () =>
                                                              Navigator.pop(
                                                                context,
                                                                false,
                                                              ),
                                                          child: Text(
                                                            context
                                                                .l10n
                                                                .learnKeep,
                                                          ),
                                                        ),
                                                        TextButton(
                                                          style:
                                                              TextButton.styleFrom(
                                                                minimumSize:
                                                                    const Size(
                                                                      48,
                                                                      48,
                                                                    ),
                                                              ),
                                                          onPressed: () =>
                                                              Navigator.pop(
                                                                context,
                                                                true,
                                                              ),
                                                          child: Text(
                                                            context
                                                                .l10n
                                                                .learnDelete,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  );
                                                  if (confirmed == true) {
                                                    await updateStorage(
                                                      () => store.deleteTopic(
                                                        widget.owner,
                                                        id,
                                                      ),
                                                    );
                                                  }
                                                },
                                          icon: const Icon(
                                            Icons.delete_outline,
                                          ),
                                          label: Text(
                                            context
                                                .l10n
                                                .learnDeleteDownloadVariant2,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      if (ready && downloadedTopics.isEmpty)
                        Card(
                          margin: const EdgeInsets.only(top: 4),
                          color: scheme.surfaceContainerLow,
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  context.l10n.learnNoDownloadedTopicsYet,
                                  style: Theme.of(context).textTheme.titleSmall
                                      ?.copyWith(fontWeight: FontWeight.w700),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  context.l10n.learnOpenATopicInExploreAndTap,
                                  style: Theme.of(context).textTheme.bodySmall
                                      ?.copyWith(
                                        color: scheme.onSurfaceVariant,
                                      ),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  );
                },
              ),
      ),
    );
  }
}

/// A deliberate local session: receipts are provisional until the server replays
/// the existing camera/practice ledger. No local mastery overwrites server state.
class OfflinePracticeService extends LearningService {
  OfflinePracticeService({
    required this.owner,
    required this.store,
    required this.base,
    required this.policy,
  }) : epoch = base.cameraSessionEpoch,
       super(offlineStore: store);
  final String owner;
  final OfflineTopicStore store;
  final LearningService base;
  final CameraPolicy policy;
  final int epoch;
  @override
  int get cameraSessionEpoch => base.cameraSessionEpoch;
  @override
  void checkCameraSession(int epoch) => base.checkCameraSession(epoch);
  @override
  Future<CameraPolicy> getCameraPolicy() async => policy;
  @override
  Future<CameraAttemptVerdict> postCameraAttempt(
    String topicId,
    LearningRecord body,
  ) async {
    base.checkCameraSession(epoch);
    await store.enqueue(
      owner,
      body['attemptId'] as String,
      '/learning/topics/$topicId/camera-attempts',
      body,
    );
    final pass = body['outcome'] == 'PASS';
    return CameraAttemptVerdict(
      passed: pass,
      bypass: false,
      unlocked: false,
      bestScore: (body['score'] as num).toDouble(),
      attemptId: body['attemptId'] as String,
    );
  }
}

class OfflineLessonScreen extends StatefulWidget {
  const OfflineLessonScreen({
    super.key,
    required this.owner,
    required this.topic,
    required this.store,
    required this.service,
  });
  final String owner;
  final Map<String, dynamic> topic;
  final OfflineTopicStore store;
  final LearningService service;
  @override
  State<OfflineLessonScreen> createState() => _OfflineLessonScreenState();
}

class _OfflineLessonScreenState extends State<OfflineLessonScreen> {
  int index = 0;
  bool review = false,
      reveal = false,
      camera = false,
      busy = false,
      sessionClosed = false;
  String? notice;
  late final int epoch = widget.service.cameraSessionEpoch;
  late final words = (widget.topic['words'] as List)
      .map((w) => Map<String, dynamic>.from(w as Map))
      .toList();
  late final policy = CameraPolicy.fromJson(
    Map<String, dynamic>.from(widget.topic['policy'] as Map),
  );
  late final cameraService = OfflinePracticeService(
    owner: widget.owner,
    store: widget.store,
    base: widget.service,
    policy: policy,
  );
  AuthProvider? _auth;

  @override
  void initState() {
    super.initState();
    widget.service.cameraSessionSignals.addListener(_checkSession);
    widget.store.addListener(_checkSession);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final nextAuth = context.read<AuthProvider?>();
    if (!identical(_auth, nextAuth)) {
      _auth?.removeListener(_checkSession);
      _auth = nextAuth;
      _auth?.addListener(_checkSession);
    }
  }

  void _checkSession() {
    if (sessionClosed || !mounted) return;
    final authId = _auth?.user?.id;
    final authMismatch =
        _auth != null &&
        (authId == null ||
            authId.isEmpty ||
            offlineOwner(authId) != widget.owner);
    final topicRevoked = !widget.store.hasTopic(
      widget.owner,
      widget.topic['id'] as String,
    );
    if (widget.service.cameraSessionEpoch != epoch ||
        authMismatch ||
        topicRevoked) {
      setState(() => sessionClosed = true);
      if (Navigator.of(context).canPop()) {
        Navigator.of(context).pop();
      }
    }
  }

  @override
  void dispose() {
    widget.service.cameraSessionSignals.removeListener(_checkSession);
    widget.store.removeListener(_checkSession);
    _auth?.removeListener(_checkSession);
    super.dispose();
  }

  String _id() => List.generate(
    16,
    (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();

  Future<void> rate(bool correct) async {
    if (busy || sessionClosed) return;
    setState(() => busy = true);
    try {
      widget.service.checkCameraSession(epoch);
      final result = {
        'entryId': words[index]['_id'],
        'direction': 'VIDEO_TO_MEANING',
        'correct': correct,
        'attempts': 1,
      };
      final id = _id();
      await widget.store.enqueue(
        widget.owner,
        id,
        '/learning/topics/${widget.topic['id']}/practice-results',
        {
          'practiceId': id,
          'results': [result],
        },
      );
      if (mounted) {
        setState(() {
          notice = context.l10n.learnResultsSavedOnThisDevicePendingSync;
          index = (index + 1) % words.length;
          reveal = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => notice = context.l10n.learnUnableToSaveResultsKeepThisScreen,
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final word = sessionClosed || words.isEmpty ? null : words[index];
    return Scaffold(
      appBar: AppBar(
        title: Text(
          sessionClosed
              ? context.l10n.offlineLearning
              : context.l10n.learnP0(
                  widget.topic['metadata']['name'] ?? context.l10n.learnTopic,
                ),
        ),
      ),
      body: SafeArea(
        child: sessionClosed
            ? Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text(
                    context.l10n.learnTheOfflineSessionClosedBecauseTheAccount,
                    textAlign: TextAlign.center,
                  ),
                ),
              )
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainerLow,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: scheme.outlineVariant),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          context
                              .l10n
                              .learnOfflineTemporaryResultsPendingServerConfirmation,
                          style: Theme.of(context).textTheme.titleSmall
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          context
                              .l10n
                              .learnScoredReviewIsAvailableWhenOnlineWords,
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(color: scheme.onSurfaceVariant),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  SegmentedButton<bool>(
                    segments: [
                      ButtonSegment(
                        value: false,
                        label: Text(context.l10n.learnStudy),
                      ),
                      ButtonSegment(
                        value: true,
                        label: Text(context.l10n.learnPracticeReview),
                      ),
                    ],
                    selected: {review},
                    onSelectionChanged: (v) => setState(() {
                      review = v.first;
                      reveal = false;
                      camera = false;
                    }),
                  ),
                  if (word != null) ...[
                    const SizedBox(height: 16),
                    Text(context.l10n.learnP0P1Words(index + 1, words.length)),
                    const SizedBox(height: 12),
                    if (!review || reveal)
                      Text(
                        '${word['word'] ?? ''}',
                        style: Theme.of(context).textTheme.headlineSmall,
                      ),
                    LearningWordContent(
                      word,
                      key: ValueKey('${word['_id']}:$reveal:$review'),
                      showMeaning: !review || reveal,
                      hideQuizLabels: review && !reveal,
                    ),
                    if (review && !reveal)
                      FilledButton(
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () => setState(() => reveal = true),
                        child: Text(context.l10n.learnShowMeaningToSelfCheck),
                      ),
                    if (review && reveal)
                      Wrap(
                        spacing: 12,
                        runSpacing: 8,
                        children: [
                          OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(48, 48),
                            ),
                            onPressed: busy ? null : () => rate(false),
                            child: Text(context.l10n.learnNeedsMorePractice),
                          ),
                          FilledButton(
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(48, 48),
                            ),
                            onPressed: busy ? null : () => rate(true),
                            child: Text(context.l10n.learnRemembered),
                          ),
                        ],
                      ),
                    if (requiresCameraPractice(word, policy)) ...[
                      const SizedBox(height: 8),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () => setState(() => camera = !camera),
                        icon: const Icon(Icons.videocam_outlined),
                        label: Text(context.l10n.learnOfflineCameraPractice),
                      ),
                      if (camera)
                        CameraPracticePanel(
                          key: ValueKey(word['_id']),
                          topicId: widget.topic['id'] as String,
                          word: word,
                          service: cameraService,
                          policy: policy,
                          onConfirmed: (_) => setState(
                            () => notice = context
                                .l10n
                                .learnCameraResultsSavedOnThisDevicePending,
                          ),
                        ),
                    ],
                    const SizedBox(height: 16),
                    Wrap(
                      spacing: 12,
                      runSpacing: 8,
                      children: [
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: index == 0
                              ? null
                              : () => setState(() {
                                  index--;
                                  camera = false;
                                  reveal = false;
                                }),
                          child: Text(context.l10n.learnPreviousWord),
                        ),
                        FilledButton(
                          style: FilledButton.styleFrom(
                            minimumSize: const Size(48, 48),
                          ),
                          onPressed: index + 1 >= words.length
                              ? null
                              : () => setState(() {
                                  index++;
                                  camera = false;
                                  reveal = false;
                                }),
                          child: Text(context.l10n.learnNextWord),
                        ),
                      ],
                    ),
                  ],
                  if (notice != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 16),
                      child: Semantics(liveRegion: true, child: Text(notice!)),
                    ),
                ],
              ),
      ),
    );
  }
}

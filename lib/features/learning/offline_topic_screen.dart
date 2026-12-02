import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/api/api_client.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/offline_topic_download.dart';
import '../../services/learning/offline_topic_store.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/camera_practice_panel.dart';
import 'learning_widgets.dart';

String _megabytes(int bytes) =>
    '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';

class TopicOfflineButton extends StatelessWidget {
  const TopicOfflineButton({
    super.key,
    required this.topicId,
    this.wordCount = 0,
  });
  final String topicId;
  final int wordCount;
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: OfflineTopicStore.instance,
    builder: (context, _) => IconButton(
      tooltip: OfflineTopicStore.instance.offline
          ? 'Ngoại tuyến · bản tải xuống'
          : 'Tải về để học ngoại tuyến',
      icon: Icon(
        OfflineTopicStore.instance.offline
            ? Icons.cloud_off_outlined
            : Icons.download_outlined,
      ),
      onPressed: () =>
          openOfflineLibrary(context, topicId: topicId, wordCount: wordCount),
    ),
  );
}

void openOfflineLibrary(
  BuildContext context, {
  String? topicId,
  int wordCount = 0,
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
      ),
    ),
  );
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
  });
  final String owner;
  final LearningService service;
  final String? topicId;
  final int wordCount;
  final OfflineTopicStore? store;
  final OfflineTopicDownload? download;
  @override
  State<OfflineLibraryScreen> createState() => _OfflineLibraryScreenState();
}

class _OfflineLibraryScreenState extends State<OfflineLibraryScreen>
    with WidgetsBindingObserver {
  late final store = widget.store ?? OfflineTopicStore.instance;
  late final download = widget.download ?? OfflineTopicDownload.instance;
  bool ready = false, wifiOnly = true, syncing = false;
  Timer? retrySync;
  String? error;
  late final int epoch = widget.service.cameraSessionEpoch;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    retrySync = Timer.periodic(const Duration(seconds: 30), (_) {
      if (ready &&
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
              () => error = 'Chưa đọc được bản tải xuống. Hãy mở lại ứng dụng.',
            );
          }
        });
  }

  @override
  void dispose() {
    retrySync?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && ready) sync();
  }

  Future<void> sync() async {
    if (syncing) return;
    setState(() => syncing = true);
    try {
      final hadPending = store.pending(widget.owner).isNotEmpty;
      await store.sync(widget.owner, (path, body) async {
        widget.service.checkCameraSession(epoch);
        await ApiClient.instance.post(path, body: body);
        widget.service.checkCameraSession(epoch);
      });
      if (hadPending) store.setOffline(false);
      if (mounted) setState(() => error = null);
    } catch (_) {
      store.setOffline(true);
      if (mounted) {
        setState(
          () => error = 'Kết quả vẫn được giữ trên máy. Hãy kết nối lại; nếu chính sách đã đổi, tải lại chủ đề trước khi tiếp tục.',
        );
      }
    } finally {
      if (mounted) setState(() => syncing = false);
    }
  }

  Future<void> openTopic(Map<String, dynamic> summary) async {
    try {
      widget.service.checkCameraSession(epoch);
      final topic = await store.topic(widget.owner, summary['id'] as String);
      if (topic == null) {
        throw StateError('Bản tải có tệp thiếu hoặc hỏng. Hãy tải lại chủ đề.');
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
        setState(
          () => error =
              'Bản tải chưa sẵn sàng hoặc có tệp hỏng. Hãy tải lại chủ đề.',
        );
      }
    }
  }

  Future<void> updateStorage(Future<void> Function() operation) async {
    try {
      widget.service.checkCameraSession(epoch);
      await operation();
    } catch (_) {
      if (mounted) {
        setState(
          () => error =
              'Chưa cập nhật được bộ nhớ. Hãy mở lại màn hình rồi thử lại.',
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Học ngoại tuyến')),
    body: SafeArea(
      child: ListenableBuilder(
        listenable: Listenable.merge([store, download]),
        builder: (context, _) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              store.offline
                  ? 'Ngoại tuyến · Dùng bản đã tải'
                  : store.online == true
                  ? 'Trực tuyến · Bản tải trên thiết bị'
                  : 'Bản tải trên thiết bị · sẵn sàng khi mất mạng',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            Text(
              '${_megabytes(store.usedBytes)} / ${_megabytes(store.maxBytes)}',
            ),
            const SizedBox(height: 8),
            LinearProgressIndicator(
              value: (store.usedBytes / store.maxBytes).clamp(0, 1),
            ),
            const SizedBox(height: 8),
            const Text(
              'Khi đầy, chủ đề ít dùng nhất được xóa tự động. Kết quả chưa đồng bộ luôn được giữ lại.',
            ),
            if (!ready && error == null)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              ),
            if (error != null || download.error != null)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Semantics(
                  liveRegion: true,
                  child: Text(error ?? download.error!),
                ),
              ),
            if (widget.topicId != null) ...[
              const Divider(height: 32),
              const Text(
                'Tải về để học ngoại tuyến',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 8),
              Text(
                widget.wordCount > 0
                    ? 'Ước tính ${_megabytes(widget.wordCount * (2 * 1024 * 1024 + 128 * 1024))} · ${widget.wordCount} từ. Dung lượng thực tùy video.'
                    : 'Ước tính khoảng 2 MB mỗi từ, bao gồm video, ảnh và mẫu camera.',
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Chỉ tải qua Wi-Fi'),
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
                Semantics(
                  liveRegion: true,
                  child: Text(
                    '${download.completed}/${download.total} tệp · ${_megabytes(download.received)}',
                  ),
                ),
                TextButton.icon(
                  onPressed: download.cancel,
                  icon: const Icon(Icons.pause),
                  label: const Text('Hủy tải · giữ để tiếp tục'),
                ),
              ] else
                FilledButton.icon(
                  onPressed: !ready
                      ? null
                      : () {
                          widget.service.checkCameraSession(epoch);
                          download.download(
                            widget.service,
                            widget.owner,
                            widget.topicId!,
                            wifiOnly: wifiOnly,
                          );
                        },
                  icon: const Icon(Icons.download),
                  label: const Text('Tải / Tiếp tục / Cập nhật'),
                ),
              const Text(
                'Các tệp hoàn tất được giữ để tiếp tục. Tệp đang tải sẽ tải lại khi bị ngắt. Cập nhật sẽ tải nội dung mới của chủ đề.',
              ),
            ],
            const Divider(height: 32),
            Text('${store.pending(widget.owner).length} kết quả chờ đồng bộ'),
            for (final event
                in store
                    .pending(widget.owner)
                    .where((e) => e['conflict'] == true))
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'Một kết quả không còn phù hợp với dữ liệu máy chủ. Hãy tải lại chủ đề và luyện lại; kết quả cũ vẫn được giữ trên máy.',
                      ),
                      TextButton(
                        onPressed: () async {
                          final remove = await showDialog<bool>(
                            context: context,
                            builder: (context) => AlertDialog(
                              title: const Text('Bỏ kết quả đang xung đột?'),
                              content: const Text(
                                'Chỉ bỏ bản chờ trên máy. Tiến độ đã có trên máy chủ được giữ nguyên.',
                              ),
                              actions: [
                                TextButton(
                                  onPressed: () =>
                                      Navigator.pop(context, false),
                                  child: const Text('Giữ lại'),
                                ),
                                TextButton(
                                  onPressed: () => Navigator.pop(context, true),
                                  child: const Text('Bỏ kết quả'),
                                ),
                              ],
                            ),
                          );
                          if (remove == true) {
                            await updateStorage(
                              () => store.discardConflict(
                                widget.owner,
                                event['id'] as String,
                              ),
                            );
                          }
                        },
                        child: const Text(
                          'Bỏ kết quả xung đột để đồng bộ tiếp',
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            OutlinedButton.icon(
              onPressed: syncing || !ready ? null : sync,
              icon: const Icon(Icons.sync),
              label: Text(syncing ? 'Đang đồng bộ…' : 'Đồng bộ khi có mạng'),
            ),
            for (final topic in store.topics(widget.owner))
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        '${topic['metadata']['name'] ?? 'Chủ đề'}',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      Text(
                        '${(topic['words'] as List).length} từ · sẵn sàng khi mất mạng',
                      ),
                      Wrap(
                        spacing: 8,
                        children: [
                          TextButton.icon(
                            onPressed: () => openTopic(topic),
                            icon: const Icon(Icons.school_outlined),
                            label: const Text('Học / Ôn ngoại tuyến'),
                          ),
                          TextButton.icon(
                            onPressed: download.busy
                                ? null
                                : () async {
                                    final confirmed = await showDialog<bool>(
                                      context: context,
                                      builder: (context) => AlertDialog(
                                        title: const Text('Xóa bản tải xuống?'),
                                        content: const Text(
                                          'Kết quả chưa đồng bộ vẫn được giữ trên máy.',
                                        ),
                                        actions: [
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(context, false),
                                            child: const Text('Giữ lại'),
                                          ),
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(context, true),
                                            child: const Text('Xóa'),
                                          ),
                                        ],
                                      ),
                                    );
                                    if (confirmed == true) {
                                      await updateStorage(
                                        () => store.deleteTopic(
                                          widget.owner,
                                          topic['id'] as String,
                                        ),
                                      );
                                    }
                                  },
                            icon: const Icon(Icons.delete_outline),
                            label: const Text('Xóa bản tải'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            if (ready && store.topics(widget.owner).isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 20),
                child: Text(
                  'Chưa có chủ đề đã tải. Mở một chủ đề rồi chọn biểu tượng tải xuống.',
                ),
              ),
          ],
        ),
      ),
    ),
  );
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
  bool review = false, reveal = false, camera = false, busy = false;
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
  String _id() => List.generate(
    16,
    (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  Future<void> rate(bool correct) async {
    if (busy) return;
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
          notice = 'Kết quả đã lưu trên máy · chờ đồng bộ';
          index = (index + 1) % words.length;
          reveal = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => notice = 'Chưa lưu được kết quả. Hãy giữ màn hình và thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final word = words.isEmpty ? null : words[index];
    return Scaffold(
      appBar: AppBar(
        title: Text('${widget.topic['metadata']['name'] ?? 'Chủ đề'}'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text('Ngoại tuyến · Kết quả tạm lưu, chờ máy chủ xác nhận'),
            const SizedBox(height: 8),
            const Text(
              'Ôn tập tính điểm sau khi có mạng. Từ cần ôn vẫn giữ quy tắc quiz trên máy chủ.',
            ),
            const SizedBox(height: 16),
            SegmentedButton<bool>(
              segments: const [
                ButtonSegment(value: false, label: Text('Học')),
                ButtonSegment(value: true, label: Text('Luyện / Ôn')),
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
              Text('${index + 1}/${words.length} từ'),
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
                  onPressed: () => setState(() => reveal = true),
                  child: const Text('Hiện nghĩa để tự kiểm tra'),
                ),
              if (review && reveal)
                Wrap(
                  spacing: 12,
                  children: [
                    OutlinedButton(
                      onPressed: busy ? null : () => rate(false),
                      child: const Text('Cần luyện thêm'),
                    ),
                    FilledButton(
                      onPressed: busy ? null : () => rate(true),
                      child: const Text('Đã nhớ'),
                    ),
                  ],
                ),
              if (requiresCameraPractice(word, policy)) ...[
                OutlinedButton.icon(
                  onPressed: () => setState(() => camera = !camera),
                  icon: const Icon(Icons.videocam_outlined),
                  label: const Text('Luyện camera ngoại tuyến'),
                ),
                if (camera)
                  CameraPracticePanel(
                    key: ValueKey(word['_id']),
                    topicId: widget.topic['id'] as String,
                    word: word,
                    service: cameraService,
                    policy: policy,
                    onConfirmed: (_) => setState(
                      () => notice =
                          'Kết quả camera đã lưu trên máy · chờ đồng bộ',
                    ),
                  ),
              ],
              const SizedBox(height: 16),
              Wrap(
                spacing: 12,
                children: [
                  OutlinedButton(
                    onPressed: index == 0
                        ? null
                        : () => setState(() {
                            index--;
                            camera = false;
                            reveal = false;
                          }),
                    child: const Text('Từ trước'),
                  ),
                  FilledButton(
                    onPressed: index + 1 >= words.length
                        ? null
                        : () => setState(() {
                            index++;
                            camera = false;
                            reveal = false;
                          }),
                    child: const Text('Từ tiếp theo'),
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

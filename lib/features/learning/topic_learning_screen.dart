import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/navigation.dart';
import '../../providers/auth_provider.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_copy.dart';
import 'learning_page_controller.dart';
import 'learning_widgets.dart';
import 'topic_practice_screen.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/camera_practice_panel.dart';

class TopicLearningScreen extends StatefulWidget {
  const TopicLearningScreen({
    super.key,
    required this.topicId,
    this.study = false,
    this.initialStage = 'ALL',
  });

  final String topicId;
  final bool study;
  final String initialStage;

  @override
  State<TopicLearningScreen> createState() => _TopicLearningScreenState();
}

class _TopicLearningScreenState extends State<TopicLearningScreen> {
  late final LearningPageController controller;
  late final LearningService service;
  late final String? accountId;
  final scroll = ScrollController();
  final seen = <String>{};
  SharedPreferences? prefs;
  late String stage = widget.study ? 'ALL' : widget.initialStage;
  String? selectedId, practiceError, quizError;
  bool preparing = true, busy = false, finished = false;
  bool resumeRecall = false;
  CameraPolicy? cameraPolicy;
  String? cameraPolicyError;
  final cameraReceipts = <String, CameraAttemptVerdict>{};

  bool cameraDone(LearningRecord word) =>
      cameraCleared(word) || cameraReceipts['${word['_id']}']?.unlocked == true;
  bool canAdvance(LearningRecord word) =>
      cameraPolicy != null &&
      (!cameraPolicy!.requiredForProgress ||
          ((word['unlocked'] == true ||
                  cameraReceipts['${word['_id']}']?.unlocked == true) &&
              cameraDone(word)));
  bool canPractice(LearningPage data) =>
      cameraPolicy != null &&
      data.items.every(isSeen) &&
      (!cameraPolicy!.requiredForProgress || data.items.every(canAdvance));

  Future<void> cameraConfirmed(String id, CameraAttemptVerdict receipt) async {
    setState(() => cameraReceipts[id] = receipt);
    await controller.load(background: true);
    if (mounted && controller.error == null) {
      setState(() => cameraReceipts.remove(id));
    }
  }

  Future<void> loadCameraPolicy() async {
    setState(() {
      cameraPolicy = null;
      cameraReceipts.clear();
      cameraPolicyError = null;
    });
    try {
      final value = await service.getCameraPolicy();
      if (!mounted) return;
      setState(() {
        cameraPolicy = value;
        cameraPolicyError = null;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          cameraPolicy = null;
          cameraPolicyError =
              'Chưa tải được chính sách camera. Hãy kiểm tra mạng và thử lại.';
        });
      }
    }
  }

  String get topicPath => '/learn/topic/${widget.topicId}';
  String get storageKey => 'signvoice.study.v1:$accountId:${widget.topicId}';
  int get page => controller.page;
  String? get practiceStorageKey => accountId == null
      ? null
      : 'signvoice.practice.v2:$accountId:${widget.topicId}:$page';
  bool get hasPracticeSession =>
      practiceStorageKey != null &&
      prefs?.containsKey(practiceStorageKey!) == true;

  @override
  void initState() {
    super.initState();
    service = context.read<LearningService>();
    accountId = context.read<AuthProvider?>()?.user?.id;
    controller = LearningPageController(
      cachedPage: (page) =>
          service.cachedTopic(widget.topicId, page: page, stage: stage),
      loadPage: (page) =>
          service.topic(widget.topicId, page: page, stage: stage),
      errorMessage: 'Chưa tải được chủ đề. Hãy thử lại.',
    )..addListener(onPageChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) initialize();
    });
  }

  @override
  void dispose() {
    controller.dispose();
    scroll.dispose();
    super.dispose();
  }

  void onPageChanged() => setState(() {});

  Future<void> initialize() async {
    if (widget.study) {
      await loadCameraPolicy();
      if (!mounted) return;
    }
    if (!widget.study) {
      setState(() => preparing = false);
      await controller.load();
      return;
    }
    setState(() => preparing = true);
    List<String>? position;
    if (accountId != null) {
      try {
        prefs = await SharedPreferences.getInstance();
        position = prefs?.getStringList('$storageKey:position');
        seen.addAll(prefs?.getStringList('$storageKey:seen') ?? []);
        await prefs?.remove('$storageKey:missed');
        await prefs?.remove('$storageKey:pending');
      } catch (_) {
        // Local study data is best effort if storage is unavailable.
      }
    }
    if (!mounted) return;
    final storedPage = int.tryParse(position?.firstOrNull ?? '');
    await controller.load(page: storedPage ?? 1);
    if (!mounted) return;
    final resume = controller.data?.resumePage ?? 1;
    if (storedPage == null && resume > 1) {
      await controller.load(page: resume);
    }
    if (!mounted) return;
    if (storedPage == page && position?.length == 2) selectedId = position![1];
    setState(() => preparing = false);
    final data = controller.data;
    if (controller.error == null &&
        data != null &&
        data.enrolled &&
        data.items.isNotEmpty) {
      choose(data.items[selectedIndex(data.items)]);
    }
  }

  Future<void> localWrite(
    Future<bool> Function(SharedPreferences) write,
  ) async {
    final store = prefs;
    if (store == null) return;
    try {
      await write(store);
    } catch (_) {
      // Keep the current study state in memory if the local write fails.
    }
  }

  bool isSeen(LearningRecord word) =>
      word['stage'] != 'LEARNING' || seen.contains('${word['_id']}');

  int firstUnseen(List<LearningRecord> words) {
    final index = words.indexWhere(
      (word) => cameraPolicy?.requiredForProgress == true
          ? word['unlocked'] == true && !cameraDone(word)
          : !isSeen(word),
    );
    return index < 0 ? 0 : index;
  }

  bool unlocked(List<LearningRecord> words, int index) {
    if (cameraPolicy == null) return false;
    if (cameraPolicy!.requiredForProgress) {
      return words[index]['unlocked'] == true ||
          (index > 0 &&
              cameraReceipts['${words[index - 1]['_id']}']?.unlocked == true);
    }
    return isSeen(words[index]) || words.take(index).every(isSeen);
  }

  int selectedIndex(List<LearningRecord> words) {
    final index = words.indexWhere((word) => word['_id'] == selectedId);
    return index >= 0 && unlocked(words, index) ? index : firstUnseen(words);
  }

  void choose(LearningRecord word) {
    final id = '${word['_id']}';
    setState(() {
      selectedId = id;
      finished = false;
      practiceError = null;
    });
    unawaited(
      localWrite(
        (store) => store.setStringList('$storageKey:position', ['$page', id]),
      ),
    );
    scrollToTop();
  }

  void scrollToTop() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && scroll.hasClients) scroll.jumpTo(0);
  });

  Future<void> changePage(int next) async {
    setState(() {
      selectedId = null;
      practiceError = null;
    });
    scrollToTop();
    await controller.load(page: next);
    if (!mounted || !widget.study || controller.error != null) return;
    final words = controller.data?.items ?? [];
    if (words.isNotEmpty) choose(words[firstUnseen(words)]);
  }

  Future<void> nextLesson(LearningPage data, int index) async {
    final words = data.items;
    if (!isSeen(words[index])) {
      setState(() => seen.add('${words[index]['_id']}'));
      unawaited(
        localWrite(
          (store) => store.setStringList('$storageKey:seen', seen.toList()),
        ),
      );
      return;
    }
    if (!canAdvance(words[index])) return;
    if (index + 1 < words.length && unlocked(words, index + 1)) {
      choose(words[index + 1]);
    } else if (words.any((word) => !isSeen(word))) {
      choose(words[firstUnseen(words)]);
    } else {
      // Keep the final lesson as the resume position until practice is saved.
      choose(words[index]);
      await openPractice(data);
    }
  }

  Future<void> nextPageOrFinish(LearningPage data) async {
    if (page < data.pages) {
      await changePage(page + 1);
    } else {
      setState(() => finished = true);
      scrollToTop();
    }
  }

  Future<void> openPractice(LearningPage data) async {
    if (busy || !canPractice(data)) return;
    setState(() {
      busy = true;
      practiceError = null;
    });
    try {
      final updates = <String, String>{};
      final screen = TopicPracticeScreen(
        topicId: widget.topicId,
        page: page,
        service: service,
        storageKey: practiceStorageKey,
        onCompleted: (reply) {
          if (!mounted ||
              context.read<AuthProvider?>()?.user?.id != accountId) {
            return;
          }
          updates.addAll({
            for (final row in reply.updated)
              if (learningLabels.containsKey(row['stage']))
                '${row['entryId']}': row['stage'] as String,
          });
          controller.applyPracticeStages(updates);
        },
      );
      final proceed = await Navigator.of(context).push<bool>(
        MediaQuery.disableAnimationsOf(context)
            ? PageRouteBuilder(
                pageBuilder: (_, _, _) => screen,
                transitionDuration: Duration.zero,
                reverseTransitionDuration: Duration.zero,
              )
            : MaterialPageRoute(builder: (_) => screen),
      );
      if (!mounted) return;
      if (updates.isNotEmpty) {
        await controller.load();
        if (!mounted) return;
        controller.applyPracticeStages(updates);
      }
      if (proceed == true) await nextPageOrFinish(controller.data ?? data);
    } catch (_) {
      if (mounted) {
        setState(
          () => practiceError =
              'Chưa chuẩn bị được bài luyện tập. Hãy kiểm tra mạng và thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> start() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      if (controller.data?.enrolled != true) {
        await service.start(widget.topicId);
      }
      if (!mounted) return;
      await pushAppRoute(context, '$topicPath?study=1');
      if (mounted) await controller.load();
    } catch (e) {
      if (mounted) {
        toast(
          context,
          e is ApiException
              ? e.message
              : 'Chưa bắt đầu được chủ đề. Hãy thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> openQuiz({required bool choice}) async {
    if (busy) return;
    setState(() {
      busy = true;
      quizError = null;
      resumeRecall = false;
    });
    try {
      final quiz = await service.startQuiz(widget.topicId, choice: choice);
      if (!mounted) return;
      final format = quiz['kind'] == 'VIDEO_CHOICE' ? '?format=choice' : '';
      await pushAppRoute(context, '/learn/quiz/${quiz['_id']}$format');
      if (mounted) await controller.load();
    } catch (e) {
      if (mounted) {
        setState(() {
          resumeRecall =
              choice && e is ApiException && e.code == 'QUIZ_UPDATED';
          quizError = resumeRecall
              ? 'Chủ đề có bài tự nhớ nghĩa đang làm. Hãy hoàn tất bài đó để bắt đầu bài chọn đáp án.'
              : e is ApiException
              ? e.message
              : 'Chưa mở được bài ôn tập. Hãy thử lại.';
        });
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget wordCard(LearningRecord word) {
    final id = '${word['_id']}';
    final name = '${word['word']}';
    return AppCard(
      key: ValueKey('learning-word-$id'),
      padding: const EdgeInsets.all(12),
      onTap: () => showLearningWord(context, word),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: SignPhoto(
              word['thumbnailUrl'] as String?,
              word: name,
              width: 82,
              height: 64,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Heading(name, size: 18),
                if (hasLearningDefinition(word['definition'] as String?)) ...[
                  const SizedBox(height: 4),
                  BodyText('${word['definition']}'),
                  AiDraftBadge(word['contentSource'] as String?),
                ],
                if (controller.data?.enrolled == true) ...[
                  const SizedBox(height: 6),
                  Text(learningLabels[word['stage']] ?? 'Đang học'),
                ],
              ],
            ),
          ),
          const ExcludeSemantics(child: Icon(Icons.chevron_right)),
        ],
      ),
    );
  }

  List<Widget> topicView(LearningPage data) => [
    BodyText(
      '${data.summary['total'] ?? data.total} từ · ${data.topic['learnerCount'] ?? 0} người đã tham gia',
    ),
    const SizedBox(height: 12),
    const BodyText('Xem từng bài, sau đó luyện tập với video và nghĩa của từ.'),
    const SizedBox(height: 12),
    AppButton(
      data.enrolled ? 'Tiếp tục học' : 'Bắt đầu học',
      key: const ValueKey('learn-start'),
      icon: Icons.play_arrow_rounded,
      onPressed: busy || (data.summary['total'] ?? data.total) == 0
          ? null
          : start,
    ),
    if (data.enrolled) ...[
      const SizedBox(height: 12),
      LearningSummary(data.summary),
      const SizedBox(height: 12),
      StageFilters(
        value: stage,
        onChanged: (value) {
          if (busy || value == stage) return;
          setState(() {
            stage = value;
            quizError = null;
            resumeRecall = false;
          });
          changePage(1);
        },
      ),
    ],
    if (data.enrolled && stage == 'REVIEW' && data.items.isNotEmpty) ...[
      const SizedBox(height: 12),
      AppButton(
        'Tự nhớ nghĩa',
        onPressed: busy ? null : () => openQuiz(choice: false),
      ),
      const SizedBox(height: 8),
      AppButton(
        'Xem video và chọn đáp án',
        secondary: true,
        onPressed: busy ? null : () => openQuiz(choice: true),
      ),
      if (quizError case final message?) ...[
        const SizedBox(height: 8),
        Semantics(liveRegion: true, child: Notice(message)),
        if (resumeRecall)
          TextButton(
            onPressed: busy ? null : () => openQuiz(choice: false),
            child: const Text('Tiếp tục bài tự nhớ nghĩa'),
          ),
      ],
    ],
    const SizedBox(height: 16),
    if (data.items.isEmpty)
      const EmptyView(
        title: 'Không còn từ trong mục này',
        description: 'Chọn bộ lọc khác để tiếp tục học hoặc ôn tập.',
      ),
    for (final word in data.items) ...[
      wordCard(word),
      const SizedBox(height: 10),
    ],
    if (data.pages > 1)
      LearningPager(
        page: page,
        pages: data.pages,
        busy: busy,
        onPage: changePage,
      ),
  ];

  List<Widget> studyView(LearningPage data) {
    final words = data.items;
    if (words.isEmpty) {
      return [
        const EmptyView(
          title: 'Chưa có bài học',
          description: 'Hãy quay lại khi chủ đề có thêm từ.',
        ),
      ];
    }
    final index = selectedIndex(words);
    final word = words[index];
    final number = (page - 1) * data.pageSize + index + 1;
    final allSeen = words.every(isSeen);
    final last = index == words.length - 1;
    final label = learningLabels[word['stage']] ?? 'Đang học';
    return [
      if (hasPracticeSession) ...[
        const Notice('Bạn có phiên luyện tập chưa hoàn tất.'),
        const SizedBox(height: 8),
        AppButton(
          'Tiếp tục luyện tập',
          onPressed: busy || !canPractice(data)
              ? null
              : () => openPractice(data),
        ),
        const SizedBox(height: 16),
      ],
      if (finished)
        Semantics(
          liveRegion: true,
          child: const Notice('Bạn đã xem hết các bài trong chủ đề.'),
        )
      else ...[
        Semantics(
          header: true,
          child: Heading(
            'Bài $number / ${data.total} · ${word['word']}',
            size: 24,
          ),
        ),
        const SizedBox(height: 8),
        Text(isSeen(word) && word['stage'] == 'LEARNING' ? 'Đã xem' : label),
        const SizedBox(height: 12),
        LearningWordContent(
          word,
          key: ValueKey('lesson-media-${word['_id']}'),
          pauseVideo: busy || ModalRoute.isCurrentOf(context) == false,
        ),
        const SizedBox(height: 16),
        if (cameraPolicyError case final message?) ...[
          Semantics(liveRegion: true, child: Notice(message)),
          TextButton(
            onPressed: loadCameraPolicy,
            child: const Text('Tải lại chính sách camera'),
          ),
        ] else if (isSeen(word) && cameraPolicy != null)
          CameraPracticePanel(
            key: ValueKey('camera-${word['_id']}'),
            topicId: widget.topicId,
            word: word,
            service: service,
            policy: cameraPolicy!,
            active:
                !busy &&
                unlocked(words, index) &&
                ModalRoute.isCurrentOf(context) != false &&
                context.watch<AuthProvider?>()?.user?.id == accountId,
            onConfirmed: (receipt) {
              if (!mounted ||
                  context.read<AuthProvider?>()?.user?.id != accountId) {
                return;
              }
              unawaited(cameraConfirmed('${word['_id']}', receipt));
            },
          ),
        if (cameraPolicy == null && cameraPolicyError == null)
          const Notice('Đang tải chính sách camera…'),
        if (!unlocked(words, index) &&
            cameraPolicy?.requiredForProgress == true) ...[
          const Notice('Bài này chưa mở. Hãy hoàn thành các bài trước.'),
          if (page > 1)
            TextButton(
              onPressed: () => changePage(page - 1),
              child: const Text('Nhóm bài trước'),
            ),
        ],
        if (!isSeen(word))
          const Notice('Xem video và xác nhận để bắt đầu thực hành camera.'),
        if (isSeen(word) && !canAdvance(word))
          const Notice(
            'Hoàn thành thực hành camera hoặc lối học thay thế để tiếp tục. Máy chủ quyết định mở bài.',
          ),
        if (practiceError case final message?)
          Semantics(liveRegion: true, child: Notice(message)),
        const SizedBox(height: 8),
        if (!hasPracticeSession)
          AppButton(
            !isSeen(word)
                ? 'Tôi đã xem · Sang thực hành'
                : last && words.take(index).every(isSeen)
                ? 'Sang luyện tập'
                : 'Bài tiếp theo',
            busy: busy,
            onPressed: busy || (isSeen(word) && !canAdvance(word))
                ? null
                : () => nextLesson(data, index),
          ),
        Wrap(
          spacing: 8,
          children: [
            if (index > 0 && unlocked(words, index - 1))
              TextButton(
                onPressed: busy ? null : () => choose(words[index - 1]),
                child: const Text('Bài trước'),
              ),
            TextButton(
              onPressed: busy
                  ? null
                  : () => replaceAppRoute(context, topicPath),
              child: const Text('Danh sách từ'),
            ),
            if ((data.summary['review'] as num? ?? 0) > 0)
              TextButton(
                onPressed: busy
                    ? null
                    : () => replaceAppRoute(context, '$topicPath?stage=REVIEW'),
                child: const Text('Cần ôn'),
              ),
            TextButton(
              onPressed: busy
                  ? null
                  : () => pushAppRoute(
                      context,
                      '/learn/history?entryId=${word['_id']}',
                    ),
              child: const Text('Lịch sử từ này'),
            ),
          ],
        ),
      ],
      if (allSeen && !hasPracticeSession && (!last || finished))
        TextButton(
          onPressed: busy || !canPractice(data)
              ? null
              : () => openPractice(data),
          child: const Text('Luyện tập'),
        ),
      if (finished)
        TextButton(
          onPressed: busy ? null : () => replaceAppRoute(context, topicPath),
          child: const Text('Danh sách từ'),
        ),
      const SizedBox(height: 12),
      const Heading('Bài trong nhóm', size: 18),
      const SizedBox(height: 4),
      for (final (i, item) in words.indexed)
        Semantics(
          selected: !finished && i == index,
          child: TextButton(
            key: ValueKey('lesson-${item['_id']}'),
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              alignment: Alignment.centerLeft,
            ),
            onPressed: busy || !unlocked(words, i) ? null : () => choose(item),
            child: Text(
              '${(page - 1) * data.pageSize + i + 1}. ${item['word']}${unlocked(words, i) ? '' : ' · Chưa mở'}',
            ),
          ),
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final data = controller.data;
    return AppPage(
      title: '${data?.topic['name'] ?? 'Chủ đề ký hiệu'}',
      contentMaxWidth: 720,
      actions: [
        IconButton(
          tooltip: 'Làm mới',
          onPressed: preparing || controller.loading || busy
              ? null
              : () {
                  service.invalidatePages();
                  if (widget.study) {
                    unawaited(loadCameraPolicy());
                  }
                  if (data == null) {
                    initialize();
                  } else {
                    controller.load();
                  }
                },
          icon: const Icon(Icons.refresh),
        ),
      ],
      scroll: false,
      padding: EdgeInsets.zero,
      child: ListView(
        controller: scroll,
        padding: pageInsets(context),
        children: [
          if (preparing || controller.loading)
            const LinearProgressIndicator()
          else if (controller.error case final message?) ...[
            Semantics(liveRegion: true, child: Notice(message)),
            TextButton(
              onPressed: () => data == null ? initialize() : changePage(page),
              child: const Text('Thử lại'),
            ),
          ] else if (data != null)
            ...widget.study && data.enrolled
                ? studyView(data)
                : topicView(data),
        ],
      ),
    );
  }
}

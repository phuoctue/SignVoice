import '../../l10n/l10n.dart';
import '../../services/learning/study_cursor.dart';
import 'learning_localizations.dart';

import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show ScrollCacheExtent;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/navigation.dart';
import '../../providers/auth_provider.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import 'learning_copy.dart';
import 'offline_topic_screen.dart';
import '../../widgets/load_error_notice.dart';
import 'learning_page_controller.dart';
import 'learning_widgets.dart';
import 'topic_lesson_widgets.dart';
import 'learning_support_widgets.dart';
import 'topic_practice_screen.dart';
import 'camera_practice/camera_api_model.dart';
import 'camera_practice/camera_practice_panel.dart';
import 'camera_practice/matcher.dart' show cameraScorerVersion;

class TopicLearningScreen extends StatefulWidget {
  const TopicLearningScreen({
    super.key,
    required this.topicId,
    this.study = false,
    this.initialStage = 'ALL',
    this.initialPage,
    this.initialWordId,
    this.initialCameraStep = false,
    this.assignmentId,
  });

  final String topicId;
  final bool study;
  final String initialStage;
  final int? initialPage;
  final String? initialWordId;
  final bool initialCameraStep;
  final String? assignmentId;

  @override
  State<TopicLearningScreen> createState() => _TopicLearningScreenState();
}

class _TopicLearningScreenState extends State<TopicLearningScreen> {
  late final LearningPageController controller;
  late final LearningService service;
  late final String? accountId;
  late final AuthProvider? auth;
  late final StudyCursorSync cursorSync;
  Timer? cursorTimer;
  String? resumeAnchor;

  void accountChanged() {
    if (auth?.user?.id != accountId) {
      cursorTimer?.cancel();
      cursorSync.dispose();
      unawaited(
        localWrite((store) => store.remove('$storageKey:cursorPending')),
      );
    }
  }

  void cursorChanged() {
    if (cursorSync.status == 'Đã lưu vị trí' &&
        cursorSync.current?.entryId == selectedId) {
      unawaited(
        localWrite((store) => store.remove('$storageKey:cursorPending')),
      );
    }
    if (mounted) setState(() {});
  }

  void scheduleCursor(String id) {
    cursorTimer?.cancel();
    if (auth?.user?.id != accountId || accountId == null) return;
    cursorTimer = Timer(
      const Duration(milliseconds: 600),
      () => cursorSync.save(id),
    );
  }

  final scroll = ScrollController();
  final seen = <String>{};
  SharedPreferences? prefs;
  List<String>? pendingPosition;
  bool restoringPosition = true;
  late String stage = widget.study ? 'ALL' : widget.initialStage;
  String? selectedId, practiceError, quizError, _startError, _targetWordError;
  bool preparing = true, busy = false, finished = false, _inCameraStep = false;

  String? get _requiredAssignmentWordId {
    if (widget.assignmentId == null) return null;
    final id = widget.initialWordId;
    return id != null && id.isNotEmpty ? id : null;
  }

  bool get _assignmentTargetBlocked =>
      _startError != null ||
      _targetWordError != null ||
      (widget.study && restoringPosition && _requiredAssignmentWordId != null);
  bool resumeRecall = false;
  CameraPolicy? cameraPolicy;
  String? cameraPolicyError;
  final cameraReceipts = <String, CameraAttemptVerdict>{};

  bool _hasCameraPath(LearningRecord word) =>
      widget.assignmentId == null &&
      cameraPolicy != null &&
      requiresCameraPractice(word, cameraPolicy);

  bool cameraDone(LearningRecord word) {
    final policy = cameraPolicy;
    if (cameraCleared(word, policy)) return true;
    final receipt = cameraReceipts['${word['_id']}'];
    if (receipt == null) return false;
    return _hasCameraPath(word)
        ? receipt.passed ||
              (receipt.unlocked &&
                  [
                    'NO_CAMERA',
                    'PERMISSION_DENIED',
                  ].contains(receipt.bypassReason))
        : receipt.unlocked;
  }

  bool _needsCameraStep(LearningRecord word) =>
      _hasCameraPath(word) && !cameraDone(word);

  bool canAdvance(LearningRecord word) =>
      cameraPolicy != null &&
      (!cameraPolicy!.requiredForProgress ||
          !_hasCameraPath(word) ||
          ((word['unlocked'] == true ||
                  cameraReceipts['${word['_id']}']?.unlocked == true) &&
              cameraDone(word)));
  bool canPractice(LearningPage data) => widget.assignmentId != null
      ? data.items.isNotEmpty
      : page == data.pages &&
            cameraPolicy != null &&
            data.items.every(isSeen) &&
            (!cameraPolicy!.requiredForProgress ||
                List.generate(data.items.length, (i) => i).every(
                  (i) =>
                      unlocked(data.items, i) &&
                      (!_hasCameraPath(data.items[i]) ||
                          canAdvance(data.items[i])),
                ));

  Future<void> cameraConfirmed(String id, CameraAttemptVerdict receipt) async {
    setState(() => cameraReceipts[id] = receipt);
    await reloadPage(background: true);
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
              context.l10n.learnUnableToLoadCameraPolicyCheckYour;
        });
      }
    }
  }

  String get topicPath => '/learn/topic/${widget.topicId}';
  String get _assignmentSuffix =>
      widget.assignmentId == null ? '' : ':${widget.assignmentId}';
  String get storageKey =>
      'signvoice.study.v1:$accountId:${widget.topicId}$_assignmentSuffix';
  int get page => controller.page;
  String? get practiceStorageKey => accountId == null
      ? null
      : 'signvoice.practice.v2:$accountId:${widget.topicId}$_assignmentSuffix:$page';
  bool get hasPracticeSession =>
      practiceStorageKey != null &&
      prefs?.containsKey(practiceStorageKey!) == true;

  @override
  void initState() {
    super.initState();
    service = context.read<LearningService>();
    auth = context.read<AuthProvider?>();
    accountId = auth?.user?.id;
    auth?.addListener(accountChanged);
    cursorSync = StudyCursorSync(
      service,
      widget.topicId,
      assignmentId: widget.assignmentId,
    )..addListener(cursorChanged);
    controller = LearningPageController(
      cachedPage: (page) => service.cachedTopic(
        widget.topicId,
        page: page,
        stage: stage,
        assignmentId: widget.assignmentId,
      ),
      loadPage: (page) => service.topic(
        widget.topicId,
        page: page,
        stage: stage,
        assignmentId: widget.assignmentId,
      ),
      errorMessage: 'Chưa tải được chủ đề. Hãy thử lại.',
    )..addListener(onPageChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) initialize();
    });
  }

  @override
  void dispose() {
    cursorTimer?.cancel();
    auth?.removeListener(accountChanged);
    cursorSync.removeListener(cursorChanged);
    cursorSync.dispose();
    controller.dispose();
    scroll.dispose();
    super.dispose();
  }

  void onPageChanged() => setState(() {});

  Future<void> initialize() async {
    _startError = null;
    _targetWordError = null;
    if (_requiredAssignmentWordId != null) {
      restoringPosition = true;
      selectedId = null;
    }
    if (widget.study) {
      if (widget.assignmentId != null) {
        cameraPolicy = const CameraPolicy(
          enabled: false,
          requiredForProgress: false,
          scoreThreshold: 0.5,
          qualityThreshold: 0.5,
          scorerVersion: 'assignment-off',
          bypassReasons: [],
        );
        cameraPolicyError = null;
      } else {
        await loadCameraPolicy();
        if (!mounted) return;
      }
    }
    if (!widget.study) {
      setState(() => preparing = false);
      await reloadPage();
      return;
    }
    setState(() => preparing = true);
    if (widget.assignmentId != null) {
      try {
        await service.start(
          widget.topicId,
          assignmentId: widget.assignmentId,
        );
      } catch (e) {
        if (!mounted) return;
        setState(() {
          preparing = false;
          _startError = e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToStartTopicPleaseTryAgain;
        });
        return;
      }
      if (!mounted) return;
    }
    List<String>? position;
    if (accountId != null) {
      try {
        prefs = await SharedPreferences.getInstance();
        final stored = prefs?.get('$storageKey:position');
        if (stored is List && stored.every((value) => value is String)) {
          position = stored.cast<String>();
        }
        seen.addAll(prefs?.getStringList('$storageKey:seen') ?? []);
        await prefs?.remove('$storageKey:missed');
        await prefs?.remove('$storageKey:pending');
      } catch (_) {
        // Local study data is best effort if storage is unavailable.
      }
    }
    if (!mounted) return;
    final remote = await cursorSync.load();
    if (!mounted) return;
    if (widget.initialWordId == null &&
        widget.initialPage == null &&
        remote != null &&
        remote.version > 0) {
      if (prefs?.getBool('$storageKey:cursorPending') == true &&
          position?.length == 2 &&
          position![1] != remote.entryId) {
        cursorSync.conflict = remote;
      } else {
        position = ['${remote.page}', remote.entryId ?? ''];
        resumeAnchor = remote.entryId;
      }
    }
    final requestedPage = widget.initialPage;
    final requiredWordId = _requiredAssignmentWordId;
    if (requiredWordId != null) {
      final pageNumber = requestedPage != null &&
              requestedPage >= 1 &&
              requestedPage <= 10000
          ? requestedPage
          : 1;
      position = ['$pageNumber', requiredWordId];
    } else if (requestedPage != null &&
        requestedPage >= 1 &&
        requestedPage <= 10000 &&
        RegExp(r'^[a-fA-F0-9]{24}$').hasMatch(widget.initialWordId ?? '')) {
      position = ['$requestedPage', widget.initialWordId!];
    } else if (requestedPage != null &&
        requestedPage >= 1 &&
        requestedPage <= 10000 &&
        widget.initialWordId == null) {
      position = ['$requestedPage'];
    }
    pendingPosition = position;
    final storedPage = int.tryParse(position?.firstOrNull ?? '');
    await reloadPage(
      page: storedPage != null && storedPage >= 1 && storedPage <= 10000
          ? storedPage
          : 1,
    );
  }

  Future<void> reloadPage({int? page, bool background = false}) async {
    final restore = widget.study && restoringPosition;
    if (restore) setState(() => preparing = true);
    try {
      await controller.load(page: page, background: background);
      if (!mounted || !restore || controller.error != null) return;
      await restorePosition(pendingPosition);
      if (!mounted || controller.error != null || _targetWordError != null) {
        return;
      }
      final data = controller.data;
      if (data != null &&
          data.enrolled &&
          data.items.isNotEmpty &&
          cameraPolicy != null) {
        final requiredWordId = _requiredAssignmentWordId;
        if (requiredWordId != null &&
            (selectedId != requiredWordId ||
                !data.items.any((word) => word['_id'] == requiredWordId))) {
          setState(() => _targetWordError = context.l10n.hwOpenItemFailed);
          return;
        }
        restoringPosition = false;
        final word = data.items[selectedIndex(data.items)];
        choose(word, saveCursor: false);
        if (prefs?.getBool('$storageKey:cursorPending') == true &&
            cursorSync.conflict == null) {
          scheduleCursor('${word['_id']}');
        }
        if (widget.initialCameraStep &&
            word['_id'] == widget.initialWordId &&
            _hasCameraPath(word)) {
          setState(() => _inCameraStep = true);
        }
      } else if (_requiredAssignmentWordId != null) {
        setState(() => _targetWordError = context.l10n.hwOpenItemFailed);
      }
    } finally {
      if (mounted && restore) setState(() => preparing = false);
    }
  }

  Future<void> restorePosition(List<String>? position) async {
    final initialData = controller.data;
    if (controller.error != null || initialData == null) return;
    final id = position?.length == 2 ? position![1] : '';
    if (id.isNotEmpty) {
      final strictTarget =
          _requiredAssignmentWordId != null && id == _requiredAssignmentWordId;
      // Word identity survives page-size changes, topic growth and reordering.
      if (initialData.items.any((word) => word['_id'] == id)) {
        selectedId = id;
        _targetWordError = null;
        return;
      }
      // Resolve identity on the server; never scan every topic page.
      try {
        final location = await service.studyCursor(
          widget.topicId,
          entryId: id,
          assignmentId: widget.assignmentId,
        );
        if (!mounted) return;
        if (strictTarget) {
          // Never swap an assigned word for another entry or fall back to page 1.
          if (location?.entryId != id) {
            _targetWordError = context.l10n.hwOpenItemFailed;
            return;
          }
          if (location!.page != page) {
            await controller.load(page: location.page);
          }
          if (!mounted || controller.error != null) return;
          if (controller.data!.items.any((word) => word['_id'] == id)) {
            selectedId = id;
            resumeAnchor = id;
            _targetWordError = null;
            return;
          }
          _targetWordError = context.l10n.hwOpenItemFailed;
          return;
        }
        if (location?.entryId != null) {
          if (location!.page != page) {
            await controller.load(page: location.page);
          }
          if (!mounted || controller.error != null) return;
          if (controller.data!.items.any(
            (word) => word['_id'] == location.entryId,
          )) {
            selectedId = location.entryId;
            resumeAnchor = location.entryId;
            return;
          }
        }
      } catch (error) {
        if (strictTarget) {
          if (mounted) {
            _targetWordError = error is ApiException && error.statusCode == 501
                ? context.l10n.hwNotReady
                : context.l10n.hwOpenItemFailed;
          }
          return;
        }
        /* Keep the cached page available offline. */
      }
      if (page != 1) await controller.load(page: 1);
      return;
    }
    final legacyPage = int.tryParse(position?.firstOrNull ?? '');
    if (legacyPage != null && legacyPage >= 1 && legacyPage <= 10000) {
      final ordinal = (legacyPage - 1) * 10;
      if (ordinal < initialData.total && initialData.pageSize > 0) {
        final targetPage = ordinal ~/ initialData.pageSize + 1;
        if (targetPage != page) await controller.load(page: targetPage);
        if (!mounted || controller.error != null) return;
        final words = controller.data!.items;
        final index = ordinal % initialData.pageSize;
        if (index < words.length) selectedId = '${words[index]['_id']}';
      } else if (page != 1) {
        await controller.load(page: 1);
      }
      return;
    }
    final resume = initialData.resumePage ?? 1;
    if (resume > 1 && resume <= initialData.pages) {
      await controller.load(page: resume);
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
    if (widget.assignmentId != null) return true;
    if (cameraPolicy == null) return false;
    if (cameraPolicy!.requiredForProgress) {
      if (words[index]['unlocked'] == true) return true;
      if (index == 0) return false;
      final prev = words[index - 1];
      final receipt = cameraReceipts['${prev['_id']}'];
      if (receipt == null || !receipt.unlocked) return false;
      return prev['unlocked'] == true &&
          (!_hasCameraPath(prev) || cameraDone(prev));
    }
    final anchor = words.indexWhere((word) => word['_id'] == resumeAnchor);
    return isSeen(words[index]) ||
        words.take(index).every(isSeen) ||
        (anchor >= 0 &&
            index >= anchor &&
            words.skip(anchor).take(index - anchor).every(isSeen));
  }

  int selectedIndex(List<LearningRecord> words) {
    final index = words.indexWhere((word) => word['_id'] == selectedId);
    return index >= 0 && unlocked(words, index) ? index : firstUnseen(words);
  }

  void choose(LearningRecord word, {bool saveCursor = true}) {
    if (widget.study && restoringPosition) return;
    final id = '${word['_id']}';
    setState(() {
      selectedId = id;
      _inCameraStep = false;
      finished = false;
      practiceError = null;
    });
    unawaited(
      localWrite(
        (store) => store.setStringList('$storageKey:position', ['$page', id]),
      ),
    );
    if (saveCursor) {
      unawaited(
        localWrite((store) => store.setBool('$storageKey:cursorPending', true)),
      );
      scheduleCursor(id);
    }
    scrollToTop();
  }

  void scrollToTop() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && scroll.hasClients) scroll.jumpTo(0);
  });

  Future<void> changePage(int next) async {
    setState(() {
      selectedId = null;
      _inCameraStep = false;
      practiceError = null;
    });
    scrollToTop();
    final restore = restoringPosition;
    await reloadPage(page: next);
    if (!mounted || !widget.study || controller.error != null || restore) {
      return;
    }
    final words = controller.data?.items ?? [];
    if (words.isNotEmpty) choose(words[firstUnseen(words)]);
  }

  String _attemptId() => List.generate(
    16,
    (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();

  Future<void> nextLesson(LearningPage data, int index) async {
    final words = data.items;
    final word = words[index];
    final wordId = '${word['_id']}';
    final hasCamera = _hasCameraPath(word);
    final needsCamera = _needsCameraStep(word);

    if (!_inCameraStep && needsCamera) {
      if (!isSeen(word)) {
        setState(() {
          seen.add(wordId);
          _inCameraStep = true;
        });
        unawaited(
          localWrite(
            (store) => store.setStringList('$storageKey:seen', seen.toList()),
          ),
        );
      } else {
        setState(() => _inCameraStep = true);
      }
      scrollToTop();
      return;
    }

    if (!isSeen(word)) {
      setState(() => seen.add(wordId));
      unawaited(
        localWrite(
          (store) => store.setStringList('$storageKey:seen', seen.toList()),
        ),
      );
    }

    final policy = cameraPolicy;
    if (!hasCamera &&
        word['cameraExempt'] != true &&
        policy != null &&
        policy.requiredForProgress &&
        !cameraDone(word) &&
        policy.bypassReasons.contains('NO_TEMPLATE')) {
      setState(() => busy = true);
      try {
        final attemptId = _attemptId();
        final verdict = await service.postCameraAttempt(widget.topicId, {
          'attemptId': attemptId,
          'entryId': wordId.toLowerCase(),
          'score': 0.0,
          'quality': 0.0,
          'reasons': <String>[],
          'templateVersion': 'none',
          'scorerVersion': cameraScorerVersion,
          'durationMs': 0,
          'outcome': 'BYPASS',
          'bypassReason': 'NO_TEMPLATE',
        });
        if (mounted) {
          cameraReceipts[wordId] = CameraAttemptVerdict(
            passed: verdict.passed,
            bypass: verdict.bypass,
            unlocked: verdict.unlocked,
            bestScore: verdict.bestScore,
            attemptId: attemptId,
          );
        }
      } catch (_) {
        // Proceed quietly if the server already auto-exempts no-template entries.
      } finally {
        if (mounted) setState(() => busy = false);
      }
      if (!mounted) return;
    }

    if (hasCamera && !canAdvance(word)) return;
    setState(() => _inCameraStep = false);

    if (index + 1 < words.length) {
      if (unlocked(words, index + 1)) {
        choose(words[index + 1]);
      }
    } else if (widget.assignmentId == null && words.any((w) => !isSeen(w))) {
      choose(words[firstUnseen(words)]);
    } else {
      // Keep the final lesson as the resume position until practice is saved.
      choose(words[index]);
      if (page < data.pages) {
        await changePage(page + 1);
      } else {
        await openPractice(data);
      }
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
      SentenceService? sentenceService;
      try {
        sentenceService = context.read<SentenceService>();
      } catch (_) {
        sentenceService = null;
      }
      final screen = TopicPracticeScreen(
        topicId: widget.topicId,
        page: page,
        service: service,
        sentenceService: sentenceService,
        storageKey: practiceStorageKey,
        assignmentId: widget.assignmentId,
        onCompleted: (reply) {
          if (!mounted ||
              context.read<AuthProvider?>()?.user?.id != accountId) {
            return;
          }
          updates.addAll({
            for (final row in reply.updated)
              if (learningLabelsFor(context).containsKey(row['stage']))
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
        await reloadPage();
        if (!mounted) return;
        controller.applyPracticeStages(updates);
      }
      if (proceed == true) await nextPageOrFinish(controller.data ?? data);
    } catch (_) {
      if (mounted) {
        setState(
          () => practiceError =
              context.l10n.learnUnableToPreparePracticeCheckYourConnection,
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
        await service.start(widget.topicId, assignmentId: widget.assignmentId);
      }
      if (!mounted) return;
      final suffix = widget.assignmentId != null
          ? '&assignmentId=${widget.assignmentId}'
          : '';
      await pushAppRoute(context, '$topicPath?study=1$suffix');
      if (mounted) await reloadPage();
    } catch (e) {
      if (mounted) {
        toast(
          context,
          e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToStartTopicPleaseTryAgain,
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _markRemembered(LearningRecord word) async {
    if (busy || widget.assignmentId == null || _assignmentTargetBlocked) return;
    setState(() {
      busy = true;
      practiceError = null;
    });
    try {
      await service.updateWordProgress(
        '${word['_id']}',
        stage: 'REMEMBERED',
        assignmentId: widget.assignmentId,
      );
      if (!mounted) return;
      await reloadPage();
    } catch (e) {
      if (mounted) {
        setState(
          () => practiceError = e is ApiException
              ? learningError(context, e)
              : context.l10n.restUnableToSavePleaseRetry,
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
      final quiz = await service.startQuiz(
        widget.topicId,
        choice: choice,
        assignmentId: widget.assignmentId,
      );
      if (!mounted) return;
      final params = <String, String>{
        if (quiz['kind'] == 'VIDEO_CHOICE') 'format': 'choice',
        if (widget.assignmentId != null) 'assignmentId': widget.assignmentId!,
      };
      final query = params.isEmpty
          ? ''
          : '?${Uri(queryParameters: params).query}';
      await pushAppRoute(context, '/learn/quiz/${quiz['_id']}$query');
      if (mounted) await reloadPage();
    } catch (e) {
      if (mounted) {
        setState(() {
          resumeRecall =
              choice && e is ApiException && e.code == 'QUIZ_UPDATED';
          quizError = resumeRecall
              ? context.l10n.learnThisTopicHasAnUnfinishedRecallReview
              : e is ApiException
              ? learningError(context, e)
              : context.l10n.learnUnableToOpenReviewPleaseTryAgain;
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
                  Text(
                    learningLabelsFor(context)[word['stage']] ??
                        context.l10n.learnLearning,
                  ),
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
      context.l10n.learnP0WordsP1LearnersEnrolled(
        data.summary['total'] ?? data.total,
        data.topic['learnerCount'] ?? 0,
      ),
    ),
    const SizedBox(height: 12),
    BodyText(context.l10n.learnViewEachLessonThenPractiseWithVideos),
    const SizedBox(height: 12),
    AppButton(
      data.enrolled
          ? context.l10n.learnContinueLearning
          : context.l10n.learnStartLearning,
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
        context.l10n.learnRecallMeaning,
        onPressed: busy ? null : () => openQuiz(choice: false),
      ),
      const SizedBox(height: 8),
      AppButton(
        context.l10n.learnWatchVideoAndChooseAnAnswer,
        secondary: true,
        onPressed: busy ? null : () => openQuiz(choice: true),
      ),
      if (quizError case final message?) ...[
        const SizedBox(height: 8),
        Semantics(liveRegion: true, child: Notice(message)),
        if (resumeRecall)
          TextButton(
            onPressed: busy ? null : () => openQuiz(choice: false),
            child: Text(context.l10n.learnContinueRecallReview),
          ),
      ],
    ],
    const SizedBox(height: 16),
    if (data.items.isEmpty)
      EmptyView(
        title: context.l10n.learnNoWordsLeftInThisSection,
        description: context.l10n.learnChooseAnotherFilterToKeepLearningOr,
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

  ({Widget bar, String statusHint})? _buildStudyBottomBar(
    LearningPage? data, {
    bool showStatusHintInBar = true,
  }) {
    if (!widget.study ||
        preparing ||
        controller.loading ||
        controller.error != null ||
        _assignmentTargetBlocked ||
        data == null ||
        !data.enrolled ||
        finished ||
        data.items.isEmpty) {
      return null;
    }
    final words = data.items;
    final index = selectedIndex(words);
    final word = words[index];
    final number = (page - 1) * data.pageSize + index + 1;
    final last = index == words.length - 1;
    final wordUnlocked = unlocked(words, index);
    final needsCamera = _needsCameraStep(word);
    final advanceReady = wordUnlocked && canAdvance(word);
    final thresholdPct = ((cameraPolicy?.scoreThreshold ?? 0.5) * 100).round();
    final readyForPractice =
        last &&
        page == data.pages &&
        (widget.assignmentId != null || words.take(index).every(isSeen));
    final hasPrevious =
        _inCameraStep || (index > 0 && unlocked(words, index - 1));

    final String primaryLabel;
    final IconData primaryIcon;
    final VoidCallback? onPrimary;
    final String statusHint;

    if (hasPracticeSession) {
      primaryLabel = context.l10n.learnContinuePractice;
      primaryIcon = Icons.play_arrow_rounded;
      onPrimary = busy || !canPractice(data) ? null : () => openPractice(data);
      statusHint = context.l10n.learnYouHaveAnUnfinishedPracticeSession;
    } else if (!_inCameraStep && needsCamera) {
      primaryLabel = context.l10n.learnNextLesson;
      primaryIcon = Icons.videocam_outlined;
      onPrimary = busy || !wordUnlocked ? null : () => nextLesson(data, index);
      statusHint = context.l10n.learnReachP0ToUnlockTheNextLesson(thresholdPct);
    } else if (readyForPractice) {
      primaryLabel = context.l10n.learnGoToPractice;
      primaryIcon = Icons.quiz_outlined;
      onPrimary = busy || !advanceReady ? null : () => nextLesson(data, index);
      statusHint = advanceReady
          ? context.l10n.learnReadyForEndOfGroupPracticeTo
          : context.l10n.learnReachP0ToUnlockPractice(thresholdPct);
    } else {
      primaryLabel = context.l10n.learnNextLesson;
      primaryIcon = Icons.arrow_forward_rounded;
      onPrimary = busy || !advanceReady ? null : () => nextLesson(data, index);
      statusHint = advanceReady
          ? context.l10n.learnReadyToMoveToTheNextLesson
          : context.l10n.learnReachP0ToUnlockTheNextLessonVariant2(
              thresholdPct,
            );
    }

    return (
      bar: LessonBottomActionBar(
        position: number,
        total: data.total,
        primaryLabel: primaryLabel,
        primaryIcon: primaryIcon,
        primaryBusy: busy,
        onPrimary: onPrimary,
        onPrevious: hasPrevious && !busy
            ? () {
                if (_inCameraStep) {
                  setState(() => _inCameraStep = false);
                  scrollToTop();
                } else {
                  choose(words[index - 1]);
                }
              }
            : null,
        statusHint: showStatusHintInBar ? statusHint : null,
      ),
      statusHint: statusHint,
    );
  }

  List<Widget> studyView(LearningPage data) {
    final words = data.items;
    if (words.isEmpty) {
      return [
        EmptyView(
          title: context.l10n.learnNoLessonsYet,
          description: context.l10n.learnComeBackWhenThisTopicHasMore,
        ),
      ];
    }
    final index = selectedIndex(words);
    final word = words[index];
    final number = (page - 1) * data.pageSize + index + 1;
    final allSeen = words.every(isSeen);
    final last = index == words.length - 1;
    final seenWord = isSeen(word);
    final hasCamera = _hasCameraPath(word);
    final label =
        learningLabelsFor(context)[word['stage']] ?? context.l10n.learnLearning;
    final stageText = seenWord && word['stage'] == 'LEARNING'
        ? context.l10n.learnViewed
        : label;
    final stageTone = switch (word['stage']) {
      'REMEMBERED' => 'remembered',
      'REVIEW' => 'review',
      _ => seenWord ? 'seen' : 'info',
    };
    final stepLabel = !hasCamera
        ? (word['cameraExempt'] == true
              ? context.l10n.learnViewSample
              : context.l10n.learnViewSample)
        : _inCameraStep
        ? (cameraDone(word)
              ? context.l10n.learnCameraPassed
              : context.l10n.learnStep22CameraPractice)
        : (cameraDone(word)
              ? context.l10n.learnCameraPassed
              : context.l10n.learnStep12WatchVideo);
    final stepTone = !hasCamera
        ? 'info'
        : cameraDone(word)
        ? 'pass'
        : 'info';
    final images = (word['imageUrls'] as List? ?? [])
        .whereType<String>()
        .toList();
    final viewportHeight = MediaQuery.sizeOf(context).height;
    final previewHeight = viewportHeight < 460
        ? 176.0
        : isDesktopLayout(context)
        ? 256.0
        : 216.0;

    return [
      if (widget.assignmentId != null) ...[
        Notice(
          context.l10n.hwAssignmentContextBanner,
          icon: Icons.assignment_outlined,
        ),
        const SizedBox(height: 8),
      ],
      if (hasPracticeSession) ...[
        Notice(context.l10n.learnYouHaveAnUnfinishedPracticeSession),
        if (finished) ...[
          const SizedBox(height: 8),
          AppButton(
            context.l10n.learnContinuePractice,
            onPressed: busy || !canPractice(data)
                ? null
                : () => openPractice(data),
          ),
        ],
        const SizedBox(height: 12),
      ],
      if (finished)
        Semantics(
          liveRegion: true,
          child: Notice(context.l10n.learnYouViewedAllLessonsInThisTopic),
        )
      else ...[
        LessonHeaderBar(
          number: number,
          total: data.total,
          wordName: '${word['word']}',
          stepLabel: stepLabel,
          stepTone: stepTone,
          stageLabel: stageText,
          stageTone: stageTone,
        ),
        if (hasCamera) ...[
          const SizedBox(height: 6),
          LessonModeSwitch(
            inCameraStep: _inCameraStep,
            enabled: !busy && unlocked(words, index),
            onChanged: (toCamera) {
              if (toCamera) {
                if (!_inCameraStep) {
                  if (_needsCameraStep(word)) {
                    nextLesson(data, index);
                  } else {
                    setState(() => _inCameraStep = true);
                    scrollToTop();
                  }
                }
              } else {
                setState(() => _inCameraStep = false);
                scrollToTop();
              }
            },
          ),
        ],
        const SizedBox(height: 8),
      ],
      if (!finished && _inCameraStep && hasCamera && cameraPolicy != null) ...[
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
          onReviewSample: () {
            setState(() => _inCameraStep = false);
            scrollToTop();
          },
          onConfirmed: (receipt) {
            if (!mounted ||
                context.read<AuthProvider?>()?.user?.id != accountId) {
              return;
            }
            unawaited(cameraConfirmed('${word['_id']}', receipt));
          },
        ),
      ] else if (!finished) ...[
        LayoutBuilder(
          builder: (context, constraints) => LearningWordContent(
            word,
            key: ValueKey('lesson-media-${word['_id']}'),
            showMeaning: false,
            showFrames: false,
            previewHeight: hasCamera
                ? constraints.maxWidth * 3 / 4
                : previewHeight,
            pauseVideo: busy || ModalRoute.isCurrentOf(context) == false,
          ),
        ),
        if (images.length > 1) ...[
          const SizedBox(height: 8),
          LessonStepFramesTrigger(
            wordName: '${word['word'] ?? ''}',
            images: images,
            enabled: !busy,
          ),
        ],
        const SizedBox(height: 12),
        LessonDetailsCard(word: word, hasStepFrames: images.length > 1),
        if (cameraPolicyError case final message?) ...[
          const SizedBox(height: 10),
          Semantics(liveRegion: true, child: Notice(message)),
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () async {
              await loadCameraPolicy();
              if (mounted && cameraPolicy != null && restoringPosition) {
                await reloadPage();
              }
            },
            child: Text(context.l10n.learnReloadCameraPolicy),
          ),
        ] else if (cameraPolicy == null) ...[
          const SizedBox(height: 10),
          Notice(context.l10n.learnLoadingCameraPolicy),
        ] else if (!hasCamera) ...[
          const SizedBox(height: 10),
          Text(
            word['cameraExempt'] == true
                ? context.l10n.learnThisWordDoesNotRequireCameraPractice
                : context.l10n.learnNoCameraSampleIsAvailableForThis,
            key: const ValueKey('camera-skip-note'),
            style: TextStyle(
              fontSize: 13,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
        ],
        if (!unlocked(words, index) &&
            cameraPolicy?.requiredForProgress == true) ...[
          const SizedBox(height: 8),
          Notice(context.l10n.learnThisLessonIsLockedCompleteEarlierLessons),
          if (page > 1)
            TextButton(
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => changePage(page - 1),
              child: Text(context.l10n.learnPreviousLessonGroup),
            ),
        ],
        if (practiceError case final message?) ...[
          const SizedBox(height: 8),
          Semantics(liveRegion: true, child: Notice(message)),
        ],
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            if (hasCamera && cameraDone(word))
              TextButton.icon(
                key: const ValueKey('lesson-reopen-camera'),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: busy
                    ? null
                    : () {
                        setState(() => _inCameraStep = true);
                        scrollToTop();
                      },
                icon: const Icon(Icons.videocam_outlined, size: 18),
                label: Text(context.l10n.learnPractiseCameraAgain),
              ),
            if (widget.assignmentId != null &&
                word['stage'] != 'REMEMBERED' &&
                word['stage'] != 'REVIEW')
              TextButton.icon(
                key: const ValueKey('lesson-mark-remembered'),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: busy ? null : () => _markRemembered(word),
                icon: const Icon(Icons.check_circle_outline_rounded, size: 18),
                label: Text(context.l10n.hwMarkRemembered),
              ),
            if (widget.assignmentId != null && word['stage'] == 'REVIEW')
              TextButton.icon(
                key: const ValueKey('lesson-assignment-review'),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: busy ? null : () => openQuiz(choice: false),
                icon: const Icon(Icons.quiz_outlined, size: 18),
                label: Text(context.l10n.hwReviewItem),
              ),
            if ((data.summary['review'] as num? ?? 0) > 0)
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: busy
                    ? null
                    : () => replaceAppRoute(
                        context,
                        '$topicPath?stage=REVIEW${widget.assignmentId != null ? '&assignmentId=${widget.assignmentId}' : ''}',
                      ),
                child: Text(context.l10n.learnNeedsReview),
              ),
            if ((widget.assignmentId != null || allSeen) &&
                !hasPracticeSession &&
                !last)
              TextButton(
                key: const ValueKey('lesson-assignment-practice'),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: busy || !canPractice(data)
                    ? null
                    : () => openPractice(data),
                child: Text(context.l10n.learnPractice),
              ),
            if (quizError case final message?) ...[
              Semantics(liveRegion: true, child: Notice(message)),
            ],
          ],
        ),
      ],
      if (finished) ...[
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          children: [
            if (allSeen && !hasPracticeSession)
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: busy || !canPractice(data)
                    ? null
                    : () => openPractice(data),
                child: Text(context.l10n.learnPractice),
              ),
          ],
        ),
      ],
    ];
  }

  Widget _tutorLauncher(LearningPage data) {
    final words = data.items;
    final word = words[selectedIndex(words)];
    return SignTutorButton(
      key: ValueKey('tutor-${word['_id']}'),
      entryId: '${word['_id']}',
      word: '${word['word']}',
      definition: '${word['definition'] ?? ''}',
      example: '${word['usageExample'] ?? ''}',
      topic: '${data.topic['name'] ?? ''}',
      siblings: words
          .where((v) => v['_id'] != word['_id'])
          .map(
            (v) => <String, String>{
              'word': '${v['word']}',
              'definition': '${v['definition'] ?? ''}',
            },
          )
          .toList(),
    );
  }

  Widget lessonSidebar(LearningPage data, {VoidCallback? onClose}) => Material(
    key: const ValueKey('lesson-sidebar'),
    color: Theme.of(context).colorScheme.surface,
    child: SafeArea(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (context.l10n.localeName == 'en')
            Text(context.l10n.learnVietnameseContent),
          if (onClose != null)
            Align(
              alignment: Alignment.centerRight,
              child: IconButton(
                tooltip: context.l10n.learnCloseLessonList,
                onPressed: onClose,
                icon: const Icon(Icons.close),
              ),
            ),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(12),
              child: LessonGroupListSection(
                words: data.items,
                page: page,
                pageSize: data.pageSize,
                activeIndex: selectedIndex(data.items),
                finished: finished,
                busy: busy,
                isUnlocked: (i) => unlocked(data.items, i),
                isSeen: isSeen,
                isCameraDone: cameraDone,
                onChoose: (word) {
                  choose(word);
                  onClose?.call();
                },
              ),
            ),
          ),
        ],
      ),
    ),
  );

  Future<void> openLessonSidebar(LearningPage data) => showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: context.l10n.learnCloseLessonList,
    pageBuilder: (panelContext, _, _) => Align(
      alignment: Alignment.centerRight,
      child: SizedBox(
        width: (MediaQuery.sizeOf(context).width * .9).clamp(280.0, 360.0),
        height: double.infinity,
        child: Drawer(
          child: lessonSidebar(
            data,
            onClose: () => Navigator.of(panelContext).pop(),
          ),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final data = controller.data;
    final wide = MediaQuery.sizeOf(context).width >= 840;
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    final showLessons =
        widget.study &&
        !preparing &&
        !controller.loading &&
        !_assignmentTargetBlocked &&
        data != null &&
        data.enrolled &&
        data.items.isNotEmpty;
    final showTutorDock = showLessons && !finished && !keyboardOpen;
    final studyBottom = _buildStudyBottomBar(
      data,
      showStatusHintInBar: !showTutorDock,
    );
    final studyBottomBar = studyBottom?.bar;
    const insets = EdgeInsets.all(16);
    // Full-width content; chat FAB is docked outside the scroll viewport below.
    final listPadding = showTutorDock
        ? const EdgeInsets.fromLTRB(16, 8, 16, 16)
        : studyBottomBar != null
        ? EdgeInsets.fromLTRB(insets.left, 8, insets.right, 24)
        : insets;

    return AppPage(
      title: context.l10n.learnP0(
        data?.topic['name'] ?? context.l10n.learnSignTopic,
      ),
      allowTwoLineTitle: true,
      contentMaxWidth: wide && widget.study ? 1160 : 720,
      actions: [
        if (showLessons && !wide)
          IconButton(
            key: const ValueKey('lesson-list-button'),
            tooltip: context.l10n.learnLessonList,
            icon: const Icon(Icons.format_list_numbered),
            onPressed: busy ? null : () => openLessonSidebar(data),
          ),
        if (widget.assignmentId == null)
          TopicOfflineButton(
            topicId: widget.topicId,
            wordCount: controller.data?.total ?? 0,
          ),
        IconButton(
          tooltip: context.l10n.refresh,
          onPressed: preparing || controller.loading || busy
              ? null
              : () async {
                  service.invalidatePages();
                  if (data == null || _assignmentTargetBlocked) {
                    await initialize();
                  } else {
                    setState(() => preparing = true);
                    if (widget.study && widget.assignmentId == null) {
                      await loadCameraPolicy();
                    }
                    if (!mounted) return;
                    await reloadPage();
                    if (mounted) setState(() => preparing = false);
                  }
                },
          icon: const Icon(Icons.refresh),
        ),
      ],
      scroll: false,
      padding: EdgeInsets.zero,
      child: LayoutBuilder(
        builder: (context, constraints) => Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: Column(
                children: [
                  Expanded(
                    child: ListView(
                      controller: scroll,
                      scrollCacheExtent: const ScrollCacheExtent.pixels(500),
                      padding: listPadding,
                      children: [
                        if (preparing || controller.loading)
                          const LinearProgressIndicator()
                        else if (_startError case final message?)
                          LoadErrorNotice(
                            error: message,
                            cached: false,
                            onRetry: initialize,
                          )
                        else if (_targetWordError case final message?)
                          LoadErrorNotice(
                            key: const ValueKey('assignment-target-error'),
                            error: message,
                            cached: false,
                            onRetry: initialize,
                          )
                        else if (controller.error case final message?) ...[
                          LoadErrorNotice(
                            error: learningMessage(context, message),
                            cached: data != null && !_assignmentTargetBlocked,
                            onRetry: () =>
                                data == null || _assignmentTargetBlocked
                                ? initialize()
                                : changePage(page),
                          ),
                          if (data == null &&
                              accountId != null &&
                              widget.assignmentId == null)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Align(
                                alignment: Alignment.centerLeft,
                                child: OutlinedButton.icon(
                                  key: const ValueKey(
                                    'lesson-error-open-offline',
                                  ),
                                  style: OutlinedButton.styleFrom(
                                    minimumSize: const Size(48, 48),
                                  ),
                                  onPressed: () => openOfflineLibrary(
                                    context,
                                    topicId: widget.topicId,
                                  ),
                                  icon: const Icon(
                                    Icons.download_for_offline_outlined,
                                    size: 18,
                                  ),
                                  label: Text(
                                    context.l10n.learnOpenOfflineLearning,
                                  ),
                                ),
                              ),
                            ),
                        ],
                        if (widget.study &&
                            !preparing &&
                            !_assignmentTargetBlocked &&
                            data?.enrolled == true &&
                            (cursorSync.conflict != null ||
                                cursorSync.status.trim().isNotEmpty))
                          Semantics(
                            liveRegion: true,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  cursorSync.conflict != null
                                      ? context
                                            .l10n
                                            .learnYourPositionChangedOnAnotherDevice
                                      : learningMessage(
                                          context,
                                          cursorSync.status,
                                        ),
                                ),
                                if (cursorSync.conflict != null)
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      TextButton(
                                        style: TextButton.styleFrom(
                                          minimumSize: const Size(48, 48),
                                        ),
                                        onPressed: () async {
                                          cursorTimer?.cancel();
                                          final saved = cursorSync.useSaved();
                                          if (saved == null) return;
                                          resumeAnchor = saved.entryId;
                                          selectedId = saved.entryId;
                                          if (saved.page != page) {
                                            await controller.load(
                                              page: saved.page,
                                            );
                                          }
                                          if (mounted) {
                                            final words =
                                                controller.data?.items ?? [];
                                            final index = words.indexWhere(
                                              (word) =>
                                                  word['_id'] == saved.entryId,
                                            );
                                            if (index >= 0) {
                                              choose(
                                                words[index],
                                                saveCursor: false,
                                              );
                                            }
                                            await localWrite(
                                              (store) => store.remove(
                                                '$storageKey:cursorPending',
                                              ),
                                            );
                                          }
                                        },
                                        child: Text(
                                          context.l10n.learnUseSavedPosition,
                                        ),
                                      ),
                                      TextButton(
                                        style: TextButton.styleFrom(
                                          minimumSize: const Size(48, 48),
                                        ),
                                        onPressed: () {
                                          cursorSync.continueHere();
                                          if (selectedId != null) {
                                            scheduleCursor(selectedId!);
                                          }
                                        },
                                        child: Text(
                                          context.l10n.learnContinueFromHere,
                                        ),
                                      ),
                                    ],
                                  )
                                else if (cursorSync.status.contains('đồng bộ'))
                                  TextButton(
                                    style: TextButton.styleFrom(
                                      minimumSize: const Size(48, 48),
                                    ),
                                    onPressed: () {
                                      if (selectedId != null) {
                                        scheduleCursor(selectedId!);
                                      }
                                    },
                                    child: Text(context.l10n.learnRetrySync),
                                  ),
                              ],
                            ),
                          ),
                        if (!preparing &&
                            !controller.loading &&
                            !_assignmentTargetBlocked &&
                            data != null)
                          ...widget.study && data.enrolled
                              ? studyView(data)
                              : topicView(data),
                      ],
                    ),
                  ),
                  if (showTutorDock)
                    DecoratedBox(
                      key: const ValueKey('lesson-tutor-dock'),
                      decoration: BoxDecoration(
                        color: Theme.of(context).colorScheme.surface,
                        border: Border(
                          top: BorderSide(
                            color: Theme.of(context).colorScheme.outlineVariant,
                          ),
                        ),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
                        child: Row(
                          children: [
                            Expanded(
                              child: studyBottom != null &&
                                      studyBottom.statusHint.isNotEmpty
                                  ? Text(
                                      studyBottom.statusHint,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Theme.of(
                                          context,
                                        ).colorScheme.onSurfaceVariant,
                                      ),
                                    )
                                  : const SizedBox.shrink(),
                            ),
                            const SizedBox(width: 10),
                            SizedBox(
                              width: 48,
                              height: 48,
                              child: _tutorLauncher(data),
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (studyBottomBar != null)
                    MediaQuery(
                      data: MediaQuery.of(context).copyWith(
                        size: Size(constraints.maxWidth, constraints.maxHeight),
                      ),
                      child: studyBottomBar,
                    ),
                ],
              ),
            ),
            if (showLessons && wide) ...[
              const VerticalDivider(width: 1),
              SizedBox(width: 300, child: lessonSidebar(data)),
            ],
          ],
        ),
      ),
    );
  }
}

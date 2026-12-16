import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/learning/camera_review_screen.dart';
import 'package:sign_voice/features/learning/sentence_unit_screen.dart';
import 'package:sign_voice/features/learning/topic_word_list_screen.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/widgets/ui.dart';

import 'auth_fixtures.dart';
import 'sentence_fixtures.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> mountApp(
    WidgetTester tester, {
    required String screen,
    required FakeSentenceService sentenceService,
    SentenceTopicLearningService? learningService,
    Size size = const Size(412, 915),
    ThemeMode themeMode = ThemeMode.dark,
    double fontScale = 1.0,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()
      ..bindAccount(auth.user!.id, asGuest: false)
      ..themeMode = themeMode
      ..fontScale = fontScale;
    addTearDown(state.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: state,
        initialScreen: screen,
        learningService: learningService ?? SentenceTopicLearningService(),
        adminService: SentenceTopicAdminService(),
        sentenceService: sentenceService,
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> mountLegacyReviewScreen(
    WidgetTester tester, {
    required FakeSentenceService sentenceService,
    Size size = const Size(1024, 900),
    double fontScale = 1.0,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final state = AppState()..fontScale = fontScale;
    addTearDown(state.dispose);
    await tester.pumpWidget(
      Provider<SentenceService>.value(
        value: sentenceService,
        child: AppScope(
          state: state,
          child: MaterialApp(
            locale: const Locale('vi'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: makeTheme(dark: true),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: TextScaler.linear(fontScale),
              ),
              child: child!,
            ),
            home: const SentenceUnitScreen(reviewOnly: true),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
    'sentence review screen loads only due units and submits cleanly',
    (tester) async {
      final service = _ReviewSentenceService();
      await mountLegacyReviewScreen(
        tester,
        sentenceService: service,
        size: const Size(1024, 900),
      );
      expect(service.reviewCalls, 1);
      expect(service.reviewStarts, 1);
      expect(find.text('Ôn tập câu'), findsOneWidget);
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-option-0')),
      );
      await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-submit-btn')),
      );
      await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.pumpAndSettle();
      expect(find.text('Chính xác!'), findsOneWidget);
      expect(service.submittedAnswers.length, 1);
      expect(
        service.reviewCalls,
        1,
        reason: 'Keep batch and feedback after submitting',
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('topic word list omits standalone Học câu card even when sentences exist', (
    tester,
  ) async {
    final service = _ReviewSentenceService();
    await mountApp(
      tester,
      screen: '/learn/topic/$kSentenceTopicId',
      sentenceService: service,
    );
    expect(find.byType(TopicWordListScreen), findsOneWidget);
    expect(find.byKey(const ValueKey('topic-sentence-card')), findsNothing);
    expect(find.byKey(const ValueKey('topic-sentence-cta')), findsNothing);
    expect(find.text('Câu của chủ đề'), findsNothing);
    expect(find.text('Học câu'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  for (final review in [false, true]) {
    testWidgets(
      'F4 refresh offline preserves exercise and retries (review=$review)',
      (tester) async {
        final service = _OfflineSentenceService();
        if (review) {
          await mountLegacyReviewScreen(
            tester,
            sentenceService: service,
            size: const Size(1024, 900),
          );
        } else {
          await mountApp(
            tester,
            screen: topicSentencesRoute(kSentenceTopicId),
            sentenceService: service,
            size: const Size(1024, 900),
          );
        }
        final question = find.byKey(const ValueKey('sentence-watch-question'));
        expect(question, findsOneWidget);
        await tester.ensureVisible(
          find.byKey(const ValueKey('sentence-option-0')),
        );
        await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
        await tester.pumpAndSettle();
        final receipt = service.startedExercises.last.exerciseId;
        service.offline = true;
        await tester.tap(find.widgetWithIcon(IconButton, Icons.refresh));
        await tester.pumpAndSettle();
        expect(find.byType(Notice), findsWidgets);
        expect(question, findsOneWidget);
        expect(service.startedExercises.last.exerciseId, receipt);
        service.offline = false;
        final retry = find.byKey(const ValueKey('sentence-load-retry'));
        await tester.ensureVisible(retry);
        await tester.tap(retry);
        await tester.pumpAndSettle();
        expect(find.byType(Notice), findsNothing);
        expect(question, findsOneWidget);
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-0')));
        await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey('sentence-feedback')), findsOneWidget);
        service.offline = true;
        await tester.tap(find.widgetWithIcon(IconButton, Icons.refresh));
        await tester.pumpAndSettle();
        expect(find.byType(Notice), findsWidgets);
        expect(find.byKey(const ValueKey('sentence-feedback')), findsOneWidget);
        expect(find.text('Chính xác!'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'F4 conflict then offline discards stale receipt and offers reload',
    (tester) async {
      final service = _OfflineSentenceService();
      await mountLegacyReviewScreen(
        tester,
        sentenceService: service,
        size: const Size(1024, 900),
      );
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-option-0')),
      );
      await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
      await tester.pumpAndSettle();
      service.offline = true;
      service.failNextSubmitWith = ApiException(
        message: 'Changed',
        statusCode: 409,
        code: 'CONTENT_CHANGED',
      );
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-submit-btn')),
      );
      await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.pumpAndSettle();
      expect(find.byType(Notice), findsWidgets);
      expect(
        find.byKey(const ValueKey('sentence-watch-question')),
        findsNothing,
      );
      service.offline = false;
      final retry = find.byKey(const ValueKey('sentence-load-retry'));
      await tester.ensureVisible(retry);
      await tester.tap(retry);
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('sentence-watch-question')),
        findsOneWidget,
      );
      expect(find.byType(Notice), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'F4 review at 360px and 200 percent text fits video and feedback',
    (tester) async {
      await mountLegacyReviewScreen(
        tester,
        sentenceService: _ReviewSentenceService(),
        size: const Size(360, 800),
        fontScale: 2,
      );
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-option-0')),
      );
      await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
      await tester.pumpAndSettle();
      await tester.ensureVisible(
        find.byKey(const ValueKey('sentence-submit-btn')),
      );
      await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
      await tester.pumpAndSettle();
      expect(find.text('Chính xác!'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('F4 parent topic at 360px and 200 percent text has no overflow', (
    tester,
  ) async {
    await mountApp(
      tester,
      screen: '/learn/topic/$kSentenceTopicId',
      sentenceService: _ReviewSentenceService(),
      size: const Size(360, 800),
      fontScale: 2,
    );
    expect(tester.takeException(), isNull);
    expect(find.byType(TopicWordListScreen), findsOneWidget);
    expect(find.byKey(const ValueKey('topic-sentence-card')), findsNothing);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
    'learning hub shows sentence review when no word topics need review',
    (tester) async {
      final service = _ReviewSentenceService();
      await mountApp(
        tester,
        screen: '/learn?tab=1',
        sentenceService: service,
        learningService: _SentenceDueLearningService(),
      );
      final entry = find.text('Ôn 1 câu đến hạn');
      expect(entry, findsOneWidget);
      await tester.ensureVisible(entry);
      await tester.tap(entry);
      await tester.pumpAndSettle();
      expect(find.byType(CombinedCameraReviewScreen), findsOneWidget);
      expect(service.cameraReviewDueCalls, 1);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('C2-b shows honest review label and source footer on a locked unit', (tester) async {
    await mountApp(tester, screen: topicSentencesRoute(kSentenceTopicId),
      sentenceService: _PublicationNoticeService());
    expect(find.text('Nghĩa tham khảo, đang chờ biên tập'), findsOneWidget);
    final source = find.text('Nguồn: Kênh mẫu · https://example.org/original');
    await tester.ensureVisible(source);
    expect(source, findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('C2-b owner-approved unit keeps credits without provisional meaning label', (tester) async {
    await mountApp(tester, screen: topicSentencesRoute(kSentenceTopicId),
      sentenceService: _PublicationNoticeService('OWNER_APPROVED'));
    expect(find.text('Nghĩa tham khảo, đang chờ biên tập'), findsNothing);
    expect(find.text('Nguồn: Kênh mẫu · https://example.org/original'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  group('TopicWordListScreen omits separate Học câu card (sentences integrated in Luyện tập)', () {
    testWidgets(
      'never renders Câu của chủ đề card on TopicWordListScreen regardless of published units',
      (tester) async {
        for (final empty in [true, false]) {
          final service = FakeSentenceService(emptyPublished: empty);
          await mountApp(
            tester,
            screen: '/learn/topic/$kSentenceTopicId',
            sentenceService: service,
          );

          expect(find.byType(TopicWordListScreen), findsOneWidget);
          expect(find.byKey(const ValueKey('topic-sentence-card')), findsNothing);
          expect(find.text('Câu của chủ đề'), findsNothing);
          expect(find.text('Học câu'), findsNothing);
          expect(tester.takeException(), isNull);
        }
      },
    );

    testWidgets(
      'direct topicSentencesRoute still opens SentenceUnitScreen engine cleanly',
      (tester) async {
        final service = FakeSentenceService();
        await mountApp(
          tester,
          screen: topicSentencesRoute(kSentenceTopicId),
          sentenceService: service,
        );

        expect(find.byType(SentenceUnitScreen), findsOneWidget);
        expect(find.text('Bài học câu 1'), findsWidgets);
        expect(tester.takeException(), isNull);
      },
    );
  });

  group('SentenceUnitScreen core flows', () {
    testWidgets(
      'WATCH_AND_PICK_MEANING withholds gloss/verdict before submit, reveals immediately after submit with Đúng ngay lần đầu chip',
      (tester) async {
        final service = FakeSentenceService();
        await mountApp(
          tester,
          screen: topicSentencesRoute(kSentenceTopicId),
          sentenceService: service,
          size: const Size(1024, 900),
          themeMode: ThemeMode.light,
        );

        // Anti-leak before submission: gloss and reveal panel must NOT exist.
        expect(find.byKey(const ValueKey('sentence-watch-question')), findsOneWidget);
        expect(find.text(kUnit1Gloss), findsNothing);
        expect(find.byKey(const ValueKey('sentence-feedback')), findsNothing);
        expect(find.byKey(const ValueKey('sentence-feedback-reveal')), findsNothing);
        // Unit 1 is watch-only: ARRANGE_SIGNS mode toggle must NOT appear.
        expect(find.byKey(const ValueKey('sentence-mode-ARRANGE_SIGNS')), findsNothing);

        // Video player and attribution credit shown.
        expect(find.byKey(const ValueKey('sentence-video-player')), findsOneWidget);
        expect(find.text('Video người ký thật'), findsOneWidget);
        expect(find.text('Nguồn: SignConnect (MIT)'), findsOneWidget);

        // Pick option A (correct) and submit.
        final option0 = find.byKey(const ValueKey('sentence-option-0'));
        expect(tester.getSize(option0).height, greaterThanOrEqualTo(48));
        await tester.ensureVisible(option0);
        await tester.tap(option0);
        await tester.pumpAndSettle();

        final submitBtn = find.byKey(const ValueKey('sentence-submit-btn'));
        expect(tester.getSize(submitBtn).height, greaterThanOrEqualTo(48));
        await tester.ensureVisible(submitBtn);
        await tester.tap(submitBtn);
        await tester.pumpAndSettle();

        // Immediate feedback + first-try chip + reveal after server verdict.
        expect(find.byKey(const ValueKey('sentence-feedback')), findsOneWidget);
        expect(find.text('Chính xác!'), findsOneWidget);
        expect(find.text('Đúng ngay lần đầu'), findsOneWidget);
        expect(find.text(kUnit1Gloss), findsOneWidget);
        expect(service.submittedAnswers.length, 1);
        expect(service.submittedAnswers.first.payload.keys.toSet(), {
          'exerciseId',
          'choiceId',
        });
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'wrong answer shows Lần thử đầu chưa đạt and retry creates a NEW exerciseId',
      (tester) async {
        final service = FakeSentenceService();
        await mountApp(
          tester,
          screen: topicSentencesRoute(kSentenceTopicId),
          sentenceService: service,
          size: const Size(1024, 900),
        );

        expect(service.startedExercises.length, 1);
        final firstExerciseId = service.startedExercises.first.exerciseId;

        // Pick wrong option B and submit.
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-1')));
        await tester.tap(find.byKey(const ValueKey('sentence-option-1')));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.pumpAndSettle();

        expect(find.text('Chưa đúng'), findsOneWidget);
        expect(find.text('Lần thử đầu chưa đạt'), findsOneWidget);
        expect(find.text('Đúng ngay lần đầu'), findsNothing);
        expect(find.text('NGHĨA ĐÚNG'), findsOneWidget);
        expect(find.text(kUnit1Gloss), findsOneWidget);

        // Tap "Thử lại với lượt mới" -> must start a brand-new exerciseId.
        final retryBtn = find.byKey(const ValueKey('sentence-retry-new-btn'));
        expect(tester.getSize(retryBtn).height, greaterThanOrEqualTo(48));
        await tester.ensureVisible(retryBtn);
        await tester.tap(retryBtn);
        await tester.pumpAndSettle();

        expect(service.startedExercises.length, 2);
        expect(service.startedExercises.last.exerciseId, isNot(firstExerciseId));
        expect(find.byKey(const ValueKey('sentence-feedback')), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'network/429 error preserves exact payload for idempotent retry and handles replayed verdict',
      (tester) async {
        final service = FakeSentenceService(
          failNextSubmitWith: ApiException(
            message: 'Too many requests',
            code: 'TOO_MANY_REQUESTS',
            statusCode: 429,
          ),
          replayNextSubmit: true,
        );
        await mountApp(
          tester,
          screen: topicSentencesRoute(kSentenceTopicId),
          sentenceService: service,
          size: const Size(1024, 900),
        );

        final firstExerciseId = service.startedExercises.first.exerciseId;

        await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-0')));
        await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.pumpAndSettle();

        // Rate-limit banner + idempotent retry CTA shown.
        expect(find.byKey(const ValueKey('sentence-submit-error')), findsOneWidget);
        final retrySame = find.byKey(
          const ValueKey('sentence-retry-same-payload-btn'),
        );
        expect(retrySame, findsOneWidget);
        expect(tester.getSize(retrySame).height, greaterThanOrEqualTo(48));

        await tester.ensureVisible(retrySame);
        await tester.tap(retrySame);
        await tester.pumpAndSettle();

        // Must have sent the EXACT same exerciseId + choiceId, and show replayed note.
        expect(service.submittedAnswers.length, 2);
        expect(service.submittedAnswers[0].payload, {
          'exerciseId': firstExerciseId,
          'choiceId': kOptCorrectUuid,
        });
        expect(service.submittedAnswers[1].payload, {
          'exerciseId': firstExerciseId,
          'choiceId': kOptCorrectUuid,
        });
        expect(find.byKey(const ValueKey('sentence-replayed-note')), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'conditional ARRANGE_SIGNS appears when API marks unit orderable, supports reorder and submit',
      (tester) async {
        final service = FakeSentenceService();
        await mountApp(
          tester,
          screen: topicSentencesRoute(kSentenceTopicId),
          sentenceService: service,
          size: const Size(1024, 900),
        );

        // Select unit 2 (which has WATCH_AND_PICK_MEANING + ARRANGE_SIGNS).
        final unit2Row = find.byKey(const ValueKey('sentence-unit-row-2'));
        await tester.ensureVisible(unit2Row);
        await tester.tap(unit2Row);
        await tester.pumpAndSettle();

        final arrangeModeChip = find.byKey(
          const ValueKey('sentence-mode-ARRANGE_SIGNS'),
        );
        expect(arrangeModeChip, findsOneWidget);
        await tester.ensureVisible(arrangeModeChip);
        await tester.tap(arrangeModeChip);
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey('sentence-arrange-question')), findsOneWidget);

        // Pick "mời vào" then "chào" from bank, then move "chào" up to index 0.
        await tester.ensureVisible(
          find.byKey(const ValueKey('sentence-bank-$kArrangeEntry2Id')),
        );
        await tester.tap(
          find.byKey(const ValueKey('sentence-bank-$kArrangeEntry2Id')),
        );
        await tester.pumpAndSettle();

        await tester.ensureVisible(
          find.byKey(const ValueKey('sentence-bank-$kArrangeEntry1Id')),
        );
        await tester.tap(
          find.byKey(const ValueKey('sentence-bank-$kArrangeEntry1Id')),
        );
        await tester.pumpAndSettle();

        final moveUp = find.byKey(const ValueKey('sentence-arrange-up-1'));
        expect(tester.getSize(moveUp).height, greaterThanOrEqualTo(48));
        await tester.ensureVisible(moveUp);
        await tester.tap(moveUp);
        await tester.pumpAndSettle();

        final submitArrange = find.byKey(
          const ValueKey('sentence-arrange-submit-btn'),
        );
        expect(tester.getSize(submitArrange).height, greaterThanOrEqualTo(48));
        await tester.ensureVisible(submitArrange);
        await tester.tap(submitArrange);
        await tester.pumpAndSettle();

        expect(find.text('Chính xác!'), findsOneWidget);
        expect(service.submittedAnswers.last.payload['entryIds'], [
          kArrangeEntry1Id,
          kArrangeEntry2Id,
        ]);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'locked unit displays reason, 80% progress meter, missing LEARNING words, and completion screen works',
      (tester) async {
        final service = FakeSentenceService(includeUnavailableLocked: true);
        await mountApp(
          tester,
          screen: topicSentencesRoute(kSentenceTopicId),
          sentenceService: service,
          size: const Size(1024, 900),
        );

        // Open locked unit 3 (WORDS_REQUIRED).
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-unit-row-3')));
        await tester.tap(find.byKey(const ValueKey('sentence-unit-row-3')));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey('sentence-locked-panel')), findsOneWidget);
        expect(find.text('Chưa mở khóa bài học câu này'), findsOneWidget);
        expect(find.textContaining('10/12 từ thành phần'), findsOneWidget);
        expect(find.byKey(const ValueKey('sentence-missing-words')), findsOneWidget);
        expect(find.text('xin phép'), findsOneWidget);
        expect(find.text('không quen'), findsOneWidget);
        expect(
          tester.getSize(find.byKey(const ValueKey('sentence-locked-practice-cta'))).height,
          greaterThanOrEqualTo(48),
        );

        // Open locked unit 4 (CONTENT_UNAVAILABLE).
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-unit-row-4')));
        await tester.tap(find.byKey(const ValueKey('sentence-unit-row-4')));
        await tester.pumpAndSettle();

        expect(find.text('Bài học câu tạm thời chưa khả dụng'), findsOneWidget);

        // Complete unit 1 & unit 2, then open completion screen.
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-unit-row-1')));
        await tester.tap(find.byKey(const ValueKey('sentence-unit-row-1')));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-0')));
        await tester.tap(find.byKey(const ValueKey('sentence-option-0')));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.pumpAndSettle();

        await tester.ensureVisible(find.byKey(const ValueKey('sentence-next-unit-btn')));
        await tester.tap(find.byKey(const ValueKey('sentence-next-unit-btn')));
        await tester.pumpAndSettle();

        await tester.ensureVisible(find.byKey(const ValueKey('sentence-option-1')));
        await tester.tap(find.byKey(const ValueKey('sentence-option-1')));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.tap(find.byKey(const ValueKey('sentence-submit-btn')));
        await tester.pumpAndSettle();

        await tester.ensureVisible(find.byKey(const ValueKey('sentence-finish-btn')));
        await tester.tap(find.byKey(const ValueKey('sentence-finish-btn')));
        await tester.pumpAndSettle();

        expect(find.byKey(const ValueKey('sentence-completion')), findsOneWidget);
        expect(find.text('Hoàn thành các câu đã mở khóa!'), findsOneWidget);
        expect(find.text('Câu đã hiểu'), findsOneWidget);
        expect(find.text('Đúng ngay lần đầu (phiên này)'), findsOneWidget);
        expect(find.text('Câu đã mở khóa'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'renders cleanly on narrow mobile in dark & light themes with 1.4x text scale and Semantics',
      (tester) async {
        final handle = tester.ensureSemantics();
        try {
          for (final mode in [ThemeMode.light, ThemeMode.dark]) {
            final service = FakeSentenceService();
            await mountApp(
              tester,
              screen: topicSentencesRoute(kSentenceTopicId),
              sentenceService: service,
              size: const Size(360, 780),
              themeMode: mode,
              fontScale: 1.4,
            );
            expect(find.byType(SentenceUnitScreen), findsOneWidget);
            expect(
              find.bySemanticsLabel(RegExp('Đã hiểu 0 trên 3 bài học câu')),
              findsOneWidget,
            );
            expect(
              tester
                  .getSize(find.byKey(const ValueKey('sentence-mobile-list-toggle')))
                  .height,
              greaterThanOrEqualTo(48),
            );
            expect(tester.takeException(), isNull);
          }
        } finally {
          handle.dispose();
        }
      },
    );
  });
}

class _PublicationNoticeService extends FakeSentenceService {
  _PublicationNoticeService([this.reviewStatus = 'NEEDS_EXPERT_REVIEW']);
  final String reviewStatus;
  @override
  Future<TopicSentencesData> listTopicSentences(String topicId) async => decodeTopicSentences({
    'units': [{
      'id': kSentenceUnit1Id, 'topicId': kSentenceTopicId, 'order': 1,
      'title': 'Bài học câu 1', 'type': 'SENTENCE', 'contentVersion': 1,
      'locked': true, 'lockReason': 'WORDS_REQUIRED',
      'unlock': {'required': 5, 'remembered': 0, 'threshold': 4},
      'availableExerciseTypes': [], 'progress': null,
      'reviewStatus': reviewStatus, 'attribution': 'Kênh mẫu',
      'source': 'https://example.org/original',
    }],
    'summary': {'total': 1, 'unlocked': 0, 'seen': 0, 'meaningCorrect': 0},
  })!;
}

class _ReviewSentenceService extends FakeSentenceService {
  _ReviewSentenceService()
    : super(
        summaryOverride: const SentenceUnitSummary(
          total: 1,
          unlocked: 1,
          seen: 0,
          meaningCorrect: 0,
          due: 1,
        ),
      );
  int reviewCalls = 0, reviewStarts = 0, cameraReviewDueCalls = 0;

  @override
  Future<CameraSentenceListData> reviewDueCamera({
    int limit = 30,
    String? topicId,
  }) async {
    cameraReviewDueCalls++;
    return super.reviewDueCamera(limit: limit, topicId: topicId);
  }
  @override
  Future<TopicSentencesData> reviewDue({String? topicId}) async {
    reviewCalls++;
    final data = await listTopicSentences(kSentenceTopicId);
    return TopicSentencesData(
      units: [data.units.first],
      summary: const SentenceUnitSummary(
        total: 1,
        unlocked: 1,
        seen: 0,
        meaningCorrect: 0,
        due: 1,
      ),
    );
  }

  @override
  Future<SentenceExerciseData> startReviewExercise(
    String unitId,
    SentenceExerciseType type,
  ) {
    reviewStarts++;
    return startExercise(unitId, type);
  }
}

class _OfflineSentenceService extends _ReviewSentenceService {
  bool offline = false;
  @override
  Future<TopicSentencesData> listTopicSentences(String topicId) {
    if (offline) throw NetworkException();
    return super.listTopicSentences(topicId);
  }
}

class _SentenceDueLearningService extends SentenceTopicLearningService {
  @override
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) async =>
      LearningPage(
        items: [],
        summary: {
          'total': 0,
          'learning': 0,
          'remembered': 0,
          'review': 0,
          'sentenceReview': 1,
        },
        total: 0,
      );
}

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'sentence_fixtures.dart';

void main() {
  test('sentence summary retains due counts', () {
    final dynamic summary = decodeSentenceSummary({
      'total': 4,
      'unlocked': 4,
      'seen': 2,
      'meaningCorrect': 1,
      'due': 2,
    });
    expect(summary.due, 2);
    expect(
      decodeSentenceSummary({
        'total': 4,
        'unlocked': 4,
        'seen': 2,
        'meaningCorrect': 1,
        'due': 5,
      }),
      isNull,
    );
  });

  test('C2-b decodes publication credits on locked units and retains them after progress updates', () {
    final data = decodeTopicSentences({
      'units': [{
        'id': kSentenceUnit1Id, 'topicId': kSentenceTopicId, 'order': 1,
        'title': 'Bài học câu 1', 'type': 'SENTENCE', 'contentVersion': 1,
        'locked': true, 'lockReason': 'WORDS_REQUIRED',
        'unlock': {'required': 5, 'remembered': 0, 'threshold': 4},
        'availableExerciseTypes': [], 'progress': null,
        'reviewStatus': 'NEEDS_EXPERT_REVIEW', 'attribution': 'Kênh mẫu',
        'source': 'https://example.org/original', 'videoUrl': kSentenceVideoUrl1,
      }],
      'summary': {'total': 1, 'unlocked': 0, 'seen': 0, 'meaningCorrect': 0},
    });
    expect(data, isNotNull);
    final dynamic unit = data!.units.single;
    expect(unit.reviewStatus, 'NEEDS_EXPERT_REVIEW');
    expect(unit.attribution, 'Kênh mẫu');
    expect(unit.source, 'https://example.org/original');
    expect(unit.videoUrl, isNull);
    final dynamic updated = unit.withProgress(const SentenceProgressInfo(
      seen: true, meaningCorrect: false, orderCorrect: false,
      attempts: 0, firstTryCorrect: 0, nextReviewAt: null));
    expect(updated.reviewStatus, 'NEEDS_EXPERT_REVIEW');
    expect(updated.source, 'https://example.org/original');
  });

  test(
    'F6 accepts blank/null optional gloss without weakening type validation',
    () {
      for (final gloss in <Object?>['', '   ', null]) {
        final value = decodeSentenceAnswerVerdict({
          'correct': true,
          'firstTry': true,
          'replayed': false,
          'signGloss': gloss,
        });
        expect(value, isNotNull);
        expect(value!.correct, isTrue);
        expect(value.signGloss, isNull);
      }
      for (final gloss in <Object>[42, <String, Object>{}, <Object>[]]) {
        expect(
          decodeSentenceAnswerVerdict({
            'correct': true,
            'firstTry': true,
            'replayed': false,
            'signGloss': gloss,
          }),
          isNull,
        );
      }
    },
  );
  group('Sentence decoders & anti-leak', () {
    test('decodeSentenceSummary validates counts and bounds', () {
      final ok = decodeSentenceSummary({
        'total': 3,
        'unlocked': 2,
        'seen': 1,
        'meaningCorrect': 1,
      });
      expect(ok, isNotNull);
      expect(ok!.total, 3);
      expect(ok.unlocked, 2);

      // Current 25 DRAFT_NO_MEDIA state returns all zeros.
      final zero = decodeSentenceSummary({
        'total': 0,
        'unlocked': 0,
        'seen': 0,
        'meaningCorrect': 0,
      });
      expect(zero, isNotNull);
      expect(zero!.total, 0);

      // Invalid bounds rejected.
      expect(
        decodeSentenceSummary({
          'total': 2,
          'unlocked': 3,
          'seen': 0,
          'meaningCorrect': 0,
        }),
        isNull,
      );
      expect(
        decodeSentenceSummary({
          'total': -1,
          'unlocked': 0,
          'seen': 0,
          'meaningCorrect': 0,
        }),
        isNull,
      );
    });

    test(
      'decodeTopicSentences ignores hidden answer keys, rejects non-managed video, and strips video when locked',
      () {
        final decoded = decodeTopicSentences({
          'units': [
            {
              'id': kSentenceUnit1Id.toUpperCase(),
              'topicId': kSentenceTopicId,
              'order': 1,
              'title': 'Bài học câu 1',
              'type': 'PHRASE',
              'contentVersion': 1,
              'locked': false,
              'lockReason': null,
              'unlock': {'required': 5, 'remembered': 5, 'threshold': 4},
              'availableExerciseTypes': [
                'WATCH_AND_PICK_MEANING',
                'WATCH_AND_PICK_MEANING',
              ],
              'progress': {
                'seen': true,
                'meaningCorrect': false,
                'orderCorrect': false,
                'attempts': 1,
                'firstTryCorrect': 0,
                'nextReviewAt': '2026-12-04T00:00:00.000Z',
              },
              'videoUrl': kSentenceVideoUrl1,
              'attribution': 'SignConnect (MIT)',
              'license': 'MIT',
              // Hidden fields that must never be surfaced by decoder
              'vietnameseMeaning': 'LEAKED',
              'signGloss': 'LEAKED-GLOSS',
              'correctOptionId': kOptCorrectUuid,
              'allowedOrderings': [
                [kArrangeEntry1Id],
              ],
              'constituentEntryIds': [kArrangeEntry1Id],
            },
            {
              'id': kSentenceUnit3Id,
              'topicId': kSentenceTopicId,
              'order': 2,
              'title': 'Bài học câu 2',
              'type': 'DIALOGUE',
              'contentVersion': 1,
              'locked': true,
              'lockReason': 'WORDS_REQUIRED',
              'unlock': {'required': 12, 'remembered': 9, 'threshold': 10},
              'availableExerciseTypes': [],
              'progress': null,
              // Even if mistakenly sent on locked unit, videoUrl is ignored.
              'videoUrl': kSentenceVideoUrl1,
            },
          ],
          'summary': {
            'total': 2,
            'unlocked': 1,
            'seen': 1,
            'meaningCorrect': 0,
          },
        });

        expect(decoded, isNotNull);
        expect(decoded!.units.length, 2);
        expect(decoded.units[0].id, kSentenceUnit1Id);
        expect(decoded.units[0].availableExerciseTypes, [
          SentenceExerciseType.watchAndPickMeaning,
        ]);
        expect(decoded.units[0].videoUrl, kSentenceVideoUrl1);
        expect(decoded.units[1].locked, isTrue);
        expect(decoded.units[1].videoUrl, isNull);

        // External video URL on unlocked unit must be rejected.
        final badVideo = decodeTopicSentences({
          'units': [
            {
              'id': kSentenceUnit1Id,
              'topicId': kSentenceTopicId,
              'order': 1,
              'title': 'Bài học câu 1',
              'type': 'SENTENCE',
              'contentVersion': 1,
              'locked': false,
              'lockReason': null,
              'unlock': {'required': 5, 'remembered': 5, 'threshold': 4},
              'availableExerciseTypes': ['WATCH_AND_PICK_MEANING'],
              'progress': null,
              'videoUrl': 'https://evil.example/video.mp4',
            },
          ],
          'summary': {
            'total': 1,
            'unlocked': 1,
            'seen': 0,
            'meaningCorrect': 0,
          },
        });
        expect(badVideo, isNull);

        // Locked unit with non-empty availableExerciseTypes must be rejected.
        final badLocked = decodeTopicSentences({
          'units': [
            {
              'id': kSentenceUnit3Id,
              'topicId': kSentenceTopicId,
              'order': 1,
              'title': 'Bài học câu 1',
              'type': 'SENTENCE',
              'contentVersion': 1,
              'locked': true,
              'lockReason': 'WORDS_REQUIRED',
              'unlock': {'required': 5, 'remembered': 1, 'threshold': 4},
              'availableExerciseTypes': ['WATCH_AND_PICK_MEANING'],
              'progress': null,
            },
          ],
          'summary': {
            'total': 1,
            'unlocked': 0,
            'seen': 0,
            'meaningCorrect': 0,
          },
        });
        expect(badLocked, isNull);
      },
    );

    test('decodeSentenceExercise enforces 4 UUID options for WATCH and ObjectIds for ARRANGE', () {
      final watch = decodeSentenceExercise({
        'exerciseId': '850000000000000000000001',
        'unitId': kSentenceUnit1Id,
        'contentVersion': 1,
        'type': 'WATCH_AND_PICK_MEANING',
        'videoUrl': kSentenceVideoUrl1,
        'options': [
          {'id': kOptCorrectUuid, 'text': 'A'},
          {'id': kOptWrong1Uuid, 'text': 'B'},
          {'id': kOptWrong2Uuid, 'text': 'C'},
          {'id': kOptWrong3Uuid, 'text': 'D'},
        ],
        'expiresAt': '2026-12-01T10:00:00.000Z',
      });
      expect(watch, isNotNull);
      expect(watch!.options.length, 4);

      // WATCH with 3 options rejected.
      expect(
        decodeSentenceExercise({
          'exerciseId': '850000000000000000000001',
          'unitId': kSentenceUnit1Id,
          'contentVersion': 1,
          'type': 'WATCH_AND_PICK_MEANING',
          'videoUrl': kSentenceVideoUrl1,
          'options': [
            {'id': kOptCorrectUuid, 'text': 'A'},
            {'id': kOptWrong1Uuid, 'text': 'B'},
            {'id': kOptWrong2Uuid, 'text': 'C'},
          ],
          'expiresAt': '2026-12-01T10:00:00.000Z',
        }),
        isNull,
      );

      // ARRANGE with ObjectId cards succeeds.
      final arrange = decodeSentenceExercise({
        'exerciseId': '850000000000000000000002',
        'unitId': kSentenceUnit2Id,
        'contentVersion': 1,
        'type': 'ARRANGE_SIGNS',
        'videoUrl': kSentenceVideoUrl2,
        'options': [
          {'id': kArrangeEntry1Id, 'text': 'chào'},
          {'id': kArrangeEntry2Id, 'text': 'mời vào'},
        ],
        'expiresAt': '2026-12-01T10:00:00.000Z',
      });
      expect(arrange, isNotNull);
      expect(arrange!.options.length, 2);

      // ARRANGE with UUID card rejected.
      expect(
        decodeSentenceExercise({
          'exerciseId': '850000000000000000000002',
          'unitId': kSentenceUnit2Id,
          'contentVersion': 1,
          'type': 'ARRANGE_SIGNS',
          'videoUrl': kSentenceVideoUrl2,
          'options': [
            {'id': kOptCorrectUuid, 'text': 'chào'},
          ],
          'expiresAt': '2026-12-01T10:00:00.000Z',
        }),
        isNull,
      );
    });

    test('answer payloads strictly serialize without client-supplied correct or userId', () {
      const watch = WatchSentenceAnswer(
        exerciseId: '850000000000000000000001',
        choiceId: kOptCorrectUuid,
      );
      expect(watch.toJson(), {
        'exerciseId': '850000000000000000000001',
        'choiceId': kOptCorrectUuid,
      });

      const arrange = ArrangeSentenceAnswer(
        exerciseId: '850000000000000000000002',
        entryIds: [kArrangeEntry1Id, kArrangeEntry2Id],
      );
      expect(arrange.toJson(), {
        'exerciseId': '850000000000000000000002',
        'entryIds': [kArrangeEntry1Id, kArrangeEntry2Id],
      });
    });
  });

  group('classifySentenceError', () {
    test('classifies every backend status/code accurately', () {
      expect(
        classifySentenceError(
          ApiException(message: 'x', code: 'WORDS_REQUIRED', statusCode: 409),
        ).kind,
        SentenceErrorKind.lockedWords,
      );
      expect(
        classifySentenceError(
          ApiException(
            message: 'x',
            code: 'CONTENT_UNAVAILABLE',
            statusCode: 409,
          ),
        ).kind,
        SentenceErrorKind.contentUnavailable,
      );
      expect(
        classifySentenceError(
          ApiException(
            message: 'x',
            code: 'INSUFFICIENT_DISTRACTORS',
            statusCode: 409,
          ),
        ).kind,
        SentenceErrorKind.insufficientDistractors,
      );
      expect(
        classifySentenceError(
          ApiException(
            message: 'x',
            code: 'ORDER_NOT_APPROVED',
            statusCode: 409,
          ),
        ).kind,
        SentenceErrorKind.orderNotApproved,
      );
      final changed = classifySentenceError(
        ApiException(message: 'x', code: 'CONTENT_CHANGED', statusCode: 409),
      );
      expect(changed.kind, SentenceErrorKind.contentChanged);
      expect(changed.reloadUnits, isTrue);
      expect(changed.restartExercise, isTrue);

      final expired = classifySentenceError(
        ApiException(message: 'x', code: 'EXERCISE_EXPIRED', statusCode: 409),
      );
      expect(expired.kind, SentenceErrorKind.expired);
      expect(expired.restartExercise, isTrue);

      final already = classifySentenceError(
        ApiException(
          message: 'x',
          code: 'ANSWER_ALREADY_SUBMITTED',
          statusCode: 409,
        ),
      );
      expect(already.kind, SentenceErrorKind.alreadySubmitted);
      expect(already.restartExercise, isTrue);

      expect(
        classifySentenceError(
          ValidationException(code: 'INVALID_SENTENCE_ANSWER'),
        ).kind,
        SentenceErrorKind.invalidInput,
      );
      final notFoundExercise = classifySentenceError(
        NotFoundException(),
        exerciseContext: true,
      );
      expect(notFoundExercise.kind, SentenceErrorKind.notFound);
      expect(notFoundExercise.restartExercise, isTrue);

      final rateLimited = classifySentenceError(
        ApiException(message: 'x', code: 'TOO_MANY_REQUESTS', statusCode: 429),
      );
      expect(rateLimited.kind, SentenceErrorKind.rateLimited);
      expect(rateLimited.retryable, isTrue);

      expect(
        classifySentenceError(
          ForbiddenException(code: 'GUEST_TRIAL_EXPIRED'),
        ).kind,
        SentenceErrorKind.guestExpired,
      );
      expect(
        classifySentenceError(UnauthorizedException()).kind,
        SentenceErrorKind.authExpired,
      );
      expect(
        classifySentenceError(NetworkException()).kind,
        SentenceErrorKind.network,
      );
    });
  });

  group('Pure sentence helpers', () {
    test('isFirstTryCorrectVerdict requires BOTH correct and firstTry', () {
      expect(
        isFirstTryCorrectVerdict(
          const SentenceAnswerVerdict(
            correct: true,
            firstTry: true,
            replayed: false,
          ),
        ),
        isTrue,
      );
      // Backend sends firstTry=true on wrong initial submission; must NOT be first-try win!
      expect(
        isFirstTryCorrectVerdict(
          const SentenceAnswerVerdict(
            correct: false,
            firstTry: true,
            replayed: false,
          ),
        ),
        isFalse,
      );
      expect(
        isFirstTryCorrectVerdict(
          const SentenceAnswerVerdict(
            correct: true,
            firstTry: false,
            replayed: false,
          ),
        ),
        isFalse,
      );
    });

    test('remainingWordsToUnlock clamps at zero', () {
      expect(
        remainingWordsToUnlock(
          const SentenceUnlockInfo(
            requiredCount: 12,
            remembered: 9,
            threshold: 10,
          ),
        ),
        1,
      );
      expect(
        remainingWordsToUnlock(
          const SentenceUnlockInfo(
            requiredCount: 12,
            remembered: 11,
            threshold: 10,
          ),
        ),
        0,
      );
    });

    test('moveArrangedItem and isCompleteArrangement behave accurately', () {
      expect(moveArrangedItem(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c']);
      expect(moveArrangedItem(['a', 'b', 'c'], 1, 1), ['a', 'c', 'b']);
      expect(moveArrangedItem(['a', 'b'], 0, -1), ['a', 'b']);

      const options = [
        SentenceExerciseOption(id: kArrangeEntry1Id, text: 'chào'),
        SentenceExerciseOption(id: kArrangeEntry2Id, text: 'mời vào'),
      ];
      expect(
        isCompleteArrangement([kArrangeEntry2Id, kArrangeEntry1Id], options),
        isTrue,
      );
      expect(isCompleteArrangement([kArrangeEntry1Id], options), isFalse);
      expect(
        isCompleteArrangement([kArrangeEntry1Id, kArrangeEntry1Id], options),
        isFalse,
      );
    });

    test('isExerciseExpired detects past and future deadlines', () {
      final now = DateTime.utc(2026, 12, 1, 10, 0);
      final expired = SentenceExerciseData(
        exerciseId: '850000000000000000000001',
        unitId: kSentenceUnit1Id,
        contentVersion: 1,
        type: SentenceExerciseType.watchAndPickMeaning,
        videoUrl: kSentenceVideoUrl1,
        options: const [],
        expiresAt: now,
      );
      expect(isExerciseExpired(expired, now: now), isTrue);
      final active = SentenceExerciseData(
        exerciseId: '850000000000000000000001',
        unitId: kSentenceUnit1Id,
        contentVersion: 1,
        type: SentenceExerciseType.watchAndPickMeaning,
        videoUrl: kSentenceVideoUrl1,
        options: const [],
        expiresAt: now.add(const Duration(minutes: 10)),
      );
      expect(isExerciseExpired(active, now: now), isFalse);
    });

    test(
      'pickPracticeSentenceUnits selects up to 5 unlocked WATCH units prioritizing unmastered',
      () {
        SentenceUnitItem unit(
          int order, {
          bool locked = false,
          bool? meaningCorrect,
          bool watch = true,
        }) => SentenceUnitItem(
          id: '0123456789abcdef0123450$order',
          topicId: kSentenceTopicId,
          order: order,
          title: 'Câu $order',
          type: SentenceUnitType.sentence,
          contentVersion: 1,
          locked: locked,
          lockReason: locked ? SentenceLockReason.wordsRequired : null,
          unlock: const SentenceUnlockInfo(
            requiredCount: 4,
            remembered: 4,
            threshold: 3,
          ),
          availableExerciseTypes: locked
              ? const []
              : watch
              ? const [SentenceExerciseType.watchAndPickMeaning]
              : const [SentenceExerciseType.arrangeSigns],
          progress: meaningCorrect == null
              ? null
              : SentenceProgressInfo(
                  seen: true,
                  meaningCorrect: meaningCorrect,
                  orderCorrect: false,
                  attempts: 1,
                  firstTryCorrect: meaningCorrect ? 1 : 0,
                  nextReviewAt: null,
                ),
          videoUrl: locked ? null : kSentenceVideoUrl1,
        );

        final picked = pickPracticeSentenceUnits([
          unit(1, locked: true),
          unit(2, meaningCorrect: true),
          unit(3, watch: false),
          unit(4, meaningCorrect: false),
          unit(5, meaningCorrect: false),
          unit(6, meaningCorrect: true),
          unit(7, meaningCorrect: false),
          unit(8, meaningCorrect: false),
        ]);
        expect(picked.map((u) => u.order).toList(), [4, 5, 7, 8, 2]);
        expect(pickPracticeSentenceUnits([unit(1, locked: true)]), isEmpty);
      },
    );
  });
}

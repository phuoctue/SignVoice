import 'package:sign_voice/services/sign_ai/speech_input.dart';

import 'dart:io';

import 'package:flutter/services.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/speech/speech_screens.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/widgets/load_error_notice.dart';
import 'package:sign_voice/l10n/localized_error.dart';
import 'package:sign_voice/services/user/avatar_picker.dart';
import 'package:sign_voice/core/app_state.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() => initializeDateFormatting());
  final en = lookupAppLocalizations(const Locale('en'));
  test(
    'picker emits typed failures for oversized and unsupported files',
    () async {
      final directory = await Directory.systemTemp.createTemp(
        'signvoice-avatar-',
      );
      final file = File('${directory.path}/image');
      const channel = MethodChannel('plugins.flutter.io/image_picker');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (_) async => file.path);
      addTearDown(() async {
        messenger.setMockMethodCallHandler(channel, null);
        await file.delete();
        await directory.delete();
      });
      await file.writeAsBytes(List.filled(73 * 1024, 0));
      await expectLater(
        pickAvatarImage(maxBytes: 72 * 1024),
        throwsA(
          isA<AvatarPickerException>()
              .having((e) => e.failure, 'failure', AvatarPickerFailure.tooLarge)
              .having((e) => e.maxBytes, 'limit', 72 * 1024),
        ),
      );
      await file.writeAsBytes(List.filled(12, 0));
      await expectLater(
        pickAvatarImage(),
        throwsA(
          isA<AvatarPickerException>().having(
            (e) => e.failure,
            'failure',
            AvatarPickerFailure.unsupportedFormat,
          ),
        ),
      );
    },
  );
  test('library totals and streak units follow the locale', () {
    final vi = lookupAppLocalizations(const Locale('vi'));
    expect(en.restP0P1P2SignsP3(1, 20, 1234, ''), '1–20 / 1,234 signs');
    expect(vi.restP0P1P2SignsP3(1, 20, 1234, ''), '1–20 / 1.234 ký hiệu');
    for (final count in [0, 1, 2]) {
      expect(en.restStreakDayUnit(count), count == 1 ? 'day' : 'days');
      expect(vi.restStreakDayUnit(count), 'ngày');
    }
  });
  test('avatar errors localize the actual size limit without raw failures', () {
    final vi = lookupAppLocalizations(const Locale('vi'));
    for (final kb in [72, 512]) {
      final failure = AvatarPickerException(
        AvatarPickerFailure.tooLarge,
        maxBytes: kb * 1024,
      );
      expect(
        localizedAvatarError(en, failure),
        'Choose an image smaller than $kb KB.',
      );
      expect(localizedAvatarError(vi, failure), 'Chọn ảnh nhỏ hơn $kb KB.');
    }
    expect(
      localizedAvatarError(
        en,
        const AvatarPickerException(AvatarPickerFailure.unsupportedFormat),
      ),
      en.restChooseAJpgPngOrWebpImage,
    );
    expect(
      localizedAvatarError(en, StateError('private raw error')),
      en.restUnableToChooseAnImagePleaseRetry,
    );
  });
  test(
    'conversation dates follow English order while Vietnamese stays unchanged',
    () {
      final item = Conversation(
        id: 'test',
        content: '',
        createdAt: DateTime(2025, 12, 3, 14, 5),
        direction: ConversationDirection.text,
      );
      expect(item.timeForLocale('en'), '14:05 • 12/3/2025');
      expect(item.timeForLocale('vi'), '14:05 • 03/12');
      expect(item.time, item.timeForLocale('vi'));
    },
  );
  for (final count in [0, 1, 2]) {
    test('English counts agree for $count', () {
      final word = count == 1 ? 'word' : 'words';
      final day = count == 1 ? 'day' : 'days';
      final sign = count == 1 ? 'sign' : 'signs';
      expect(en.restP0WordsDueForReview(count), '$count $word due for review');
      expect(en.restP0DaysAgo(count), '$count $day ago');
      expect(en.restAddP0Signs(count), 'Add $count $sign');
      expect(
        en.restP0SignsP1Saves(count, count),
        '$count $sign · $count ${count == 1 ? 'save' : 'saves'}',
      );
    });
  }
  test('English speech errors retain the recovery for their cause', () {
    expect(
      microphoneRecoveryMessage(
        'Changed Vietnamese copy',
        errorCode: SpeechInputError.network,
        locale: 'en',
      ),
      contains('Internet'),
    );
    expect(
      microphoneRecoveryMessage(
        'Changed Vietnamese copy',
        errorCode: SpeechInputError.noSpeech,
        locale: 'en',
      ),
      contains('No speech'),
    );
    expect(
      microphoneRecoveryMessage(
        'Changed Vietnamese copy',
        errorCode: SpeechInputError.notAvailable,
        locale: 'en',
      ),
      contains('not available'),
    );
    expect(
      microphoneRecoveryMessage('unknown raw failure', locale: 'en'),
      isNot(contains('permission')),
    );
  });
  testWidgets('load notice retains an already localized error', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: LoadErrorNotice(error: en.networkError, onRetry: () {}),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text(en.networkError), findsOneWidget);
  });
}

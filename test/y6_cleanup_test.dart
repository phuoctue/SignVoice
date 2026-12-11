import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/features/profile/account_data_actions.dart';
import 'package:sign_voice/services/user/data_export.dart';
import 'package:sign_voice/services/user/user_data_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/widgets/load_error_notice.dart';

class _Export extends UserDataService {
  @override
  Future<UserRecord> exportData({Future<void>? abortTrigger}) async => {
    'profile': {'displayName': 'QA'},
  };
}

void main() {
  for (final locale in ['en', 'vi']) {
    testWidgets('$locale export localizes structured save and share outcomes', (
      tester,
    ) async {
      final copy = lookupAppLocalizations(Locale(locale));
      final state = AppState(service: _Export())
        ..bindAccount('qa', asGuest: false);
      addTearDown(state.dispose);
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            locale: Locale(locale),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: Scaffold(
              body: SingleChildScrollView(
                child: AccountDataActions(
                  saveFile: (_) async =>
                      const DataExportResult.saved('/Documents/qa.json'),
                  exportFile: (_) async => const DataExportResult.shared(),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text(copy.restSaveJSONFile));
      await tester.pumpAndSettle();
      expect(
        find.text(copy.restJsonFileSavedP0('/Documents/qa.json')),
        findsOneWidget,
      );
      await tester.tap(find.text(copy.restExportPersonalData));
      await tester.pumpAndSettle();
      expect(
        find.text(copy.restJsonSharingOpenedChooseAnAppToShare),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('About uses the configured build version', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const AboutScreen(),
      ),
    );
    await tester.pumpAndSettle();
    const version = String.fromEnvironment(
      'FLUTTER_BUILD_NAME',
      defaultValue: '1.0.0',
    );
    expect(find.text('Version $version'), findsOneWidget);
  });
  test('conversation exposes recency independently of display copy', () {
    final now = DateTime.now();
    Conversation item(DateTime date) => Conversation(
      id: 'c',
      content: '',
      createdAt: date,
      direction: ConversationDirection.text,
    );
    expect(item(now).isRecent, isTrue);
    expect(item(now.subtract(const Duration(minutes: 2))).isRecent, isFalse);
  });
  testWidgets('Vietnamese-only admin notice overrides an English account', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: LoadErrorNotice(
            locale: const Locale('vi'),
            error: ApiException(code: 'NETWORK_ERROR', message: 'private'),
            cached: true,
            onRetry: () {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final vi = lookupAppLocalizations(const Locale('vi'));
    expect(find.text(vi.retry), findsOneWidget);
    expect(find.textContaining(vi.restCachedData), findsOneWidget);
    expect(find.text('Retry'), findsNothing);
    expect(find.textContaining('private'), findsNothing);
  });
}

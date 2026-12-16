import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:sign_voice/features/profile/session_format.dart';
import 'package:sign_voice/l10n/app_localizations_en.dart';
import 'package:sign_voice/l10n/app_localizations_vi.dart';

void main() {
  test('shipped catalogs have matching keys and placeholder contracts', () {
    Map<String, dynamic> read(String locale) =>
        jsonDecode(File('lib/l10n/app_$locale.arb').readAsStringSync())
            as Map<String, dynamic>;
    final vi = read('vi'), en = read('en');
    final keys = vi.keys.where((key) => !key.startsWith('@')).toSet();
    expect(en.keys.where((key) => !key.startsWith('@')).toSet(), keys);
    for (final obsolete in [
      'highContrast',
      '@highContrast',
      'restDisableHighContrast',
      'restEnableHighContrast',
    ]) {
      expect(vi.containsKey(obsolete), isFalse, reason: 'vi.$obsolete');
      expect(en.containsKey(obsolete), isFalse, reason: 'en.$obsolete');
    }
    for (final key in keys) {
      expect((en[key] as String).trim(), isNotEmpty, reason: key);
      final viParams = (vi['@$key'] as Map?)?['placeholders'] ?? {};
      final enParams = (en['@$key'] as Map?)?['placeholders'] ?? {};
      expect(enParams, viParams, reason: key);
      for (final param in (viParams as Map).keys) {
        final token = RegExp('\\{$param(?:\\}|,)');
        expect(
          token.hasMatch(en[key] as String),
          isTrue,
          reason: '$key.$param en',
        );
        expect(
          token.hasMatch(vi[key] as String),
          isTrue,
          reason: '$key.$param vi',
        );
      }
    }
  });

  test(
    'generated placeholders and plurals format values in both languages',
    () {
      final en = AppLocalizationsEn(), vi = AppLocalizationsVi();
      expect(en.fontSizeValue(24, 150), '24px (150%)');
      expect(vi.fontSizeValue(24, 150), '24px (150%)');
      expect(en.historySummary(1, 20), '1 record · 20 items/page');
      expect(en.historySummary(1200, 20), '1,200 records · 20 items/page');
      expect(vi.historySummary(1200, 20), '1.200 bản ghi · 20 mục/trang');
    },
  );

  test(
    'session dates use UI locale without changing the local instant',
    () async {
      await initializeDateFormatting();
      const date = '2026-12-11T13:05:00';
      expect(formatSessionTime(date), '11/12/2026 · 13:05');
      expect(formatSessionTime(date, locale: 'en'), '12/11/2026 13:05');
    },
  );
}

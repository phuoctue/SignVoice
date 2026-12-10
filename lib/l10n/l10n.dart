import 'package:flutter/widgets.dart';

import 'app_localizations.dart';
export 'app_localizations.dart';

extension SignVoiceLocalizations on BuildContext {
  AppLocalizations get l10n =>
      Localizations.of<AppLocalizations>(this, AppLocalizations) ??
      lookupAppLocalizations(const Locale('vi'));
}

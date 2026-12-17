import 'package:flutter/material.dart';

import 'app.dart';
import 'core/app_state.dart';
import 'services/user/user_data_service.dart';
import 'services/user/guest_preferences.dart';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'services/notifications/notification_background.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (defaultTargetPlatform == TargetPlatform.android) {
    FirebaseMessaging.onBackgroundMessage(handleBackgroundPush);
  }
  await GuestPreferences.restore();
  final state = AppState(service: StartupUserDataService());
  await state.restoreLocale();
  await state.restoreAppearance();
  runApp(SignVoiceApp(state: state, enableLibraryUpdates: true));
}

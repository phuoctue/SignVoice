import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api_config.dart';
import 'notification_destination.dart';

Uri? notificationWebsiteUri(
  String route, {
  String languageCode = 'vi',
  Uri? origin,
}) {
  if (!route.startsWith('/app/') || !isNotificationDestination(route)) {
    return null;
  }
  final target = (origin ?? Uri.base.resolve(ApiConfig.baseUrl)).resolve(
    '${languageCode == 'en' ? '/en' : ''}$route',
  );
  if (target.scheme != 'http' && target.scheme != 'https') return null;
  return RegExp(r'^/app/tu-dien/bo-suu-tap/[a-f0-9]{24}$').hasMatch(route)
      ? target.replace(fragment: 'collection-grants-title')
      : target;
}

Future<void> openNotificationRoute(
  NavigatorState navigator,
  String route, {
  String languageCode = 'vi',
}) async {
  final website = notificationWebsiteUri(route, languageCode: languageCode);
  if (website != null) {
    if (!await launchUrl(website, mode: LaunchMode.externalApplication)) {
      throw StateError('Unable to open notification destination');
    }
  } else {
    await navigator.pushNamed(
      isNotificationDestination(route) ? route : '/notifications',
    );
  }
}

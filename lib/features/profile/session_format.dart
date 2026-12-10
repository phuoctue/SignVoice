import 'package:intl/intl.dart';

import '../../l10n/l10n.dart';

import 'package:flutter/widgets.dart';

String maskSessionIp(String? raw) {
  // A proxied request may store a comma-separated forwarded list; the first
  // entry is the client address.
  final value = (raw ?? '')
      .split(',')
      .first
      .trim()
      .replaceFirst(RegExp(r'^::ffff:', caseSensitive: false), '');
  if (RegExp(r'^(?:\d{1,3}\.){3}xxx$').hasMatch(value) &&
      value.split('.').take(3).every((part) => int.parse(part) <= 255)) {
    return value;
  }
  if (RegExp(r'^(?:\d{1,3}\.){3}\d{1,3}$').hasMatch(value) &&
      value.split('.').every((part) => int.parse(part) <= 255)) {
    return '${value.split('.').take(3).join('.')}.xxx';
  }
  if (RegExp(r'^[a-f0-9:]+$', caseSensitive: false).hasMatch(value) &&
      value.contains(':')) {
    return '${value.split(':').take(2).join(':')}:…';
  }
  return '';
}

final _uaMarkerPattern = RegExp(
  r'Mozilla/|AppleWebKit|Gecko/|Chrome/|Safari/|Firefox/|Edg/',
  caseSensitive: false,
);

/// Shortens long raw User-Agent strings into a compact "Thiết bị · Trình duyệt" label.
String formatDeviceLabel(String? raw, {String locale = 'vi'}) {
  final copy = lookupAppLocalizations(Locale(locale));
  final value = (raw ?? '').trim();
  if (value.isEmpty) return copy.unknownDevice;
  if (!_uaMarkerPattern.hasMatch(value)) return value;

  final os = RegExp(r'iPhone', caseSensitive: false).hasMatch(value)
      ? 'iPhone'
      : RegExp(r'iPad', caseSensitive: false).hasMatch(value)
      ? 'iPad'
      : RegExp(r'Android', caseSensitive: false).hasMatch(value)
      ? 'Android'
      : RegExp(r'Windows', caseSensitive: false).hasMatch(value)
      ? 'Windows'
      : RegExp(r'Mac OS X|Macintosh', caseSensitive: false).hasMatch(value)
      ? 'macOS'
      : RegExp(r'Linux|X11', caseSensitive: false).hasMatch(value)
      ? 'Linux'
      : '';

  final browser =
      RegExp(r'EdgA?|EdgiOS|Edge/', caseSensitive: false).hasMatch(value)
      ? 'Edge'
      : RegExp(r'OPR/|Opera', caseSensitive: false).hasMatch(value)
      ? 'Opera'
      : RegExp(r'FxiOS|Firefox/', caseSensitive: false).hasMatch(value)
      ? 'Firefox'
      : RegExp(r'CriOS|Chrome/', caseSensitive: false).hasMatch(value)
      ? 'Chrome'
      : RegExp(r'Safari/', caseSensitive: false).hasMatch(value)
      ? 'Safari'
      : '';

  if (os.isNotEmpty && browser.isNotEmpty) return '$os · $browser';
  if (os.isNotEmpty) return os;
  if (browser.isNotEmpty) return browser;
  return value;
}

/// Formats an ISO timestamp into readable local date and 24-hour time.
String formatSessionTime(String? raw, {String locale = 'vi'}) {
  final value = (raw ?? '').trim();
  if (value.isEmpty) return '';
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  final date = parsed.toLocal();
  if (locale == 'vi') {
    return DateFormat('dd/MM/yyyy · HH:mm', locale).format(date);
  }
  return DateFormat.yMd(locale).add_Hm().format(date);
}

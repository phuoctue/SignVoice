import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

class GuestPreferences {
  static const key = 'guest_pending_preferences_v1';
  static const themeFields = {
    'theme',
    'themeKey',
    'themeMode',
    'backgroundMotion',
  };
  static const fields = {
    'language',
    'fontSize',
    'speechSpeed',
    'speechPitch',
    'autoSpeak',
  };
  static Map<String, dynamic> _pending = {};
  static Future<void> _queue = Future<void>.value();
  static Map<String, dynamic> peek() => Map.of(_pending);
  static Future<Map<String, dynamic>> read() async => Map.of(_pending);
  static Future<void> restore() async {
    _pending = {};
    try {
      final raw = (await SharedPreferences.getInstance()).getString(key);
      if (raw == null) return;
      final value = jsonDecode(raw);
      if (value is! Map) return;
      _pending = {
        for (final field in fields)
          if (value.containsKey(field)) field: value[field],
      };
      if (value.keys.any(themeFields.contains)) {
        await consume({});
      }
    } catch (_) {
      _pending = {};
    }
  }

  static Future<void> save(
    Map<String, dynamic> changes, {
    bool Function()? shouldWrite,
  }) {
    final result = Completer<void>();
    _queue = _queue.then((_) async {
      try {
        if (shouldWrite != null && !shouldWrite()) {
          result.complete();
          return;
        }
        final prefs = await SharedPreferences.getInstance();
        if (shouldWrite != null && !shouldWrite()) {
          result.complete();
          return;
        }
        final next = {...await read(), ...changes};
        if (shouldWrite != null && !shouldWrite()) {
          result.complete();
          return;
        }
        await prefs.setString(key, jsonEncode(next));
        _pending = next;
        result.complete();
      } catch (error, stack) {
        result.completeError(error, stack);
      }
    });
    return result.future;
  }

  static Future<void> consume(Map<String, dynamic> applied) {
    final result = Completer<void>();
    _queue = _queue.then((_) async {
      try {
        final prefs = await SharedPreferences.getInstance();
        final remaining = await read();
        remaining.removeWhere((key, value) => applied[key] == value);
        if (remaining.isEmpty) {
          await prefs.remove(key);
        } else {
          await prefs.setString(key, jsonEncode(remaining));
        }
        _pending = remaining;
        result.complete();
      } catch (error, stack) {
        result.completeError(error, stack);
      }
    });
    return result.future;
  }
}

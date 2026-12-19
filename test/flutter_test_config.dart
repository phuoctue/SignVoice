import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_test/flutter_test.dart';

final class _TestIOOverrides extends IOOverrides {
  _TestIOOverrides(this.temporary);
  final Directory temporary;

  @override
  Directory getSystemTempDirectory() => temporary;
}

Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  if (kIsWeb) {
    await testMain();
    return;
  }
  // ApiClient also opens the default offline store: each test file owns its disk.
  final temporary = Directory.systemTemp.createTempSync('signvoice-test-');
  final previous = IOOverrides.current;
  // The runner executes test bodies outside the zone that registers them.
  IOOverrides.global = _TestIOOverrides(temporary);
  tearDownAll(() async {
    IOOverrides.global = previous;
    await temporary.delete(recursive: true);
  });
  await testMain();
}

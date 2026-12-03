import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  // Run fresh native testers so no static token cache or store survives a kill.
  for (final point in [
    'refresh-pending',
    'access-token',
    'logout-http',
    'owner-read',
    'session-write',
    'authentication-check',
    'initialize-1',
    'initialize-2',
    'recover-purges',
    'purge-complete',
    'manifest-write',
    'manifest-rename',
    'credentials-clear',
    'completed',
  ]) {
    test('logout kill/restart at $point never restores private data', () async {
      final root = await Directory.systemTemp.createTemp('v90-$point-');
      addTearDown(() => root.delete(recursive: true));
      final executable = Platform.resolvedExecutable.replaceAll('\\', '/');
      final flutter = executable.substring(
        0,
        executable.indexOf('/bin/cache/'),
      );
      Future<ProcessResult> run(String mode) => Process.run(
        '$flutter/bin/cache/dart-sdk/bin/dart${Platform.isWindows ? '.exe' : ''}',
        [
          '$flutter/bin/cache/flutter_tools.snapshot',
          'test',
          '--no-pub',
          '--concurrency=1',
          '--reporter=expanded',
          'test/support/v90_crash_probe.dart',
        ],
        environment: {
          'V90_ROOT': root.path,
          'V90_POINT': point,
          'V90_MODE': mode,
        },
      );
      final seed = await run('seed');
      expect(seed.exitCode, isNot(0), reason: '${seed.stdout}\n${seed.stderr}');
      final checkpointFile = File('${root.path}/checkpoint.json');
      expect(
        checkpointFile.existsSync(),
        isTrue,
        reason: 'Seed failed before kill point: ${seed.stdout}\n${seed.stderr}',
      );
      final checkpoint = jsonDecode(checkpointFile.readAsStringSync());
      expect(checkpoint['point'], point);
      // The exited child must be gone before recovery starts.
      expect(
        Process.killPid(checkpoint['pid'] as int, ProcessSignal.sigterm),
        isFalse,
      );
      final recovery = await run('recover');
      expect(
        recovery.exitCode,
        0,
        reason: '${recovery.stdout}\n${recovery.stderr}',
      );
    }, timeout: const Timeout(Duration(minutes: 4)));
  }
}

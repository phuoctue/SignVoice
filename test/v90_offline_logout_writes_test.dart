import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';

class PausedInitializeStore extends OfflineTopicStore {
  PausedInitializeStore({required super.directory});
  Completer<void>? entered;
  final release = Completer<void>();

  @override
  Future<void> initialize({bool purgeWithoutSession = false}) async {
    await super.initialize(purgeWithoutSession: purgeWithoutSession);
    if (entered != null) {
      entered!.complete();
      await release.future;
    }
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'logout fences queued progress for an owner with no persisted data',
    () async {
      SharedPreferences.setMockInitialValues({'user_id': 'alice'});
      FlutterSecureStorage.setMockInitialValues({
        'access_token': 'old',
        'refresh_token': 'old-r',
      });
      final root = await Directory.systemTemp.createTemp('v90-late-progress-');
      addTearDown(() => root.delete(recursive: true));
      final store = PausedInitializeStore(directory: root);
      addTearDown(store.dispose);
      await store.initialize();
      store.entered = Completer<void>();
      final pending = store.enqueue(
        offlineOwner('alice'),
        'late',
        '/practice',
        {},
      );
      final rejected = expectLater(pending, throwsStateError);
      await store.entered!.future;
      store.recordLogout();
      await store.recoverPurges();
      store.release.complete();
      await rejected;
      final disk = jsonDecode(
        await File('${root.path}/index.json').readAsString(),
      );
      expect(disk['topics'], isEmpty);
      expect(disk['queue'], isEmpty);
    },
  );
}

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
// crypto is already locked in the installed dependency tree; no package change.
// ignore: depend_on_referenced_packages
import 'package:crypto/crypto.dart' as crypto;

import '../api/api_config.dart';
import '../api/api_exception.dart';

String offlineAssetUrl(String value) => Uri.base
    .resolve(ApiConfig.baseUrl)
    .resolve(ApiConfig.mediaUrl(value))
    .toString();

/// Android keeps downloads in private files, outside the disposable media cache.
/// File names are encoded keys; downloaded URLs never become filesystem paths.
class OfflineTopicStore extends ChangeNotifier {
  OfflineTopicStore({Directory? directory, this.maxBytes = 500 * 1024 * 1024})
    : directory =
          directory ??
          Directory(
            Platform.isAndroid
                ? '${Directory.systemTemp.parent.path}/files/signvoice-offline-v1'
                : '${Directory.systemTemp.path}/signvoice-offline-v1',
          );
  static final instance = OfflineTopicStore();
  final Directory directory;
  final int maxBytes;
  Map<String, dynamic> _data = {
    'topics': <String, dynamic>{},
    'assets': <String, dynamic>{},
    'queue': <dynamic>[],
  };
  Future<void>? _ready;
  Future<void> _writes = Future.value();
  final _syncing = <String, Future<void>>{};
  final _enqueuing = <String, ({String payload, Future<void> saved})>{};
  final _ownerEpochs = <String, int>{};
  final _revokedOwners = <String>{};
  int ownerEpoch(String owner) => _ownerEpochs[owner] ?? 0;
  void checkOwner(String owner, int epoch) {
    if (_revokedOwners.contains(owner) || ownerEpoch(owner) != epoch) {
      throw StateError('Phiên tải ngoại tuyến đã kết thúc.');
    }
  }

  void activateOwner(String owner) => _revokedOwners.remove(owner);

  Future<void> purgeOwner(String owner) async {
    _ownerEpochs[owner] = ownerEpoch(owner) + 1;
    _revokedOwners.add(owner);
    notifyListeners();
    await initialize();
    await _persist((data) {
      (data['topics'] as Map).removeWhere(
        (_, topic) => topic['owner'] == owner,
      );
      (data['queue'] as List).removeWhere((event) => event['owner'] == owner);
    });
  }

  bool offline = false;
  bool? online;
  final protectedAssets = <String>{};
  String? syncError;
  Map<String, dynamic> get _assets => _data['assets'] as Map<String, dynamic>;
  Map<String, dynamic> get _topics => _data['topics'] as Map<String, dynamic>;
  List<dynamic> get _queue => _data['queue'] as List<dynamic>;
  int get usedBytes => _assets.values.fold(0, (n, a) => n + (a['size'] as int));
  bool containsAsset(String key) => _assets.containsKey(key);
  String _encode(String key) =>
      base64Url.encode(utf8.encode(key)).replaceAll('=', '');
  String _topicKey(String owner, String id) => '$owner:$id';
  File assetFile(String key) => File(
    '${directory.path}/${_checksum(utf8.encode(key)).toRadixString(16)}-${_encode(key).substring(_encode(key).length > 120 ? _encode(key).length - 120 : 0)}.asset',
  );
  Future<void> initialize() => _ready ??= _initialize();
  Future<void> _initialize() async {
    await directory.create(recursive: true);
    final index = File('${directory.path}/index.json');
    if (await index.exists()) {
      // Keep unreadable state intact: never silently discard pending progress.
      final candidate = Map<String, dynamic>.from(
        jsonDecode(await index.readAsString()) as Map,
      );
      if (candidate['topics'] is! Map ||
          candidate['assets'] is! Map ||
          candidate['queue'] is! List) {
        throw const FormatException('Offline manifest unavailable');
      }
      _data = candidate;
    }
    final known = _assets.keys
        .map((key) => assetFile(key).absolute.uri.normalizePath())
        .toSet();
    await for (final file in directory.list(followLinks: false)) {
      if (file is File &&
          (file.path.endsWith('.part') ||
              file.path.endsWith('.asset') &&
                  !known.contains(file.absolute.uri.normalizePath()))) {
        await file.delete();
      }
    }
  }

  Future<void> _persist([
    FutureOr<void> Function(Map<String, dynamic>)? update,
  ]) {
    final result = _writes.then((_) async {
      final candidate = Map<String, dynamic>.from(
        jsonDecode(jsonEncode(_data)) as Map,
      );
      if (update != null) await update(candidate);
      final temporary = File('${directory.path}/index.next');
      await temporary.writeAsString(jsonEncode(candidate), flush: true);
      await temporary.rename('${directory.path}/index.json');
      if (update != null) _data = candidate;
      notifyListeners();
    });
    _writes = result.catchError((Object _) {});
    return result;
  }

  // FNV-1a plus stored length detects local disk corruption; transport length is
  // checked separately before a download becomes available.
  int _checksum(List<int> bytes) {
    var hash = 0x811c9dc5;
    for (final byte in bytes) {
      hash = ((hash ^ byte) * 0x01000193) & 0xffffffff;
    }
    return hash;
  }

  Future<Uint8List?> readAsset(
    String key, {
    String? revision,
    String? expectedHash,
  }) async {
    await initialize();
    final metadata = _assets[key];
    if (metadata == null) return null;
    if (revision != null && metadata['revision'] != revision) return null;
    try {
      final bytes = await assetFile(key).readAsBytes();
      if (bytes.length != metadata['size'] ||
          _checksum(bytes) != metadata['hash'] ||
          !matchesHash(bytes, expectedHash)) {
        return null;
      }
      return bytes;
    } on FileSystemException {
      return null;
    }
  }

  static bool matchesHash(List<int> bytes, String? expected) =>
      expected == null || crypto.sha256.convert(bytes).toString() == expected;

  Future<void> saveAsset(
    String key,
    Uint8List bytes, {
    String? revision,
  }) async {
    await initialize();
    if (bytes.isEmpty || bytes.length > maxBytes) {
      throw StateError('Tệp vượt giới hạn lưu trữ.');
    }
    await makeRoom(bytes.length - ((_assets[key]?['size'] as int?) ?? 0));
    final temporary = File('${assetFile(key).path}.part');
    await temporary.writeAsBytes(bytes, flush: true);
    await temporary.rename(assetFile(key).path);
    await _persist((data) {
      (data['assets'] as Map)[key] = {
        'size': bytes.length,
        'hash': _checksum(bytes),
        'revision': ?revision,
      };
    });
  }

  List<Map<String, dynamic>> topics(String owner) => _topics.entries
      .where(
        (e) => !_revokedOwners.contains(owner) && e.value['owner'] == owner,
      )
      .map((e) => Map<String, dynamic>.from(e.value as Map))
      .toList();
  Future<void> saveTopic(
    String owner,
    String id,
    Map<String, dynamic> metadata,
    List<Map<String, dynamic>> words,
    List<String> assets, {
    Map<String, dynamic>? policy,
  }) async {
    final epoch = ownerEpoch(owner);
    await initialize();
    final topic = {
      'id': id,
      'owner': owner,
      'metadata': metadata,
      'words': words,
      'assets': assets,
      'policy': policy,
      'revision': _checksum(utf8.encode(jsonEncode([metadata, words])))
          .toRadixString(16),
      'accessed': DateTime.now().millisecondsSinceEpoch,
    };
    await _persist((data) {
      checkOwner(owner, epoch);
      (data['topics'] as Map)[_topicKey(owner, id)] = topic;
    });
  }

  Future<Map<String, dynamic>?> topic(String owner, String id) async {
    final epoch = ownerEpoch(owner);
    await initialize();
    if (_revokedOwners.contains(owner)) return null;
    final value = _topics[_topicKey(owner, id)];
    if (value == null) return null;
    for (final asset in value['assets'] as List) {
      if (await readAsset(asset as String) == null) return null;
    }
    try {
      await _persist((data) {
        checkOwner(owner, epoch);
        (data['topics'] as Map)[_topicKey(owner, id)]?['accessed'] =
            DateTime.now().millisecondsSinceEpoch;
      });
    } on FileSystemException {
      // LRU bookkeeping must not prevent reading intact downloaded lessons.
    }
    checkOwner(owner, epoch);
    return Map<String, dynamic>.from(jsonDecode(jsonEncode(value)) as Map);
  }

  Future<void> deleteTopic(String owner, String id) async {
    await initialize();
    await _persist((data) async {
      (data['topics'] as Map).remove(_topicKey(owner, id));
      await _removeUnused(data);
    });
  }

  Future<void> _removeUnused(Map<String, dynamic> data) async {
    final assets = data['assets'] as Map;
    final topics = data['topics'] as Map;
    final retained = {
      ...protectedAssets,
      ...topics.values.expand((t) => t['assets'] as List),
    };
    for (final key in assets.keys.toList()) {
      if (retained.contains(key)) continue;
      final file = assetFile(key);
      if (await file.exists()) await file.delete();
      assets.remove(key);
    }
  }

  Future<void> makeRoom(int bytes) async {
    await initialize();
    if (bytes > maxBytes) throw StateError('Chủ đề vượt giới hạn lưu trữ.');
    await _persist((data) async {
      final topics = data['topics'] as Map;
      int size() => (data['assets'] as Map).values.fold<int>(
        0,
        (n, a) => n + (a['size'] as int),
      );
      final oldest = topics.entries.toList()
        ..sort(
          (a, b) => (a.value['accessed'] as int).compareTo(
            b.value['accessed'] as int,
          ),
        );
      for (final entry in oldest) {
        if (size() + bytes <= maxBytes) break;
        if ((entry.value['assets'] as List).any(protectedAssets.contains)) {
          continue;
        }
        topics.remove(entry.key);
        await _removeUnused(data);
      }
      // Orphan assets are resumable checkpoints. Drop them only under pressure.
      if (size() + bytes > maxBytes) await _removeUnused(data);
      if (size() + bytes > maxBytes) {
        throw StateError(
          'Không đủ dung lượng. Hãy xóa một chủ đề rồi thử lại.',
        );
      }
    });
  }

  List<Map<String, dynamic>> pending(String owner) => _queue
      .where((e) => !_revokedOwners.contains(owner) && e['owner'] == owner)
      .map((e) => Map<String, dynamic>.from(e as Map))
      .toList();
  Future<void> enqueue(
    String owner,
    String id,
    String path,
    Map<String, dynamic> body,
  ) async {
    final epoch = ownerEpoch(owner);
    await initialize();
    checkOwner(owner, epoch);
    final key = _topicKey(owner, id);
    final payload = jsonEncode([path, body]);
    final inflight = _enqueuing[key];
    if (inflight != null) {
      if (inflight.payload != payload) {
        throw StateError('Mã kết quả đã được sử dụng.');
      }
      return inflight.saved;
    }
    final old = _queue
        .where((e) => e['owner'] == owner && e['id'] == id)
        .firstOrNull;
    if (old != null) {
      if (old['path'] != path || jsonEncode(old['body']) != jsonEncode(body)) {
        throw StateError('Mã kết quả đã được sử dụng.');
      }
      return;
    }
    final event = {
      'owner': owner,
      'id': id,
      'path': path,
      'body': jsonDecode(jsonEncode(body)),
      // Retain lesson order even if its downloaded files are later evicted.
      'order': _cameraOrder(owner, path, body['entryId']),
    };
    final saved = _persist((data) {
      checkOwner(owner, epoch);
      (data['queue'] as List).add(event);
    });
    _enqueuing[key] = (payload: payload, saved: saved);
    try {
      await saved;
    } finally {
      if (identical(_enqueuing[key]?.saved, saved)) _enqueuing.remove(key);
    }
  }

  int _cameraOrder(String owner, String path, dynamic entryId) {
    final match = RegExp(r'^/learning/topics/([^/]+)/camera-attempts$')
        .firstMatch(path);
    if (match == null) return 0;
    final topic = _topics[_topicKey(owner, match[1]!)];
    if (topic == null) return 0;
    final index = (topic['words'] as List).indexWhere(
      (w) => w['_id'] == entryId,
    );
    return index < 0 ? 0 : index;
  }

  Future<void> sync(
    String owner,
    Future<void> Function(String, Map<String, dynamic>) send,
  ) => _syncing.putIfAbsent(
    owner,
    () => _sync(owner, send).whenComplete(() {
      _syncing.remove(owner);
    }),
  );
  Future<void> discardConflict(String owner, String id) async {
    await initialize();
    await _persist(
      (data) => (data['queue'] as List).removeWhere(
        (e) => e['owner'] == owner && e['id'] == id && e['conflict'] == true,
      ),
    );
  }

  Future<void> _sync(
    String owner,
    Future<void> Function(String, Map<String, dynamic>) send,
  ) async {
    final epoch = ownerEpoch(owner);
    await initialize();
    checkOwner(owner, epoch);
    final events = pending(owner);
    // Camera gates must reach the server before practice promotion requests.
    final cameras = events
        .where((e) => (e['path'] as String).endsWith('/camera-attempts'))
        .toList();
    cameras.sort((a, b) {
      final topic = (a['path'] as String).compareTo(b['path'] as String);
      if (topic != 0) return topic;
      final order = ((a['order'] as int?) ?? 0).compareTo(
        (b['order'] as int?) ?? 0,
      );
      return order != 0
          ? order
          : events.indexOf(a).compareTo(events.indexOf(b));
    });
    final ordered = [
      ...cameras,
      ...events.where(
        (e) => !(e['path'] as String).endsWith('/camera-attempts'),
      ),
    ];
    for (final event in ordered) {
      checkOwner(owner, epoch);
      try {
        await send(
          event['path'] as String,
          Map<String, dynamic>.from(event['body'] as Map),
        );
        checkOwner(owner, epoch);
      } on ApiException catch (error) {
        checkOwner(owner, epoch);
        if ([400, 404, 409, 410, 422].contains(error.statusCode)) {
          await _persist((data) {
            checkOwner(owner, epoch);
            final retained = (data['queue'] as List).firstWhere(
              (e) => e['owner'] == owner && e['id'] == event['id'],
            );
            retained['conflict'] = true;
          });
        }
        rethrow;
      }
      await _persist((data) {
        checkOwner(owner, epoch);
        (data['queue'] as List).removeWhere(
          (e) => e['owner'] == owner && e['id'] == event['id'],
        );
      });
    }
  }

  void setOffline(bool value) {
    offline = value;
    online = !value;
    notifyListeners();
  }
}

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';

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
    final known = _assets.keys.map((key) => assetFile(key).absolute.uri.normalizePath()).toSet();
    await for (final file in directory.list(followLinks: false)) {
      if (file is File &&
          (file.path.endsWith('.part') ||
          file.path.endsWith('.asset') && !known.contains(file.absolute.uri.normalizePath()))) {
        await file.delete();
      }
    }
  }

  Future<void> _persist() {
    final encoded = jsonEncode(_data);
    final result = _writes.then((_) async {
      final temporary = File('${directory.path}/index.next');
      await temporary.writeAsString(encoded, flush: true);
      await temporary.rename('${directory.path}/index.json');
    });
    _writes = result.catchError((Object _) {});
    notifyListeners();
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

  Future<Uint8List?> readAsset(String key) async {
    await initialize();
    final metadata = _assets[key];
    if (metadata == null) return null;
    try {
      final bytes = await assetFile(key).readAsBytes();
      if (bytes.length != metadata['size'] ||
          _checksum(bytes) != metadata['hash']) {
        return null;
      }
      return bytes;
    } on FileSystemException {
      return null;
    }
  }

  Future<void> saveAsset(String key, Uint8List bytes) async {
    await initialize();
    if (bytes.isEmpty || bytes.length > maxBytes) {
      throw StateError('Tệp vượt giới hạn lưu trữ.');
    }
    await makeRoom(bytes.length - ((_assets[key]?['size'] as int?) ?? 0));
    final temporary = File('${assetFile(key).path}.part');
    await temporary.writeAsBytes(bytes, flush: true);
    await temporary.rename(assetFile(key).path);
    _assets[key] = {'size': bytes.length, 'hash': _checksum(bytes)};
    await _persist();
  }

  List<Map<String, dynamic>> topics(String owner) => _topics.entries
      .where((e) => e.value['owner'] == owner)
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
    await initialize();
    _topics[_topicKey(owner, id)] = {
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
    await _persist();
  }

  Future<Map<String, dynamic>?> topic(String owner, String id) async {
    await initialize();
    final value = _topics[_topicKey(owner, id)];
    if (value == null) return null;
    for (final asset in value['assets'] as List) {
      if (await readAsset(asset as String) == null) return null;
    }
    value['accessed'] = DateTime.now().millisecondsSinceEpoch;
    await _persist();
    return Map<String, dynamic>.from(jsonDecode(jsonEncode(value)) as Map);
  }

  Future<void> deleteTopic(String owner, String id) async {
    await initialize();
    _topics.remove(_topicKey(owner, id));
    await _removeUnused();
    await _persist();
  }

  Future<void> _removeUnused() async {
    final retained = {
      ...protectedAssets,
      ..._topics.values.expand((t) => t['assets'] as List),
    };
    for (final key in _assets.keys.toList()) {
      if (retained.contains(key)) continue;
      final file = assetFile(key);
      if (await file.exists()) await file.delete();
      _assets.remove(key);
    }
  }

  Future<void> makeRoom(int bytes) async {
    if (bytes > maxBytes) throw StateError('Chủ đề vượt giới hạn lưu trữ.');
    final oldest = _topics.entries.toList()
      ..sort(
        (a, b) =>
            (a.value['accessed'] as int).compareTo(b.value['accessed'] as int),
      );
    for (final entry in oldest) {
      if (usedBytes + bytes <= maxBytes) break;
      if ((entry.value['assets'] as List).any(protectedAssets.contains)) {
        continue;
      }
      _topics.remove(entry.key);
      await _removeUnused();
    }
    // Orphan assets are resumable checkpoints. Drop them only under pressure.
    if (usedBytes + bytes > maxBytes) await _removeUnused();
    if (usedBytes + bytes > maxBytes) {
      throw StateError('Không đủ dung lượng. Hãy xóa một chủ đề rồi thử lại.');
    }
    await _persist();
  }

  List<Map<String, dynamic>> pending(String owner) => _queue
      .where((e) => e['owner'] == owner)
      .map((e) => Map<String, dynamic>.from(e as Map))
      .toList();
  Future<void> enqueue(
    String owner,
    String id,
    String path,
    Map<String, dynamic> body,
  ) async {
    await initialize();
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
    _queue.add(event);
    try {
      await _persist();
    } catch (_) {
      _queue.remove(event);
      rethrow;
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
    _queue.removeWhere(
      (e) => e['owner'] == owner && e['id'] == id && e['conflict'] == true,
    );
    await _persist();
  }

  Future<void> _sync(
    String owner,
    Future<void> Function(String, Map<String, dynamic>) send,
  ) async {
    await initialize();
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
      try {
        await send(
          event['path'] as String,
          Map<String, dynamic>.from(event['body'] as Map),
        );
      } on ApiException catch (error) {
        if ([400, 404, 409, 410, 422].contains(error.statusCode)) {
          final retained = _queue.firstWhere(
            (e) => e['owner'] == owner && e['id'] == event['id'],
          );
          retained['conflict'] = true;
          await _persist();
        }
        rethrow;
      }
      _queue.removeWhere((e) => e['owner'] == owner && e['id'] == event['id']);
      await _persist();
    }
  }

  void setOffline(bool value) {
    offline = value;
    online = !value;
    notifyListeners();
  }
}

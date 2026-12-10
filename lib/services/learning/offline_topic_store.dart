import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../storage/secure_token_storage.dart';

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
    'syncMeta': <String, dynamic>{},
  };
  Future<void>? _ready;
  Future<void> _writes = Future.value();
  final _syncing = <String, Future<void>>{};
  final _enqueuing = <String, ({String payload, Future<void> saved})>{};
  final _ownerEpochs = <String, int>{};
  final _revokedOwners = <String>{};
  Future<String?> Function()? _sessionOwner;
  bool Function()? _sessionCurrent;
  String? _readOwner;
  int _authorizationEpoch = 0;
  int _sessionGeneration = -1;
  SharedPreferences? _preferences;
  bool _quarantined = false;
  String get quarantineKey =>
      'offline_quarantine_${crypto.sha256.convert(utf8.encode(directory.absolute.path))}';

  void bindSession(Future<String?> Function() owner, bool Function() current) {
    _sessionOwner = owner;
    _sessionCurrent = current;
    revokeSession();
  }

  void revokeSession() {
    _authorizationEpoch++;
    _readOwner = null;
    notifyListeners();
  }

  void confirmSession(String? owner) {
    if (_readOwner != owner) {
      revokeSession();
    } else {
      notifyListeners();
    }
  }

  bool _canRead(String owner) =>
      _initialized &&
      _readOwner == owner &&
      _sessionGeneration == SecureTokenStorage.offlineSessionGeneration &&
      (_sessionCurrent?.call() ?? true) &&
      !_quarantined &&
      !(_preferences?.containsKey(quarantineKey) ?? true) &&
      !hasPendingPurge &&
      !_revokedOwners.contains(owner);

  Future<String?> _defaultSessionOwner() async {
    final tokens = SecureTokenStorage();
    if (!await tokens.isAuthenticated() ||
        (await tokens.getRefreshToken())?.isNotEmpty != true) {
      return null;
    }
    final id = await tokens.getUserId();
    return id == null || id.isEmpty ? null : '${ApiConfig.baseUrl}:$id';
  }

  Future<void> _quarantine() async {
    _quarantined = true;
    _readOwner = null;
    try {
      _preferences ??= await SharedPreferences.getInstance();
      // Separate platform channel from the filesystem purge journal.
      await _preferences!.setString(quarantineKey, 'all');
    } catch (_) {
      // Absent credentials still deny restart reads if both writes fail.
    }
  }

  Future<void> _authorizeReads({bool startup = false}) async {
    // Keep the verified session readable while its replacement is checked.
    _preferences ??= await SharedPreferences.getInstance();
    final authorizationEpoch = _authorizationEpoch;
    final generation = SecureTokenStorage.offlineSessionGeneration;
    final owner = await (_sessionOwner?.call() ?? _defaultSessionOwner());
    if (authorizationEpoch != _authorizationEpoch ||
        generation != SecureTokenStorage.offlineSessionGeneration) {
      return;
    }
    if (_quarantined ||
        _preferences!.containsKey(quarantineKey) ||
        (owner == null && startup)) {
      try {
        if (_topics.isNotEmpty ||
            _queue.isNotEmpty ||
            _assets.isNotEmpty ||
            _syncMeta.isNotEmpty ||
            _quarantined ||
            _preferences!.containsKey(quarantineKey)) {
          await _persist((data) {
            (data['topics'] as Map).clear();
            (data['queue'] as List).clear();
            (data['assets'] as Map).clear();
            (data['syncMeta'] as Map?)?.clear();
          });
        }
        if (!await _preferences!.remove(quarantineKey)) {
          throw StateError('Offline quarantine could not be cleared.');
        }
        _quarantined = false;
      } catch (_) {
        await _quarantine();
        rethrow;
      }
    }
    if (authorizationEpoch == _authorizationEpoch &&
        generation == SecureTokenStorage.offlineSessionGeneration &&
        (_sessionCurrent?.call() ?? true)) {
      _sessionGeneration = generation;
      _readOwner = owner;
    }
  }

  // Include in-flight owners that have not written their first manifest entry.
  int ownerEpoch(String owner) => _ownerEpochs.putIfAbsent(owner, () => 0);
  void checkOwner(String owner, int epoch) {
    if (_logoutFile.existsSync() ||
        _revokedOwners.contains(owner) ||
        ownerEpoch(owner) != epoch) {
      throw StateError('Phiên tải ngoại tuyến đã kết thúc.');
    }
  }

  bool _initialized = false;
  File _purgeFile(String owner) => File(
    '${directory.path}/${crypto.sha256.convert(utf8.encode(owner))}.purge',
  );
  File get _logoutFile => _purgeFile('');

  void recordLogout() {
    // Identity lookup is async; journal all private data before yielding at all.
    directory.createSync(recursive: true);
    _logoutFile.writeAsStringSync('', flush: true);
    for (final owner in {
      ..._ownerEpochs.keys,
      ..._topics.values.map((t) => t['owner']).whereType<String>(),
      ..._queue.map((e) => e['owner']).whereType<String>(),
    }) {
      _ownerEpochs[owner] = ownerEpoch(owner) + 1;
      _revokedOwners.add(owner);
    }
  }

  bool get hasPendingPurge =>
      directory.existsSync() &&
      directory
          .listSync(followLinks: false)
          .any((f) => f.path.endsWith('.purge'));

  Future<void> activateOwner(String owner) async {
    final epoch = ownerEpoch(owner);
    if (hasPendingPurge) {
      await initialize();
      await recoverPurges();
    }
    if (ownerEpoch(owner) != epoch || hasPendingPurge) {
      throw StateError('Offline cleanup is still pending.');
    }
    _revokedOwners.remove(owner);
  }

  Future<void> purgeOwner(String owner) async {
    _ownerEpochs[owner] = ownerEpoch(owner) + 1;
    _revokedOwners.add(owner);
    notifyListeners();
    try {
      // Flush the tombstone before touching the manifest or clearing credentials.
      directory.createSync(recursive: true);
      _purgeFile(owner).writeAsStringSync(owner, flush: true);
      await initialize();
      await recoverPurges();
    } catch (_) {
      await _quarantine();
      rethrow;
    }
  }

  Future<void>? _recovering;
  Future<void> recoverPurges() {
    if (!hasPendingPurge) return Future.value();
    return _recovering ??= _recoverPurges().whenComplete(() {
      _recovering = null;
    });
  }

  Future<void> _recoverPurges() async {
    await for (final marker in directory.list(followLinks: false)) {
      if (!marker.path.endsWith('.purge')) continue;
      if (marker is! File) {
        throw const FormatException('Offline purge journal unavailable');
      }
      bool matches(String owner) =>
          _purgeFile(owner).absolute.uri.normalizePath() ==
          marker.absolute.uri.normalizePath();
      if (matches('')) {
        await _persist((data) {
          (data['topics'] as Map).clear();
          (data['queue'] as List).clear();
          (data['assets'] as Map).clear();
          (data['syncMeta'] as Map?)?.clear();
        });
        await marker.delete();
        continue;
      }
      String? owner = await marker.readAsString();
      if (owner.isEmpty || !matches(owner)) {
        // The filename still identifies the owner if a crash tore the contents.
        owner = {
          ..._topics.values.map((t) => t['owner']).whereType<String>(),
          ..._queue.map((e) => e['owner']).whereType<String>(),
        }.where(matches).firstOrNull;
        if (owner == null &&
            !RegExp(r'^[a-f0-9]{64}\.purge$')
                .hasMatch(marker.uri.pathSegments.last)) {
          throw const FormatException('Offline purge journal unavailable');
        }
      }
      if (owner != null) _revokedOwners.add(owner);
      await _persist((data) async {
        // A torn marker can outlive a purge that already removed all its data.
        if (owner == null) {
          return;
        }
        (data['topics'] as Map).removeWhere((_, t) => t['owner'] == owner);
        (data['queue'] as List).removeWhere((e) => e['owner'] == owner);
        (data['syncMeta'] as Map?)?.remove(owner);
        for (final asset in (data['assets'] as Map).values) {
          if (asset['owner'] == owner) asset.remove('owner');
        }
        await _removeUnused(data);
      });
      await marker.delete();
    }
  }

  bool offline = false;
  bool? online;
  final protectedAssets = <String>{};
  final _stagedFiles = <String, int>{};
  String? syncError;
  Map<String, dynamic> get _assets => _data['assets'] as Map<String, dynamic>;
  Map<String, dynamic> get _topics => _data['topics'] as Map<String, dynamic>;
  List<dynamic> get _queue => _data['queue'] as List<dynamic>;
  Map<String, dynamic> get _syncMeta =>
      (_data['syncMeta'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
  int get usedBytes => _assets.values.fold(0, (n, a) => n + (a['size'] as int));
  bool containsAsset(String key) => _assets.containsKey(key);
  bool hasTopic(String owner, String id) =>
      _canRead(owner) && _topics.containsKey(_topicKey(owner, id));
  int conflictCount(String owner) => _canRead(owner)
      ? _queue
            .where((e) => e['owner'] == owner && e['conflict'] == true)
            .length
      : 0;
  DateTime? lastSyncedAt(String owner) {
    if (!_canRead(owner)) return null;
    final raw = _syncMeta[owner];
    if (raw is! int || raw <= 0) return null;
    return DateTime.fromMillisecondsSinceEpoch(raw);
  }
  String _encode(String key) =>
      base64Url.encode(utf8.encode(key)).replaceAll('=', '');
  String _topicKey(String owner, String id) => '$owner:$id';
  File assetFile(String key) => _assetFile(key, _assets[key]);
  File _assetFile(String key, dynamic metadata) {
    final name = metadata?['file'];
    if (name == null) return _legacyFile(key);
    if (name is! String || !RegExp(r'^[a-f0-9]{64}\.asset$').hasMatch(name)) {
      throw const FormatException('Invalid offline asset file');
    }
    return File('${directory.path}/$name');
  }

  File _legacyFile(String key) => File(
    '${directory.path}/${_checksum(utf8.encode(key)).toRadixString(16)}-${_encode(key).substring(_encode(key).length > 120 ? _encode(key).length - 120 : 0)}.asset',
  );
  Future<void> initialize({bool purgeWithoutSession = false}) async {
    await (_ready ??= _initialize().catchError((Object e) {
      _ready = null;
      throw e;
    }));
    await _authorizeReads(startup: purgeWithoutSession);
  }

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
    await _authorizeReads(startup: true);
    await recoverPurges();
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
    _initialized = true;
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
      await _collectUnusedAssets();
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
    await recoverPurges();
    final owner = _readOwner;
    if (owner == null || !_canRead(owner)) return null;
    final metadata = _assets[key];
    if (metadata == null) return null;
    if (metadata['owner'] != owner &&
        !_topics.values.any(
          (t) => t['owner'] == owner && (t['assets'] as List).contains(key),
        )) {
      return null;
    }
    if (revision != null && metadata['revision'] != revision) return null;
    try {
      final bytes = await assetFile(key).readAsBytes();
      if (bytes.length != metadata['size'] ||
          _checksum(bytes) != metadata['hash'] ||
          !matchesHash(bytes, expectedHash)) {
        return null;
      }
      if (!_canRead(owner)) return null;
      return bytes;
    } on FileSystemException {
      return null;
    }
  }

  static bool matchesHash(List<int> bytes, String? expected) =>
      expected == null || crypto.sha256.convert(bytes).toString() == expected;

  Future<Map<String, dynamic>> stageAsset(
    String key,
    Uint8List bytes, {
    String? revision,
    Map<String, Map<String, dynamic>> stagedAssets = const {},
    bool checkpoint = false,
  }) async {
    await initialize();
    if (bytes.isEmpty || bytes.length > maxBytes) {
      throw StateError('Tệp vượt giới hạn lưu trữ.');
    }
    // Immutable bytes: a failed manifest swap cannot damage the published file.
    final name = '${crypto.sha256.convert(bytes)}.asset';
    _stagedFiles[name] = (_stagedFiles[name] ?? 0) + 1;
    try {
      final reservedBytes = stagedAssets.entries
          .where((e) => _assets[e.key]?['file'] != e.value['file'])
          .fold<int>(0, (n, e) => n + (e.value['size'] as int));
      await makeRoom(reservedBytes + bytes.length);
      final file = File('${directory.path}/$name');
      if (!await file.exists() ||
          !listEquals(await file.readAsBytes(), bytes)) {
        final temporary = File('${file.path}.part');
        await temporary.writeAsBytes(bytes, flush: true);
        await temporary.rename(file.path);
      }
      final metadata = <String, dynamic>{
        'file': name,
        'owner': _readOwner,
        'size': bytes.length,
        'hash': _checksum(bytes),
        'revision': ?revision,
      };
      if (checkpoint &&
          !_topics.values.any((t) => (t['assets'] as List).contains(key))) {
        await _persist((data) => (data['assets'] as Map)[key] = metadata);
      }
      return metadata;
    } catch (_) {
      await releaseStagedAssets([
        {'file': name},
      ]);
      rethrow;
    }
  }

  Future<void> _collectUnusedAssets() async {
    try {
      final retained = {
        ..._assets.keys.map(
          (key) => assetFile(key).absolute.uri.normalizePath(),
        ),
        ..._stagedFiles.keys.map(
          (name) =>
              File('${directory.path}/$name').absolute.uri.normalizePath(),
        ),
      };
      await for (final file in directory.list(followLinks: false)) {
        if (file is File &&
            file.path.endsWith('.asset') &&
            !_stagedFiles.containsKey(file.uri.pathSegments.last) &&
            !retained.contains(file.absolute.uri.normalizePath())) {
          await file.delete();
        }
      }
    } on FileSystemException {
      // A committed lesson stays usable even if garbage collection must retry.
    }
  }

  Future<void> releaseStagedAssets(Iterable<Map<String, dynamic>> assets) {
    for (final asset in assets) {
      final name = asset['file'] as String;
      final count = (_stagedFiles[name] ?? 1) - 1;
      if (count == 0) {
        _stagedFiles.remove(name);
      } else {
        _stagedFiles[name] = count;
      }
    }
    final result = _writes.then((_) => _collectUnusedAssets());
    _writes = result.catchError((Object _) {});
    return result;
  }

  Future<void> saveAsset(
    String key,
    Uint8List bytes, {
    String? revision,
  }) async {
    final alreadyProtected = protectedAssets.contains(key);
    protectedAssets.add(key);
    Map<String, dynamic>? staged;
    try {
      staged = await stageAsset(key, bytes, revision: revision);
      await _persist((data) => (data['assets'] as Map)[key] = staged);
    } finally {
      if (!alreadyProtected) protectedAssets.remove(key);
      if (staged != null) await releaseStagedAssets([staged]);
    }
  }

  List<Map<String, dynamic>> topics(String owner) => _topics.entries
      .where((e) => _canRead(owner) && e.value['owner'] == owner)
      .map((e) => Map<String, dynamic>.from(e.value as Map))
      .toList();
  Future<void> saveTopic(
    String owner,
    String id,
    Map<String, dynamic> metadata,
    List<Map<String, dynamic>> words,
    List<String> assets, {
    Map<String, dynamic>? policy,
    Map<String, Map<String, dynamic>> stagedAssets = const {},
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
      (data['assets'] as Map).addAll(stagedAssets);
      (data['topics'] as Map)[_topicKey(owner, id)] = topic;
    });
  }

  Future<Map<String, dynamic>?> topic(String owner, String id) async {
    final epoch = ownerEpoch(owner);
    await initialize();
    await recoverPurges();
    if (!_canRead(owner)) return null;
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
    if (!_canRead(owner)) return null;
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
      .where((e) => _canRead(owner) && e['owner'] == owner)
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
            retained['conflictStatus'] = error.statusCode;
            retained['conflictAt'] = DateTime.now().millisecondsSinceEpoch;
          });
        }
        rethrow;
      }
      await _persist((data) {
        checkOwner(owner, epoch);
        (data['queue'] as List).removeWhere(
          (e) => e['owner'] == owner && e['id'] == event['id'],
        );
        final meta = (data['syncMeta'] ??= <String, dynamic>{}) as Map;
        meta[owner] = DateTime.now().millisecondsSinceEpoch;
      });
    }
  }

  void setOffline(bool value) {
    offline = value;
    online = !value;
    notifyListeners();
  }
}

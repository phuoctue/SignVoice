import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

import '../api/api_config.dart';
import 'learning_service.dart';
import 'offline_topic_store.dart';

String offlineOwner(String accountId) => '${ApiConfig.baseUrl}:$accountId';

/// One foreground download at a time. Resume checkpoints are complete files,
/// so interrupted files restart without ever exposing partial media to lessons.
class OfflineTopicDownload extends ChangeNotifier {
  OfflineTopicDownload({OfflineTopicStore? store, this.client})
    : store = store ?? OfflineTopicStore.instance;
  static final instance = OfflineTopicDownload();
  final OfflineTopicStore store;
  final http.Client? client;
  bool busy = false, cancelled = false;
  int completed = 0, total = 0, received = 0, estimatedBytes = 0;
  String? topicId, error;
  http.Client? _activeClient;
  void cancel() {
    if (cancelled || !busy) return;
    cancelled = true;
    _activeClient?.close();
    notifyListeners();
  }

  Future<void> download(
    LearningService service,
    String owner,
    String id, {
    bool wifiOnly = true,
  }) async {
    if (busy) return;
    busy = true;
    cancelled = false;
    completed = 0;
    total = 0;
    received = 0;
    estimatedBytes = 0;
    error = null;
    topicId = id;
    notifyListeners();
    final staged = <String, Map<String, dynamic>>{};
    final epoch = service.cameraSessionEpoch;
    final ownerEpoch = store.ownerEpoch(owner);
    void check() {
      service.checkCameraSession(epoch);
      store.checkOwner(owner, ownerEpoch);
      if (cancelled) throw StateError('Đã tạm dừng. Có thể tiếp tục tải sau.');
    }

    void ownerChanged() {
      if (store.ownerEpoch(owner) != ownerEpoch) cancel();
    }

    store.addListener(ownerChanged);

    try {
      await store.initialize();
      if (wifiOnly && !await hasWifi()) {
        throw StateError(
          'Hãy kết nối Wi-Fi để tải. Bạn có thể tắt tùy chọn chỉ Wi-Fi.',
        );
      }
      service.invalidatePages();
      final words = <LearningRecord>[];
      LearningPage? first;
      for (var page = 1; page <= 1000; page++) {
        check();
        final result = await service.topic(id, page: page);
        if (store.offline) {
          throw StateError('Cần kết nối mạng để cập nhật bản tải.');
        }
        if (!result.enrolled) {
          throw StateError(
            'Hãy bắt đầu học chủ đề trước khi tải để có thể đồng bộ kết quả.',
          );
        }
        first ??= result;
        words.addAll(result.items);
        if (page >= result.pages) break;
        if (page == 1000) throw StateError('Chủ đề quá lớn.');
      }
      final policy = await service.getCameraPolicy();
      check();
      final urls = <String>{};
      final templates = <String, Map>{};
      for (final word in words) {
        for (final key in ['videoUrl', 'imageUrl', 'thumbnailUrl']) {
          final raw = word[key];
          if (raw is String && raw.isNotEmpty) {
            urls.add(offlineAssetUrl(raw));
          }
        }
        final template = word['signTemplate'];
        if (template is Map && template['url'] is String) {
          final url = offlineAssetUrl(template['url'] as String);
          urls.add(url);
          templates[url] = template;
        }
      }
      for (final word in words) {
        for (final raw in word['imageUrls'] as List? ?? []) {
          if (raw is String && raw.isNotEmpty) urls.add(offlineAssetUrl(raw));
        }
      }
      final origin = Uri.base.resolve(ApiConfig.baseUrl);
      for (final url in urls) {
        final uri = Uri.parse(url);
        if (uri.origin != origin.origin ||
            uri.hasQuery ||
            uri.hasFragment ||
            !RegExp(
              r'^/sign-media/(?:[a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg)|tpl/[a-f0-9]{64}\.json)$',
            ).hasMatch(uri.path)) {
          throw StateError('Chủ đề có media chưa hỗ trợ tải ngoại tuyến.');
        }
      }
      store.protectedAssets.addAll(urls);
      for (final previous in store.topics(owner).where((t) => t['id'] == id)) {
        store.protectedAssets.addAll(
          (previous['assets'] as List).cast<String>(),
        );
      }
      total = urls.length;
      estimatedBytes = urls.fold(
        0,
        (n, u) => n + (u.endsWith('.mp4') ? 2 * 1024 * 1024 : 128 * 1024),
      );
      notifyListeners();
      if (client != null) {
        _activeClient = client;
      } else if (wifiOnly) {
        final native = HttpClient();
        native.connectionFactory = (uri, proxyHost, proxyPort) async {
          final interfaces = await NetworkInterface.list();
          final wifi = interfaces.where(
            (i) => RegExp(r'^(wlan|wifi)').hasMatch(i.name),
          );
          final addresses = wifi.expand((i) => i.addresses).toList();
          if (addresses.isEmpty) {
            throw StateError('Đã mất Wi-Fi. Hãy tiếp tục tải khi kết nối lại.');
          }
          return Socket.startConnect(
            proxyHost ?? uri.host,
            proxyPort ?? uri.port,
            sourceAddress: addresses.first,
          );
        };
        _activeClient = IOClient(native);
      } else {
        _activeClient = http.Client();
      }
      for (final url in urls) {
        check();
        if (wifiOnly && !await hasWifi()) {
          throw StateError('Đã mất Wi-Fi. Bản tải được giữ để tiếp tục.');
        }
        final template = templates[url];
        final revision = template == null
            ? null
            : jsonEncode([template['version'], template['hash']]);
        final hash = template?['hash'] as String?;
        final existing = await store.readAsset(
          url,
          revision: revision,
          expectedHash: hash,
        );
        if (existing != null) {
          completed++;
          received += existing.length;
          notifyListeners();
          continue;
        }
        final response = await _activeClient!
            .send(http.Request('GET', Uri.parse(url))..followRedirects = false)
            .timeout(const Duration(seconds: 30));
        final limit = url.endsWith('.json')
            ? 256 * 1024
            : url.endsWith('.mp4')
            ? 32 * 1024 * 1024
            : 4 * 1024 * 1024;
        if (response.statusCode != 200 ||
            (response.contentLength ?? 0) > limit) {
          throw StateError('Chưa tải được tệp. Hãy thử lại.');
        }
        final bytes = BytesBuilder(copy: false);
        await for (final chunk in response.stream.timeout(
          const Duration(seconds: 30),
        )) {
          check();
          if (bytes.length + chunk.length > limit) {
            throw StateError('Tệp vượt giới hạn an toàn.');
          }
          bytes.add(chunk);
          received += chunk.length;
          notifyListeners();
        }
        if (bytes.isEmpty ||
            response.contentLength != null &&
                bytes.length != response.contentLength) {
          throw StateError('Tệp tải chưa đầy đủ. Hãy tiếp tục tải.');
        }
        check();
        final downloaded = bytes.takeBytes();
        if (url.endsWith('.json')) jsonDecode(utf8.decode(downloaded));
        if (!OfflineTopicStore.matchesHash(downloaded, hash)) {
          throw StateError('Template đã thay đổi. Hãy cập nhật lại chủ đề.');
        }
        staged[url] = await store.stageAsset(
          url,
          downloaded,
          revision: revision,
          checkpoint: true,
          stagedAssets: staged,
        );
        completed++;
        notifyListeners();
      }
      check();
      // Publish only after all assets and policy have completed successfully.
      await store.saveTopic(
        owner,
        id,
        first!.topic,
        words,
        urls.toList(),
        stagedAssets: staged,
        policy: {
          'enabled': policy.enabled,
          'requiredForProgress': policy.requiredForProgress,
          'thresholds': {
            'score': policy.scoreThreshold,
            'quality': policy.qualityThreshold,
          },
          'scorerVersion': policy.scorerVersion,
          'bypassReasons': policy.bypassReasons,
          'allowedTemplateStatuses': policy.allowedTemplateStatuses,
        },
      );
      store.setOffline(false);
    } catch (e) {
      error = cancelled
          ? 'Đã tạm dừng. Bấm tiếp tục để tải các tệp còn lại.'
          : e is StateError
          ? e.message.toString()
          : 'Chưa tải xong. Các tệp đã tải được giữ lại; hãy thử tiếp tục.';
    } finally {
      await store.releaseStagedAssets(staged.values);
      store.removeListener(ownerChanged);
      if (client == null) _activeClient?.close();
      store.protectedAssets.clear();
      _activeClient = null;
      busy = false;
      notifyListeners();
    }
  }

  Future<bool> hasWifi() async {
    if (!Platform.isAndroid) return false;
    final interfaces = await NetworkInterface.list(
      type: InternetAddressType.any,
      includeLinkLocal: true,
    );
    return interfaces.any((i) => RegExp(r'^(wlan|wifi)').hasMatch(i.name));
  }
}

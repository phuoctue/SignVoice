import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../services/user/user_data_service.dart';
import '../services/api/user_error.dart';
import '../services/notifications/study_reminder.dart';
import '../services/user/avatar_image_cache.dart';
import '../services/user/guest_preferences.dart';

enum ConversationDirection { signToSpeech, speechToText, text }

class Conversation {
  Conversation({
    required this.id,
    required this.content,
    required this.createdAt,
    required this.direction,
    this.favorite = false,
  });
  final String id;
  final String content;
  final DateTime createdAt;
  final ConversationDirection direction;
  bool favorite;

  String get label => switch (direction) {
    ConversationDirection.signToSpeech => 'Ký hiệu → Giọng nói',
    ConversationDirection.speechToText => 'Giọng nói → Ký hiệu',
    ConversationDirection.text => 'Văn bản',
  };
  String get time {
    final now = DateTime.now();
    if (now.difference(createdAt).inSeconds < 60) return 'Vừa xong';
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(createdAt.hour)}:${two(createdAt.minute)} • '
        '${two(createdAt.day)}/${two(createdAt.month)}';
  }
}

class SignEntry {
  const SignEntry(
    this.name,
    this.category,
    this.meaning,
    this.example, {
    this.instructions,
    this.id,
    this.videoUrl,
    this.thumbnailUrl,
    this.imageUrls = const [],
  });
  final String name, category, meaning, example;
  final String? instructions;
  final String? id, videoUrl;
  final String? thumbnailUrl;
  final List<String> imageUrls;
  String get favoriteKey => id ?? name;
}

// Các mục demo lấy từ source Figma. Media VSL cần bổ sung khi có bộ dữ liệu.
const signs = <SignEntry>[
  SignEntry(
    'Xin chào',
    'Chào hỏi',
    'Dùng để chào hỏi khi gặp mặt hoặc bắt đầu cuộc trò chuyện.',
    'Xin chào, tôi tên là Minh.',
    instructions:
        'Đưa bàn tay phải lên ngang mặt, lòng bàn tay hướng ra ngoài, '
        'vẫy nhẹ sang trái rồi sang phải 1–2 lần.',
  ),
  SignEntry(
    'Cảm ơn',
    'Chào hỏi',
    'Bày tỏ sự biết ơn.',
    'Cảm ơn bạn đã giúp tôi.',
  ),
  SignEntry(
    'Xin lỗi',
    'Chào hỏi',
    'Bày tỏ lời xin lỗi.',
    'Xin lỗi, tôi đến muộn.',
  ),
  SignEntry('Giúp đỡ', 'Khẩn cấp', 'Đề nghị được hỗ trợ.', 'Tôi cần giúp đỡ.'),
  SignEntry('Ăn', 'Ăn uống', 'Nói về hoạt động ăn.', 'Tôi muốn ăn.'),
  SignEntry('Uống', 'Ăn uống', 'Nói về hoạt động uống.', 'Tôi muốn uống nước.'),
  SignEntry('Đau', 'Sức khỏe', 'Diễn tả cảm giác đau.', 'Tôi bị đau.'),
  SignEntry(
    'Tạm biệt',
    'Chào hỏi',
    'Chào khi kết thúc cuộc gặp.',
    'Tạm biệt, hẹn gặp lại.',
  ),
  SignEntry('Vui', 'Cảm xúc', 'Diễn tả cảm xúc vui.', 'Tôi rất vui.'),
  SignEntry('Buồn', 'Cảm xúc', 'Diễn tả cảm xúc buồn.', 'Tôi đang buồn.'),
];

class AppState extends ChangeNotifier {
  int _localConversationSequence = 0;

  /// A service is injected by SignVoiceApp. Omitting it supports isolated widget fixtures.
  AppState({this.service});
  final UserDataService? service;
  String? _accountId;
  int _epoch = 0, _loadEpoch = 0, _revision = 0;
  bool _disposed = false;
  int get accountEpoch => _epoch;
  bool isCurrent(int epoch) =>
      !_disposed && epoch == _epoch && _accountId != null;
  bool get persisted => service != null;
  String? get accountId => _accountId;
  bool get ready => !persisted || _ready;
  bool _ready = false;
  bool guest = false;
  String name = '', email = '', avatarUrl = '', accountType = 'LOCAL';
  Map<String, dynamic>? deletionRequest;

  void setDeletionRequest(Map<String, dynamic> value) {
    update(() {
      _revision++;
      deletionRequest = ['PENDING', 'PURGE_FAILED'].contains(value['status'])
          ? value
          : null;
    });
  }

  final List<String> sentence = [];
  final Set<String> favorites = {};
  final List<Conversation> history = [];
  String detectedSign = '', transcript = '';
  ConversationDirection transcriptDirection = ConversationDirection.text;
  String? selectedHistoryId;
  SignEntry selectedSign = signs.first;
  ThemeMode themeMode = ThemeMode.system;
  double fontScale = 1, speechSpeed = 1, speechPitch = 1;
  bool highContrast = false, autoSpeak = false;
  bool notificationsEnabled = true;
  StudyReminder studyReminder = const StudyReminder();
  bool cameraAllowed = false,
      microphoneAllowed = false,
      permissionCamera = true;
  bool online = true, syncing = false, saving = false;
  String? error;
  DateTime? lastSync;
  DateTime? _historyLoadedAt;
  bool get hasFreshHomeHistory =>
      _historyLoadedAt != null &&
      DateTime.now().difference(_historyLoadedAt!) <
          const Duration(seconds: 10) &&
      historyPage == 1 &&
      historySearch.isEmpty &&
      historyDirection == null &&
      historyFavorite == null;
  List<Map> rewardEquipment = [];
  String? get rewardFrame =>
      rewardEquipment
              .where((item) => item['kind'] == 'AVATAR_FRAME')
              .firstOrNull?['frameStyle']
          as String?;
  String? get rewardEmoji =>
      rewardEquipment
              .where((item) => item['kind'] == 'EMOJI')
              .firstOrNull?['icon']
          as String?;
  String? get rewardTitle =>
      rewardEquipment
              .where((item) => item['kind'] == 'TITLE')
              .firstOrNull?['name']
          as String?;
  Future<void> loadRewardEquipment() async {
    final owner = accountEpoch;
    if (guest || service == null) return;
    try {
      final result = await service!.api.get('/rewards/equipment');
      if (!isCurrent(owner)) return;
      _equipmentFailures = 0;
      update(
        () => rewardEquipment =
            (((result['data'] as Map?)?['items'] as List?) ?? [])
                .whereType<Map>()
                .toList(),
      );
    } catch (_) {
      // What is shown stays (never reset to the initial); a cold start or a
      // dropped request is retried a few times instead of waiting for a visit
      // to the rewards page.
      const delays = [
        Duration(seconds: 3),
        Duration(seconds: 10),
        Duration(seconds: 30),
      ];
      if (_equipmentFailures < delays.length) {
        Timer(delays[_equipmentFailures++], () {
          if (!_disposed && isCurrent(owner)) unawaited(loadRewardEquipment());
        });
      }
    }
  }

  int _equipmentFailures = 0;

  int avatarColor = 0, historyPage = 1, historyPages = 1;
  int historyPageSize = 20, historyTotal = 0;
  String historySearch = '';
  String? historyDirection;
  bool? historyFavorite;
  Future<void> _settingsQueue = Future<void>.value();

  void update(VoidCallback action) {
    if (_disposed) return;
    action();
    notifyListeners();
  }

  void enter({required bool asGuest, String? displayName, String? userEmail}) {
    update(() {
      guest = asGuest;
      if (displayName != null) name = displayName;
      if (userEmail != null) email = userEmail;
    });
  }

  void _reset() {
    history.clear();
    favorites.clear();
    sentence.clear();
    selectedHistoryId = null;
    selectedSign = signs.first;
    detectedSign = '';
    transcript = '';
    transcriptDirection = ConversationDirection.text;
    avatarUrl = '';
    rewardEquipment = [];
    _equipmentFailures = 0;
    themeMode = ThemeMode.system;
    fontScale = 1;
    speechSpeed = 1;
    speechPitch = 1;
    highContrast = false;
    autoSpeak = false;
    avatarColor = 0;
    notificationsEnabled = true;
    studyReminder = const StudyReminder();
    cameraAllowed = false;
    microphoneAllowed = false;
    lastSync = null;
    _historyLoadedAt = null;
    error = null;
    syncing = false;
    saving = false;
    historyPage = 1;
    historyPages = 1;
    historyPageSize = 20;
    historyTotal = 0;
    historySearch = '';
    historyDirection = null;
    historyFavorite = null;
    _ready = false;
  }

  void bindAccount(
    String accountId, {
    required bool asGuest,
    String? displayName,
    String? userEmail,
    String? userAvatarUrl,
  }) {
    final changed = _accountId != accountId;
    if (changed) {
      deletionRequest = null;
      _epoch++;
      _loadEpoch++;
      _revision++;
      _reset();
      _accountId = accountId;
      if (_guestDraft?.id == accountId) {
        sentence.addAll(_guestDraft!.sentence);
        transcript = _guestDraft!.transcript;
        transcriptDirection = _guestDraft!.transcriptDirection;
        detectedSign = _guestDraft!.detectedSign;
        _guestDraft = null;
      }
      avatarImages.bind(accountId);
    }
    guest = asGuest;
    if (displayName != null) name = displayName;
    if (userEmail != null) email = userEmail;
    if (changed && userAvatarUrl != null) avatarUrl = userAvatarUrl;
    if (!_disposed) notifyListeners();
    if (changed && persisted) {
      unawaited(synchronize());
      unawaited(loadRewardEquipment());
    }
  }

  ({
    String id,
    List<String> sentence,
    String transcript,
    ConversationDirection transcriptDirection,
    String detectedSign,
  })?
  _guestDraft;

  void unbindAccount() {
    if (guest && _accountId != null) {
      _guestDraft = (
        id: _accountId!,
        sentence: List.of(sentence),
        transcript: transcript,
        transcriptDirection: transcriptDirection,
        detectedSign: detectedSign,
      );
    }
    unawaited(avatarImages.clear());
    _epoch++;
    _loadEpoch++;
    _revision++;
    _accountId = null;
    deletionRequest = null;
    _reset();
    name = '';
    email = '';
    guest = false;
    if (!_disposed) notifyListeners();
  }

  void _applySettings(Map<String, dynamic> settings) {
    themeMode = switch (settings['theme']) {
      'LIGHT' => ThemeMode.light,
      'DARK' => ThemeMode.dark,
      _ => ThemeMode.system,
    };
    fontScale = ((settings['fontSize'] as num?)?.toDouble() ?? 16) / 16;
    speechSpeed = (settings['speechSpeed'] as num?)?.toDouble() ?? 1;
    speechPitch = (settings['speechPitch'] as num?)?.toDouble() ?? 1;
    highContrast = settings['highContrast'] == true;
    autoSpeak = settings['autoSpeak'] == true;
    avatarColor = (settings['avatarColor'] as num?)?.toInt() ?? 0;
    notificationsEnabled = settings['notificationsEnabled'] != false;
    studyReminder = StudyReminder.fromJson(
      (settings['studyReminder'] as Map?)?.cast<String, dynamic>(),
    );
  }

  Conversation _conversation(Map<String, dynamic> data) => Conversation(
    id: '${data['_id']}',
    content: '${data['content']}',
    createdAt: DateTime.parse('${data['createdAt']}'),
    direction: switch (data['direction']) {
      'SIGN_TO_SPEECH' => ConversationDirection.signToSpeech,
      'SPEECH_TO_TEXT' => ConversationDirection.speechToText,
      _ => ConversationDirection.text,
    },
    favorite: data['favorite'] == true,
  );
  Future<bool> synchronize() async {
    if (service == null) return true;
    final epoch = _epoch, load = ++_loadEpoch, revision = _revision;
    update(() {
      syncing = true;
      error = null;
    });
    try {
      final data = await service!.bootstrap();
      if (!isCurrent(epoch) || load != _loadEpoch) return false;
      if (revision != _revision) return false;
      var settings = data.settings;
      final pending = await GuestPreferences.read();
      if (!isCurrent(epoch) || load != _loadEpoch || revision != _revision) {
        return false;
      }
      if (pending.isNotEmpty) {
        if (guest) {
          settings = {...settings, ...pending};
        } else {
          try {
            settings = await service!.saveSettings(pending);
          } catch (_) {
            if (!isCurrent(epoch) || load != _loadEpoch) return false;
            error = 'Chưa đồng bộ được lựa chọn dùng thử. Các lựa chọn vẫn được giữ trên thiết bị.';
            settings = {...settings, ...pending};
          }
          if (!isCurrent(epoch) ||
              load != _loadEpoch ||
              revision != _revision) {
            return false;
          }
          if (error == null) await GuestPreferences.consume(pending);
        }
      }
      if (!isCurrent(epoch) || load != _loadEpoch || revision != _revision) {
        return false;
      }
      update(() {
        final profile = data.profile;
        name = '${profile['displayName']}';
        email = '${profile['email'] ?? ''}';
        avatarUrl = '${profile['avatarUrl'] ?? ''}';
        accountType = '${profile['accountType']}';
        deletionRequest = (profile['deletionRequest'] as Map?)
            ?.cast<String, dynamic>();
        _applySettings(settings);
        final conversations = data.conversations;
        history
          ..clear()
          ..addAll(
            (conversations['items'] as List).map(
              (item) => _conversation(Map<String, dynamic>.from(item)),
            ),
          );
        historyPage = 1;
        historyPageSize = 20;
        historyPages = ((conversations['pages'] as num?)?.toInt() ?? 1).clamp(
          1,
          1000000,
        );
        historyTotal = (conversations['total'] as num? ?? history.length)
            .toInt();
        historySearch = '';
        historyDirection = null;
        historyFavorite = null;
        favorites
          ..clear()
          ..addAll(data.favorites.map((item) => '${item['entryId']}'));
        _ready = true;
        online = true;
        lastSync = DateTime.now();
        _historyLoadedAt = lastSync;
      });
      return true;
    } catch (failure) {
      if (isCurrent(epoch) && load == _loadEpoch) {
        update(() {
          error = _message(failure);
          online = false;
        });
      }
      return false;
    } finally {
      if (isCurrent(epoch) && load == _loadEpoch) update(() => syncing = false);
    }
  }

  String _message(Object failure) => userError(failure);
  Future<bool> _mutate(Future<void> Function(int epoch) work) async {
    final epoch = _epoch;
    if (persisted && (!isCurrent(epoch) || !ready)) return false;
    try {
      await work(epoch);
      if (persisted && !isCurrent(epoch)) return false;
      _revision++;
      update(() => error = null);
      return true;
    } catch (failure) {
      if (!persisted || isCurrent(epoch)) {
        update(() => error = _message(failure));
      }
      return false;
    }
  }

  Future<bool> saveProfile(Map<String, dynamic> body) => _mutate((epoch) async {
    final profile = service == null ? body : await service!.saveProfile(body);
    if (persisted && !isCurrent(epoch)) return;
    update(() {
      name = '${profile['displayName'] ?? name}';
      email = '${profile['email'] ?? email}';
      avatarUrl = '${profile['avatarUrl'] ?? avatarUrl}';
    });
    final image = body['avatarImage'];
    if (_accountId != null && body['avatarUrl'] == '' && avatarUrl.isEmpty) {
      unawaited(avatarImages.removeImage(_accountId!));
    }
    if (_accountId != null &&
        image is String &&
        image.startsWith('data:image/')) {
      try {
        unawaited(
          avatarImages.seed(
            _accountId!,
            avatarUrl,
            base64Decode(image.split(',').last),
          ),
        );
      } on FormatException {
        /* Optional cache only. */
      }
    }
  });
  Future<bool> saveSettings(Map<String, dynamic> body) {
    final epoch = _epoch;
    final result = Completer<bool>();
    _settingsQueue = _settingsQueue.then((_) async {
      if (persisted && !isCurrent(epoch)) {
        result.complete(false);
        return;
      }
      result.complete(
        await _mutate((captured) async {
          if (guest && body.keys.every(GuestPreferences.fields.contains)) {
            await GuestPreferences.save(body);
            if (persisted && !isCurrent(captured)) return;
            update(
              () => _applySettings({
                'theme': themeMode.name.toUpperCase(),
                'fontSize': (fontScale * 16).round(),
                'speechSpeed': speechSpeed,
                'speechPitch': speechPitch,
                'highContrast': highContrast,
                'autoSpeak': autoSpeak,
                'avatarColor': avatarColor,
                'notificationsEnabled': notificationsEnabled,
                'studyReminder': studyReminder.toJson(),
                ...body,
              }),
            );
            return;
          }
          if (service == null) return;
          final settings = await service!.saveSettings(body);
          if (isCurrent(captured)) update(() => _applySettings(settings));
        }),
      );
    });
    return result.future;
  }

  Future<bool> loadHistory({
    bool more = false,
    int? pageNumber,
    int? pageSize,
    String? search,
    String? direction,
    bool? favorite,
  }) async {
    if (service == null) return true;
    final epoch = _epoch, load = ++_loadEpoch;
    final page = pageNumber ?? (more ? historyPage + 1 : 1);
    final limit = pageSize ?? historyPageSize;
    update(() {
      syncing = true;
      error = null;
    });
    try {
      final result = await service!.conversations(
        page: page,
        limit: limit,
        search: search ?? historySearch,
        direction: direction ?? (more ? historyDirection : null),
        favorite: favorite ?? (more ? historyFavorite : null),
      );
      if (!isCurrent(epoch) || load != _loadEpoch) return false;
      update(() {
        if (!more) history.clear();
        history.addAll(
          (result['items'] as List).map(
            (item) => _conversation(Map<String, dynamic>.from(item)),
          ),
        );
        historyPage = page;
        historyPageSize = limit;
        historyTotal = (result['total'] as num? ?? history.length).toInt();
        _historyLoadedAt = DateTime.now();
        historyPages = ((result['pages'] as num?)?.toInt() ?? 1).clamp(
          1,
          1000000,
        );
        if (!more) {
          historySearch = search ?? '';
          historyDirection = direction;
          historyFavorite = favorite;
        }
      });
      return true;
    } catch (failure) {
      if (isCurrent(epoch) && load == _loadEpoch) {
        update(() => error = _message(failure));
      }
      return false;
    } finally {
      if (isCurrent(epoch) && load == _loadEpoch) update(() => syncing = false);
    }
  }

  void addWord(String word) {
    final text = word.trim();
    if (text.isNotEmpty) update(() => sentence.add(text));
  }

  String get sentenceText {
    final text = sentence.join(' ').trim();
    if (text.isEmpty) return '';
    return RegExp(r'[.!?…]$').hasMatch(text) ? text : '$text.';
  }

  Future<bool> toggleSign(String word) {
    if (service == null) {
      update(() {
        if (!favorites.add(word)) favorites.remove(word);
      });
      return Future.value(true);
    }
    final enabled = !favorites.contains(word);
    return _mutate((epoch) async {
      await service!.setFavorite(word, enabled);
      if (isCurrent(epoch)) {
        update(() {
          if (enabled) {
            favorites.add(word);
          } else {
            favorites.remove(word);
          }
        });
      }
    });
  }

  void selectSign(SignEntry entry) => update(() => selectedSign = entry);
  void selectConversation(Conversation entry) =>
      update(() => selectedHistoryId = entry.id);
  Future<bool> selectHistoryId(String id) => _mutate((epoch) async {
    if (service == null) {
      update(() => selectedHistoryId = id);
      return;
    }
    final item = _conversation(await service!.conversation(id));
    if (isCurrent(epoch)) {
      update(() {
        history.removeWhere((entry) => entry.id == id);
        history.add(item);
        selectedHistoryId = id;
      });
    }
  });
  Conversation? get selectedConversation {
    for (final entry in history) {
      if (entry.id == selectedHistoryId) return entry;
    }
    return null;
  }

  Future<bool> toggleConversation(Conversation entry) {
    if (service == null) {
      update(() => entry.favorite = !entry.favorite);
      return Future.value(true);
    }
    final favorite = !entry.favorite;
    return _mutate((epoch) async {
      await service!.updateConversation(entry.id, {'favorite': favorite});
      if (isCurrent(epoch)) update(() => entry.favorite = favorite);
    });
  }

  Future<bool> saveConversation(String text, ConversationDirection direction) {
    if (text.trim().isEmpty) return Future.value(false);
    void insert(Conversation entry) => update(() {
      history.insert(0, entry);
      selectedHistoryId = entry.id;
    });
    if (service == null) {
      insert(
        Conversation(
          id: '${DateTime.now().microsecondsSinceEpoch}-${_localConversationSequence++}',
          content: text.trim(),
          createdAt: DateTime.now(),
          direction: direction,
        ),
      );
      return Future.value(true);
    }
    return _mutate((epoch) async {
      final data = await service!.saveConversation(
        text.trim(),
        switch (direction) {
          ConversationDirection.signToSpeech => 'SIGN_TO_SPEECH',
          ConversationDirection.speechToText => 'SPEECH_TO_TEXT',
          ConversationDirection.text => 'TEXT',
        },
      );
      if (isCurrent(epoch)) insert(_conversation(data));
    });
  }

  Future<bool> removeConversation(String id) => _mutate((epoch) async {
    if (service != null) await service!.deleteConversation(id);
    if (!persisted || isCurrent(epoch)) {
      update(() {
        final previousCount = history.length;
        history.removeWhere((item) => item.id == id);
        if (history.length < previousCount) {
          historyTotal = (historyTotal - 1).clamp(0, 1 << 30);
        }
        if (selectedHistoryId == id) selectedHistoryId = null;
      });
    }
  });
  Future<bool> clearHistory() => _mutate((epoch) async {
    if (service != null) await service!.clearHistory();
    if (!persisted || isCurrent(epoch)) {
      update(() {
        history.clear();
        historyTotal = 0;
        historyPage = 1;
        historyPages = 1;
        selectedHistoryId = null;
      });
    }
  });
  Future<bool> clearPersistedData() => _mutate((epoch) async {
    if (service != null) await service!.clearData();
    if (!persisted || isCurrent(epoch)) {
      update(() {
        history.clear();
        favorites.clear();
        sentence.clear();
        selectedHistoryId = null;
        _applySettings({});
      });
    }
  });
  void clearLocalData() => update(() {
    history.clear();
    favorites.clear();
    sentence.clear();
    selectedHistoryId = null;
  });
  @override
  void dispose() {
    _disposed = true;
    _epoch++;
    super.dispose();
  }
}

class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child})
    : super(notifier: state);
  static AppState of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
}

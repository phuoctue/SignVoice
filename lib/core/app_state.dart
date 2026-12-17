import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../services/user/user_data_service.dart';
import '../services/appearance/appearance_service.dart';
import '../services/api/user_error.dart';
import '../services/notifications/study_reminder.dart';
import '../services/user/avatar_image_cache.dart';
import '../services/user/guest_preferences.dart';
import 'app_theme_models.dart';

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
  String get time => timeForLocale('vi');
  bool get isRecent => DateTime.now().difference(createdAt).inSeconds < 60;

  String timeForLocale(String locale) {
    if (isRecent) return 'Vừa xong';
    if (locale == 'en') {
      return '${DateFormat.Hm(locale).format(createdAt)} • '
          '${DateFormat.yMd(locale).format(createdAt)}';
    }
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
  AppState({this.service, AppearanceService? appearanceService})
    : _appearanceService =
          appearanceService ??
          (service == null
              ? null
              : AppearanceService(apiClient: service.api));
  final UserDataService? service;
  final AppearanceService? _appearanceService;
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
  String themeKey = 'default';
  bool backgroundMotion = true;
  AppearanceConfig appearance = builtInAppearanceConfig;
  Map<String, Map<String, dynamic>> _accountThemePrefs = {};
  bool _accountThemePrefsLoaded = false;
  bool _hasThemeEditInEpoch = false;
  int _appearanceRevision = 0;
  int _appearanceSaveRevision = 0;
  final Map<String, dynamic> _pendingAppearance = {};
  final Map<String, int> _pendingAppearanceRevs = {};
  int _activeAppearanceSaves = 0;
  Timer? _appearanceRetry;
  DateTime? _appearanceFetchedAt;
  Future<void>? _appearanceRefresh;

  static Set<String> _appearanceKeysIn(Map<String, dynamic> body) => {
    if (body.containsKey('themeKey')) 'themeKey',
    if (body.containsKey('theme') || body.containsKey('themeMode')) 'theme',
    if (body.containsKey('backgroundMotion')) 'backgroundMotion',
  };

  void _retryAppearanceLater(int epoch) {
    _appearanceRetry?.cancel();
    _appearanceRetry = Timer(const Duration(seconds: 30), () {
      if (isCurrent(epoch)) unawaited(retryAppearance());
    });
  }

  bool _ackPendingAppearance(Map<String, int> sentRevs) {
    var cleared = false;
    for (final entry in sentRevs.entries) {
      final currentRev = _pendingAppearanceRevs[entry.key];
      if (currentRev != null && currentRev <= entry.value) {
        _pendingAppearance.remove(entry.key);
        _pendingAppearanceRevs.remove(entry.key);
        cleared = true;
      }
    }
    if (_pendingAppearance.isEmpty) {
      _appearanceRetry?.cancel();
      _appearanceRetry = null;
    }
    return cleared;
  }

  void _persistCurrentThemePrefs({
    required int epoch,
    required String ownerId,
    int? appearanceRev,
  }) {
    unawaited(
      _persistThemePrefs(
        epoch: epoch,
        ownerId: ownerId,
        appearanceRev: appearanceRev ?? _appearanceRevision,
        themeKey: themeKey,
        themeMode: themeMode.name.toUpperCase(),
        backgroundMotion: backgroundMotion,
        pending: Map<String, dynamic>.of(_pendingAppearance),
      ),
    );
  }

  bool _isSameOwner(int epoch, String? ownerId, bool isGuest) =>
      !_disposed &&
      epoch == _epoch &&
      _accountId == ownerId &&
      guest == isGuest &&
      (!persisted || _accountId != null);

  AppThemeItem resolvedTheme({bool highContrast = false, DateTime? now}) =>
      resolveActiveTheme(
        appearance,
        themeKey,
        highContrastOverride: highContrast,
        now: now,
      );

  Future<void> restoreAppearance() async {
    final cached = await AppearanceService.loadCachedAppearance();
    final accounts = await AppearanceService.loadAccountThemePrefs();
    await GuestPreferences.restore();
    if (_disposed) return;
    appearance = cached;
    _accountThemePrefs = {...accounts, ..._accountThemePrefs};
    _accountThemePrefsLoaded = true;
    if (!_ready && !_hasThemeEditInEpoch) {
      _restoreOwnerThemePrefs();
    }
    notifyListeners();
  }

  void _restoreOwnerThemePrefs() {
    if (guest || _accountId == null) {
      final guestPrefs = GuestPreferences.peek();
      if (guestPrefs.isNotEmpty) _applyLocalThemePrefs(guestPrefs);
      return;
    }
    final ownerId = _accountId!;
    if (_accountThemePrefsLoaded) {
      final saved = _accountThemePrefs[ownerId];
      if (saved != null && saved.isNotEmpty) {
        _applyLocalThemePrefs(saved, restorePending: true);
      }
      return;
    }
    final epoch = _epoch;
    unawaited(
      AppearanceService.loadAccountThemePrefs().then((accounts) {
        if (_disposed) return;
        _accountThemePrefs = {...accounts, ..._accountThemePrefs};
        _accountThemePrefsLoaded = true;
        if (!isCurrent(epoch) ||
            guest ||
            _accountId != ownerId ||
            _ready ||
            _hasThemeEditInEpoch) {
          return;
        }
        final saved = _accountThemePrefs[ownerId];
        if (saved != null && saved.isNotEmpty) {
          _applyLocalThemePrefs(saved, restorePending: true);
          notifyListeners();
        }
      }),
    );
  }

  void _applyLocalThemePrefs(
    Map<String, dynamic> prefs, {
    bool restorePending = false,
  }) {
    final rawMode = prefs['themeMode'] ?? prefs['theme'];
    if (rawMode is String) {
      themeMode = switch (rawMode.toUpperCase()) {
        'LIGHT' => ThemeMode.light,
        'DARK' => ThemeMode.dark,
        _ => ThemeMode.system,
      };
    }
    final rawKey = prefs['themeKey'];
    if (rawKey is String && rawKey.trim().isNotEmpty) {
      themeKey = rawKey.trim();
    }
    if (prefs['backgroundMotion'] is bool) {
      backgroundMotion = prefs['backgroundMotion'] as bool;
    }
    if (restorePending && prefs['pending'] is Map) {
      final pending = prefs['pending'] as Map;
      final pendingKey = pending['themeKey'];
      if (pendingKey is String && pendingKey.trim().isNotEmpty) {
        final trimmed = pendingKey.trim();
        themeKey = trimmed;
        _pendingAppearance['themeKey'] = trimmed;
        _pendingAppearanceRevs['themeKey'] = _appearanceRevision;
      }
      final pendingMode = pending['themeMode'] ?? pending['theme'];
      if (pendingMode is String) {
        final normalized = pendingMode.toUpperCase();
        if (const ['LIGHT', 'DARK', 'SYSTEM'].contains(normalized)) {
          themeMode = switch (normalized) {
            'LIGHT' => ThemeMode.light,
            'DARK' => ThemeMode.dark,
            _ => ThemeMode.system,
          };
          _pendingAppearance['theme'] = normalized;
          _pendingAppearanceRevs['theme'] = _appearanceRevision;
        }
      }
      final pendingMotion = pending['backgroundMotion'];
      if (pendingMotion is bool) {
        backgroundMotion = pendingMotion;
        _pendingAppearance['backgroundMotion'] = pendingMotion;
        _pendingAppearanceRevs['backgroundMotion'] = _appearanceRevision;
      }
    }
  }

  Future<void> _persistThemePrefs({
    required int epoch,
    required String ownerId,
    required int appearanceRev,
    required String themeKey,
    required String themeMode,
    required bool backgroundMotion,
    Map<String, dynamic>? pending,
  }) async {
    bool canWrite() =>
        _isSameOwner(epoch, ownerId, false) &&
        appearanceRev == _appearanceRevision;
    if (!canWrite()) return;
    final pendingCopy = pending == null || pending.isEmpty
        ? null
        : Map<String, dynamic>.of(pending);
    final writer =
        _appearanceService?.persistAccountThemePrefs ??
        AppearanceService.saveAccountThemePrefs;
    final written = await writer(
      ownerId,
      themeKey: themeKey,
      themeMode: themeMode,
      backgroundMotion: backgroundMotion,
      pending: pendingCopy,
      shouldWrite: canWrite,
    );
    if (written && canWrite()) {
      _accountThemePrefs[ownerId] = {
        'themeKey': themeKey,
        'theme': themeMode,
        'backgroundMotion': backgroundMotion,
        'pending': ?pendingCopy,
      };
      _accountThemePrefsLoaded = true;
    }
  }

  Future<void> refreshAppearance({bool force = false}) {
    final fetcher = _appearanceService;
    if (_disposed || fetcher == null) return Future.value();
    if (!force &&
        _appearanceFetchedAt != null &&
        DateTime.now().difference(_appearanceFetchedAt!) <
            const Duration(seconds: 60)) {
      return Future.value();
    }
    final inFlight = _appearanceRefresh;
    if (inFlight != null) return inFlight;
    final task = () async {
      try {
        final next = await fetcher.fetchAppearance();
        if (_disposed) return;
        _appearanceFetchedAt = DateTime.now();
        update(() => appearance = next);
      } catch (_) {
        // Keep cached or built-in appearance config when offline.
      } finally {
        _appearanceRefresh = null;
      }
    }();
    return _appearanceRefresh = task;
  }

  Locale locale = const Locale('vi');
  int _localeRevision = 0;
  String? _localeOwner, _pendingLanguage;
  Future<void> _localeStorage = Future<void>.value();
  Timer? _localeRetry;

  void _retryLocaleLater(int epoch) {
    _localeRetry?.cancel();
    _localeRetry = Timer(const Duration(seconds: 30), () {
      if (isCurrent(epoch)) unawaited(retryLocale());
    });
  }

  Future<void> restoreLocale() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (_disposed) return;
      locale = Locale(
        prefs.getString('signvoice-locale') == 'en' ? 'en' : 'vi',
      );
      final raw = prefs.getString('signvoice-pending-locale');
      final pending = raw == null ? null : jsonDecode(raw);
      if (pending is Map &&
          pending['owner'] is String &&
          const ['vi', 'en'].contains(pending['language'])) {
        _localeOwner = pending['owner'] as String;
        _pendingLanguage = pending['language'] as String;
      }
    } catch (_) {
      // Device preferences are optional; account settings remain authoritative.
    }
  }

  Future<void> _persistLocale() {
    final epoch = _epoch, language = locale.languageCode;
    final owner = _localeOwner, pending = _pendingLanguage;
    return _localeStorage = _localeStorage.then((_) async {
      try {
        final prefs = await SharedPreferences.getInstance();
        if (_disposed || epoch != _epoch) return;
        await prefs.setString('signvoice-locale', language);
        if (owner == null || pending == null) {
          await prefs.remove('signvoice-pending-locale');
        } else {
          await prefs.setString(
            'signvoice-pending-locale',
            jsonEncode({'owner': owner, 'language': pending}),
          );
        }
      } catch (_) {
        // Keep the current choice in memory if device storage is unavailable.
      }
    });
  }

  Future<bool> setLocale(Locale value) async {
    final language = value.languageCode;
    if (!const ['vi', 'en'].contains(language)) return false;
    final epoch = _epoch;
    update(() {
      locale = Locale(language);
      _revision++;
      _localeRevision++;
      if (!guest && _accountId != null) {
        _localeOwner = _accountId;
        _pendingLanguage = language;
      }
    });
    final revision = _localeRevision;
    await _persistLocale();
    if (_disposed || epoch != _epoch) return false;
    if (guest) {
      await GuestPreferences.save({'language': language});
      return !_disposed && epoch == _epoch;
    }
    if (service == null || _accountId == null) return true;
    return _saveLocale(epoch, revision, language);
  }

  Future<bool> retryLocale() {
    if (_disposed ||
        service == null ||
        _accountId == null ||
        guest ||
        _localeOwner != _accountId ||
        _pendingLanguage == null) {
      return Future.value(true);
    }
    return _saveLocale(_epoch, _localeRevision, _pendingLanguage!);
  }

  Future<bool> _saveLocale(int epoch, int revision, String language) {
    final result = Completer<bool>();
    _settingsQueue = _settingsQueue.then((_) async {
      if (!isCurrent(epoch) || revision != _localeRevision) {
        result.complete(false);
        return;
      }
      try {
        await service!.saveSettings({'language': language});
        if (!isCurrent(epoch)) {
          result.complete(false);
          return;
        }
        if (_pendingLanguage == language && revision == _localeRevision) {
          _localeRetry?.cancel();
          _localeOwner = null;
          _pendingLanguage = null;
          await _persistLocale();
        }
        if (!guest &&
            _pendingAppearance.isNotEmpty &&
            _activeAppearanceSaves == 0) {
          unawaited(retryAppearance());
        }
        result.complete(true);
      } catch (_) {
        if (isCurrent(epoch) && _pendingLanguage != null) {
          _retryLocaleLater(epoch);
        }
        result.complete(false);
      }
    });
    return result.future;
  }

  double fontScale = 1, speechSpeed = 1, speechPitch = 1;
  bool autoSpeak = false;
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
    themeKey = 'default';
    backgroundMotion = true;
    _hasThemeEditInEpoch = false;
    _pendingAppearance.clear();
    _pendingAppearanceRevs.clear();
    _activeAppearanceSaves = 0;
    _appearanceRetry?.cancel();
    _appearanceRetry = null;
    fontScale = 1;
    speechSpeed = 1;
    speechPitch = 1;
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
      _localeRetry?.cancel();
      final discardedLocale = _localeOwner != null && _localeOwner != accountId;
      if (_localeOwner != null && _localeOwner != accountId) {
        _localeOwner = null;
        _pendingLanguage = null;
      }
      deletionRequest = null;
      _epoch++;
      _loadEpoch++;
      _revision++;
      _appearanceRevision++;
      _appearanceSaveRevision++;
      _reset();
      _accountId = accountId;
      guest = asGuest;
      _restoreOwnerThemePrefs();
      if (_guestDraft?.id == accountId) {
        sentence.addAll(_guestDraft!.sentence);
        transcript = _guestDraft!.transcript;
        transcriptDirection = _guestDraft!.transcriptDirection;
        detectedSign = _guestDraft!.detectedSign;
        _guestDraft = null;
      }
      avatarImages.bind(accountId);
      if (discardedLocale) unawaited(_persistLocale());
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
    _localeRetry?.cancel();
    final hadPendingLocale = _localeOwner != null;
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
    _appearanceRevision++;
    _appearanceSaveRevision++;
    _accountId = null;
    _localeOwner = null;
    _pendingLanguage = null;
    if (hadPendingLocale) unawaited(_persistLocale());
    deletionRequest = null;
    _reset();
    name = '';
    email = '';
    guest = false;
    _restoreOwnerThemePrefs();
    if (!_disposed) notifyListeners();
  }

  void _applySettings(
    Map<String, dynamic> settings, {
    bool applyAppearance = true,
    int? ownerEpoch,
    String? ownerId,
    int? appearanceRev,
  }) {
    final previousLocale = locale;
    locale = Locale(
      _localeOwner == _accountId && _pendingLanguage != null
          ? _pendingLanguage!
          : settings['language'] == 'en'
          ? 'en'
          : 'vi',
    );
    if (locale != previousLocale) unawaited(_persistLocale());
    if (applyAppearance) {
      if (!_pendingAppearance.containsKey('theme')) {
        final rawMode = settings['themeMode'] ?? settings['theme'];
        themeMode = switch (rawMode) {
          'LIGHT' => ThemeMode.light,
          'DARK' => ThemeMode.dark,
          _ => ThemeMode.system,
        };
      }
      if (!_pendingAppearance.containsKey('themeKey')) {
        final rawThemeKey = settings['themeKey'];
        themeKey = rawThemeKey is String && rawThemeKey.trim().isNotEmpty
            ? rawThemeKey.trim()
            : 'default';
      }
      if (!_pendingAppearance.containsKey('backgroundMotion')) {
        backgroundMotion = settings['backgroundMotion'] != false;
      }
      _hasThemeEditInEpoch = true;
      final targetOwner = ownerId ?? _accountId;
      if (!guest && targetOwner != null) {
        _persistCurrentThemePrefs(
          epoch: ownerEpoch ?? _epoch,
          ownerId: targetOwner,
          appearanceRev: appearanceRev ?? _appearanceRevision,
        );
      }
    }
    fontScale = ((settings['fontSize'] as num?)?.toDouble() ?? 16) / 16;
    speechSpeed = (settings['speechSpeed'] as num?)?.toDouble() ?? 1;
    speechPitch = (settings['speechPitch'] as num?)?.toDouble() ?? 1;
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
    final appearanceRev = _appearanceRevision;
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
      final guestLanguage = pending['language'];
      if (!guest && const ['en', 'vi'].contains(guestLanguage)) {
        // Claim the trial language before network I/O so a failed transfer
        // cannot follow the user into a different account.
        _localeOwner = _accountId;
        _pendingLanguage ??= guestLanguage as String;
        await _persistLocale();
        if (!isCurrent(epoch) || load != _loadEpoch || revision != _revision) {
          return false;
        }
        await GuestPreferences.consume({'language': guestLanguage});
        pending.remove('language');
        if (!isCurrent(epoch) || load != _loadEpoch || revision != _revision) {
          return false;
        }
      }
      if (!guest && _localeOwner == _accountId && _pendingLanguage != null) {
        final language = _pendingLanguage!;
        await _saveLocale(epoch, _localeRevision, language);
        if (!isCurrent(epoch) || load != _loadEpoch || revision != _revision) {
          return false;
        }
        settings = {...settings, 'language': language};
      }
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
          if (error == null) {
            final transferred = _appearanceKeysIn(pending);
            if (transferred.isNotEmpty) {
              _ackPendingAppearance({
                for (final key in transferred) key: appearanceRev,
              });
            }
            await GuestPreferences.consume(pending);
          }
        }
      }
      if (!isCurrent(epoch) || load != _loadEpoch || revision != _revision) {
        return false;
      }
      final previousLocale = locale;
      update(() {
        final profile = data.profile;
        name = '${profile['displayName']}';
        email = '${profile['email'] ?? ''}';
        avatarUrl = '${profile['avatarUrl'] ?? ''}';
        accountType = '${profile['accountType']}';
        deletionRequest = (profile['deletionRequest'] as Map?)
            ?.cast<String, dynamic>();
        _applySettings(
          settings,
          applyAppearance: appearanceRev == _appearanceRevision,
          ownerEpoch: epoch,
          ownerId: _accountId,
          appearanceRev: appearanceRev,
        );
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
      if (locale != previousLocale) await _persistLocale();
      if (!guest &&
          isCurrent(epoch) &&
          load == _loadEpoch &&
          _pendingAppearance.isNotEmpty &&
          _activeAppearanceSaves == 0) {
        await retryAppearance();
      }
      return isCurrent(epoch) && load == _loadEpoch;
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
  Map<String, dynamic> _currentSettingsSnapshot() => {
    'theme': themeMode.name.toUpperCase(),
    'themeKey': themeKey,
    'backgroundMotion': backgroundMotion,
    'language': locale.languageCode,
    'fontSize': (fontScale * 16).round(),
    'speechSpeed': speechSpeed,
    'speechPitch': speechPitch,
    'autoSpeak': autoSpeak,
    'avatarColor': avatarColor,
    'notificationsEnabled': notificationsEnabled,
    'studyReminder': studyReminder.toJson(),
  };

  Future<bool> saveAppearance({
    String? themeKey,
    ThemeMode? themeMode,
    bool? backgroundMotion,
  }) async {
    final trimmedKey = themeKey?.trim();
    final changes = <String, dynamic>{
      if (trimmedKey != null && trimmedKey.isNotEmpty) 'themeKey': trimmedKey,
      if (themeMode != null) 'theme': themeMode.name.toUpperCase(),
      'backgroundMotion': ?backgroundMotion,
    };
    if (changes.isEmpty) return true;
    final epoch = _epoch;
    final ownerId = _accountId;
    final isGuest = guest;
    final appearanceRev = ++_appearanceRevision;
    final saveRev = ++_appearanceSaveRevision;
    update(() {
      _hasThemeEditInEpoch = true;
      if (trimmedKey != null && trimmedKey.isNotEmpty) {
        this.themeKey = trimmedKey;
      }
      if (themeMode != null) this.themeMode = themeMode;
      if (backgroundMotion != null) this.backgroundMotion = backgroundMotion;
      if (!isGuest && ownerId != null && service != null) {
        for (final entry in changes.entries) {
          _pendingAppearance[entry.key] = entry.value;
          _pendingAppearanceRevs[entry.key] = appearanceRev;
        }
        _appearanceRetry?.cancel();
        _appearanceRetry = null;
      }
    });
    final nextThemeKey = this.themeKey;
    final nextThemeMode = this.themeMode.name.toUpperCase();
    final nextBackgroundMotion = this.backgroundMotion;
    if (isGuest || ownerId == null) {
      await GuestPreferences.save(
        changes,
        shouldWrite: () => _isSameOwner(epoch, ownerId, isGuest),
      );
      return _isSameOwner(epoch, ownerId, isGuest);
    }
    final willSync = service != null;
    if (willSync) _activeAppearanceSaves++;
    try {
      await _persistThemePrefs(
        epoch: epoch,
        ownerId: ownerId,
        appearanceRev: appearanceRev,
        themeKey: nextThemeKey,
        themeMode: nextThemeMode,
        backgroundMotion: nextBackgroundMotion,
        pending: Map<String, dynamic>.of(_pendingAppearance),
      );
    } catch (_) {
      if (willSync && epoch == _epoch && _activeAppearanceSaves > 0) {
        _activeAppearanceSaves--;
      }
      rethrow;
    }
    if (!_isSameOwner(epoch, ownerId, isGuest) ||
        saveRev != _appearanceSaveRevision) {
      if (willSync && epoch == _epoch && _activeAppearanceSaves > 0) {
        _activeAppearanceSaves--;
      }
      return false;
    }
    if (!willSync) return true;
    return _enqueueAppearanceFlush(
      epoch: epoch,
      ownerId: ownerId,
      appearanceSaveRev: saveRev,
      reportError: true,
      alreadyCounted: true,
    );
  }

  Future<bool> retryAppearance() {
    if (_disposed ||
        service == null ||
        _accountId == null ||
        guest ||
        !ready ||
        _pendingAppearance.isEmpty) {
      return Future.value(true);
    }
    if (_activeAppearanceSaves > 0) return Future.value(false);
    return _enqueueAppearanceFlush(
      epoch: _epoch,
      ownerId: _accountId!,
      reportError: false,
    );
  }

  Future<bool> _enqueueAppearanceFlush({
    required int epoch,
    required String ownerId,
    required bool reportError,
    int? appearanceSaveRev,
    bool alreadyCounted = false,
  }) {
    if (!alreadyCounted) _activeAppearanceSaves++;
    final result = Completer<bool>();
    _settingsQueue = _settingsQueue.then((_) async {
      try {
        if (!_isSameOwner(epoch, ownerId, false)) {
          result.complete(false);
          return;
        }
        if (appearanceSaveRev != null &&
            appearanceSaveRev != _appearanceSaveRevision) {
          result.complete(false);
          return;
        }
        if (_pendingAppearance.isEmpty) {
          result.complete(true);
          return;
        }
        final payload = Map<String, dynamic>.of(_pendingAppearance);
        final sentRevs = <String, int>{
          for (final key in payload.keys)
            if (_pendingAppearanceRevs.containsKey(key))
              key: _pendingAppearanceRevs[key]!,
        };
        final appearanceRev = _appearanceRevision;
        Future<void> run(int captured) async {
          if (!_isSameOwner(captured, ownerId, false)) return;
          final settings = await service!.saveSettings(payload);
          if (!_isSameOwner(captured, ownerId, false)) return;
          final cleared = _ackPendingAppearance(sentRevs);
          update(() {
            _applySettings(
              settings,
              applyAppearance: appearanceRev == _appearanceRevision,
              ownerEpoch: captured,
              ownerId: ownerId,
              appearanceRev: appearanceRev,
            );
            if (cleared && appearanceRev != _appearanceRevision) {
              _persistCurrentThemePrefs(epoch: captured, ownerId: ownerId);
            }
          });
        }

        late final bool saved;
        if (reportError) {
          saved = await _mutate(run);
        } else if (!ready) {
          saved = false;
        } else {
          try {
            await run(epoch);
            saved = _isSameOwner(epoch, ownerId, false);
          } catch (_) {
            saved = false;
          }
        }
        if (!saved &&
            _isSameOwner(epoch, ownerId, false) &&
            _pendingAppearance.isNotEmpty) {
          _retryAppearanceLater(epoch);
        }
        result.complete(saved);
      } finally {
        if (epoch == _epoch && _activeAppearanceSaves > 0) {
          _activeAppearanceSaves--;
        }
        if (!result.isCompleted) result.complete(false);
      }
    });
    return result.future;
  }

  Future<bool> saveSettings(Map<String, dynamic> body) {
    if (body.length == 1 && body['language'] is String) {
      return setLocale(Locale(body['language'] as String));
    }
    final epoch = _epoch;
    final ownerId = _accountId;
    final isGuest = guest;
    final touchedAppearance = _appearanceKeysIn(body);
    if (touchedAppearance.isNotEmpty) {
      _appearanceRevision++;
    }
    final appearanceRev = _appearanceRevision;
    final sentAppearanceRevs = {
      for (final key in touchedAppearance) key: appearanceRev,
    };
    return _enqueueSettingsSave(
      body,
      epoch: epoch,
      ownerId: ownerId,
      isGuest: isGuest,
      appearanceRev: appearanceRev,
      sentAppearanceRevs: sentAppearanceRevs,
    );
  }

  Future<bool> _enqueueSettingsSave(
    Map<String, dynamic> body, {
    required int epoch,
    required String? ownerId,
    required bool isGuest,
    required int appearanceRev,
    Map<String, int> sentAppearanceRevs = const {},
  }) {
    final result = Completer<bool>();
    _settingsQueue = _settingsQueue.then((_) async {
      if (!_isSameOwner(epoch, ownerId, isGuest)) {
        result.complete(false);
        return;
      }
      final saved = await _mutate((captured) async {
        if (!_isSameOwner(epoch, ownerId, isGuest)) return;
        if (isGuest && body.keys.every(GuestPreferences.fields.contains)) {
          await GuestPreferences.save(
            body,
            shouldWrite: () => _isSameOwner(epoch, ownerId, isGuest),
          );
          if (!_isSameOwner(epoch, ownerId, isGuest)) return;
          update(
            () => _applySettings(
              {..._currentSettingsSnapshot(), ...body},
              applyAppearance: appearanceRev == _appearanceRevision,
              ownerEpoch: epoch,
              ownerId: ownerId,
              appearanceRev: appearanceRev,
            ),
          );
          return;
        }
        if (service == null) {
          update(
            () => _applySettings(
              {..._currentSettingsSnapshot(), ...body},
              applyAppearance: appearanceRev == _appearanceRevision,
              ownerEpoch: epoch,
              ownerId: ownerId,
              appearanceRev: appearanceRev,
            ),
          );
          return;
        }
        final settings = await service!.saveSettings(body);
        if (_isSameOwner(captured, ownerId, isGuest)) {
          final cleared = !isGuest && sentAppearanceRevs.isNotEmpty
              ? _ackPendingAppearance(sentAppearanceRevs)
              : false;
          update(() {
            _applySettings(
              settings,
              applyAppearance: appearanceRev == _appearanceRevision,
              ownerEpoch: captured,
              ownerId: ownerId,
              appearanceRev: appearanceRev,
            );
            if (cleared &&
                ownerId != null &&
                appearanceRev != _appearanceRevision) {
              _persistCurrentThemePrefs(epoch: captured, ownerId: ownerId);
            }
          });
        }
      });
      if (saved &&
          !isGuest &&
          _isSameOwner(epoch, ownerId, isGuest) &&
          _pendingAppearance.isNotEmpty &&
          _activeAppearanceSaves == 0) {
        unawaited(retryAppearance());
      }
      result.complete(saved);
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
        final appearanceRev = ++_appearanceRevision;
        _appearanceSaveRevision++;
        _pendingAppearance.clear();
        _pendingAppearanceRevs.clear();
        _appearanceRetry?.cancel();
        _appearanceRetry = null;
        _applySettings(
          {},
          ownerEpoch: epoch,
          ownerId: _accountId,
          appearanceRev: appearanceRev,
        );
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
    _localeRetry?.cancel();
    _appearanceRetry?.cancel();
    _disposed = true;
    _epoch++;
    _appearanceRevision++;
    _appearanceSaveRevision++;
    super.dispose();
  }
}

class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child})
    : super(notifier: state);
  static AppState of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
  static AppState? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<AppScope>()?.notifier;
}

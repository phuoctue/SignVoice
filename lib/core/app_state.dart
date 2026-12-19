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
import 'appearance_reconciler.dart';

enum ConversationDirection { signToSpeech, speechToText, text }

class Conversation {
  Conversation({
    required this.id,
    required this.content,
    required this.createdAt,
    required this.direction,
    this.sourceLanguage = 'vi',
    this.favorite = false,
  });
  final String id;
  final String content;
  final DateTime createdAt;
  final ConversationDirection direction;
  final String sourceLanguage;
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
  bool _guest = false;
  bool get guest => _guest;
  set guest(bool value) {
    _guest = value;
    _appearance.updateGuest(value);
  }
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
  String sentenceSource = 'vi';
  final Set<String> favorites = {};
  final List<Conversation> history = [];
  String detectedSign = '', transcript = '';
  ConversationDirection transcriptDirection = ConversationDirection.text;
  String? selectedHistoryId;
  SignEntry selectedSign = signs.first;
  late final AppearanceReconciler _appearance = AppearanceReconciler(
    persisted: persisted,
  );
  ThemeMode get themeMode => _appearance.themeMode;
  set themeMode(ThemeMode value) => _appearance.recordLocalEdit(
    themeMode: value,
    markPending: false,
    advanceSaveSeq: false,
  );
  String get themeKey => _appearance.themeKey;
  set themeKey(String value) => _appearance.recordLocalEdit(
    themeKey: value,
    markPending: false,
    advanceSaveSeq: false,
  );
  bool get backgroundMotion => _appearance.backgroundMotion;
  set backgroundMotion(bool value) => _appearance.recordLocalEdit(
    backgroundMotion: value,
    markPending: false,
    advanceSaveSeq: false,
  );
  AppearanceConfig appearance = builtInAppearanceConfig;
  Map<String, Map<String, dynamic>> _accountThemePrefs = {};
  bool _accountThemePrefsLoaded = false;
  int _activeAppearanceSaves = 0;
  Timer? _appearanceRetry;
  DateTime? _appearanceFetchedAt;
  Future<void>? _appearanceRefresh;

  AppearanceOwner _currentAppearanceOwner() => AppearanceOwner(
    epoch: _epoch,
    accountId: _accountId,
    isGuest: _guest,
    persisted: persisted,
  );

  void _retryAppearanceLater(int epoch) {
    _appearanceRetry?.cancel();
    _appearanceRetry = Timer(const Duration(seconds: 30), () {
      if (isCurrent(epoch)) unawaited(retryAppearance());
    });
  }

  AppThemeItem resolvedTheme({bool highContrast = false, DateTime? now}) =>
      resolveActiveTheme(
        appearance,
        themeKey,
        highContrastOverride: highContrast,
        now: now,
      );

  Future<void> restoreAppearance() async {
    final epoch = _epoch;
    final cached = await AppearanceService.loadCachedAppearance();
    final accounts = await AppearanceService.loadAccountThemePrefs();
    await GuestPreferences.restore();
    if (_disposed) return;
    appearance = cached;
    if (epoch != _epoch) return;
    _accountThemePrefs = {...accounts, ..._accountThemePrefs};
    _accountThemePrefsLoaded = true;
    _restoreOwnerThemePrefs();
    notifyListeners();
  }

  void _restoreOwnerThemePrefs() {
    final owner = _appearance.owner;
    if (owner.isGuest || owner.accountId == null) return;
    final ownerId = owner.accountId!;
    if (_accountThemePrefsLoaded) {
      final saved = _accountThemePrefs[ownerId];
      if (saved != null && saved.isNotEmpty) {
        _appearance.applyCacheRestore(owner, saved);
      }
      return;
    }
    unawaited(
      AppearanceService.loadAccountThemePrefs().then((accounts) {
        if (!_appearance.isCurrentOwner(owner)) return;
        _accountThemePrefs = {...accounts, ..._accountThemePrefs};
        _accountThemePrefsLoaded = true;
        final saved = _accountThemePrefs[ownerId];
        if (saved != null &&
            saved.isNotEmpty &&
            _appearance.applyCacheRestore(owner, saved)) {
          notifyListeners();
        }
      }),
    );
  }

  Future<void> _persistThemePrefs({
    required AppearanceOwner owner,
    required int stateVersion,
    required AppearanceSnapshot snapshot,
  }) async {
    final ownerId = owner.accountId;
    if (owner.isGuest || ownerId == null) return;
    bool canWrite() => _appearance.canPersist(owner, stateVersion);
    if (!canWrite()) return;
    final themeModeWire = snapshot.themeMode.name.toUpperCase();
    final pendingCopy = snapshot.pending.isEmpty
        ? null
        : Map<String, dynamic>.of(snapshot.pending);
    final writer =
        _appearanceService?.persistAccountThemePrefs ??
        AppearanceService.saveAccountThemePrefs;
    final written = await writer(
      ownerId,
      themeKey: snapshot.themeKey,
      themeMode: themeModeWire,
      backgroundMotion: snapshot.backgroundMotion,
      pending: pendingCopy,
      shouldWrite: canWrite,
    );
    if (written && canWrite()) {
      _accountThemePrefs[ownerId] = {
        'themeKey': snapshot.themeKey,
        'theme': themeModeWire,
        'backgroundMotion': snapshot.backgroundMotion,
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
            _appearance.hasPending &&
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
  String? _speechLanguage;
  String get speechLanguage => _speechLanguage ?? locale.languageCode;

  // Installed voices are device-specific. Never share a choice across accounts.
  String get _speechLanguageKey => _accountId == null
      ? 'sign_camera_voice_language'
      : 'sign_voice_language_$_accountId';

  Future<void> _restoreSpeechLanguage(int epoch) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!isCurrent(epoch) || _speechLanguage != null) return;
      final language = prefs.getString(_speechLanguageKey);
      if (language == 'vi' || language == 'en') {
        update(() => _speechLanguage = language);
      }
    } catch (_) {
      // The app language is the default if local storage is unavailable.
    }
  }

  Future<bool> setSpeechLanguage(String language) async {
    if (language != 'vi' && language != 'en') return false;
    final epoch = _epoch;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (_disposed || epoch != _epoch) return false;
      final saved = await prefs.setString(_speechLanguageKey, language);
      if (saved && epoch == _epoch) update(() => _speechLanguage = language);
      return saved;
    } catch (_) {
      return false;
    }
  }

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
    _activeAppearanceSaves = 0;
    _appearanceRetry?.cancel();
    _appearanceRetry = null;
    fontScale = 1;
    speechSpeed = 1;
    speechPitch = 1;
    _speechLanguage = null;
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
      _reset();
      _accountId = accountId;
      unawaited(_restoreSpeechLanguage(_epoch));
      _guest = asGuest;
      _appearance.resetForOwner(_currentAppearanceOwner());
      _restoreOwnerThemePrefs();
      if (_guestDraft?.id == accountId) {
        sentence.addAll(_guestDraft!.sentence);
        sentenceSource = _guestDraft!.sentenceSource;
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
    String sentenceSource,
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
        sentenceSource: sentenceSource,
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
    _localeOwner = null;
    _pendingLanguage = null;
    if (hadPendingLocale) unawaited(_persistLocale());
    deletionRequest = null;
    _reset();
    name = '';
    email = '';
    _guest = false;
    _appearance.resetForOwner(_currentAppearanceOwner());
    _accountThemePrefs.clear();
    _accountThemePrefsLoaded = true;
    unawaited(AppearanceService.clearAccountThemePrefs());
    if (!_disposed) notifyListeners();
  }

  void _applySettings(
    Map<String, dynamic> settings, {
    required AppearanceRequestTicket ticket,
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
    final reconciled = _appearance.applyServerResponse(ticket, settings);
    if (!_appearance.hasPending) {
      _appearanceRetry?.cancel();
      _appearanceRetry = null;
    }
    if (reconciled.shouldPersist &&
        !ticket.owner.isGuest &&
        ticket.owner.accountId != null) {
      unawaited(
        _persistThemePrefs(
          owner: ticket.owner,
          stateVersion: reconciled.stateVersion,
          snapshot: reconciled.snapshot,
        ),
      );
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
    sourceLanguage: data['voiceLanguage'] == 'en' ? 'en' : 'vi',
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
    final appearanceTicket = _appearance.beginRequest();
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
        _applySettings(settings, ticket: appearanceTicket);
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
          _appearance.hasPending &&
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
    final validKey =
        trimmedKey != null && trimmedKey.isNotEmpty ? trimmedKey : null;
    final changes = <String, dynamic>{
      'themeKey': ?validKey,
      if (themeMode != null) 'theme': themeMode.name.toUpperCase(),
      'backgroundMotion': ?backgroundMotion,
    };
    if (changes.isEmpty) return true;
    final owner = _appearance.owner;
    if (owner.isGuest || (persisted && owner.accountId == null)) return false;
    final willSync = owner.accountId != null && service != null;
    late final AppearanceLocalEdit edit;
    update(() {
      edit = _appearance.recordLocalEdit(
        themeKey: validKey,
        themeMode: themeMode,
        backgroundMotion: backgroundMotion,
        markPending: willSync,
      );
      if (willSync) {
        _appearanceRetry?.cancel();
        _appearanceRetry = null;
      }
    });
    if (owner.accountId == null) return true;
    if (willSync) _activeAppearanceSaves++;
    try {
      await _persistThemePrefs(
        owner: owner,
        stateVersion: edit.stateVersion,
        snapshot: edit.snapshot,
      );
    } catch (_) {
      if (willSync && owner.epoch == _epoch && _activeAppearanceSaves > 0) {
        _activeAppearanceSaves--;
      }
      rethrow;
    }
    if (!_appearance.isCurrentOwner(owner) ||
        !_appearance.isLatestSave(edit.saveSeq)) {
      if (willSync && owner.epoch == _epoch && _activeAppearanceSaves > 0) {
        _activeAppearanceSaves--;
      }
      return false;
    }
    if (!willSync) return true;
    return _enqueueAppearanceFlush(
      owner: owner,
      saveSeq: edit.saveSeq,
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
        !_appearance.hasPending) {
      return Future.value(true);
    }
    if (_activeAppearanceSaves > 0) return Future.value(false);
    return _enqueueAppearanceFlush(
      owner: _appearance.owner,
      reportError: false,
    );
  }

  Future<bool> _enqueueAppearanceFlush({
    required AppearanceOwner owner,
    required bool reportError,
    int? saveSeq,
    bool alreadyCounted = false,
  }) {
    final intent = _appearance.enqueuePendingFlush(saveSeq: saveSeq);
    if (intent == null) {
      if (alreadyCounted &&
          owner.epoch == _epoch &&
          _activeAppearanceSaves > 0) {
        _activeAppearanceSaves--;
      }
      return Future.value(saveSeq == null);
    }
    if (!alreadyCounted) _activeAppearanceSaves++;
    final result = Completer<bool>();
    _settingsQueue = _settingsQueue.then((_) async {
      try {
        if (!_appearance.isCurrentOwner(owner)) {
          result.complete(false);
          return;
        }
        if (saveSeq != null && !_appearance.isLatestSave(saveSeq)) {
          result.complete(false);
          return;
        }
        final flush = _appearance.preparePendingFlush(intent);
        if (flush == null) {
          result.complete(saveSeq == null);
          return;
        }
        Future<void> run(int captured) async {
          if (captured != owner.epoch || !_appearance.isCurrentOwner(owner)) {
            return;
          }
          final settings = await service!.saveSettings(flush.payload);
          if (!_appearance.isCurrentOwner(owner)) return;
          update(() => _applySettings(settings, ticket: flush.ticket));
        }

        late final bool saved;
        if (reportError) {
          saved = await _mutate(run);
        } else if (!ready) {
          saved = false;
        } else {
          try {
            await run(owner.epoch);
            saved = _appearance.isCurrentOwner(owner);
          } catch (_) {
            saved = false;
          }
        }
        if (!saved &&
            _appearance.isCurrentOwner(owner) &&
            _appearance.hasPending) {
          _retryAppearanceLater(owner.epoch);
        }
        result.complete(saved);
      } finally {
        _appearance.finishIntent(intent);
        if (owner.epoch == _epoch && _activeAppearanceSaves > 0) {
          _activeAppearanceSaves--;
        }
        if (!result.isCompleted) result.complete(false);
      }
    });
    return result.future;
  }

  Future<bool> saveSettings(Map<String, dynamic> body) {
    if (guest) {
      body = Map.of(body)
        ..removeWhere((key, _) => GuestPreferences.themeFields.contains(key));
      if (body.isEmpty) return Future.value(false);
    }
    if (body.length == 1 && body['language'] is String) {
      return setLocale(Locale(body['language'] as String));
    }
    final owner = _appearance.owner;
    final touchedFields = AppearanceReconciler.fieldsIn(body);
    final intent = touchedFields.isEmpty
        ? null
        : _appearance.enqueueExplicitSave(touchedFields);
    return _enqueueSettingsSave(body, owner: owner, intent: intent);
  }

  Future<bool> _enqueueSettingsSave(
    Map<String, dynamic> body, {
    required AppearanceOwner owner,
    AppearanceQueuedIntent? intent,
  }) {
    final result = Completer<bool>();
    _settingsQueue = _settingsQueue.then((_) async {
      try {
        if (!_appearance.isCurrentOwner(owner)) {
          result.complete(false);
          return;
        }
        final prepared = _appearance.prepareExplicitSave(
          owner,
          body,
          intent: intent,
        );
        if (prepared == null) {
          result.complete(false);
          return;
        }
        final saved = await _mutate((captured) async {
          if (captured != owner.epoch || !_appearance.isCurrentOwner(owner)) {
            return;
          }
          if (owner.isGuest &&
              prepared.payload.keys.every(GuestPreferences.fields.contains)) {
            await GuestPreferences.save(
              prepared.payload,
              shouldWrite: () => _appearance.isCurrentOwner(owner),
            );
            if (!_appearance.isCurrentOwner(owner)) return;
            update(
              () => _applySettings(
                {..._currentSettingsSnapshot(), ...prepared.payload},
                ticket: prepared.ticket,
              ),
            );
            return;
          }
          if (service == null) {
            update(
              () => _applySettings(
                {..._currentSettingsSnapshot(), ...prepared.payload},
                ticket: prepared.ticket,
              ),
            );
            return;
          }
          final settings = await service!.saveSettings(prepared.payload);
          if (_appearance.isCurrentOwner(owner)) {
            update(() => _applySettings(settings, ticket: prepared.ticket));
          }
        });
        _appearance.finishIntent(intent);
        if (!owner.isGuest &&
            _appearance.isCurrentOwner(owner) &&
            _appearance.hasPending &&
            _activeAppearanceSaves == 0) {
          if (saved) {
            unawaited(retryAppearance());
          } else {
            _retryAppearanceLater(owner.epoch);
          }
        }
        result.complete(saved);
      } finally {
        _appearance.finishIntent(intent);
        if (!result.isCompleted) result.complete(false);
      }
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
    if (text.isEmpty) return;
    update(() {
      sentenceSource = 'vi';
      sentence.add(text);
    });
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
    final source = direction == ConversationDirection.signToSpeech
        ? sentenceSource
        : null;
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
          sourceLanguage: source ?? 'vi',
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
        voiceLanguage: source,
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
        _appearanceRetry?.cancel();
        _appearanceRetry = null;
        final ticket = _appearance.resetSettings();
        _applySettings({}, ticket: ticket);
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
    _appearance.dispose(_epoch);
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

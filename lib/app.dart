import 'l10n/l10n.dart';
import 'package:flutter/material.dart';
import 'features/profile/permanent_account_deletion.dart';
import 'package:flutter/services.dart';

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:provider/provider.dart';

import 'providers/auth_provider.dart';
import 'screens/admin/admin_dashboard_screen.dart';
import 'screens/admin/admin_learning_screen.dart';
import 'screens/admin/admin_rewards_screen.dart';
import 'screens/admin/admin_themes_screen.dart';
import 'screens/admin/admin_management_screens.dart';
import 'screens/admin/collection_moderation_screen.dart';
import 'services/admin/admin_workspace_service.dart';
import 'screens/staff/staff_workspace_screen.dart';
import 'services/user/user_data_service.dart';
import 'services/staff/staff_workspace_service.dart';

import 'core/app_state.dart';
import 'core/app_route.dart';
import 'core/theme.dart';
import 'core/navigation.dart';
import 'core/password_reset_link.dart';
import 'core/classroom_link.dart';
import 'features/auth/auth_screens.dart';
import 'features/auth/change_password_screen.dart';
import 'features/home/home_screen.dart';
import 'features/rewards/reward_celebration.dart';
import 'features/home/communication_hub.dart';
import 'features/recognition/recognition_screens.dart';
import 'features/speech/speech_screens.dart';
import 'features/library/library_screens.dart';
import 'features/profile/profile_screens.dart';
import 'features/classrooms/homework_widgets.dart';
import 'features/classrooms/my_classes_screen.dart';
import 'features/system/system_screens.dart';
import 'features/recognition/live_camera_screen.dart';
import 'widgets/ui.dart';
import 'features/learning/learning_hub.dart';
import 'features/learning/learning_history_screen.dart';
import 'features/learning/learning_insights_screen.dart';
import 'features/learning/camera_review_model.dart';
import 'features/learning/camera_review_screen.dart';
import 'features/learning/collection_screens.dart';
import 'features/learning/sentence_unit_screen.dart';
import 'features/learning/topic_learning_screen.dart';
import 'features/learning/topic_word_list_screen.dart';
import 'services/learning/learning_service.dart';
import 'services/learning/sentence_service.dart';
import 'services/api/api_client.dart';
import 'services/notifications/notification_service.dart';
import 'services/notifications/notification_navigation.dart';
import 'features/notifications/notification_screens.dart';
import 'features/rewards/rewards_screen.dart';

class SignVoiceApp extends StatefulWidget {
  const SignVoiceApp({
    super.key,
    this.initialScreen = 'S01',
    this.state,
    this.auth,
    this.adminService,
    this.staffService,
    this.learningService,
    this.sentenceService,
    this.enableLibraryUpdates = false,
  });
  final String initialScreen;
  final AppState? state;
  final AuthProvider? auth;
  final AdminWorkspaceService? adminService;
  final StaffWorkspaceService? staffService;
  final LearningService? learningService;
  final SentenceService? sentenceService;
  final bool enableLibraryUpdates;
  @override
  State<SignVoiceApp> createState() => _SignVoiceAppState();
}

class _SignVoiceAppState extends State<SignVoiceApp>
    with WidgetsBindingObserver {
  static final _adminResources = [...adminModules.keys, 'content'];
  final navigatorKey = GlobalKey<NavigatorState>();
  void _openNotification(String route) {
    final navigator = navigatorKey.currentState;
    if (navigator == null) return;
    unawaited(
      openNotificationRoute(
        navigator,
        route,
        languageCode: state.locale.languageCode,
      ).catchError((Object _) {
        if (navigator.mounted) navigator.pushNamed('/notifications');
      }),
    );
  }

  String? pendingNotificationRoute;
  static const _authLinks = MethodChannel('signvoice/auth-links');
  String? _activeResetLink;

  void _receiveResetLink(Object? value) {
    final route = validatedPasswordResetRoute(value) ?? validatedClassroomRoute(value);
    if (!mounted || route == null || _activeResetLink == route) return;
    _activeResetLink = route;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final navigator = navigatorKey.currentState;
      if (navigator == null) {
        _activeResetLink = null;
        return;
      }
      navigator.pushNamed(route).whenComplete(() {
        if (_activeResetLink == route) _activeResetLink = null;
      });
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  late final notifications = NotificationService(
    state,
    onOpen: (route) {
      if (navigatorKey.currentState == null) {
        pendingNotificationRoute = route;
      } else {
        _openNotification(route);
      }
    },
  );
  late final AppState state =
      widget.state ?? AppState(service: StartupUserDataService());
  late final AuthProvider auth = widget.auth ?? AuthProvider();
  late final AdminWorkspaceService adminService =
      widget.adminService ?? AdminWorkspaceService();
  late final LearningService learningService =
      widget.learningService ?? LearningService();
  late final SentenceService sentenceService =
      widget.sentenceService ?? SentenceService();
  String? _currentUserId;
  int? _themeEpoch;
  bool _notificationsStarted = false;
  Timer? _libraryTimer;
  bool _checkingLibrary = false;
  Future<void> _checkLibrary() async {
    if (_checkingLibrary || !mounted) return;
    _checkingLibrary = true;
    try {
      await ApiClient.instance.refreshLibraryRevision();
    } catch (_) {
      /* Retry on resume/next interval. */
    } finally {
      _checkingLibrary = false;
    }
  }

  void _watchLibrary() {
    if (!widget.enableLibraryUpdates) return;
    _libraryTimer?.cancel();
    unawaited(_checkLibrary());
    _libraryTimer = Timer.periodic(
      const Duration(seconds: 60),
      (_) => unawaited(_checkLibrary()),
    );
  }

  @override
  void initState() {
    super.initState();
    if (defaultTargetPlatform == TargetPlatform.android) {
      _authLinks.setMethodCallHandler((call) async {
        if (call.method == 'open') _receiveResetLink(call.arguments);
      });
      _authLinks
          .invokeMethod<String>('takePending')
          .then(_receiveResetLink)
          .catchError((Object _) {});
    }
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (pendingNotificationRoute != null && mounted) {
        _openNotification(pendingNotificationRoute!);
        pendingNotificationRoute = null;
      }
    });
    auth.addListener(_syncUser);
    if (auth.state == AuthState.initial) {
      unawaited(auth.initialize());
    }
    _syncUser();
    _watchLibrary();
    if (widget.enableLibraryUpdates) {
      unawaited(state.refreshAppearance());
    }
  }

  void _syncUser() {
    final user = auth.user;
    if (auth.isAuthenticated && user != null) {
      if (_currentUserId != user.id) {
        _currentUserId = user.id;
        state.bindAccount(
          user.id,
          asGuest: user.isGuest,
          displayName: user.displayName,
          userEmail: user.email ?? '',
          userAvatarUrl: user.avatarUrl,
        );
      } else {
        state.enter(
          asGuest: user.isGuest,
          displayName: user.displayName,
          userEmail: user.email ?? '',
        );
      }
    } else if (auth.state == AuthState.unauthenticated) {
      _currentUserId = null;
      state.unbindAccount();
    }
    if (!_notificationsStarted &&
        (auth.isAuthenticated || auth.state == AuthState.unauthenticated)) {
      _notificationsStarted = true;
      notifications.start();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState lifecycle) {
    if (lifecycle == AppLifecycleState.resumed) {
      unawaited(state.retryLocale());
      unawaited(state.retryAppearance());
      if (widget.enableLibraryUpdates) {
        unawaited(state.refreshAppearance());
      }
      _watchLibrary();
    } else if (lifecycle == AppLifecycleState.paused ||
        lifecycle == AppLifecycleState.detached ||
        lifecycle == AppLifecycleState.hidden) {
      _libraryTimer?.cancel();
    }
    if (_notificationsStarted && lifecycle == AppLifecycleState.resumed) {
      auth.refreshUser();
      notifications.refreshInbox();
      notifications.retry();
    }
  }

  @override
  void dispose() {
    if (defaultTargetPlatform == TargetPlatform.android) {
      _authLinks.setMethodCallHandler(null);
    }
    WidgetsBinding.instance.removeObserver(this);
    notifications.dispose();
    _libraryTimer?.cancel();
    auth.removeListener(_syncUser);
    if (widget.auth == null) auth.dispose();
    if (widget.state == null) state.dispose();
    super.dispose();
  }

  Route<void> _route(RouteSettings settings) => MaterialPageRoute<void>(
    settings: settings,
    builder: (context) => _screen(context, settings),
  );

  Widget _screen(BuildContext context, RouteSettings settings) {
    final location = settings.name == '/'
        ? widget.initialScreen
        : settings.name ?? '';
    final route = AppRoute.parse(location, adminResources: _adminResources);

    if (!route.known) {
      return AppPage(
        title: context.l10n.notFound,
        child: EmptyView(
          title: context.l10n.invalidLink,
          description: context.l10n.missingPage,
          action: Builder(
            builder: (context) => TextButton(
              onPressed: () => backOrHome(context),
              child: Text(context.l10n.back),
            ),
          ),
        ),
      );
    }
if (route.uri.path == '/reset-password') {
      return ResetPasswordScreen(
        token: route.uri.queryParameters['token'] ?? '',
      );
    }
    if (route.screenId == 'S05' || route.screenId == 'S06') {
      return AuthScreen(
        register: route.screenId == 'S06',
        returnRoute: route.uri.queryParameters['returnTo'],
        notice: route.uri.queryParameters['reason'] == 'account-deleted' ? context.l10n.accountClosed : null,
      );
    }
    if (route.uri.pathSegments.length == 3 &&
        route.uri.pathSegments[0] == 'collections' &&
        route.uri.pathSegments[1] == 'shared') {
      return SharedSignCollectionScreen(code: route.uri.pathSegments[2]);
    }
    if (route.uri.path == '/collections/discover') {
      return const PublicSignCollectionsScreen();
    }
    final id = route.screenId!;
    final libraryRoute =
        const {'S08', 'S22', 'S23', 'S24', 'catalog'}.contains(id) ||
        (id.startsWith('/learn') &&
            id != '/learn/personal' &&
            id != '/learn?tab=2') ||
        id.startsWith('/dictionary/') ||
        id.startsWith('/admin/dictionary') ||
        id.startsWith('/staff/content');
    return libraryRoute
        ? _LibraryBoundary(builder: () => AccessGate(screenId: id))
        : AccessGate(screenId: id);
  }

  @override
  Widget build(BuildContext context) => MultiProvider(
    providers: [
      ChangeNotifierProvider.value(value: auth),
      ChangeNotifierProvider.value(value: notifications),
      Provider.value(value: adminService),
      Provider.value(value: learningService),
      Provider.value(value: sentenceService),
      Provider.value(value: widget.staffService ?? StaffWorkspaceService()),
    ],
    child: AppScope(
      state: state,
      child: AnimatedBuilder(
        animation: state,
        builder: (context, child) {
          final highContrast =
              MediaQuery.maybeHighContrastOf(context) ?? false;
          final activeTheme = state.resolvedTheme(highContrast: highContrast);
          final ownerChanged = _themeEpoch != state.accountEpoch;
          _themeEpoch = state.accountEpoch;
          return MaterialApp(
            themeAnimationDuration: ownerChanged ? Duration.zero : kThemeAnimationDuration,
            title: 'SignVoice',
            navigatorKey: navigatorKey,
            debugShowCheckedModeBanner: false,
            locale: state.locale,
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            theme: makeTheme(dark: false, activeTheme: activeTheme),
            darkTheme: makeTheme(dark: true, activeTheme: activeTheme),
            themeMode: state.themeMode,
            // Share route parsing for startup links and navigation within the app.
            // A reset/OAuth link must never mount a splash timer behind its page.
            onGenerateInitialRoutes: (location) => [
              _route(RouteSettings(name: location)),
            ],
            onGenerateRoute: _route,
            builder: _appBuilder,
          );
        },
      ),
    ),
  );
  Widget _appBuilder(BuildContext context, Widget? navigator) {
    final media = MediaQuery.of(context);
    final content = MediaQuery(
      data: media.copyWith(
        textScaler: TextScaler.linear(
          media.textScaler.scale(1) * state.fontScale,
        ),
      ),
      child: state.deletionRequest == null ? navigator! : Column(children: [
        DeletionStatusBanner(state: state), Expanded(child: navigator!),
      ]),
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        final desktopFrame = switch (defaultTargetPlatform) {
          TargetPlatform.windows ||
          TargetPlatform.macOS ||
          TargetPlatform.linux => true,
          _ => false,
        };
        if (!desktopFrame || constraints.maxWidth < 600) return content;
        return ColoredBox(
          color: const Color(0xFFE2E8F0),
          child: Center(
            child: Container(
              margin: const EdgeInsets.all(16),
              constraints: const BoxConstraints(maxWidth: 440, maxHeight: 920),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(28),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x260F172A),
                    blurRadius: 28,
                    offset: Offset(0, 12),
                  ),
                ],
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(28),
                child: content,
              ),
            ),
          ),
        );
      },
    );
  }
}

class _LibraryBoundary extends StatelessWidget {
  const _LibraryBoundary({required this.builder});
  final Widget Function() builder;
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<int>(
    valueListenable: ApiClient.instance.libraryChanged,
    builder: (_, revision, _) =>
        KeyedSubtree(key: ValueKey('library-$revision'), child: builder()),
  );
}

class AccessGate extends StatelessWidget {
  const AccessGate({
    super.key,
    required this.screenId,
  });
  final String screenId;

  @override
  Widget build(BuildContext context) {
    if (const {
      'S01',
      'S02',
      'S03',
      'S04',
      'S05',
      'S06',
      'S07',
    }.contains(screenId)) {
      return screenFor(screenId);
    }
    final auth = context.watch<AuthProvider>();
    if (auth.state == AuthState.initial ||
        auth.isRestoringSession ||
        (auth.isLoading && auth.user != null)) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!auth.isAuthenticated) {
      if (screenId == 'S22' || screenId == '/dictionary/browse') {
        return const DictionaryScreen();
      }
      if (screenId.startsWith('/dictionary/')) {
        return SignDetailScreen(
          entryId: Uri.decodeComponent(screenId.split('/').last),
        );
      }
      return AuthScreen(returnRoute: screenId);
    }
    final state = AppScope.of(context);
    if (state.persisted && !state.ready) {
      return Scaffold(
        appBar: AppBar(title: Text(context.l10n.accountData)),
        body: Center(
          child: state.syncing
              ? const CircularProgressIndicator()
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Padding(
                      padding: const EdgeInsets.all(20),
                      child: Text(context.l10n.loadFailed),
                    ),
                    FilledButton(
                      onPressed: state.synchronize,
                      child: Text(context.l10n.retry),
                    ),
                    TextButton(
                      onPressed: () async {
                        await auth.logout();
                      },
                      child: Text(context.l10n.logout),
                    ),
                  ],
                ),
        ),
      );
    }
    final isAdminRoute = screenId == 'admin' || screenId.startsWith('/admin/');
    final resource = screenId.startsWith('/admin/collections/')
        ? 'collections'
        : screenId.split('/').last;
    final permission = resource == 'content'
        ? 'dictionary:read'
        : '$resource:read';
    if ((isAdminRoute &&
            (!auth.isStaff ||
                (screenId != 'admin' &&
                    (!auth.can(permission) ||
                        (const [
                              'users',
                              'roles',
                              'sessions',
                            ].contains(resource) &&
                            !auth.isAdmin))))) ||
        ((screenId == 'staff' || screenId.startsWith('/staff/')) &&
            (!auth.isStaff ||
                (screenId.startsWith('/staff/users') &&
                    (!auth.isAdmin || !auth.can('users:read'))) ||
                (screenId.startsWith('/staff/content') &&
                    !auth.can('dictionary:read'))))) {
      return AppPage(
        title: context.l10n.access,
        child: Column(
          children: [
            const Text('403'),
            Semantics(liveRegion: true, child: Notice(context.l10n.forbidden)),
            TextButton(onPressed: () => auth.refreshUser(),
                child: Text(context.l10n.retry)),
            TextButton(
              onPressed: () => openRoot(context, 'S25'),
              child: Text(context.l10n.back),
            ),
          ],
        ),
      );
    }
    if (Uri.parse(screenId).path == '/app/lop-cua-toi') {
      final route = validatedClassroomRoute(screenId);
      if (route == null) {
        return AppPage(
          title: context.l10n.notFound,
          child: EmptyView(
            title: context.l10n.invalidLink,
            description: context.l10n.missingPage,
          ),
        );
      }
      return MyClassesScreen(code: Uri.parse(route).queryParameters['code']);
    }
    if (screenId.startsWith('/assignments/')) {
      final parts = Uri.parse(screenId).pathSegments;
      if (parts.length == 2) {
        return AssignmentDetailScreen(assignmentId: parts[1]);
      }
    }
    if (screenId.startsWith('/collections/')) {
      final parts = Uri.parse(screenId).pathSegments;
      if (parts.length == 3 && parts[1] == 'save') {
        return SignCollectionsScreen(saveEntryId: parts[2]);
      }
      if (parts.length == 3 && const {'add', 'personal'}.contains(parts[2])) {
        return CollectionWordPickerScreen(
          id: parts[1],
          personal: parts[2] == 'personal',
        );
      }
      return SignCollectionScreen(id: parts[1]);
    }
    if (screenId == '/learn/personal') {
      return const SignCollectionsScreen();
    }
    if (screenId == 'admin') {
      return const AdminDashboardScreen();
    }
    if (isAdminRoute) {
      if (resource == 'learning') return const AdminLearningScreen();
      if (resource == 'rewards') return const AdminRewardsScreen();
      if (resource == 'themes') return const AdminThemesScreen();
      if (resource == 'collections') {
        final parts = Uri.parse(screenId).pathSegments;
        return CollectionModerationScreen(
          id: parts.length == 3 ? parts[2] : null,
        );
      }
      return AdminResourceScreen(
        resource: resource == 'content' ? 'dictionary' : resource,
        review: resource == 'content',
      );
    }
    if (screenId == 'staff') {
      return const AdminDashboardScreen();
    }
    if (screenId == '/notifications' || screenId == '/study-reminder' || screenId == '/rewards') {
      final page = screenId == '/rewards' ? const RewardsScreen() : screenId == '/notifications'
          ? const NotificationsScreen()
          : const StudyReminderScreen();
      return page;
    }
    if (screenId.startsWith('/staff/')) {
      return StaffWorkspaceScreen(path: screenId);
    }
    if (screenId.startsWith('/learn')) {
      final uri = Uri.parse(screenId);
      if (uri.path == '/learn/insights') return const LearningInsightsScreen();
      if (uri.path == '/learn/history') {
        return LearningHistoryScreen(entryId: uri.queryParameters['entryId']);
      }
      final rawAssignmentId = uri.queryParameters['assignmentId'];
      final assignmentId =
          rawAssignmentId != null &&
              RegExp(r'^[a-fA-F0-9]{24}$').hasMatch(rawAssignmentId)
          ? rawAssignmentId.toLowerCase()
          : null;
      if (uri.pathSegments.length == 3 && uri.pathSegments[1] == 'quiz') {
        return CameraRecallReviewScreen(
          quizId: uri.pathSegments[2],
          assignmentId: assignmentId,
        );
      }
      if (uri.path == '/learn/sentence-review') {
        return const CombinedCameraReviewScreen(
          mode: CombinedReviewMode.sentenceCamera,
        );
      }
      if (uri.pathSegments.length == 3 && uri.pathSegments[1] == 'topic') {
        final topicId = uri.pathSegments[2];
        if (uri.queryParameters['study'] == '1') {
          return TopicLearningScreen(
            topicId: topicId, study: true,
            initialPage: int.tryParse(uri.queryParameters['page'] ?? ''),
            initialWordId: uri.queryParameters['word'],
            initialCameraStep: uri.queryParameters['step'] == 'camera',
            assignmentId: assignmentId,
          );
        }
        if (uri.queryParameters['sentences'] == '1') {
          if (uri.queryParameters['review'] == '1') {
            return CombinedCameraReviewScreen(
              mode: CombinedReviewMode.sentenceCamera,
              topicId: topicId,
            );
          }
          return SentenceUnitScreen(topicId: topicId, reviewOnly: false);
        }
        final stageParam = uri.queryParameters['stage'];
        final initialStage =
            const {'ALL', 'LEARNING', 'REMEMBERED', 'REVIEW'}.contains(
              stageParam,
            )
            ? stageParam!
            : 'ALL';
        return TopicWordListScreen(
          topicId: topicId,
          initialStage: initialStage,
          assignmentId: assignmentId,
        );
      }
      if (uri.path == '/learn' && uri.queryParameters['tab'] == '2') {
        return const SignCollectionsScreen();
      }
      return LearningHub(
        initialTab: (int.tryParse(uri.queryParameters['tab'] ?? '') ?? 0).clamp(
          0,
          2,
        ),
      );
    }
    if (screenId == '/dictionary/browse') return const DictionaryScreen();
    if (screenId.startsWith('/dictionary/')) {
      return SignDetailScreen(
        entryId: Uri.decodeComponent(screenId.split('/').last),
      );
    }
    if (screenId.startsWith('/conversations/')) {
      final child = HistoryDetailScreen(id: screenId.split('/').last);
      return child;
    }
    final page = screenFor(screenId);
    return page;
  }
}

Widget screenFor(String id) => switch (id) {
  '/communicate' => const CommunicationHub(),
  'S01' => const SplashScreen(),
  'S02' => const OnboardingScreen(index: 0),
  'S03' => const OnboardingScreen(index: 1),
  'S04' => const OnboardingScreen(index: 2),
  'S05' => const AuthScreen(),
  'S06' => const AuthScreen(register: true),
  'S07' => const ForgotPasswordScreen(),
  'S08' => const RewardCelebrationHost(child: HomeScreen()),
  'S09' => const LiveCameraScreen(),
  'S10' => const LiveCameraScreen(),
  'S11' => const LiveCameraScreen(),
  'S12' => const LiveCameraScreen(),
  'S13' => const SentenceScreen(),
  'S14' => const VoicePlaybackScreen(),
  'S15' => const PermissionScreen(camera: false),
  'S16' => const SpeechCaptureScreen(),
  'S17' => const SpeechCaptureScreen(listening: true),
  'S18' => const TranscriptScreen(),
  'S19' => const TranscriptScreen(fullscreen: true),
  'S20' => const HistoryScreen(),
  'S21' => const HistoryDetailScreen(),
  'S22' => const LearningHub(),
  'S23' => const SignDetailScreen(),
  'S24' => const DictionaryScreen(favoritesOnly: true),
  'S25' => const ProfileScreen(),
  'S26' => const EditProfileScreen(),
  'change-password' => const ChangePasswordScreen(),
  'S27' => const VoiceSettingsScreen(),
  'S28' => const AppearanceScreen(),
  'S29' => const SyncScreen(),
  'S30' => const PrivacyScreen(),
  'S31' => const AboutScreen(),
  'SS01' ||
  'SS02' ||
  'SS03' ||
  'SS04' ||
  'SS05' ||
  'SS06' => SystemScreen(id: id),
  'ai_vision' => const LiveCameraScreen(),
  _ => const ScreenCatalog(),
};

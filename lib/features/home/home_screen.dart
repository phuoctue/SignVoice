import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../widgets/ui.dart';
import '../../widgets/theme_motif_backdrop.dart';
import '../../widgets/notification_bell.dart';
import '../../widgets/user_avatar.dart';
import '../../providers/auth_provider.dart';
import '../../services/learning/learning_service.dart';
import 'featured_dictionary.dart';
import 'today_review_card.dart';
import '../learning/today_queue_card.dart';
import '../onboarding/first_run.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Timer? _dictionaryWarmup;
  String? _reviewQueueOwner;
  bool _reviewQueueKnown = false;
  String? _newLearnerOwner;
  bool _isNewLearner = false;
  String? _postTourBannerOwner;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted &&
          AppScope.of(context).persisted &&
          !AppScope.of(context).hasFreshHomeHistory) {
        AppScope.of(context).loadHistory(search: '');
      }
      if (!mounted) return;
      final auth = context.read<AuthProvider>();
      final owner = '${auth.user?.id}:${auth.accountEpoch}';
      unawaited(
        openFirstRun(
          context,
          automatic: true,
          onSkipped: () {
            if (!mounted) return;
            final current = context.read<AuthProvider>();
            if ('${current.user?.id}:${current.accountEpoch}' == owner) {
              setState(() => _postTourBannerOwner = owner);
            }
          },
        ),
      );
      _dictionaryWarmup = Timer(const Duration(seconds: 1), () async {
        if (!mounted) return;
        final auth = context.read<AuthProvider>();
        if (!auth.isAuthenticated || auth.user?.isGuest != false) return;
        try {
          await context.read<LearningService>().topics();
        } catch (_) {
          /* Dictionary navigation retries normally. */
        }
      });
    });
  }

  @override
  void dispose() {
    _dictionaryWarmup?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final auth = context.watch<AuthProvider>();
    final reviewOwner = '${auth.user?.id}:${auth.accountEpoch}';
    final queueKnownForOwner =
        _reviewQueueOwner == reviewOwner && _reviewQueueKnown;
    final hideEmptyQueue =
        queueKnownForOwner && _newLearnerOwner == reviewOwner && _isNewLearner;
    final name = state.guest ? context.l10n.guest : state.name;
    final hour = DateTime.now().hour;
    final greeting = hour < 12
        ? context.l10n.restGoodMorning
        : hour < 18
        ? context.l10n.restGoodAfternoon
        : context.l10n.restGoodEvening;
    return AppPage(
      title: context.l10n.home,
      padding: const EdgeInsets.all(16),
      showBack: false,
      tabIndex: 0,
      actions: [
        IconButton(
          key: const ValueKey('home-dictionary'),
          tooltip: context.l10n.learnDictionary,
          style: IconButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: () => pushAppRoute(context, '/dictionary/browse'),
          icon: const Icon(Icons.menu_book_outlined),
        ),
        const NotificationBell(),
        Padding(
          padding: const EdgeInsets.only(right: 14),
          child: IconButton(
            tooltip: context.l10n.restOpenProfile,
            onPressed: () => openRoot(context, 'S25'),
            icon: ExcludeSemantics(
              child: UserAvatar(
                accountId: state.accountId,
                radius: 18,
                name: name,
                url: state.avatarUrl,
                frameStyle: state.rewardFrame,
                color: AppColors.blue,
              ),
            ),
          ),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ThemeHeroBanner(
            key: const ValueKey('home-theme-hero'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Heading(name, size: 20),
                const SizedBox(height: 2),
                BodyText(
                  context.l10n.restP0LetSLearnForAFewMinutes(
                    greeting.replaceAll(',', ''),
                  ),
                ),
              ],
            ),
          ),
          if (_postTourBannerOwner == reviewOwner) ...[
            const SizedBox(height: 12),
            AppCard(
              key: const ValueKey('home-first-run-next-action'),
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      context.l10n.restYouSkippedTheTourYouCanStillStart,
                      style: TextStyle(fontSize: 13.5, height: 1.4),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      FilledButton.icon(
                        key: const ValueKey('home-first-run-next-cta'),
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () {
                          setState(() => _postTourBannerOwner = null);
                          pushAppRoute(context, '/learn');
                        },
                        icon: const Icon(Icons.menu_book_outlined, size: 18),
                        label: Text(context.l10n.restChooseYourFirstLesson),
                      ),
                      TextButton(
                        style: TextButton.styleFrom(
                          minimumSize: const Size(48, 48),
                        ),
                        onPressed: () =>
                            setState(() => _postTourBannerOwner = null),
                        child: Text(context.l10n.learnClose),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 16),
          Column(
            key: const ValueKey('home-communicate-section'),
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Heading(context.l10n.restCommunicate, size: 18),
              const SizedBox(height: 10),
              LayoutBuilder(
                builder: (context, constraints) {
                  final width =
                      constraints.maxWidth >= 720 &&
                          MediaQuery.textScalerOf(context).scale(1) < 1.6
                      ? (constraints.maxWidth - 12) / 2
                      : constraints.maxWidth;
                  return Wrap(
                    spacing: 12,
                    runSpacing: 10,
                    children: [
                      SizedBox(
                        width: width,
                        child: _FeatureCard(
                          key: const ValueKey('home-comm-sign-to-speech'),
                          title: context.l10n.restSignSpeech,
                          description: context.l10n.homeSignSpeechShortDesc,
                          actionLabel: context.l10n.restStartRecognition,
                          color: AppColors.blue,
                          endColor: const Color(0xFF1D4ED8),
                          icon: Icons.back_hand_outlined,
                          onTap: () => openScreen(context, 'S10'),
                        ),
                      ),
                      SizedBox(
                        width: width,
                        child: _FeatureCard(
                          key: const ValueKey('home-comm-speech-to-sign'),
                          title: context.l10n.restSpeechImages,
                          description: context.l10n.homeSpeechImagesShortDesc,
                          actionLabel: context.l10n.restSpeakOrType,
                          color: const Color(0xFF0D9488),
                          endColor: const Color(0xFF0F766E),
                          icon: Icons.mic_none,
                          onTap: () => openScreen(context, 'S15'),
                        ),
                      ),
                    ],
                  );
                },
              ),
            ],
          ),
          const SizedBox(height: 16),
          Visibility(
            visible: !hideEmptyQueue,
            maintainState: true,
            child: Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: TodayQueueCard(
                key: ValueKey(
                  'home-queue:${auth.user?.id}:${auth.accountEpoch}',
                ),
                service: context.read<LearningService>(),
                enabled: auth.isAuthenticated && auth.user?.isGuest == false,
                onAvailabilityChanged: (known) {
                  if (!mounted) return;
                  setState(() {
                    _reviewQueueOwner = reviewOwner;
                    _reviewQueueKnown = known;
                  });
                },
              ),
            ),
          ),
          TodayReviewCard(
            key: ValueKey('home-review:${auth.user?.id}:${auth.accountEpoch}'),
            service: context.read<LearningService>(),
            enabled: auth.isAuthenticated && auth.user?.isGuest == false,
            queueUnknown: !queueKnownForOwner,
            onNewLearnerChanged: (isNewLearner) {
              if (!mounted) return;
              if (_newLearnerOwner == reviewOwner &&
                  _isNewLearner == isNewLearner) {
                return;
              }
              setState(() {
                _newLearnerOwner = reviewOwner;
                _isNewLearner = isNewLearner;
              });
            },
          ),
          const SizedBox(height: 24),
          _SectionTitle(
            context.l10n.restExploreTheDictionary,
            () => openRoot(context, 'S22'),
          ),
          const SizedBox(height: 10),
          if (context.l10n.localeName == 'en')
            Text(context.l10n.learnVietnameseContent),
          const FeaturedDictionary(),
        ],
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.title, this.onTap);
  final String title;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(child: Heading(title, size: 17)),
      TextButton(onPressed: onTap, child: Text(context.l10n.restViewAll)),
    ],
  );
}

class _FeatureCard extends StatelessWidget {
  const _FeatureCard({
    super.key,
    required this.title,
    required this.description,
    required this.actionLabel,
    required this.color,
    required this.endColor,
    required this.icon,
    required this.onTap,
  });
  final String title, description, actionLabel;
  final Color color, endColor;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final allowWrap = MediaQuery.textScalerOf(context).scale(1) > 1.25;
    return Semantics(
      button: true,
      hint: actionLabel,
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(18),
        clipBehavior: Clip.antiAlias,
        child: Ink(
          width: double.infinity,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [color, endColor],
            ),
            border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
          ),
          child: InkWell(
            onTap: onTap,
            splashColor: Colors.white.withValues(alpha: 0.14),
            highlightColor: Colors.white.withValues(alpha: 0.08),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 68),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 11,
                ),
                child: Row(
                  children: [
                    ExcludeSemantics(
                      child: Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.18),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(icon, color: Colors.white, size: 22),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            maxLines: allowWrap ? null : 1,
                            overflow: allowWrap
                                ? TextOverflow.visible
                                : TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 15.5,
                              height: 1.2,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            description,
                            maxLines: allowWrap ? null : 1,
                            overflow: allowWrap
                                ? TextOverflow.visible
                                : TextOverflow.ellipsis,
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.92),
                              fontSize: 12.5,
                              height: 1.25,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    ExcludeSemantics(
                      child: Container(
                        width: 32,
                        height: 32,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.arrow_forward_rounded,
                          color: Colors.white,
                          size: 18,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

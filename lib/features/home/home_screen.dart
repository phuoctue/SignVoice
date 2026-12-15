import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../widgets/ui.dart';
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
          Heading(name, size: 20),
          const SizedBox(height: 2),
          BodyText(
            context.l10n.restP0LetSLearnForAFewMinutes(
              greeting.replaceAll(',', ''),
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
          const SizedBox(height: 12),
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
          Heading(context.l10n.restCommunicate, size: 18),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, constraints) {
              final width =
                  constraints.maxWidth >= 720 &&
                      MediaQuery.textScalerOf(context).scale(1) < 1.6
                  ? (constraints.maxWidth - 16) / 2
                  : constraints.maxWidth;
              return Wrap(
                spacing: 16,
                runSpacing: 16,
                children: [
                  SizedBox(
                    width: width,
                    child: _FeatureCard(
                      title: context.l10n.restSignSpeech,
                      description:
                          context.l10n.restTurnHandSignsIntoTextAndSpeech,
                      label: context.l10n.restStartRecognition,
                      color: AppColors.blue,
                      icon: Icons.back_hand_outlined,
                      onTap: () => openScreen(context, 'S10'),
                    ),
                  ),
                  SizedBox(
                    width: width,
                    child: _FeatureCard(
                      title: context.l10n.restSpeechImages,
                      description:
                          context.l10n.restSpeakOrTypeVietnameseToSeeSignImages,
                      label: context.l10n.restSpeakOrType,
                      color: AppColors.teal,
                      icon: Icons.mic_none,
                      onTap: () => openScreen(context, 'S15'),
                    ),
                  ),
                ],
              );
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
    required this.title,
    required this.description,
    required this.label,
    required this.color,
    required this.icon,
    required this.onTap,
  });
  final String title, description, label;
  final Color color;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(16),
    width: double.infinity,
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(22),
      gradient: LinearGradient(
        colors: [color, Color.lerp(color, Colors.black, .18)!],
      ),
    ),
    child: Stack(
      children: [
        Positioned(
          right: 0,
          top: 0,
          child: Icon(icon, size: 40, color: Colors.white.withAlpha(40)),
        ),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: Colors.white, size: 26),
            const SizedBox(height: 12),
            Text(
              title,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              description,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 13,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: onTap,
              style: FilledButton.styleFrom(
                backgroundColor: Colors.white,
                foregroundColor: color,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              child: Text(
                '$label →',
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ],
        ),
      ],
    ),
  );
}

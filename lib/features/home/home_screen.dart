import '../../widgets/guest_data_panel.dart';

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../widgets/ui.dart';
import '../../widgets/user_avatar.dart';
import '../../providers/auth_provider.dart';
import '../../services/learning/learning_service.dart';
import 'featured_dictionary.dart';
import 'today_review_card.dart';
import '../onboarding/first_run.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Timer? _dictionaryWarmup;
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
      unawaited(openFirstRun(context, automatic: true));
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
    final name = state.guest ? 'Khách' : state.name;
    final hour = DateTime.now().hour;
    final greeting = hour < 12
        ? 'Chào buổi sáng,'
        : hour < 18
        ? 'Chào buổi chiều,'
        : 'Chào buổi tối,';
    return AppPage(
      title: 'Trang chủ',
      padding: const EdgeInsets.all(16),
      showBack: false,
      tabIndex: 0,
      actions: [
        IconButton(
          tooltip: 'Thông báo',
          icon: const Icon(Icons.notifications_none),
          onPressed: () => pushAppRoute(context, '/notifications'),
        ),
        Padding(
          padding: const EdgeInsets.only(right: 14),
          child: IconButton(
            tooltip: 'Mở trang cá nhân',
            onPressed: () => openRoot(context, 'S25'),
            icon: ExcludeSemantics(
              child: UserAvatar(
                accountId: state.accountId,
                radius: 18,
                name: name,
                url: state.avatarUrl,
                color: AppColors.blue,
              ),
            ),
          ),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (state.guest) const GuestDataPanel(compact: true),
          Heading(name, size: 20),
          const SizedBox(height: 2),
          BodyText('${greeting.replaceAll(',', '')}. Cùng học vài phút nhé.'),
          const SizedBox(height: 12),
          TodayReviewCard(
            key: ValueKey('home-review:${auth.user?.id}:${auth.accountEpoch}'),
            service: context.read<LearningService>(),
            enabled: auth.isAuthenticated && auth.user?.isGuest == false,
          ),
          const SizedBox(height: 24),
          const Heading('Giao tiếp', size: 18),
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
                      title: 'Ký hiệu → Giọng nói',
                      description:
                          'Chuyển ký hiệu tay thành văn bản và lời nói.',
                      label: 'Bắt đầu nhận diện',
                      color: AppColors.blue,
                      icon: Icons.back_hand_outlined,
                      onTap: () => openScreen(context, 'S10'),
                    ),
                  ),
                  SizedBox(
                    width: width,
                    child: _FeatureCard(
                      title: 'Giọng nói → Hình ảnh',
                      description:
                          'Nói hoặc nhập văn bản để xem ảnh và video ký hiệu.',
                      label: 'Nói hoặc nhập văn bản',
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
          _SectionTitle('Khám phá từ điển', () => openRoot(context, 'S22')),
          const SizedBox(height: 10),
          const FeaturedDictionary(),
          const SizedBox(height: 22),
          _SectionTitle('Lịch sử gần đây', () => openRoot(context, 'S20')),
          const SizedBox(height: 10),
          if (state.history.isEmpty)
            const AppCard(
              child: EmptyView(
                title: 'Chưa có lịch sử hội thoại',
                description: 'Lưu kết quả phiên dịch để xem lại tại đây.',
              ),
            ),
          for (final item in state.history.take(2)) ...[
            AppCard(
              onTap: () {
                state.selectConversation(item);
                openScreen(context, 'S21');
              },
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SignVoiceBadge(
                    item.label,
                    color: item.direction == ConversationDirection.signToSpeech
                        ? AppColors.blue
                        : AppColors.teal,
                  ),
                  const SizedBox(height: 10),
                  Text(
                    item.content,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 6),
                  BodyText(item.time),
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],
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
      TextButton(onPressed: onTap, child: const Text('Xem tất cả')),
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

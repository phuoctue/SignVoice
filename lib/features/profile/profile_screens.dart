import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../models/user_model.dart';
import '../../providers/auth_provider.dart';
import '../../services/auth/google_sign_in_native.dart';
import '../../services/user/avatar_picker.dart';
import '../../widgets/guest_data_panel.dart';
import '../../widgets/ui.dart';
import '../../services/api/user_error.dart';
import '../../widgets/user_avatar.dart';
import '../auth/auth_screens.dart';
import 'account_data_actions.dart';
import '../learning/offline_topic_screen.dart';
import 'legal_info_screens.dart';
import '../onboarding/first_run.dart';
import '../rewards/rewards_screen.dart';
import '../rewards/avatar_reward_picker.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});
  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        final auth = context.read<AuthProvider>();
        auth.refreshUser().then((_) => auth.loadGuestTrial());
      }
    });
  }

  String _roleLabel(AuthProvider auth) =>
      auth.user?.customRoleName ??
      (auth.isAdmin
          ? 'Quản trị viên'
          : auth.isStaff
          ? 'Nhân viên'
          : 'Người dùng');

  Widget desktopProfile(
    BuildContext context,
    AppState state,
    AuthProvider auth,
  ) {
    Widget group(
      String title,
      List<(String, String, IconData, String)> rows,
    ) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Heading(title, size: 16),
        const SizedBox(height: 8),
        for (var i = 0; i < rows.length; i++) ...[
          if (i > 0) const SizedBox(height: 8),
          IconTile(
            icon: rows[i].$3,
            title: rows[i].$1,
            subtitle: rows[i].$2,
            onTap: () => openScreen(context, rows[i].$4),
          ),
        ],
        const SizedBox(height: 16),
      ],
    );
    final info = AppCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          UserAvatar(
            frameStyle: state.rewardFrame, emoji: state.rewardEmoji, title: state.rewardTitle,
            accountId: state.accountId,
            name: state.name,
            url: state.avatarUrl,
            color:
                avatarColors[state.avatarColor.clamp(
                  0,
                  avatarColors.length - 1,
                )],
          ),
          const SizedBox(height: 16),
          Heading(state.name, center: true),
          const SizedBox(height: 8),
          BodyText(state.email, center: true),
          const SizedBox(height: 12),
          SignVoiceBadge(_roleLabel(auth)),
          if (state.guest) ...[
            const SizedBox(height: 12),
            const GuestDataPanel(returnRoute: 'S25'),
          ],
        ],
      ),
    );
    final settings = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!state.guest) IconTile(icon: Icons.emoji_events_outlined, title: 'Phần thưởng', subtitle: 'Huy hiệu và mốc học liên tục',
          onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const RewardsScreen()))),
        if (!state.guest)
          IconTile(
            icon: Icons.school_outlined,
            title: 'Xem lại hướng dẫn bắt đầu',
            subtitle: 'Mục tiêu, camera và lộ trình học',
            onTap: () => openFirstRun(context),
          ),
        group('Tài khoản', [
          (
            'Khu vực quản trị',
            'Truy cập theo quyền của tài khoản',
            Icons.admin_panel_settings_outlined,
            'admin',
          ),
          (
            'Chỉnh sửa hồ sơ',
            'Thông tin tài khoản và vai trò sử dụng',
            Icons.person_outline,
            'S26',
          ),
          (
            'Quyền riêng tư',
            'Chính sách, phiên đăng nhập và dữ liệu cá nhân',
            Icons.shield_outlined,
            'S30',
          ),
        ]),
        IconTile(icon: Icons.download_outlined, title: 'Học ngoại tuyến', subtitle: 'Bản tải xuống, dung lượng và kết quả chờ đồng bộ', onTap: () => openOfflineLibrary(context)),
        const SizedBox(height: 8),
        group('Ứng dụng', [
          (
            'Cài đặt giọng nói',
            'Tốc độ, cao độ và tự động phát âm thanh',
            Icons.volume_up_outlined,
            'S27',
          ),
          (
            'Giao diện & Trợ năng',
            'Chế độ tối, cỡ chữ và độ tương phản cao',
            Icons.palette_outlined,
            'S28',
          ),
          (
            'Lịch nhắc học',
            'Giờ và ngày nhắc học',
            Icons.notifications_outlined,
            '/study-reminder',
          ),
          (
            'Đồng bộ dữ liệu',
            'Trạng thái sao lưu từ điển & hội thoại',
            Icons.sync,
            'S29',
          ),
        ]),
        group('Khác', [
          (
            'Thông tin ứng dụng',
            'Phiên bản SignVoice & điều khoản',
            Icons.info_outline,
            'S31',
          ),
        ]),
        IconTile(
          icon: Icons.logout,
          title: state.guest ? 'Kết thúc dùng thử' : 'Đăng xuất',
          color: AppColors.red,
          onTap: () async {
            final epoch = auth.accountEpoch;
            if (await confirmGuestLogout(context)) {
              if (!context.mounted || auth.accountEpoch != epoch) return;
              await auth.logout();
              if (context.mounted) openRoot(context, 'S05');
            }
          },
        ),
      ],
    );
    return AppPage(
      title: isDesktopLayout(context) ? 'Hồ sơ' : 'Cá nhân',
      showBack: false,
      tabIndex: 3,
      contentMaxWidth: 1160,
      child: LayoutBuilder(
        builder: (context, c) =>
            c.maxWidth >= 800 && MediaQuery.textScalerOf(context).scale(1) < 1.6
            ? Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(width: 320, child: info),
                  const SizedBox(width: 24),
                  Expanded(child: settings),
                ],
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [info, const SizedBox(height: 16), settings],
              ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final auth = context.watch<AuthProvider>();
    if (isDesktopLayout(context)) return desktopProfile(context, state, auth);
    const items = <(String, String, IconData, String)>[
      (
        'Khu vực quản trị',
        'Truy cập theo quyền của tài khoản',
        Icons.admin_panel_settings_outlined,
        'admin',
      ),
      (
        'Chỉnh sửa hồ sơ',
        'Thông tin tài khoản và vai trò sử dụng',
        Icons.person_outline,
        'S26',
      ),
      (
        'Cài đặt giọng nói',
        'Tốc độ, cao độ và tự động phát âm thanh',
        Icons.volume_up_outlined,
        'S27',
      ),
      (
        'Giao diện & Trợ năng',
        'Chế độ tối, cỡ chữ và độ tương phản cao',
        Icons.palette_outlined,
        'S28',
      ),
      (
        'Lịch nhắc học',
        'Giờ và ngày nhắc học',
        Icons.notifications_outlined,
        '/study-reminder',
      ),
      (
        'Đồng bộ dữ liệu',
        'Trạng thái sao lưu từ điển & hội thoại',
        Icons.sync,
        'S29',
      ),
      (
        'Quyền riêng tư',
        'Chính sách, phiên đăng nhập và dữ liệu cá nhân',
        Icons.shield_outlined,
        'S30',
      ),
      (
        'Thông tin ứng dụng',
        'Phiên bản SignVoice & điều khoản',
        Icons.info_outline,
        'S31',
      ),
    ];
    final scheme = Theme.of(context).colorScheme;
    return AppPage(
      title: 'Cá nhân',
      showBack: false,
      tabIndex: 3,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (state.guest)
            const GuestDataPanel(returnRoute: 'S25')
          else
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  UserAvatar(
            frameStyle: state.rewardFrame, emoji: state.rewardEmoji, title: state.rewardTitle,
                    accountId: state.accountId,
                    name: state.name,
                    url: state.avatarUrl,
                    color:
                        avatarColors[state.avatarColor.clamp(
                          0,
                          avatarColors.length - 1,
                        )],
                    radius: 28,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(
                              state.name.isEmpty ? 'Tài khoản' : state.name,
                              style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                                color: scheme.onSurface,
                              ),
                            ),
                            if (state.ready && state.error == null)
                              SignVoiceBadge(
                                'Đã đồng bộ',
                                color: Theme.of(context).brightness == Brightness.dark
                                    ? const Color(0xFF4ADE80)
                                    : const Color(0xFF166534),
                              ),
                          ],
                        ),
                        if (state.email.isNotEmpty) ...[
                          const SizedBox(height: 4),
                          Text(
                            state.email,
                            style: TextStyle(
                              fontSize: 13,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                        if (auth.user != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            '${_roleLabel(auth)} · ${auth.user!.roleName}',
                            style: Theme.of(context).textTheme.labelMedium
                                ?.copyWith(color: scheme.primary),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 12),
          IconTile(
            icon: Icons.download_outlined,
            title: 'Học ngoại tuyến',
            subtitle: 'Bản tải xuống, dung lượng và kết quả chờ đồng bộ',
            onTap: () => openOfflineLibrary(context),
          ),
          if (!state.guest) IconTile(icon: Icons.emoji_events_outlined, title: 'Phần thưởng', subtitle: 'Huy hiệu và mốc học liên tục',
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const RewardsScreen()))),
          const SizedBox(height: 8),
          if (!state.guest)
            IconTile(
              icon: Icons.school_outlined,
              title: 'Xem lại hướng dẫn bắt đầu',
              subtitle: 'Mục tiêu, camera và lộ trình học',
              onTap: () => openFirstRun(context),
            ),
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const SizedBox(height: 8),
            IconTile(
              icon: items[i].$3,
              title: items[i].$1,
              subtitle: items[i].$2,
              onTap: () => openScreen(context, items[i].$4),
            ),
          ],
          const SizedBox(height: 12),
          IconTile(
            icon: Icons.logout,
            title: state.guest ? 'Kết thúc dùng thử' : 'Đăng xuất',
            color: AppColors.red,
            onTap: () async {
              final epoch = auth.accountEpoch;
              if (await confirmGuestLogout(context)) {
                if (!context.mounted || auth.accountEpoch != epoch) return;
                await auth.logout();
                if (context.mounted) openRoot(context, 'S05');
              }
            },
          ),
        ],
      ),
    );
  }
}

class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({super.key, this.avatarPicker = pickAvatarImage});
  final Future<AvatarSelection?> Function() avatarPicker;
  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  final form = GlobalKey<FormState>();
  final name = TextEditingController(),
      email = TextEditingController(),
      avatar = TextEditingController(),
      password = TextEditingController();
  bool initialized = false,
      loading = true,
      saving = false,
      linkingGoogle = false;
  String? error;
  AvatarSelection? selectedAvatar;
  bool picking = false;
  int color = 0;
  late int epoch;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!initialized) {
      initialized = true;
      epoch = AppScope.of(context).accountEpoch;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load();
      });
    }
  }

  Future<void> _load() async {
    final state = AppScope.of(context);
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final data = state.service == null || state.ready
          ? {
              'displayName': state.name,
              'email': state.email,
              'avatarUrl': state.avatarUrl,
            }
          : await state.service!.profile();
      if (!mounted || (state.persisted && !state.isCurrent(epoch))) return;
      name.text = '${data['displayName']}';
      email.text = '${data['email'] ?? ''}';
      avatar.text = '${data['avatarUrl'] ?? ''}';
      color = state.avatarColor.clamp(0, avatarColors.length - 1);
      setState(() => loading = false);
    } catch (failure) {
      if (mounted) {
        setState(() {
          error = userError(failure);
          loading = false;
        });
      }
    }
  }

  @override
  void dispose() {
    for (final controller in [name, email, avatar, password]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (linkingGoogle) return;
    final state = AppScope.of(context);
    if (!form.currentState!.validate() ||
        (state.persisted && !state.isCurrent(epoch))) {
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    final auth = context.read<AuthProvider>();
    final success = await state.saveProfile({
      'displayName': name.text.trim(),
      if (selectedAvatar != null)
        'avatarImage': selectedAvatar!.dataUrl
      else if (avatar.text.trim() != state.avatarUrl)
        'avatarUrl': avatar.text.trim(),
      if (state.accountType == 'LOCAL' && email.text.trim() != state.email)
        'email': email.text.trim(),
      if (password.text.isNotEmpty) 'currentPassword': password.text,
    });
    if (!mounted || (state.persisted && !state.isCurrent(epoch))) return;
    if (!success) {
      setState(() {
        saving = false;
        error = state.error ?? 'Không lưu được hồ sơ.';
      });
      return;
    }
    await state.loadRewardEquipment();
    if (!mounted || (state.persisted && !state.isCurrent(epoch))) return;
    final preferencesSaved =
        color == state.avatarColor ||
        await state.saveSettings({'avatarColor': color});
    if (!mounted || (state.persisted && !state.isCurrent(epoch))) return;
    auth.applyAcknowledgedProfile(
      userId: state.accountId ?? auth.user?.id ?? '',
      displayName: state.name,
      email: state.email,
      avatarUrl: state.avatarUrl,
    );
    if (!mounted || (state.persisted && !state.isCurrent(epoch))) return;
    setState(() {
      saving = false;
      error = preferencesSaved ? null : state.error;
    });
    if (preferencesSaved) {
      selectedAvatar = null;
      avatar.text = state.avatarUrl;
      password.clear();
      toast(context, 'Đã lưu hồ sơ trên máy chủ.');
    }
  }

  Future<void> _pickAvatar() async {
    if (saving || picking || linkingGoogle) return;
    final state = AppScope.of(context);
    setState(() {
      picking = true;
      error = null;
    });
    try {
      final image = await widget.avatarPicker();
      if (mounted &&
          (!state.persisted || state.isCurrent(epoch)) &&
          image != null) {
        setState(() => selectedAvatar = image);
      }
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = failure is StateError
              ? failure.message
              : 'Không chọn được ảnh. Hãy thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => picking = false);
    }
  }

  Future<void> _linkGoogle() async {
    final auth = context.read<AuthProvider>();
    if (saving ||
        picking ||
        linkingGoogle ||
        auth.user?.googleLinked != false) {
      return;
    }
    final account = auth.accountEpoch;
    setState(() => linkingGoogle = true);
    final ok = await auth.linkGoogle();
    if (!mounted) return;
    setState(() => linkingGoogle = false);
    if (auth.accountEpoch != account) return;
    if (context.mounted) {
      toast(
        context,
        ok
            ? 'Đã liên kết Google. Bạn có thể đăng nhập bằng Google từ lần sau.'
            : auth.errorMessage ?? 'Không liên kết được Google.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final auth = context.watch<AuthProvider>();
    final scheme = Theme.of(context).colorScheme;
    return PopScope(
      canPop: !saving,
      child: AppPage(
        title: 'Chỉnh sửa hồ sơ',
        contentMaxWidth: 780,
        padding: const EdgeInsets.all(16),
        child: AppCard(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (loading) ...[
                  const LinearProgressIndicator(),
                  const SizedBox(height: 12),
                ],
                if (error != null) ...[
                  Notice(error!),
                  if (name.text.isEmpty)
                    TextButton(onPressed: _load, child: const Text('Thử lại')),
                  const SizedBox(height: 12),
                ],
                if (!loading && name.text.isNotEmpty) ...[
                  Center(
                    child: Semantics(
                      button: true,
                      enabled: !saving && !picking,
                      label: picking ? 'Đang chọn ảnh…' : 'Đổi ảnh đại diện',
                      child: Tooltip(
                        message: picking
                            ? 'Đang chọn ảnh…'
                            : 'Đổi ảnh đại diện',
                        child: InkWell(
                          key: const ValueKey('profile-avatar-pick'),
                          customBorder: const CircleBorder(),
                          onTap: saving || picking ? null : _pickAvatar,
                          child: Stack(
                            clipBehavior: Clip.none,
                            children: [
                              UserAvatar(
            frameStyle: state.rewardFrame, emoji: state.rewardEmoji, title: state.rewardTitle,
                                accountId: state.accountId,
                                name: name.text,
                                url: avatar.text,
                                color: avatarColors[color],
                                radius: 40,
                                preview: selectedAvatar?.bytes,
                              ),
                              Positioned(
                                right: 0,
                                bottom: 0,
                                child: Container(
                                  width: 28,
                                  height: 28,
                                  decoration: BoxDecoration(
                                    color: scheme.primary,
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: scheme.surface,
                                      width: 2,
                                    ),
                                  ),
                                  child: picking
                                      ? Padding(
                                          padding: const EdgeInsets.all(5),
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2,
                                            color: scheme.onPrimary,
                                          ),
                                        )
                                      : Icon(
                                          Icons.camera_alt_outlined,
                                          size: 15,
                                          color: scheme.onPrimary,
                                        ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  if (selectedAvatar != null || avatar.text.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Center(
                      child: TextButton.icon(
                        onPressed: saving || picking
                            ? null
                            : () => setState(() {
                                selectedAvatar = null;
                                avatar.clear();
                              }),
                        icon: const Icon(Icons.close, size: 18),
                        label: const Text('Bỏ ảnh đại diện'),
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  Center(
                    child: Row(
                      key: const ValueKey('profile-avatar-colors'),
                      mainAxisSize: MainAxisSize.min,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        for (var i = 0; i < avatarColors.length; i++) ...[
                          if (i > 0) const SizedBox(width: 4),
                          _AvatarColorSwatch(
                            color: avatarColors[i],
                            selected: color == i,
                            enabled: !saving,
                            tooltip: 'Màu đại diện ${i + 1}',
                            onTap: () => setState(() => color = i),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  const AvatarRewardPicker(),
                  const Divider(height: 24),
                  TextFormField(
                    controller: name,
                    enabled: !saving,
                    decoration: const InputDecoration(labelText: 'Họ và tên'),
                    validator: (value) =>
                        (value?.trim().length ?? 0) < 2 ||
                            (value?.trim().length ?? 0) > 50
                        ? 'Tên cần từ 2 đến 50 ký tự.'
                        : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: email,
                    enabled: !saving && state.accountType == 'LOCAL',
                    decoration: const InputDecoration(labelText: 'Email'),
                    validator: state.accountType == 'LOCAL'
                        ? validateEmail
                        : null,
                    onChanged: (_) => setState(() {}),
                  ),
                  if (state.accountType == 'LOCAL' &&
                      email.text.trim() != state.email) ...[
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: password,
                      enabled: !saving,
                      obscureText: true,
                      decoration: const InputDecoration(
                        labelText: 'Mật khẩu hiện tại để đổi email',
                      ),
                      validator: (value) => value == null || value.isEmpty
                          ? 'Vui lòng nhập mật khẩu hiện tại.'
                          : null,
                    ),
                  ],
                  const SizedBox(height: 16),
                  AppButton(
                    'Lưu thay đổi',
                    fill: true,
                    busy: saving,
                    onPressed: saving || picking || linkingGoogle
                        ? null
                        : _save,
                  ),
                  if (!state.guest &&
                      (auth.user?.accountType == AccountType.local ||
                          auth.user?.accountType == AccountType.google)) ...[
                    const Divider(height: 32),
                    const Heading('Đăng nhập & bảo mật', size: 16),
                    const SizedBox(height: 12),
                    if (NativeGoogleSignIn.supported &&
                        auth.user?.accountType == AccountType.local) ...[
                      IconTile(
                        icon: Icons.link,
                        title: auth.user!.googleLinked
                            ? 'Đã liên kết Google'
                            : linkingGoogle
                            ? 'Đang liên kết Google…'
                            : 'Liên kết Google',
                        trailing: auth.user!.googleLinked
                            ? const Icon(Icons.check_circle_outline)
                            : null,
                        onTap:
                            saving ||
                                picking ||
                                linkingGoogle ||
                                auth.user!.googleLinked
                            ? null
                            : _linkGoogle,
                      ),
                      const SizedBox(height: 8),
                    ],
                    IconTile(
                      icon: Icons.lock_reset,
                      title: auth.user?.accountType == AccountType.google
                          ? 'Tạo mật khẩu đăng nhập'
                          : 'Đổi mật khẩu',
                      onTap: saving || picking || linkingGoogle
                          ? null
                          : () => openScreen(context, 'change-password'),
                    ),
                  ],
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _AvatarColorSwatch extends StatelessWidget {
  const _AvatarColorSwatch({
    required this.color,
    required this.selected,
    required this.enabled,
    required this.tooltip,
    required this.onTap,
  });

  final Color color;
  final bool selected;
  final bool enabled;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Tooltip(
      message: tooltip,
      child: Semantics(
        button: true,
        selected: selected,
        label: tooltip,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: enabled ? onTap : null,
          child: SizedBox(
            width: 48,
            height: 48,
            child: Center(
              child: Container(
                width: 32,
                height: 32,
                padding: const EdgeInsets.all(2),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: selected
                      ? Border.all(color: scheme.primary, width: 2)
                      : null,
                ),
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: color,
                    shape: BoxShape.circle,
                  ),
                  child: selected
                      ? const Icon(Icons.check, size: 16, color: Colors.white)
                      : null,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

Future<bool> savePreference(
  BuildContext context,
  AppState state,
  Map<String, dynamic> changes,
) async {
  final epoch = state.accountEpoch;
  state.update(() => state.saving = true);
  final success = await state.saveSettings(changes);
  if (state.persisted && !state.isCurrent(epoch)) return false;
  state.update(() => state.saving = false);
  if (!success && context.mounted) {
    toast(context, state.error ?? 'Không lưu được cài đặt.');
  }
  return success;
}

class _PreferenceSlider extends StatefulWidget {
  const _PreferenceSlider({
    required this.label,
    required this.value,
    required this.save,
    this.suffix = '',
    this.enabled = true,
  });
  final String label;
  final String suffix;
  final double value;
  final bool enabled;
  final Future<bool> Function(double) save;
  @override
  State<_PreferenceSlider> createState() => _PreferenceSliderState();
}

class _PreferenceSliderState extends State<_PreferenceSlider> {
  late double draft = widget.value;
  bool dragging = false;
  @override
  void didUpdateWidget(covariant _PreferenceSlider oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!dragging) draft = widget.value;
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                widget.label,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurface,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Text(
              '${draft.toStringAsFixed(1)}${widget.suffix}',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: scheme.primary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        SliderTheme(
          data: SliderTheme.of(context).copyWith(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
          ),
          child: Slider(
            value: draft.clamp(.5, 2),
            min: .5,
            max: 2,
            divisions: 15,
            onChanged: widget.enabled
                ? (value) => setState(() {
                    dragging = true;
                    draft = value;
                  })
                : null,
            onChangeEnd: widget.enabled
                ? (value) async {
                    await widget.save(value);
                    if (mounted) {
                      setState(() {
                        dragging = false;
                        draft = widget.value;
                      });
                    }
                  }
                : null,
          ),
        ),
      ],
    );
  }
}

class VoiceSettingsScreen extends StatelessWidget {
  const VoiceSettingsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return AppPage(
      title: 'Cài đặt giọng nói',
      contentMaxWidth: 780,
      padding: const EdgeInsets.all(16),
      child: AppCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (state.saving) ...[
              const LinearProgressIndicator(),
              const SizedBox(height: 12),
            ],
            if (state.guest) ...[
              const Notice(
                'Bạn đang dùng thử. Các lựa chọn này sẽ được giữ và lưu vào tài khoản khi đăng nhập.',
              ),
              const SizedBox(height: 16),
            ],
            _PreferenceSlider(
              label: 'Tốc độ đọc',
              suffix: '×',
              value: state.speechSpeed,
              enabled: !state.saving,
              save: (value) =>
                  savePreference(context, state, {'speechSpeed': value}),
            ),
            const SizedBox(height: 12),
            _PreferenceSlider(
              label: 'Cao độ',
              value: state.speechPitch,
              enabled: !state.saving,
              save: (value) =>
                  savePreference(context, state, {'speechPitch': value}),
            ),
            const Divider(height: 24),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text(
                'Tự động phát',
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
              ),
              subtitle: const Text('Tự đọc khi xác nhận câu'),
              value: state.autoSpeak,
              onChanged: state.saving
                  ? null
                  : (value) =>
                        savePreference(context, state, {'autoSpeak': value}),
            ),
            const SizedBox(height: 16),
            AppButton(
              'Nghe thử giọng đọc',
              icon: Icons.volume_up_outlined,
              fill: true,
              onPressed: () {
                state.update(() {
                  state.sentence
                    ..clear()
                    ..add('Xin chào, chào mừng bạn đến với SignVoice');
                });
                openScreen(context, 'S14');
              },
            ),
            const SizedBox(height: 12),
            const BodyText(
              'Giọng tiếng Việt phụ thuộc trình duyệt hoặc thiết bị.',
            ),
          ],
        ),
      ),
    );
  }
}

class AppearanceScreen extends StatelessWidget {
  const AppearanceScreen({super.key});
  static const _fontSizes = [14, 16, 18, 20, 24];

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final scheme = Theme.of(context).colorScheme;
    final currentPx = (state.fontScale * 16).round();
    final currentPercent = (state.fontScale * 100).round();
    return AppPage(
      title: 'Giao diện & Trợ năng',
      contentMaxWidth: 780,
      padding: const EdgeInsets.all(16),
      child: AppCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (state.saving) ...[
              const LinearProgressIndicator(),
              const SizedBox(height: 12),
            ],
            if (state.guest) ...[
              const Notice(
                'Bạn đang dùng thử. Các lựa chọn này sẽ được giữ và lưu vào tài khoản khi đăng nhập.',
              ),
              const SizedBox(height: 16),
            ],
            Text(
              'Chủ đề',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: scheme.onSurface,
              ),
            ),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerHighest.withAlpha(110),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Flex(
                key: const ValueKey('appearance-theme-row'),
                direction: MediaQuery.textScalerOf(context).scale(1) >= 1.5
                    ? Axis.vertical
                    : Axis.horizontal,
                children: [
                  for (var i = 0; i < ThemeMode.values.length; i++) ...[
                    if (i > 0) const SizedBox(width: 4, height: 4),
                    Flexible(
                      flex: MediaQuery.textScalerOf(context).scale(1) >= 1.5
                          ? 0
                          : 1,
                      child: _ThemeSegmentButton(
                        label: switch (ThemeMode.values[i]) {
                          ThemeMode.system => 'Hệ thống',
                          ThemeMode.light => 'Sáng',
                          ThemeMode.dark => 'Tối',
                        },
                        selected: state.themeMode == ThemeMode.values[i],
                        enabled: !state.saving,
                        onTap: () => savePreference(context, state, {
                          'theme': ThemeMode.values[i].name.toUpperCase(),
                        }),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Cỡ chữ',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  '${currentPx}px ($currentPercent%)',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: scheme.primary,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              key: const ValueKey('appearance-font-size-row'),
              spacing: 8,
              runSpacing: 8,
              children: [
                for (var i = 0; i < _fontSizes.length; i++)
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      minWidth: 48,
                      maxWidth: math.max(
                        48,
                        MediaQuery.textScalerOf(context).scale(32) + 8,
                      ),
                    ),
                    child: _FontSizeButton(
                      size: _fontSizes[i],
                      selected: currentPx == _fontSizes[i],
                      enabled: !state.saving,
                      onTap: () => savePreference(context, state, {
                        'fontSize': _fontSizes[i],
                      }),
                    ),
                  ),
              ],
            ),
            const Divider(height: 24),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text(
                'Tương phản cao',
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
              ),
              value: state.highContrast,
              onChanged: state.saving
                  ? null
                  : (value) =>
                        savePreference(context, state, {'highContrast': value}),
            ),
            const SizedBox(height: 8),
            const BodyText('Áp dụng ngay và đồng bộ theo tài khoản.'),
          ],
        ),
      ),
    );
  }
}

class _ThemeSegmentButton extends StatelessWidget {
  const _ThemeSegmentButton({
    required this.label,
    required this.selected,
    required this.enabled,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? scheme.surface : Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
          side: selected
              ? BorderSide(color: scheme.outlineVariant)
              : BorderSide.none,
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
              child: Center(
                child: Text(
                  label,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: selected ? scheme.primary : scheme.onSurfaceVariant,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _FontSizeButton extends StatelessWidget {
  const _FontSizeButton({
    required this.size,
    required this.selected,
    required this.enabled,
    required this.onTap,
  });

  final int size;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      selected: selected,
      label: '${size}px',
      child: Material(
        color: selected ? scheme.primary : scheme.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? scheme.primary : scheme.outlineVariant,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
              child: Center(
                child: Text(
                  '$size',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: selected ? scheme.onPrimary : scheme.onSurface,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class SyncScreen extends StatelessWidget {
  const SyncScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final scheme = Theme.of(context).colorScheme;
    final surfaceTint = scheme.surfaceContainerHighest.withAlpha(80);
    final conversationCount = math.max(
      state.historyTotal,
      state.history.length,
    );
    return AppPage(
      title: 'Đồng bộ dữ liệu',
      contentMaxWidth: 780,
      padding: const EdgeInsets.all(16),
      child: AppCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              color: surfaceTint,
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: scheme.primary.withAlpha(24),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(Icons.sync, color: scheme.primary),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          state.syncing
                              ? 'Đang tải dữ liệu từ máy chủ...'
                              : 'Dữ liệu tài khoản',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          state.lastSync == null
                              ? 'Chưa tải dữ liệu thành công.'
                              : 'Tải gần nhất: ${DateFormat('dd/MM/yyyy · HH:mm').format(state.lastSync!.toLocal())}',
                          style: TextStyle(
                            fontSize: 12,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _SyncStatCard(
                    label: 'Hội thoại',
                    value: '$conversationCount',
                    color: surfaceTint,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _SyncStatCard(
                    label: 'Ký hiệu yêu thích',
                    value: '${state.favorites.length}',
                    color: surfaceTint,
                  ),
                ),
              ],
            ),
            if (state.syncing) ...[
              const SizedBox(height: 12),
              const LinearProgressIndicator(),
            ],
            if (state.error != null) ...[
              const SizedBox(height: 12),
              Notice(state.error!),
            ],
            const SizedBox(height: 16),
            AppButton(
              'Đồng bộ ngay',
              icon: Icons.refresh,
              fill: true,
              busy: state.syncing,
              onPressed: state.syncing
                  ? null
                  : () async {
                      final success = await state.synchronize();
                      if (context.mounted) {
                        toast(
                          context,
                          success
                              ? 'Đã tải lại dữ liệu đã lưu trên máy chủ.'
                              : state.error ?? 'Không đồng bộ được.',
                        );
                      }
                    },
            ),
            const SizedBox(height: 12),
            const BodyText(
              'Đồng bộ hồ sơ, cài đặt, yêu thích và hội thoại từ máy chủ.',
            ),
          ],
        ),
      ),
    );
  }
}

class _SyncStatCard extends StatelessWidget {
  const _SyncStatCard({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      color: color,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: scheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w700,
              color: scheme.onSurface,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}

class PrivacyScreen extends StatelessWidget {
  const PrivacyScreen({super.key});
  @override
  Widget build(BuildContext context) => AppPage(
    title: 'Quyền riêng tư',
    contentMaxWidth: 780,
    padding: const EdgeInsets.all(16),
    child: AppCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          IconTile(
            icon: Icons.shield_outlined,
            title: 'Chính sách quyền riêng tư',
            onTap: () => openPrivacyPolicy(context),
          ),
          const SizedBox(height: 8),
          IconTile(
            icon: Icons.help_outline,
            title: 'Hướng dẫn xóa dữ liệu',
            onTap: () => openDataDeletionGuide(context),
          ),
          const SizedBox(height: 12),
          const AccountDataActions(),
        ],
      ),
    ),
  );
}

class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AppPage(
      title: 'Thông tin ứng dụng',
      contentMaxWidth: 780,
      padding: const EdgeInsets.all(16),
      child: AppCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              color: scheme.surfaceContainerHighest.withAlpha(80),
              child: Row(
                children: [
                  const Logo(size: 48),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'SignVoice',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Phiên bản 1.0.0',
                          style: TextStyle(
                            fontSize: 13,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            const BodyText(
              'Hỗ trợ giao tiếp hai chiều bằng ngôn ngữ ký hiệu tiếng Việt giữa người điếc, khiếm thính và người nghe.',
            ),
            const SizedBox(height: 16),
            IconTile(
              icon: Icons.shield_outlined,
              title: 'Chính sách quyền riêng tư',
              onTap: () => openPrivacyPolicy(context),
            ),
            const SizedBox(height: 8),
            IconTile(
              icon: Icons.description_outlined,
              title: 'Điều khoản sử dụng',
              onTap: () => showDialog<void>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('Điều khoản sử dụng'),
                  content: const Text(
                    'SignVoice hỗ trợ giao tiếp và tham khảo ngôn ngữ ký hiệu. '
                    'Hãy kiểm tra lại kết quả nhận diện trước khi sử dụng trong giao tiếp quan trọng.',
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(dialogContext),
                      child: const Text('Đóng'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

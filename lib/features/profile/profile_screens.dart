import 'session_format.dart';
import '../../l10n/l10n.dart';

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/app_theme_models.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import 'theme_picker_sheet.dart';
import '../../models/user_model.dart';
import '../../providers/auth_provider.dart';
import '../../services/auth/google_sign_in_native.dart';
import '../../services/user/avatar_picker.dart';
import '../../widgets/ui.dart';
import '../../widgets/theme_motif_backdrop.dart';
import '../../l10n/localized_error.dart';
import '../../widgets/user_avatar.dart';
import '../auth/auth_screens.dart';
import 'account_data_actions.dart';
import 'legal_info_screens.dart';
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
        auth.refreshUser();
      }
    });
  }

  String _roleLabel(AuthProvider auth) =>
      auth.user?.customRoleName ??
      (auth.isAdmin
          ? context.l10n.administrator
          : auth.isStaff
          ? context.l10n.staff
          : context.l10n.user);

  Widget desktopProfile(
    BuildContext context,
    AppState state,
    AuthProvider auth,
  ) {
    final info = ThemeHeroBanner(
      key: const ValueKey('profile-theme-hero'),
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          UserAvatar(
            frameStyle: state.rewardFrame,
            emoji: state.rewardEmoji,
            title: state.rewardTitle,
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
            Notice(context.l10n.pleaseSignIn),
          ],
        ],
      ),
    );
    final rows = <(String, String, IconData, String)>[
      (
        context.l10n.voiceSettings,
        context.l10n.voiceDescription,
        Icons.volume_up_outlined,
        'S27',
      ),
      (
        context.l10n.appearance,
        context.l10n.appearanceDescription,
        Icons.palette_outlined,
        'S28',
      ),
      (
        context.l10n.reminder,
        context.l10n.reminderDescription,
        Icons.notifications_outlined,
        '/study-reminder',
      ),
      (
        context.l10n.dataSync,
        context.l10n.dataSyncDescription,
        Icons.sync,
        'S29',
      ),
      (
        context.l10n.privacy,
        context.l10n.privacyDescription,
        Icons.shield_outlined,
        'S30',
      ),
      (
        context.l10n.about,
        context.l10n.aboutDescription,
        Icons.info_outline,
        'S31',
      ),
    ];
    final settings = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        IconTile(
          compact: true,
          icon: Icons.person_outline,
          title: context.l10n.editProfile,
          subtitle: context.l10n.accountDetails,
          onTap: () => openScreen(context, 'S26'),
        ),
        if (!state.guest) ...[
          const SizedBox(height: 6),
          IconTile(
            compact: true,
            icon: Icons.emoji_events_outlined,
            title: context.l10n.rewards,
            subtitle: context.l10n.rewardDescription,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => const RewardsScreen()),
            ),
          ),
        ],
        for (final row in rows) ...[
          const SizedBox(height: 6),
          IconTile(
            compact: true,
            icon: row.$3,
            title: row.$1,
            subtitle: row.$2,
            onTap: () => openScreen(context, row.$4),
          ),
        ],
        const SizedBox(height: 10),
        IconTile(
          compact: true,
          icon: Icons.logout,
          title: state.guest ? context.l10n.endTrial : context.l10n.logout,
          color: AppColors.red,
          onTap: () async {
            await auth.logout();
            if (context.mounted) openRoot(context, 'S05');
          },
        ),
      ],
    );
    return AppPage(
      title: isDesktopLayout(context)
          ? context.l10n.profilePage
          : context.l10n.profile,
      showBack: false,
      tabIndex: 4,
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
    final items = <(String, String, IconData, String)>[
      (
        context.l10n.voiceSettings,
        context.l10n.voiceDescription,
        Icons.volume_up_outlined,
        'S27',
      ),
      (
        context.l10n.appearance,
        context.l10n.appearanceDescription,
        Icons.palette_outlined,
        'S28',
      ),
      (
        context.l10n.reminder,
        context.l10n.reminderDescription,
        Icons.notifications_outlined,
        '/study-reminder',
      ),
      (
        context.l10n.dataSync,
        context.l10n.dataSyncDescription,
        Icons.sync,
        'S29',
      ),
      (
        context.l10n.privacy,
        context.l10n.privacyDescription,
        Icons.shield_outlined,
        'S30',
      ),
      (
        context.l10n.about,
        context.l10n.aboutDescription,
        Icons.info_outline,
        'S31',
      ),
    ];
    final scheme = Theme.of(context).colorScheme;
    return AppPage(
      title: context.l10n.profile,
      showBack: false,
      tabIndex: 4,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (state.guest)
            Notice(context.l10n.pleaseSignIn)
          else
            ThemeHeroBanner(
              key: const ValueKey('profile-theme-hero'),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  UserAvatar(
                    frameStyle: state.rewardFrame,
                    emoji: state.rewardEmoji,
                    title: state.rewardTitle,
                    accountId: state.accountId,
                    name: state.name,
                    url: state.avatarUrl,
                    color:
                        avatarColors[state.avatarColor.clamp(
                          0,
                          avatarColors.length - 1,
                        )],
                    radius: 24,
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
                              state.name.isEmpty
                                  ? context.l10n.account
                                  : state.name,
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w700,
                                color: scheme.onSurface,
                              ),
                            ),
                            if (state.ready && state.error == null)
                              SignVoiceBadge(
                                context.l10n.synced,
                                color:
                                    Theme.of(context).brightness ==
                                        Brightness.dark
                                    ? const Color(0xFF4ADE80)
                                    : const Color(0xFF166534),
                              ),
                          ],
                        ),
                        if (state.email.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            state.email,
                            style: TextStyle(
                              fontSize: 12.5,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                        if (auth.user != null) ...[
                          const SizedBox(height: 2),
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
          const SizedBox(height: 10),
          IconTile(
            compact: true,
            icon: Icons.person_outline,
            title: context.l10n.editProfile,
            subtitle: context.l10n.accountDetails,
            onTap: () => openScreen(context, 'S26'),
          ),
          if (!state.guest) ...[
            const SizedBox(height: 6),
            IconTile(
              compact: true,
              icon: Icons.emoji_events_outlined,
              title: context.l10n.rewards,
              subtitle: context.l10n.rewardDescription,
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const RewardsScreen()),
              ),
            ),
          ],
          for (final item in items) ...[
            const SizedBox(height: 6),
            IconTile(
              compact: true,
              icon: item.$3,
              title: item.$1,
              subtitle: item.$2,
              onTap: () => openScreen(context, item.$4),
            ),
          ],
          const SizedBox(height: 10),
          IconTile(
            compact: true,
            icon: Icons.logout,
            title: state.guest ? context.l10n.endTrial : context.l10n.logout,
            color: AppColors.red,
            onTap: () async {
              await auth.logout();
              if (context.mounted) openRoot(context, 'S05');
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
          error = localizedUserError(context, failure);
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
        error =
            localizedStoredError(context.l10n, state.error) ??
            context.l10n.restUnableToSaveProfile;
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
      error = preferencesSaved
          ? null
          : localizedStoredError(context.l10n, state.error);
    });
    if (preferencesSaved) {
      selectedAvatar = null;
      avatar.text = state.avatarUrl;
      password.clear();
      toast(context, context.l10n.restProfileSavedToTheServer);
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
          () => error = failure is AvatarPickerException
              ? localizedAvatarError(context.l10n, failure)
              : context.l10n.restProfileImageError,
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
            ? context.l10n.restGoogleLinkedYouCanUseGoogleToSign
            : context.l10n.localeName == 'en'
            ? localizedError(context, auth.failure)
            : auth.errorMessage ?? context.l10n.restUnableToLinkGoogle,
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
        title: context.l10n.editProfile,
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
                    TextButton(
                      onPressed: _load,
                      child: Text(context.l10n.retry),
                    ),
                  const SizedBox(height: 12),
                ],
                if (!loading && name.text.isNotEmpty) ...[
                  Center(
                    child: Semantics(
                      button: true,
                      enabled: !saving && !picking,
                      label: picking
                          ? context.l10n.restChoosingImage
                          : context.l10n.restChangeAvatar,
                      child: Tooltip(
                        message: picking
                            ? context.l10n.restChoosingImage
                            : context.l10n.restChangeAvatar,
                        child: InkWell(
                          key: const ValueKey('profile-avatar-pick'),
                          customBorder: const CircleBorder(),
                          onTap: saving || picking ? null : _pickAvatar,
                          child: Stack(
                            clipBehavior: Clip.none,
                            children: [
                              UserAvatar(
                                frameStyle: state.rewardFrame,
                                emoji: state.rewardEmoji,
                                title: state.rewardTitle,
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
                        label: Text(context.l10n.restRemoveAvatar),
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
                            tooltip: context.l10n.restAvatarColorP0(i + 1),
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
                    decoration: InputDecoration(
                      labelText: context.l10n.fullName,
                    ),
                    validator: (value) =>
                        (value?.trim().length ?? 0) < 2 ||
                            (value?.trim().length ?? 0) > 50
                        ? context.l10n.restNameMustBe250Characters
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
                      decoration: InputDecoration(
                        labelText:
                            context.l10n.restCurrentPasswordToChangeEmail,
                      ),
                      validator: (value) => value == null || value.isEmpty
                          ? context.l10n.restPleaseEnterYourCurrentPassword
                          : null,
                    ),
                  ],
                  const SizedBox(height: 16),
                  AppButton(
                    context.l10n.restSaveChanges,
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
                    Heading(context.l10n.restSignInSecurity, size: 16),
                    const SizedBox(height: 12),
                    if (NativeGoogleSignIn.supported &&
                        auth.user?.accountType == AccountType.local) ...[
                      IconTile(
                        icon: Icons.link,
                        title: auth.user!.googleLinked
                            ? context.l10n.restGoogleLinked
                            : linkingGoogle
                            ? context.l10n.restLinkingGoogle
                            : context.l10n.restLinkGoogle,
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
                          ? context.l10n.restCreateSignInPassword
                          : context.l10n.changePassword,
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
    toast(context, context.l10n.settingsFailed);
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
              '${NumberFormat('0.0', context.l10n.localeName).format(draft)}${widget.suffix}',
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
      title: context.l10n.voiceSettings,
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
              Notice(context.l10n.guestChoices),
              const SizedBox(height: 16),
            ],
            Text(
              context.l10n.commVoiceLanguage,
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            RadioGroup<String>(
              groupValue: state.speechLanguage,
              onChanged: (value) async {
                if (value == null) return;
                final epoch = state.accountEpoch;
                final saved = await state.setSpeechLanguage(value);
                if (!saved && context.mounted && state.accountEpoch == epoch) {
                  toast(context, context.l10n.settingsFailed);
                }
              },
              child: const Column(
                children: [
                  RadioListTile<String>(
                    contentPadding: EdgeInsets.zero,
                    value: 'vi',
                    title: Text('Tiếng Việt'),
                  ),
                  RadioListTile<String>(
                    contentPadding: EdgeInsets.zero,
                    value: 'en',
                    title: Text('English'),
                  ),
                ],
              ),
            ),
            BodyText(context.l10n.voiceHint),
            const Divider(height: 24),
            _PreferenceSlider(
              label: context.l10n.speechSpeed,
              suffix: '×',
              value: state.speechSpeed,
              enabled: !state.saving,
              save: (value) =>
                  savePreference(context, state, {'speechSpeed': value}),
            ),
            const SizedBox(height: 12),
            _PreferenceSlider(
              label: context.l10n.speechPitch,
              value: state.speechPitch,
              enabled: !state.saving,
              save: (value) =>
                  savePreference(context, state, {'speechPitch': value}),
            ),
            const Divider(height: 24),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                context.l10n.autoPlay,
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
              ),
              subtitle: Text(context.l10n.autoSpeakDescription),
              value: state.autoSpeak,
              onChanged: state.saving
                  ? null
                  : (value) =>
                        savePreference(context, state, {'autoSpeak': value}),
            ),
            const SizedBox(height: 16),
            AppButton(
              context.l10n.previewVoice,
              icon: Icons.volume_up_outlined,
              fill: true,
              onPressed: () {
                state.update(() {
                  state.sentenceSource = state.speechLanguage;
                  state.sentence
                    ..clear()
                    ..add(lookupAppLocalizations(
                      Locale(state.speechLanguage),
                    ).restHelloWelcomeToSignVoice);
                });
                openScreen(context, 'S14');
              },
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
      title: context.l10n.appearance,
      contentMaxWidth: 780,
      padding: const EdgeInsets.all(16),
      child: AppCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              context.l10n.language,
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            RadioGroup<String>(
              groupValue: state.locale.languageCode,
              onChanged: (value) async {
                if (value == null) return;
                final epoch = state.accountEpoch;
                final synced = await state.setLocale(Locale(value));
                if (context.mounted && !synced && state.accountEpoch == epoch) {
                  toast(context, context.l10n.localeOffline);
                }
              },
              child: const Column(
                children: [
                  RadioListTile<String>(
                    contentPadding: EdgeInsets.zero,
                    value: 'vi',
                    title: Text('Tiếng Việt'),
                  ),
                  RadioListTile<String>(
                    contentPadding: EdgeInsets.zero,
                    value: 'en',
                    title: Text('English'),
                  ),
                ],
              ),
            ),
            BodyText(context.l10n.languageScope),
            const Divider(height: 24),
            if (state.saving) ...[
              const LinearProgressIndicator(),
              const SizedBox(height: 12),
            ],
            if (state.guest) ...[
              Notice(context.l10n.guestChoices),
              const SizedBox(height: 16),
            ],
            if (!state.guest) ...[
              _InterfaceThemeEntryCard(state: state),
              const SizedBox(height: 16),
              Text(
                context.l10n.theme,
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
                            ThemeMode.system => context.l10n.systemTheme,
                            ThemeMode.light => context.l10n.lightTheme,
                            ThemeMode.dark => context.l10n.darkTheme,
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
            ],
            Row(
              children: [
                Expanded(
                  child: Text(
                    context.l10n.fontSize,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  context.l10n.fontSizeValue(currentPx, currentPercent),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: accessibleColorOn(
                      scheme.primary,
                      scheme.surface,
                      fallback: scheme.onSurface,
                    ),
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
            const SizedBox(height: 16),
            BodyText(context.l10n.settingsSync),
          ],
        ),
      ),
    );
  }
}

class _InterfaceThemeEntryCard extends StatelessWidget {
  const _InterfaceThemeEntryCard({required this.state});

  final AppState state;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final resolved = state.resolvedTheme(
      highContrast: MediaQuery.highContrastOf(context),
    );
    final seasonal = resolveSeasonalTheme(state.appearance);
    final displayName = state.themeKey == 'seasonal'
        ? (seasonal != null
              ? context.l10n.themeSeasonalWithName(seasonal.name)
              : context.l10n.themeSeasonalTitle)
        : resolved.name;
    final tokens = isDark ? resolved.palette.dark : resolved.palette.light;
    final cardBackground = Color.alphaBlend(
      scheme.surfaceContainerHighest.withAlpha(75),
      scheme.surface,
    );
    final actionTextColor = accessibleColorOn(
      scheme.primary,
      cardBackground,
      fallback: scheme.onSurface,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          context.l10n.themeSectionLabel,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: scheme.onSurface,
          ),
        ),
        const SizedBox(height: 8),
        Material(
          color: cardBackground,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: scheme.outlineVariant),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            key: const ValueKey('appearance-open-theme-picker'),
            onTap: () => showThemePickerSheet(context),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Row(
                children: [
                  ThemeArtworkPreview(
                    theme: resolved,
                    width: 60,
                    height: 44,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          displayName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            ThemePaletteDots(tokens: tokens, size: 9),
                            const SizedBox(width: 8),
                            Flexible(
                              child: Text(
                                context.l10n.themeChangeAction,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: actionTextColor,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Icon(Icons.chevron_right, color: scheme.onSurfaceVariant),
                ],
              ),
            ),
          ),
        ),
      ],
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
                    color: selected
                        ? accessibleColorOn(
                            scheme.primary,
                            scheme.surface,
                            fallback: scheme.onSurface,
                          )
                        : scheme.onSurfaceVariant,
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
      title: context.l10n.dataSync,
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
                              ? context.l10n.syncLoading
                              : context.l10n.accountData,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          state.lastSync == null
                              ? context.l10n.syncNever
                              : context.l10n.lastSynced(
                                  formatSessionTime(
                                    state.lastSync!.toIso8601String(),
                                    locale: context.l10n.localeName,
                                  ),
                                ),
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
                    label: context.l10n.conversations,
                    value: NumberFormat.decimalPattern(context.l10n.localeName)
                        .format(conversationCount),
                    color: surfaceTint,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _SyncStatCard(
                    label: context.l10n.favoriteSigns,
                    value: NumberFormat.decimalPattern(context.l10n.localeName)
                        .format(state.favorites.length),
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
              Notice(context.l10n.syncFailed),
            ],
            const SizedBox(height: 16),
            AppButton(
              context.l10n.syncNow,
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
                              ? context.l10n.syncDone
                              : context.l10n.syncFailed,
                        );
                      }
                    },
            ),
            const SizedBox(height: 12),
            BodyText(context.l10n.syncDescription),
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
    title: context.l10n.privacy,
    contentMaxWidth: 780,
    padding: const EdgeInsets.all(16),
    child: AppCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          IconTile(
            icon: Icons.shield_outlined,
            title: context.l10n.restPrivacyPolicy,
            onTap: () => openPrivacyPolicy(context),
          ),
          const SizedBox(height: 8),
          IconTile(
            icon: Icons.help_outline,
            title: context.l10n.restDataDeletionInstructions,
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
      title: context.l10n.restAboutTheApp,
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
                          context.l10n.restVersion(
                            const String.fromEnvironment(
                              'FLUTTER_BUILD_NAME',
                              defaultValue: '1.0.0',
                            ),
                          ),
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
            BodyText(
              context.l10n.restTwoWayCommunicationInVietnameseSignLanguageFor,
            ),
            const SizedBox(height: 16),
            IconTile(
              icon: Icons.shield_outlined,
              title: context.l10n.restPrivacyPolicy,
              onTap: () => openPrivacyPolicy(context),
            ),
            const SizedBox(height: 8),
            IconTile(
              icon: Icons.description_outlined,
              title: context.l10n.restTermsOfUse,
              onTap: () => showDialog<void>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: Text(context.l10n.restTermsOfUse),
                  content: Text(
                    context
                        .l10n
                        .restSignVoiceSupportsCommunicationAndSignLanguageReferenceCheck,
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(dialogContext),
                      child: Text(context.l10n.learnClose),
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

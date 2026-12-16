import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:provider/provider.dart';

import '../../l10n/l10n.dart';
import '../../l10n/localized_error.dart';
import '../../providers/auth_provider.dart';
import '../../services/api/api_exception.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'classroom_provider.dart';
import 'classroom_service.dart';
import 'class_qr_scanner.dart';
import 'homework_widgets.dart';

Color _classTone(BuildContext context, String tone) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (tone) {
    'active' => dark ? const Color(0xFF4ADE80) : const Color(0xFF166534),
    'pending' => dark ? const Color(0xFFFBBF24) : const Color(0xFF92400E),
    'danger' => dark ? const Color(0xFFF87171) : const Color(0xFFB91C1C),
    'muted' => dark ? const Color(0xFF94A3B8) : const Color(0xFF475569),
    _ => Theme.of(context).colorScheme.primary,
  };
}

Widget _classStatusPill(
  BuildContext context, {
  required String text,
  required Color color,
  IconData? icon,
}) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
    decoration: BoxDecoration(
      color: color.withValues(alpha: dark ? 0.16 : 0.11),
      borderRadius: BorderRadius.circular(20),
      border: Border.all(color: color.withValues(alpha: dark ? 0.4 : 0.3)),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          ExcludeSemantics(child: Icon(icon, size: 14, color: color)),
          const SizedBox(width: 5),
        ],
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ),
      ],
    ),
  );
}

Widget _classSectionHeader(
  BuildContext context, {
  required IconData icon,
  required Color color,
  required String title,
  Widget? trailing,
}) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return Row(
    children: [
      ExcludeSemantics(
        child: Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: color.withValues(alpha: dark ? 0.18 : 0.12),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, size: 19, color: color),
        ),
      ),
      const SizedBox(width: 12),
      Expanded(child: Heading(title, size: 17)),
      if (trailing != null) ...[const SizedBox(width: 8), trailing],
    ],
  );
}

Widget _classTeacherRow(BuildContext context, String label) {
  final scheme = Theme.of(context).colorScheme;
  return Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Padding(
        padding: const EdgeInsets.only(top: 2),
        child: ExcludeSemantics(
          child: Icon(
            Icons.person_outline_rounded,
            size: 15,
            color: scheme.onSurfaceVariant,
          ),
        ),
      ),
      const SizedBox(width: 6),
      Expanded(
        child: Text(
          label,
          style: TextStyle(
            fontSize: 13,
            height: 1.35,
            color: scheme.onSurfaceVariant,
          ),
        ),
      ),
    ],
  );
}

class MyClassesScreen extends StatefulWidget {
  const MyClassesScreen({
    super.key,
    this.code,
    this.service,
    this.learningService,
  });
  final String? code;
  final ClassroomService? service;
  final LearningService? learningService;
  @override
  State<MyClassesScreen> createState() => _MyClassesScreenState();
}

class _MyClassesScreenState extends State<MyClassesScreen>
    with WidgetsBindingObserver {
  late final model = ClassroomProvider(widget.service ?? ClassroomService());
  late final code = TextEditingController(text: widget.code);
  int? _accountEpoch;
  bool _allowed = false;
  int _homeworkRefresh = 0;

  Future<void> _scanQr() async {
    final epoch = _accountEpoch;
    final result = await Navigator.of(
      context,
    ).push<String>(MaterialPageRoute(builder: (_) => const ClassQrScanner()));
    if (!mounted || !_allowed || epoch != _accountEpoch || result == null) {
      return;
    }
    code.text = result;
    await model.preview(result);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final auth = context.watch<AuthProvider>();
    final allowed = auth.isAuthenticated && auth.user?.isGuest == false;
    if (_accountEpoch == auth.accountEpoch && _allowed == allowed) return;
    _accountEpoch = auth.accountEpoch;
    _allowed = allowed;
    model.clear();
    if (allowed) {
      final epoch = _accountEpoch;
      Future.microtask(() async {
        if (!mounted || epoch != _accountEpoch || !_allowed) return;
        await model.load(first: true);
        if (mounted &&
            epoch == _accountEpoch &&
            _allowed &&
            widget.code?.isNotEmpty == true) {
          final value = classCodeFromInput(widget.code!);
          if (value != null) await model.preview(value);
        }
      });
    }
  }

  @override
  void didUpdateWidget(MyClassesScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.code != widget.code) {
      code.text = widget.code ?? '';
      model.cancelPreview();
      final value = classCodeFromInput(code.text);
      if (_allowed && value != null) model.preview(value);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _allowed) {
      setState(() => _homeworkRefresh++);
      model.load();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    model.dispose();
    code.dispose();
    super.dispose();
  }

  String _error(Object error) {
    final t = context.l10n;
    if (error is ApiException) {
      return switch (error.code) {
        'CLASS_CODE_INVALID' => t.classCodeInvalid,
        'CLASS_FULL' || 'CLASS_PENDING_LIMIT' => t.classFull,
        'CONSENT_VERSION_MISMATCH' => t.classConsentChanged,
        'MEMBERSHIP_REMOVED' => t.classRemovedError,
        'CLASS_RATE_LIMITED' || 'CLASS_CODE_RATE_LIMITED' => t.rateLimited,
        _ => localizedError(context, error),
      };
    }
    return t.classActionFailed;
  }

  Widget _panel(List<Widget> children, {Color? borderColor}) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: AppCard(
      padding: const EdgeInsets.all(14),
      borderColor: borderColor,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const SizedBox(height: 10),
            children[i],
          ],
        ],
      ),
    ),
  );

  Widget _errorView(Object error) => Semantics(
    liveRegion: true,
    child: Notice(
      _error(error),
      color: Theme.of(context).colorScheme.error,
      icon: Icons.error_outline_rounded,
    ),
  );

  Future<void> _leave(MyClass item) async {
    final epoch = _accountEpoch;
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: BorderSide(color: scheme.outlineVariant),
        ),
        title: Row(
          children: [
            ExcludeSemantics(
              child: Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: scheme.error.withValues(alpha: dark ? 0.18 : 0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  Icons.logout_rounded,
                  size: 19,
                  color: scheme.error,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(child: Heading(t.classLeave, size: 18)),
          ],
        ),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                item.name,
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSurface,
                ),
              ),
              const SizedBox(height: 8),
              BodyText(t.classLeaveConfirm),
            ],
          ),
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(t.cancel),
          ),
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              backgroundColor: scheme.error.withValues(
                alpha: dark ? 0.18 : 0.1,
              ),
              foregroundColor: scheme.error,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(
              t.classLeave,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted && _allowed && epoch == _accountEpoch) {
      await model.leave(item.id);
    }
  }

  void _previewCode() {
    final value = classCodeFromInput(code.text);
    if (value == null) {
      model.actionError = ApiException(message: '', code: 'CLASS_CODE_INVALID');
      setState(() {});
    } else {
      model.preview(value);
    }
  }

  Widget _joinCard(BuildContext context, {required bool disabled}) {
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final showQr = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    return _panel([
      Semantics(
        header: true,
        child: Text(
          t.classJoinTitle,
          style: Theme.of(
            context,
          ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
        ),
      ),
      LayoutBuilder(
        builder: (context, constraints) {
          final inlineRow = constraints.maxWidth >= 260 && textScale < 1.35;
          final field = TextField(
            key: const Key('class-code'),
            controller: code,
            maxLength: 2048,
            enabled: !disabled,
            autocorrect: false,
            style: const TextStyle(fontSize: 14.5),
            decoration: InputDecoration(
              hintText: inlineRow ? t.classCode : null,
              hintStyle: TextStyle(
                fontSize: 14,
                color: scheme.onSurfaceVariant,
              ),
              labelText: inlineRow ? null : t.classCode,
              counterText: '',
              isDense: true,
              contentPadding: EdgeInsets.fromLTRB(
                12,
                14,
                showQr ? 4 : 12,
                14,
              ),
              suffixIcon: showQr
                  ? IconButton(
                      tooltip: t.classScanQr,
                      constraints: const BoxConstraints(
                        minWidth: 48,
                        minHeight: 48,
                      ),
                      color: scheme.primary,
                      onPressed: disabled ? null : _scanQr,
                      icon: const Icon(Icons.qr_code_scanner_rounded),
                    )
                  : null,
            ),
            onChanged: (_) => model.cancelPreview(),
          );
          if (inlineRow) {
            return Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Expanded(
                  child: Semantics(label: t.classCode, child: field),
                ),
                const SizedBox(width: 8),
                ConstrainedBox(
                  constraints: const BoxConstraints(
                    minWidth: 48,
                    minHeight: 48,
                  ),
                  child: AppButton(
                    t.classPreview,
                    compact: true,
                    onPressed: disabled ? null : _previewCode,
                  ),
                ),
              ],
            );
          }
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              field,
              const SizedBox(height: 10),
              AppButton(
                t.classPreview,
                onPressed: disabled ? null : _previewCode,
              ),
            ],
          );
        },
      ),
      Text(
        t.classCodeShortHint,
        style: TextStyle(
          fontSize: 12.5,
          height: 1.35,
          color: scheme.onSurfaceVariant,
        ),
      ),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return AnimatedBuilder(
      animation: model,
      builder: (context, _) {
        final disabled = model.busy || model.loading;
        return AppPage(
          title: t.classMyTitle,
          showBack: false,
          tabIndex: 2,
          contentMaxWidth: 760,
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 20),
          actions: [
            if (_allowed)
              IconButton(
                tooltip: t.classRefresh,
                onPressed: disabled
                    ? null
                    : () {
                        setState(() => _homeworkRefresh++);
                        model.load();
                      },
                icon: const Icon(Icons.refresh),
              ),
          ],
          child: !_allowed
              ? Notice(t.pleaseSignIn)
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (model.actionError != null) ...[
                      _errorView(model.actionError!),
                      const SizedBox(height: 12),
                    ],
                    _joinCard(context, disabled: disabled),
                    if (model.target case final target?)
                      _panel(
                        [
                          _ClassConsent(
                            key: ObjectKey(target),
                            target: target,
                            displayName:
                                context
                                    .read<AuthProvider>()
                                    .user
                                    ?.displayName ??
                                '',
                            busy: disabled,
                            cancel: model.cancelPreview,
                            accept: (alias, eligible) =>
                                model.accept(alias, eligible),
                          ),
                        ],
                        borderColor: scheme.primary.withValues(
                          alpha: dark ? 0.55 : 0.45,
                        ),
                      ),
                    if (model.busy || model.loading)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 16),
                        child: AppCard(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 14,
                          ),
                          child: Row(
                            children: [
                              const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2.2,
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Semantics(
                                  liveRegion: true,
                                  child: Text(
                                    t.classLoading,
                                    style: TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w500,
                                      color: scheme.onSurface,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    if (model.loadError != null)
                      _panel([
                        _errorView(model.loadError!),
                        AppButton(
                          t.retry,
                          icon: Icons.refresh_rounded,
                          onPressed: disabled ? null : () => model.load(),
                        ),
                      ]),
                    if (model.page case final page?) ...[
                      if (page.invitations.isNotEmpty)
                        _panel([
                          _classSectionHeader(
                            context,
                            icon: Icons.mail_outline_rounded,
                            color: _classTone(context, 'pending'),
                            title: t.classInvitations,
                            trailing: page.invitations.length > 1
                                ? _classStatusPill(
                                    context,
                                    text: '${page.invitations.length}',
                                    color: _classTone(context, 'pending'),
                                  )
                                : null,
                          ),
                          for (final invite in page.invitations)
                            Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: scheme.surfaceContainerHigh,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(
                                  color: scheme.outlineVariant,
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Heading(invite.name, size: 16),
                                  const SizedBox(height: 6),
                                  _classTeacherRow(
                                    context,
                                    '${t.classTeacher}: ${invite.teacher}',
                                  ),
                                  const SizedBox(height: 12),
                                  AppButton(
                                    t.classReview,
                                    icon: Icons.visibility_outlined,
                                    onPressed: disabled
                                        ? null
                                        : () => model.review(invite),
                                  ),
                                  const SizedBox(height: 8),
                                  AppButton(
                                    t.classDecline,
                                    secondary: true,
                                    icon: Icons.close_rounded,
                                    onPressed: disabled
                                        ? null
                                        : () => model.decline(
                                            invite.invitationId!,
                                          ),
                                  ),
                                ],
                              ),
                            ),
                        ]),
                      if (page.items.isEmpty && model.loadError == null)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: AppCard(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 20,
                            ),
                            child: Column(
                              children: [
                                ExcludeSemantics(
                                  child: Container(
                                    width: 44,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: scheme.primary.withValues(
                                        alpha: dark ? 0.16 : 0.1,
                                      ),
                                      shape: BoxShape.circle,
                                    ),
                                    child: Icon(
                                      Icons.groups_outlined,
                                      size: 22,
                                      color: scheme.primary,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 10),
                                BodyText(t.classMyEmpty, center: true),
                              ],
                            ),
                          ),
                        ),
                      for (final item in page.items)
                        _panel([
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Wrap(
                                alignment: WrapAlignment.spaceBetween,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                spacing: 8,
                                runSpacing: 6,
                                children: [
                                  Semantics(
                                    header: true,
                                    child: Text(
                                      item.name,
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleMedium
                                          ?.copyWith(
                                            fontWeight: FontWeight.w700,
                                          ),
                                    ),
                                  ),
                                  _classStatusPill(
                                    context,
                                    text: item.archived
                                        ? t.classArchived
                                        : item.state == 'PENDING'
                                        ? t.classPending
                                        : t.classActive,
                                    color: item.archived
                                        ? _classTone(context, 'muted')
                                        : item.state == 'PENDING'
                                        ? _classTone(context, 'pending')
                                        : _classTone(context, 'active'),
                                    icon: item.archived
                                        ? Icons.archive_outlined
                                        : item.state == 'PENDING'
                                        ? Icons.schedule_rounded
                                        : Icons.check_circle_outline_rounded,
                                  ),
                                ],
                              ),
                              if (item.suspended) ...[
                                const SizedBox(height: 6),
                                Align(
                                  alignment: Alignment.centerLeft,
                                  child: _classStatusPill(
                                    context,
                                    text: t.classSuspended,
                                    color: _classTone(context, 'danger'),
                                    icon: Icons.pause_circle_outline_rounded,
                                  ),
                                ),
                              ],
                              const SizedBox(height: 4),
                              _classTeacherRow(
                                context,
                                '${t.classTeacher}: ${item.teacher}',
                              ),
                            ],
                          ),
                          if (item.state == 'PENDING')
                            Notice(
                              t.classWaiting,
                              color: _classTone(context, 'pending'),
                              icon: Icons.hourglass_top_rounded,
                            ),
                          if (item.role == 'STUDENT') ...[
                            if (!item.current) ...[
                              Notice(
                                item.version == homeworkConsentVersion
                                    ? t.hwConsent2026Banner
                                    : t.classRenewHelp,
                                color: _classTone(context, 'pending'),
                                icon: Icons.policy_outlined,
                              ),
                              AppButton(
                                t.classRenew,
                                icon: Icons.verified_user_outlined,
                                onPressed: disabled
                                    ? null
                                    : () => model.review(item.renewal),
                              ),
                            ],
                            if (item.state == 'ACTIVE' &&
                                !item.archived &&
                                !item.suspended &&
                                item.current) ...[
                              Divider(height: 1, color: scheme.outlineVariant),
                              ClassHomeworkSection(
                                classId: item.id,
                                service: model.service,
                                learningService: widget.learningService,
                                refreshToken: _homeworkRefresh,
                              ),
                            ],
                            Divider(height: 1, color: scheme.outlineVariant),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                _ClassAlias(
                                  key: ValueKey('${item.id}:${item.alias}'),
                                  item: item,
                                  busy: disabled,
                                  save: (alias) =>
                                      model.changeAlias(item.id, alias),
                                ),
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: TextButton.icon(
                                    key: const Key('class-leave'),
                                    style: TextButton.styleFrom(
                                      minimumSize: const Size(48, 48),
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                      ),
                                      foregroundColor: _classTone(
                                        context,
                                        'danger',
                                      ),
                                      textStyle: Theme.of(context)
                                          .textTheme
                                          .labelLarge
                                          ?.copyWith(
                                            fontSize: 13.5,
                                            fontWeight: FontWeight.w600,
                                          ),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                    ),
                                    onPressed: disabled
                                        ? null
                                        : () => _leave(item),
                                    icon: const Icon(
                                      Icons.logout_rounded,
                                      size: 17,
                                    ),
                                    label: Text(t.classLeave),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ]),
                      if (model.hasPrevious || page.nextCursor != null)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (model.hasPrevious)
                                AppButton(
                                  t.classPrevious,
                                  secondary: true,
                                  icon: Icons.chevron_left_rounded,
                                  onPressed: disabled
                                      ? null
                                      : () => model.load(previous: true),
                                ),
                              if (model.hasPrevious && page.nextCursor != null)
                                const SizedBox(height: 8),
                              if (page.nextCursor != null)
                                AppButton(
                                  t.classNext,
                                  secondary: true,
                                  icon: Icons.chevron_right_rounded,
                                  onPressed: disabled
                                      ? null
                                      : () => model.load(next: true),
                                ),
                            ],
                          ),
                        ),
                    ],
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 4,
                        vertical: 4,
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: ExcludeSemantics(
                              child: Icon(
                                Icons.shield_outlined,
                                size: 15,
                                color: scheme.onSurfaceVariant,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              t.classConsentLeave,
                              style: TextStyle(
                                fontSize: 12.5,
                                height: 1.4,
                                color: scheme.onSurfaceVariant,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
        );
      },
    );
  }
}

class _ClassConsent extends StatefulWidget {
  const _ClassConsent({
    super.key,
    required this.target,
    required this.displayName,
    required this.busy,
    required this.cancel,
    required this.accept,
  });
  final ClassPreview target;
  final String displayName;
  final bool busy;
  final VoidCallback cancel;
  final Future<bool> Function(String, bool) accept;
  @override
  State<_ClassConsent> createState() => _ClassConsentState();
}

class _ClassConsentState extends State<_ClassConsent> {
  late final alias = TextEditingController(text: widget.displayName.trim());
  bool eligible = false;
  @override
  void dispose() {
    alias.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.l10n, target = widget.target;
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: _classSectionHeader(
            context,
            icon: Icons.verified_user_outlined,
            color: scheme.primary,
            title: t.classConsentTitle,
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: scheme.surfaceContainerHigh,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: scheme.outlineVariant),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Heading(target.name, size: 16),
              const SizedBox(height: 6),
              _classTeacherRow(context, '${t.classTeacher}: ${target.teacher}'),
              if (target.joinMode != null || !target.verified) ...[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    if (target.joinMode != null)
                      _classStatusPill(
                        context,
                        text: target.joinMode == 'OPEN'
                            ? t.classOpen
                            : t.classApprove,
                        color: target.joinMode == 'OPEN'
                            ? _classTone(context, 'active')
                            : _classTone(context, 'pending'),
                        icon: target.joinMode == 'OPEN'
                            ? Icons.bolt_rounded
                            : Icons.schedule_rounded,
                      ),
                    if (!target.verified)
                      _classStatusPill(
                        context,
                        text: t.classUnverified,
                        color: _classTone(context, 'pending'),
                        icon: Icons.warning_amber_rounded,
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: scheme.surfaceContainerHighest.withValues(
              alpha: dark ? 0.35 : 0.45,
            ),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BodyText(t.classConsentSummary, color: scheme.onSurface),
              const SizedBox(height: 8),
              BodyText(
                target.version == homeworkConsentVersion
                    ? t.hwConsent2026Detail
                    : t.classConsentPhase,
              ),
            ],
          ),
        ),
        if (target.classId == null) ...[
          const SizedBox(height: 16),
          TextField(
            key: const Key('class-alias'),
            controller: alias,
            enabled: !widget.busy,
            maxLength: 40,
            decoration: InputDecoration(
              labelText: t.classAlias,
              helperText: t.classAliasHelp,
              helperMaxLines: 6,
              prefixIcon: const Icon(Icons.badge_outlined),
              errorText: validClassAlias(alias.text)
                  ? null
                  : t.classAliasInvalid,
              errorMaxLines: 5,
            ),
            onChanged: (_) => setState(() {}),
          ),
        ],
        const SizedBox(height: 12),
        Material(
          color: eligible
              ? scheme.primary.withValues(alpha: dark ? 0.14 : 0.08)
              : scheme.surfaceContainerHigh,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(
              color: eligible ? scheme.primary : scheme.outlineVariant,
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: CheckboxListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 10,
              vertical: 4,
            ),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
            value: eligible,
            controlAffinity: ListTileControlAffinity.leading,
            title: Text(
              t.classEligibility,
              style: TextStyle(
                fontSize: 14,
                height: 1.4,
                fontWeight: FontWeight.w500,
                color: scheme.onSurface,
              ),
            ),
            onChanged: widget.busy
                ? null
                : (value) => setState(() => eligible = value == true),
          ),
        ),
        const SizedBox(height: 14),
        AppButton(
          target.classId == null ? t.classAccept : t.classRenew,
          icon: Icons.check_circle_outline_rounded,
          onPressed:
              widget.busy ||
                  !eligible ||
                  (target.classId == null && !validClassAlias(alias.text))
              ? null
              : () => widget.accept(alias.text.trim(), eligible),
        ),
        const SizedBox(height: 8),
        AppButton(
          t.cancel,
          secondary: true,
          onPressed: widget.busy ? null : widget.cancel,
        ),
      ],
    );
  }
}

class _ClassAlias extends StatefulWidget {
  const _ClassAlias({
    super.key,
    required this.item,
    required this.busy,
    required this.save,
  });
  final MyClass item;
  final bool busy;
  final Future<bool> Function(String?) save;
  @override
  State<_ClassAlias> createState() => _ClassAliasState();
}

class _ClassAliasState extends State<_ClassAlias> {
  late final alias = TextEditingController(text: widget.item.alias);
  bool editing = false;
  @override
  void dispose() {
    alias.dispose();
    super.dispose();
  }

  Future<void> _save(String? value) async {
    final saved = await widget.save(value);
    if (mounted && saved) setState(() => editing = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            ExcludeSemantics(
              child: Icon(
                Icons.badge_outlined,
                size: 16,
                color: scheme.primary,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text.rich(
                TextSpan(
                  children: [
                    TextSpan(
                      text: '${t.classAliasShort}: ',
                      style: TextStyle(
                        fontSize: 13.5,
                        height: 1.35,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                    TextSpan(
                      text: widget.item.alias,
                      style: TextStyle(
                        fontSize: 13.5,
                        height: 1.35,
                        fontWeight: FontWeight.w600,
                        color: scheme.onSurface,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            IconButton(
              key: const Key('class-alias-edit'),
              tooltip: t.classAliasEdit,
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              color: scheme.primary,
              onPressed: widget.busy
                  ? null
                  : () => setState(() => editing = !editing),
              icon: Icon(
                editing ? Icons.close_rounded : Icons.edit_outlined,
                size: 19,
              ),
            ),
          ],
        ),
        if (editing) ...[
          const SizedBox(height: 8),
          TextField(
            controller: alias,
            maxLength: 40,
            enabled: !widget.busy,
            decoration: InputDecoration(
              labelText: t.classAlias,
              helperText: t.classAliasHelp,
              helperMaxLines: 6,
              prefixIcon: const Icon(Icons.badge_outlined),
              errorText: validClassAlias(alias.text)
                  ? null
                  : t.classAliasInvalid,
              errorMaxLines: 5,
            ),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 10),
          AppButton(
            t.save,
            icon: Icons.check_rounded,
            onPressed: widget.busy || !validClassAlias(alias.text)
                ? null
                : () => _save(alias.text),
          ),
          const SizedBox(height: 8),
          AppButton(
            t.classAliasClear,
            secondary: true,
            icon: Icons.shuffle_rounded,
            onPressed: widget.busy ? null : () => _save(null),
          ),
          const SizedBox(height: 6),
        ],
      ],
    );
  }
}

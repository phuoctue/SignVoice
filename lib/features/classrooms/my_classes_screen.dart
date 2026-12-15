import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../l10n/l10n.dart';
import '../../l10n/localized_error.dart';
import '../../providers/auth_provider.dart';
import '../../services/api/api_exception.dart';
import '../../widgets/ui.dart';
import 'classroom_provider.dart';
import 'classroom_service.dart';

class MyClassesScreen extends StatefulWidget {
  const MyClassesScreen({super.key, this.code, this.service});
  final String? code;
  final ClassroomService? service;
  @override
  State<MyClassesScreen> createState() => _MyClassesScreenState();
}

class _MyClassesScreenState extends State<MyClassesScreen>
    with WidgetsBindingObserver {
  late final model = ClassroomProvider(widget.service ?? ClassroomService());
  late final code = TextEditingController(text: widget.code);
  int? _accountEpoch;
  bool _allowed = false;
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
    if (state == AppLifecycleState.resumed && _allowed) model.load();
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

  Widget _panel(List<Widget> children) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final child in children)
            Padding(padding: const EdgeInsets.only(bottom: 12), child: child),
        ],
      ),
    ),
  );
  Widget _errorView(Object error) =>
      Semantics(liveRegion: true, child: Notice(_error(error)));
  Future<void> _leave(MyClass item) async {
    final epoch = _accountEpoch;
    final t = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(t.classLeave),
        content: SingleChildScrollView(
          child: Text('${item.name}\n\n${t.classLeaveConfirm}'),
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(t.cancel),
          ),
          TextButton(
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              foregroundColor: Theme.of(context).colorScheme.error,
            ),
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(t.classLeave),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted && _allowed && epoch == _accountEpoch) {
      await model.leave(item.id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    return AnimatedBuilder(
      animation: model,
      builder: (context, _) {
        final disabled = model.busy || model.loading;
        return AppPage(
          title: t.classMyTitle,
          contentMaxWidth: 760,
          child: !_allowed
              ? Notice(t.pleaseSignIn)
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(t.classMyIntro),
                    const SizedBox(height: 16),
                    AppButton(
                      t.classRefresh,
                      secondary: true,
                      onPressed: disabled ? null : () => model.load(),
                    ),
                    const SizedBox(height: 16),
                    if (model.actionError != null)
                      _errorView(model.actionError!),
                    _panel([
                      Text(
                        t.classJoinTitle,
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      TextField(
                        key: const Key('class-code'),
                        controller: code,
                        maxLength: 2048,
                        enabled: !disabled,
                        autocorrect: false,
                        decoration: InputDecoration(
                          labelText: t.classCode,
                          helperText: t.classCodeHelp,
                          helperMaxLines: 5,
                        ),
                        onChanged: (_) => model.cancelPreview(),
                      ),
                      AppButton(
                        t.classPreview,
                        onPressed: disabled
                            ? null
                            : () {
                                final value = classCodeFromInput(code.text);
                                if (value == null) {
                                  model.actionError = ApiException(
                                    message: '',
                                    code: 'CLASS_CODE_INVALID',
                                  );
                                  setState(() {});
                                } else {
                                  model.preview(value);
                                }
                              },
                      ),
                    ]),
                    if (model.target case final target?)
                      _panel([
                        _ClassConsent(
                          key: ObjectKey(target),
                          target: target,
                          displayName:
                              context.read<AuthProvider>().user?.displayName ??
                              '',
                          busy: disabled,
                          cancel: model.cancelPreview,
                          accept: (alias, eligible) =>
                              model.accept(alias, eligible),
                        ),
                      ]),
                    if (model.busy || model.loading)
                      Semantics(liveRegion: true, child: Text(t.classLoading)),
                    if (model.loadError != null)
                      _panel([
                        _errorView(model.loadError!),
                        AppButton(
                          t.retry,
                          onPressed: disabled ? null : () => model.load(),
                        ),
                      ]),
                    if (model.page case final page?) ...[
                      if (page.invitations.isNotEmpty)
                        _panel([
                          Text(
                            t.classInvitations,
                            style: Theme.of(context).textTheme.titleLarge,
                          ),
                          for (final invite in page.invitations) ...[
                            Text(
                              invite.name,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            Text('${t.classTeacher}: ${invite.teacher}'),
                            AppButton(
                              t.classReview,
                              onPressed: disabled
                                  ? null
                                  : () => model.review(invite),
                            ),
                            AppButton(
                              t.classDecline,
                              secondary: true,
                              onPressed: disabled
                                  ? null
                                  : () => model.decline(invite.invitationId!),
                            ),
                          ],
                        ]),
                      if (page.items.isEmpty && model.loadError == null)
                        Text(t.classMyEmpty),
                      for (final item in page.items)
                        _panel([
                          Semantics(
                            header: true,
                            child: Text(
                              item.name,
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                          ),
                          Text('${t.classTeacher}: ${item.teacher}'),
                          Text(
                            item.archived
                                ? t.classArchived
                                : item.state == 'PENDING'
                                ? t.classPending
                                : t.classActive,
                          ),
                          if (item.suspended) Text(t.classSuspended),
                          if (item.state == 'PENDING') Text(t.classWaiting),
                          if (item.role == 'STUDENT') ...[
                            if (!item.current) ...[
                              Text(t.classRenewHelp),
                              AppButton(
                                t.classRenew,
                                onPressed: disabled
                                    ? null
                                    : () => model.review(item.renewal),
                              ),
                            ],
                            _ClassAlias(
                              key: ValueKey('${item.id}:${item.alias}'),
                              item: item,
                              busy: disabled,
                              save: (alias) =>
                                  model.changeAlias(item.id, alias),
                            ),
                            AppButton(
                              t.classLeave,
                              outlined: true,
                              color: Theme.of(context).colorScheme.error,
                              onPressed: disabled ? null : () => _leave(item),
                            ),
                          ],
                        ]),
                      if (model.hasPrevious)
                        AppButton(
                          t.classPrevious,
                          secondary: true,
                          onPressed: disabled
                              ? null
                              : () => model.load(previous: true),
                        ),
                      if (page.nextCursor != null)
                        AppButton(
                          t.classNext,
                          secondary: true,
                          onPressed: disabled
                              ? null
                              : () => model.load(next: true),
                        ),
                    ],
                    const SizedBox(height: 16),
                    Text(t.classConsentLeave),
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            t.classConsentTitle,
            style: Theme.of(context).textTheme.titleLarge,
          ),
        ),
        Text(target.name, style: Theme.of(context).textTheme.titleMedium),
        Text('${t.classTeacher}: ${target.teacher}'),
        if (!target.verified) Text(t.classUnverified),
        const SizedBox(height: 12),
        Text(t.classConsentSummary),
        const SizedBox(height: 12),
        Text(t.classConsentPhase),
        if (target.classId == null)
          TextField(
            key: const Key('class-alias'),
            controller: alias,
            enabled: !widget.busy,
            maxLength: 40,
            decoration: InputDecoration(
              labelText: t.classAlias,
              helperText: t.classAliasHelp,
              helperMaxLines: 6,
              errorText: validClassAlias(alias.text)
                  ? null
                  : t.classAliasInvalid,
              errorMaxLines: 5,
            ),
            onChanged: (_) => setState(() {}),
          ),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          value: eligible,
          controlAffinity: ListTileControlAffinity.leading,
          title: Text(t.classEligibility),
          onChanged: widget.busy
              ? null
              : (value) => setState(() => eligible = value == true),
        ),
        if (target.joinMode != null)
          Text(target.joinMode == 'OPEN' ? t.classOpen : t.classApprove),
        const SizedBox(height: 12),
        AppButton(
          target.classId == null ? t.classAccept : t.classRenew,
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('${t.classAlias}: ${widget.item.alias}'),
        AppButton(
          t.classAliasEdit,
          secondary: true,
          onPressed: widget.busy
              ? null
              : () => setState(() => editing = !editing),
        ),
        if (editing) ...[
          TextField(
            controller: alias,
            maxLength: 40,
            enabled: !widget.busy,
            decoration: InputDecoration(
              labelText: t.classAlias,
              helperText: t.classAliasHelp,
              helperMaxLines: 6,
              errorText: validClassAlias(alias.text)
                  ? null
                  : t.classAliasInvalid,
              errorMaxLines: 5,
            ),
            onChanged: (_) => setState(() {}),
          ),
          AppButton(
            t.save,
            onPressed: widget.busy || !validClassAlias(alias.text)
                ? null
                : () => _save(alias.text),
          ),
          const SizedBox(height: 8),
          AppButton(
            t.classAliasClear,
            secondary: true,
            onPressed: widget.busy ? null : () => _save(null),
          ),
        ],
      ],
    );
  }
}

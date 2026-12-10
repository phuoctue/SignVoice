import '../../l10n/l10n.dart';
import '../../l10n/localized_error.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/user_model.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/password_input.dart';
import '../../widgets/ui.dart';

class ChangePasswordScreen extends StatefulWidget {
  const ChangePasswordScreen({super.key});
  @override
  State<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends State<ChangePasswordScreen> {
  final form = GlobalKey<FormState>();
  final current = TextEditingController(),
      password = TextEditingController(),
      repeat = TextEditingController();
  bool saving = false;
  String? error;
  @override
  void dispose() {
    current.dispose();
    password.dispose();
    repeat.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    final auth = context.read<AuthProvider>();
    final creating = auth.user?.accountType == AccountType.google;
    final messenger = ScaffoldMessenger.of(context);
    setState(() {
      saving = true;
      error = null;
    });
    final success = await auth.changePassword(
      currentPassword: current.text,
      newPassword: password.text,
    );
    if (success && messenger.mounted) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            creating
                ? context.l10n.passwordCreatedNotice
                : context.l10n.passwordChangedNotice,
          ),
        ),
      );
    }
    if (mounted) {
      setState(() {
        saving = false;
        if (!success) {
          error = localizedError(context, auth.failure);
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final creating = user?.accountType == AccountType.google;
    return AppPage(
      title: creating ? context.l10n.createSignInPassword : context.l10n.changePassword,
      child:
          (user?.accountType != AccountType.local && !creating) ||
              user?.isGuest == true
          ? Notice(
              context.l10n.externalPasswordNotice,
            )
          : Form(
              key: form,
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    BodyText(
                      creating
                          ? context.l10n.googlePasswordNotice
                          : context.l10n.changePasswordNotice,
                    ),
                    const SizedBox(height: 24),
                    if (!creating)
                      PasswordInput(
                        controller: current,
                        label: context.l10n.currentPassword,
                        hint: context.l10n.currentPasswordHint,
                        enabled: !saving,
                        validator: (value) => value == null || value.isEmpty
                            ? context.l10n.currentPasswordRequired
                            : null,
                      ),
                    if (!creating) const SizedBox(height: 20),
                    PasswordInput(
                      controller: password,
                      label: context.l10n.newPassword,
                      hint: context.l10n.newPasswordHint,
                      newPassword: true,
                      enabled: !saving,
                      helper: context.l10n.newPasswordRules,
                      validator: (value) =>
                          validateNewPassword(value, l10n: context.l10n) ??
                          (value == current.text
                              ? context.l10n.passwordDifferent
                              : null),
                    ),
                    const SizedBox(height: 20),
                    PasswordInput(
                      controller: repeat,
                      label: context.l10n.repeatNewPassword,
                      hint: context.l10n.repeatNewPasswordHint,
                      newPassword: true,
                      enabled: !saving,
                      validator: (value) => value == null || value.isEmpty
                          ? context.l10n.repeatNewPasswordRequired
                          : value != password.text
                          ? context.l10n.repeatNotMatching
                          : null,
                    ),
                    if (error != null) ...[
                      const SizedBox(height: 16),
                      Notice(error!),
                    ],
                    const SizedBox(height: 24),
                    AppButton(
                      creating ? context.l10n.createSignInPassword : context.l10n.saveNewPassword,
                      icon: Icons.lock_reset,
                      busy: saving,
                      onPressed: saving ? null : save,
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}

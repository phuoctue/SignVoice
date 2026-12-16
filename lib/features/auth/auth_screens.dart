import 'dart:async';

import '../../l10n/l10n.dart';
import '../../l10n/localized_error.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../providers/auth_provider.dart';
import '../../services/auth/auth_service.dart';
import '../../services/auth/google_sign_in_native.dart';
import '../../services/api/api_exception.dart';

import '../../core/navigation.dart';
import '../../core/app_route.dart';
import '../../core/theme.dart';
import '../../widgets/ui.dart';
import '../../services/auth/collection_return_route.dart';

String? validateEmail(String? value, {AppLocalizations? l10n}) {
  l10n ??= lookupAppLocalizations(const Locale('vi'));
  if (value == null || value.trim().isEmpty) return l10n.emailRequired;
  if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(value.trim())) {
    return l10n.emailInvalid;
  }
  return null;
}

String? validatePassword(String? value, {AppLocalizations? l10n}) =>
    value == null || value.length < 8 ? (l10n ?? lookupAppLocalizations(const Locale('vi'))).passwordShort : null;

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});
  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  AuthProvider? auth;
  bool scheduled = false;
  bool? introSeen;
  Timer? introTimeout;

  @override
  void initState() {
    super.initState();
    _loadIntro();
  }

  Future<void> _loadIntro() async {
    introTimeout = Timer(const Duration(seconds: 2), () => _finishIntro(true));
    var seen = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted || introSeen != null) return;
      seen = prefs.getBool('signvoice.introSeen') ?? false;
      if (!seen) {
        // Installation preference survives logout and account switches.
        final saved = await prefs.setBool('signvoice.introSeen', true);
        if (!saved) seen = true;
      }
    } catch (_) {
      // Optional onboarding must not block startup when storage is unavailable.
      seen = true;
    }
    _finishIntro(seen);
  }

  void _finishIntro(bool seen) {
    if (!mounted || introSeen != null) return;
    introTimeout?.cancel();
    introSeen = seen;
    _restoreSession();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final provider = context.read<AuthProvider>();
    if (!identical(auth, provider)) {
      auth?.removeListener(_restoreSession);
      auth = provider;
      auth!.addListener(_restoreSession);
    }
    _restoreSession();
  }

  void _restoreSession() {
    if (!mounted ||
        scheduled ||
        auth == null ||
        (introSeen == null && !auth!.isAuthenticated) ||
        auth!.isLoading ||
        auth!.state == AuthState.initial) {
      return;
    }
    scheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (!auth!.isLoading &&
          auth!.state != AuthState.initial &&
          (auth!.isAuthenticated || introSeen != null)) {
        final showIntro = introSeen == false && !auth!.isAuthenticated;
        openRoot(
          context,
          auth!.user?.isGuest == true
              ? 'S05'
              : auth!.isAuthenticated
              ? 'S08'
              : showIntro
              ? 'S02'
              : 'S05',
        );
      } else {
        scheduled = false;
      }
    });
  }

  @override
  void dispose() {
    introTimeout?.cancel();
    auth?.removeListener(_restoreSession);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        width: double.infinity,
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [AppColors.blue, Color(0xFF1D4ED8), Color(0xFF1E40AF)],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Logo(size: 80, white: true),
                  const SizedBox(height: 20),
                  const Text(
                    'SignVoice',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 34,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    context.l10n.tagline,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Color(0xFFBFDBFE), fontSize: 14),
                  ),
                  const SizedBox(height: 40),
                  const SizedBox(
                    width: 180,
                    child: LinearProgressIndicator(
                      color: Colors.white,
                      backgroundColor: Color(0xFF3B82F6),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class OnboardingScreen extends StatelessWidget {
  const OnboardingScreen({super.key, required this.index});
  final int index;
  @override
  Widget build(BuildContext context) {
    final titles = [
      context.l10n.onboardingSign,
      context.l10n.onboardingSpeech,
      context.l10n.onboardingDictionary,
    ];
    final descriptions = [
      context.l10n.onboardingSignDescription,
      context.l10n.onboardingSpeechDescription,
      context.l10n.onboardingDictionaryDescription,
    ];
    const icons = [
      Icons.back_hand_outlined,
      Icons.mic_none,
      Icons.menu_book_outlined,
    ];
    const colors = [AppColors.blue, AppColors.teal, AppColors.purple];
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: () => openRoot(context, 'S05'),
                child: Text(context.l10n.skip),
              ),
            ),
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) => SingleChildScrollView(
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      minHeight: constraints.maxHeight,
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 28),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            width: 218,
                            height: 218,
                            decoration: BoxDecoration(
                              color: colors[index].withAlpha(18),
                              borderRadius: BorderRadius.circular(32),
                            ),
                            child: Stack(
                              alignment: Alignment.center,
                              children: [
                                Container(
                                  width: 136,
                                  height: 136,
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(24),
                                    border: Border.all(
                                      color: colors[index],
                                      width: 2,
                                    ),
                                    color: colors[index].withAlpha(14),
                                  ),
                                ),
                                Icon(
                                  icons[index],
                                  size: 76,
                                  color: colors[index],
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 32),
                          Heading(titles[index], size: 26, center: true),
                          const SizedBox(height: 16),
                          BodyText(descriptions[index], center: true),
                          const SizedBox(height: 28),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: List.generate(
                              3,
                              (i) => Container(
                                width: i == index ? 26 : 10,
                                height: 10,
                                margin: const EdgeInsets.symmetric(
                                  horizontal: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: i == index
                                      ? AppColors.blue
                                      : Colors.blueGrey.withAlpha(70),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 24),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(24),
              child: Row(
                children: [
                  if (index > 0) ...[
                    Expanded(
                      child: AppButton(
                        context.l10n.back,
                        outlined: true,
                        onPressed: () => openScreen(
                          context,
                          'S0${index + 1}',
                          replace: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: AppButton(
                      index == 2 ? context.l10n.start : context.l10n.continueLabel,
                      onPressed: () => index == 2
                          ? openRoot(context, 'S05')
                          : openScreen(
                              context,
                              'S0${index + 3}',
                              replace: true,
                            ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class AuthScreen extends StatefulWidget {
  const AuthScreen({
    super.key,
    this.register = false,
    this.returnRoute,
    this.notice,
  });
  final String? notice;
  final String? returnRoute;
  final bool register;
  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  late bool registering = widget.register;
  String? oauthError;
  String? formMessage;
  final fieldErrors = <String, String>{};
  @override
  void initState() {
    super.initState();
    loadOAuth();
  }

  Future<void> loadOAuth() async {
    try {
      await context.read<AuthProvider>().oauthProviders();
      if (mounted) {
        setState(() {
          oauthError = null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => oauthError = context.l10n.oauthUnavailable,
        );
      }
    }
  }

  Future<void> loginWithGoogle() async {
    if (busy) return;
    if (registering && !accepted) {
      toast(context, context.l10n.termsRequired);
      return;
    }
    if (NativeGoogleSignIn.supported) {
      setState(() => busy = true);
      final auth = context.read<AuthProvider>();
      try {
        final ok = await auth.loginWithGoogle();
        if (!mounted) return;
        if (ok) {
          finishLogin();
        } else {
          toast(context, localizedError(context, auth.failure));
        }
      } finally {
        if (mounted) setState(() => busy = false);
      }
      return;
    }
    toast(
      context,
      context.l10n.authMethods,
    );
  }

  final _loginForm = GlobalKey<FormState>();
  final _registerForm = GlobalKey<FormState>();
  GlobalKey<FormState> get form => registering ? _registerForm : _loginForm;
  void finishLogin() {
    consumeCollectionReturnRoute();
    final target = widget.returnRoute;
    final route = target == null
        ? null
        : AppRoute.parse(
            target,
            adminResources: const [
              'users',
              'roles',
              'sessions',
              'dictionary',
              'categories',
              'collections',
              'content',
            ],
          );
    openRoot(context, route?.known == true ? target! : 'S08');
  }

  final email = TextEditingController();
  final password = TextEditingController();
  final name = TextEditingController();
  final repeatPassword = TextEditingController();
  bool hidePassword = true, hideRepeat = true, accepted = true, busy = false;
  @override
  void dispose() {
    for (final c in [email, password, name, repeatPassword]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> submit() async {
    if (busy) return;
    final auth = context.read<AuthProvider>();
    if (!form.currentState!.validate()) return;
    if (registering && !accepted) {
      toast(context, context.l10n.termsRequired);
      return;
    }
    final creatingAccount = registering;
    setState(() {
      busy = true;
      formMessage = null;
      fieldErrors.clear();
    });
    final success = registering
        ? await auth.register(
            email: email.text.trim(),
            password: password.text,
            displayName: name.text.trim(),
          )
        : await auth.login(email: email.text.trim(), password: password.text);
    if (!mounted) return;
    setState(() {
      busy = false;
    });
    if (success) {
      if (creatingAccount) {
        password.clear();
        repeatPassword.clear();
        setState(() => registering = false);
        toast(context, context.l10n.registered);
      } else {
        finishLogin();
      }
    } else {
      toast(
        context,
        localizedError(context, auth.failure),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final formContent = Form(
      key: form,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (widget.notice != null)
            Semantics(liveRegion: true, child: Notice(widget.notice!)),
          if (formMessage == null &&
              context.watch<AuthProvider>().state ==
                  AuthState.unauthenticated &&
              context.watch<AuthProvider>().user == null &&
              context.watch<AuthProvider>().errorMessage != null)
            Semantics(
              liveRegion: true,
              child: Notice(localizedError(context, context.watch<AuthProvider>().failure)),
            ),
          if (formMessage != null) ...[
            Semantics(liveRegion: true, child: Notice(formMessage!)),
            const SizedBox(height: 16),
          ],
          if (!registering) ...[
            const Center(child: Logo(size: 58)),
            const SizedBox(height: 18),
            Heading(context.l10n.loginHeading, center: true),
            const SizedBox(height: 6),
            BodyText(context.l10n.loginDescription, center: true),
            const SizedBox(height: 24),
          ],
          if (registering) ...[
            const Center(child: Logo(size: 52)),
            const SizedBox(height: 16),
            _field(
              context.l10n.fullName,
              TextFormField(
                controller: name,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  hintText: context.l10n.nameExample,
                  errorText: fieldErrors['name'],
                ),
                onChanged: (_) => setState(() => fieldErrors.remove('name')),
                validator: (v) => v == null || v.trim().isEmpty
                    ? context.l10n.nameRequired
                    : null,
              ),
            ),
            const SizedBox(height: 16),
          ],
          _field(
            'Email',
            TextFormField(
              controller: email,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.email],
              decoration: InputDecoration(
                hintText: 'email@example.com',
                errorText: fieldErrors['email'],
              ),
              onChanged: (_) => setState(() => fieldErrors.remove('email')),
              validator: (value) => validateEmail(value, l10n: context.l10n),
            ),
          ),
          const SizedBox(height: 16),
          _field(
            context.l10n.password,
            TextFormField(
              controller: password,
              obscureText: hidePassword,
              textInputAction: registering
                  ? TextInputAction.next
                  : TextInputAction.done,
              onFieldSubmitted: (_) {
                if (!registering && !busy) submit();
              },
              decoration: InputDecoration(
                hintText: context.l10n.passwordHint,
                errorText: fieldErrors['password'],
                suffixIcon: IconButton(
                  tooltip: hidePassword ? context.l10n.showPassword : context.l10n.hidePassword,
                  onPressed: () => setState(() => hidePassword = !hidePassword),
                  icon: Icon(
                    hidePassword
                        ? Icons.visibility_outlined
                        : Icons.visibility_off_outlined,
                  ),
                ),
              ),
              onChanged: (_) => setState(() => fieldErrors.remove('password')),
              validator: (value) {
                final error = validatePassword(value, l10n: context.l10n);
                if (error != null || !registering) return error;
                if (!RegExp(r'[a-zA-Z]').hasMatch(value!) ||
                    !RegExp(r'[0-9]').hasMatch(value)) {
                  return context.l10n.passwordLettersDigits;
                }
                return null;
              },
            ),
          ),
          if (registering) ...[
            const SizedBox(height: 16),
            _field(
              context.l10n.confirmPassword,
              TextFormField(
                controller: repeatPassword,
                obscureText: hideRepeat,
                decoration: InputDecoration(
                  hintText: context.l10n.repeatPassword,
                  suffixIcon: IconButton(
                    tooltip: hideRepeat
                        ? context.l10n.showConfirmation
                        : context.l10n.hideConfirmation,
                    onPressed: () => setState(() => hideRepeat = !hideRepeat),
                    icon: Icon(
                      hideRepeat
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
                validator: (v) => v != password.text
                    ? context.l10n.confirmationMismatch
                    : validatePassword(v, l10n: context.l10n),
              ),
            ),
            const SizedBox(height: 12),
            CheckboxListTile(
              value: accepted,
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              title: BodyText(
                context.l10n.acceptTerms,
              ),
              onChanged: (v) => setState(() => accepted = v ?? false),
            ),
          ] else
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: () => openScreen(context, 'S07'),
                child: Text(context.l10n.forgotPasswordLink),
              ),
            ),
          const SizedBox(height: 12),
          AppButton(
            registering ? context.l10n.createAccount : context.l10n.signIn,
            fill: true,
            key: const ValueKey('auth-submit'),
            busy: busy,
            onPressed: submit,
          ),
          if (!registering) ...[
            const SizedBox(height: 20),
            if (oauthError != null) ...[
              Semantics(liveRegion: true, child: Notice(context.l10n.oauthUnavailable)),
              TextButton.icon(
                onPressed: busy ? null : loadOAuth,
                icon: const Icon(Icons.refresh),
                label: Text(context.l10n.retryAuthMethods),
              ),
              const SizedBox(height: 12),
            ],
            Row(
              children: [
                const Expanded(child: Divider()),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Text(
                    context.l10n.or,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
                const Expanded(child: Divider()),
              ],
            ),
            const SizedBox(height: 14),
            AppButton(
              context.l10n.googleContinue,
              outlined: true,
              icon: Icons.account_circle_outlined,
              onPressed: busy ? null : loginWithGoogle,
            ),
          ],
          if (!registering) ...[
            const SizedBox(height: 18),
            TextButton(
              onPressed: busy
                  ? null
                  : () => widget.returnRoute == null
                        ? openScreen(context, 'S06')
                        : Navigator.push(
                            context,
                            MaterialPageRoute<void>(
                              builder: (_) => AuthScreen(
                                register: true,
                                returnRoute: widget.returnRoute,
                              ),
                            ),
                          ),
              child: Text(context.l10n.registerLink),
            ),
          ],
        ],
      ),
    );
    return AppPage(
      title: registering ? context.l10n.createAccount : context.l10n.signIn,
      showBack: registering || widget.returnRoute != null,
      child: formContent,
    );
  }

  Widget _field(String label, Widget input) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
      const SizedBox(height: 8),
      input,
    ],
  );
}

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, this.authService});
  final AuthService? authService;
  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final form = GlobalKey<FormState>();
  final email = TextEditingController();
  bool sent = false;
  bool busy = false;
  String? error;

  Future<void> submit() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await (widget.authService ?? AuthService.instance).requestPasswordReset(
        email.text,
      );
      if (mounted) setState(() => sent = true);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = localizedError(context, e));
    } catch (_) {
      if (mounted) {
        setState(() => error = context.l10n.requestFailed);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  void dispose() {
    email.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AppPage(
    title: context.l10n.forgotPassword,
    child: Form(
      key: form,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: 36),
          Icon(
            sent ? Icons.check_circle_outline : Icons.lock_outline,
            size: 72,
            color: sent ? AppColors.green : AppColors.blue,
          ),
          const SizedBox(height: 24),
          Heading(
            sent ? context.l10n.checkEmail : context.l10n.recoverAccount,
            center: true,
          ),
          const SizedBox(height: 14),
          BodyText(
            sent
                ? context.l10n.resetEmailSent
                : context.l10n.resetEmailPrompt,
            center: true,
          ),
          const SizedBox(height: 28),
          if (!sent) ...[
            TextFormField(
              controller: email,
              enabled: !busy,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(
                labelText: 'Email',
                hintText: 'email@example.com',
              ),
              validator: (value) => validateEmail(value, l10n: context.l10n),
            ),
            const SizedBox(height: 18),
            AppButton(
              busy ? context.l10n.sending : context.l10n.sendRequest,
              onPressed: busy ? null : submit,
            ),
            const SizedBox(height: 18),
            if (error != null) Notice(error!),
          ] else
            AppButton(
              context.l10n.backToSignIn,
              onPressed: () => openRoot(context, 'S05'),
            ),
        ],
      ),
    ),
  );
}

class ResetPasswordScreen extends StatefulWidget {
  const ResetPasswordScreen({super.key, required this.token, this.authService});
  final String token;
  final AuthService? authService;
  @override
  State<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends State<ResetPasswordScreen> {
  final form = GlobalKey<FormState>();
  final password = TextEditingController();
  final confirmation = TextEditingController();
  bool busy = false;
  bool done = false;
  bool hidePassword = true;
  String? error;

  @override
  void dispose() {
    password.dispose();
    confirmation.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await (widget.authService ?? AuthService.instance).resetPassword(
        token: widget.token,
        newPassword: password.text,
      );
      password.clear();
      confirmation.clear();
      if (mounted) setState(() => done = true);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = localizedError(context, e));
    } catch (_) {
      if (mounted) {
        setState(() => error = context.l10n.passwordChangeFailed);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final validToken = RegExp(r'^[a-f0-9]{64}$').hasMatch(widget.token);
    return AppPage(
      title: context.l10n.resetPassword,
      child: Form(
        key: form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 36),
            Icon(
              done ? Icons.check_circle_outline : Icons.lock_reset,
              size: 72,
              color: done ? AppColors.green : AppColors.blue,
            ),
            const SizedBox(height: 24),
            Heading(
              done ? context.l10n.passwordChanged : context.l10n.createNewPassword,
              center: true,
            ),
            const SizedBox(height: 18),
            if (done) ...[
              BodyText(
                context.l10n.sessionsRevoked,
                center: true,
              ),
              const SizedBox(height: 24),
              AppButton(
                context.l10n.backToSignIn,
                onPressed: () => openRoot(context, 'S05'),
              ),
            ] else if (!validToken) ...[
              Notice(
                context.l10n.resetInvalid,
              ),
              const SizedBox(height: 24),
              AppButton(
                context.l10n.newLink,
                onPressed: () => openRoot(context, 'S07'),
              ),
            ] else ...[
              BodyText(
                context.l10n.passwordRules,
              ),
              const SizedBox(height: 18),
              TextFormField(
                controller: password,
                enabled: !busy,
                obscureText: hidePassword,
                autofillHints: const [AutofillHints.newPassword],
                decoration: InputDecoration(
                  labelText: context.l10n.newPassword,
                  suffixIcon: IconButton(
                    onPressed: () =>
                        setState(() => hidePassword = !hidePassword),
                    icon: Icon(
                      hidePassword ? Icons.visibility : Icons.visibility_off,
                    ),
                  ),
                ),
                validator: (value) {
                  final short = validatePassword(value, l10n: context.l10n);
                  if (short != null) return short;
                  if (value!.length > 128) return context.l10n.passwordLong;
                  if (!RegExp(r'[a-zA-Z]').hasMatch(value) ||
                      !RegExp(r'[0-9]').hasMatch(value)) {
                    return context.l10n.passwordLetterNumber;
                  }
                  return null;
                },
              ),
              const SizedBox(height: 18),
              TextFormField(
                controller: confirmation,
                enabled: !busy,
                obscureText: hidePassword,
                decoration: InputDecoration(
                  labelText: context.l10n.repeatNewPassword,
                ),
                validator: (value) =>
                    value == password.text && value != null && value.isNotEmpty
                    ? null
                    : context.l10n.repeatMismatch,
              ),
              const SizedBox(height: 24),
              if (error != null) ...[
                Notice(error!),
                const SizedBox(height: 18),
              ],
              AppButton(
                busy ? context.l10n.saving : context.l10n.saveNewPassword,
                onPressed: busy ? null : submit,
              ),
              TextButton(
                onPressed: busy ? null : () => openRoot(context, 'S07'),
                child: Text(context.l10n.newLink),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

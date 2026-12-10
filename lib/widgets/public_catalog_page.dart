import '../l10n/l10n.dart';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/navigation.dart';
import '../core/app_state.dart';
import '../providers/auth_provider.dart';
import 'ui.dart';
import 'web_account_menu.dart';

/// Public navigation never offers private destinations as if they were public.
class PublicCatalogPage extends StatelessWidget {
  const PublicCatalogPage({
    super.key,
    required this.child,
    required this.title,
    this.current = 'dictionary',
    this.scroll = true,
  });
  final Widget child;
  final String title, current;
  final bool scroll;
  @override
  Widget build(BuildContext context) => Title(
    title: '$title · SignVoice',
    color: Theme.of(context).colorScheme.primary,
    child: Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Material(
              color: Theme.of(context).colorScheme.surface,
              child: PublicHeaderContent(
                child: LayoutBuilder(
                  builder: (context, box) {
                    final wide =
                        box.maxWidth >= 1100 &&
                        MediaQuery.textScalerOf(context).scale(1) < 1.5;
                    final mobile = box.maxWidth < 600;
                    final auth = context.watch<AuthProvider>();
                    final state = context
                        .dependOnInheritedWidgetOfExactType<AppScope>()
                        ?.notifier;
                    final dark =
                        Theme.of(context).brightness == Brightness.dark;
                    if (mobile) {
                      return Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 4,
                        runSpacing: 4,
                        children: [
                          PopupMenuButton<String>(
                            position: PopupMenuPosition.under,
                            offset: const Offset(0, 8),
                            tooltip: context.l10n.restOpenNavigation,
                            icon: const Icon(Icons.menu),
                            onSelected: (path) {
                              if (path == 'theme' && state != null) {
                                state.update(
                                  () => state.themeMode = dark
                                      ? ThemeMode.light
                                      : ThemeMode.dark,
                                );
                              } else if (path == 'contrast' && state != null) {
                                state.update(
                                  () =>
                                      state.highContrast = !state.highContrast,
                                );
                              } else {
                                openRoot(context, path);
                              }
                            },
                            itemBuilder: (_) => [
                              PopupMenuItem(
                                value: 'S01',
                                child: Text(context.l10n.restAbout),
                              ),
                              PopupMenuItem(
                                value: 'S22',
                                child: Text(context.l10n.restSignDictionary),
                              ),
                              PopupMenuItem(
                                value: '/collections/discover',
                                child: Text(context.l10n.restPublicCollections),
                              ),
                              if (state != null) ...[
                                const PopupMenuDivider(),
                                PopupMenuItem(
                                  value: 'theme',
                                  child: Text(
                                    dark
                                        ? context.l10n.restSwitchToLightMode
                                        : context.l10n.restSwitchToDarkMode,
                                  ),
                                ),
                                PopupMenuItem(
                                  value: 'contrast',
                                  child: Text(
                                    state.highContrast
                                        ? context.l10n.restDisableHighContrast
                                        : context.l10n.restEnableHighContrast,
                                  ),
                                ),
                              ],
                            ],
                          ),
                          PublicHeaderBrand(
                            onPressed: () => openRoot(context, 'S01'),
                          ),
                          if (auth.isAuthenticated)
                            const WebAccountMenu()
                          else ...[
                            TextButton(
                              onPressed: () => openRoot(context, 'S05'),
                              style: TextButton.styleFrom(
                                minimumSize: const Size(48, 48),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                ),
                              ),
                              child: Text(context.l10n.signIn),
                            ),
                            FilledButton(
                              onPressed: () => openRoot(context, 'S06'),
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(48, 48),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                ),
                                shape: const StadiumBorder(),
                              ),
                              child: Text(context.l10n.restSignUp),
                            ),
                          ],
                        ],
                      );
                    }
                    return Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 12,
                      runSpacing: 8,
                      children: [
                        PublicHeaderBrand(
                          onPressed: () => openRoot(context, 'S01'),
                        ),
                        if (wide)
                          Wrap(
                            spacing: 8,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              TextButton(
                                onPressed: () => openRoot(context, 'S22'),
                                style: TextButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                ),
                                child: Text(context.l10n.restSignDictionary),
                              ),
                              TextButton(
                                style: TextButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                ),
                                onPressed: () =>
                                    openRoot(context, '/collections/discover'),
                                child: Text(context.l10n.restPublicCollections),
                              ),
                            ],
                          ),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            if (!wide)
                              PopupMenuButton<String>(
                                tooltip: context.l10n.restPublicNavigation,
                                icon: const Icon(Icons.menu),
                                onSelected: (path) => openRoot(context, path),
                                itemBuilder: (_) => [
                                  PopupMenuItem(
                                    value: 'S01',
                                    child: Text(context.l10n.restAbout),
                                  ),
                                  PopupMenuItem(
                                    value: 'S22',
                                    child: Text(
                                      context.l10n.restSignDictionary,
                                    ),
                                  ),
                                  PopupMenuItem(
                                    value: '/collections/discover',
                                    child: Text(
                                      context.l10n.restPublicCollections,
                                    ),
                                  ),
                                ],
                              ),
                            if (state != null) ...[
                              IconButton(
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                tooltip: dark
                                    ? context.l10n.restSwitchToLightMode
                                    : context.l10n.restSwitchToDarkMode,
                                onPressed: () => state.update(
                                  () => state.themeMode = dark
                                      ? ThemeMode.light
                                      : ThemeMode.dark,
                                ),
                                icon: Icon(
                                  dark
                                      ? Icons.light_mode_outlined
                                      : Icons.dark_mode_outlined,
                                ),
                              ),
                              IconButton(
                                constraints: const BoxConstraints(
                                  minWidth: 48,
                                  minHeight: 48,
                                ),
                                tooltip: state.highContrast
                                    ? context.l10n.restDisableHighContrast
                                    : context.l10n.restEnableHighContrast,
                                onPressed: () => state.update(
                                  () =>
                                      state.highContrast = !state.highContrast,
                                ),
                                icon: const Icon(Icons.contrast),
                              ),
                            ],
                            if (auth.isAuthenticated) ...[
                              TextButton(
                                onPressed: () => openRoot(context, '/learn'),
                                child: Text(context.l10n.restLearningSpace),
                              ),
                              const WebAccountMenu(),
                            ] else ...[
                              OutlinedButton(
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                  shape: const StadiumBorder(),
                                ),
                                onPressed: () => openRoot(context, 'S05'),
                                child: Text(context.l10n.signIn),
                              ),
                              FilledButton(
                                style: FilledButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                  shape: const StadiumBorder(),
                                ),
                                onPressed: () => openRoot(context, 'S06'),
                                child: Text(context.l10n.restSignUp),
                              ),
                            ],
                          ],
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
            const Divider(height: 1),
            Align(
              alignment: Alignment.centerLeft,
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 4,
                ),
                child: TextButton.icon(
                  onPressed: () {
                    if (Navigator.of(context).canPop()) {
                      Navigator.of(context).pop();
                    } else {
                      openRoot(context, 'S01');
                    }
                  },
                  icon: const Icon(Icons.arrow_back),
                  label: Text(context.l10n.back),
                ),
              ),
            ),
            Expanded(
              child: !scroll
                  ? Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 1304),
                        child: child,
                      ),
                    )
                  : SingleChildScrollView(
                      padding: EdgeInsets.all(
                        MediaQuery.sizeOf(context).width < 600 ? 20 : 32,
                      ),
                      child: Center(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 1240),
                          child: child,
                        ),
                      ),
                    ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// Shared width and gutters keep public navigation aligned with page content.
class PublicHeaderContent extends StatelessWidget {
  const PublicHeaderContent({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.symmetric(
      horizontal: MediaQuery.sizeOf(context).width < 600 ? 20 : 32,
      vertical: 12,
    ),
    child: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1240),
        child: SizedBox(width: double.infinity, child: child),
      ),
    ),
  );
}

class PublicHeaderBrand extends StatelessWidget {
  const PublicHeaderBrand({super.key, required this.onPressed});
  final VoidCallback onPressed;
  @override
  Widget build(BuildContext context) => TextButton(
    onPressed: onPressed,
    style: TextButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: EdgeInsets.zero,
    ),
    child: const Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Logo(size: 34),
        SizedBox(width: 10),
        Flexible(
          child: Text(
            'SignVoice',
            style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
          ),
        ),
      ],
    ),
  );
}

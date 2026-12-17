import '../l10n/l10n.dart';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:toastification/toastification.dart';

import '../providers/auth_provider.dart';

import '../core/app_state.dart';
import '../core/navigation.dart';
import '../core/theme.dart';
import 'theme_motif_backdrop.dart';
import 'web_workspace.dart';
import 'web_account_menu.dart';
import 'notification_bell.dart';
import '../services/notifications/notification_service.dart';

bool isDesktopLayout(BuildContext context) =>
    WebWorkspaceScope.contains(context) &&
    MediaQuery.sizeOf(context).width >= 900;

EdgeInsets pageInsets(BuildContext context) =>
    EdgeInsets.all(isDesktopLayout(context) ? 32 : 20);

Future<T?> showAdaptivePanel<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  Color? backgroundColor,
  double maxWidth = 880,
}) {
  if (isDesktopLayout(context)) {
    return showDialog<T>(
      context: context,
      builder: (panelContext) => Dialog(
        backgroundColor: backgroundColor,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: maxWidth,
            maxHeight: MediaQuery.sizeOf(panelContext).height * .88,
          ),
          child: builder(panelContext),
        ),
      ),
    );
  }
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    backgroundColor: backgroundColor,
    builder: builder,
  );
}

bool isRootPage(BuildContext context) {
  final uri = Uri.parse(ModalRoute.of(context)?.settings.name ?? '');
  return const {
    'S08',
    'S10',
    'S15',
    'S20',
    'S22',
    'S25',
    '/app/lop-cua-toi',
    '/learn',
    '/learn/insights',
    '/communicate',
    'admin',
    'staff',
  }.contains(legacyLocation(uri.path));
}

class AppPage extends StatelessWidget {
  const AppPage({
    super.key,
    required this.title,
    required this.child,
    this.showBack = true,
    this.onBack,
    this.backEnabled = true,
    this.actions,
    this.footer,
    this.footerInBody = false,
    this.tabIndex,
    this.scroll = true,
    this.padding = const EdgeInsets.all(20),
    this.preferDesktop = false,
    this.contentMaxWidth = 1440,
    this.allowTwoLineTitle = false,
  });
  final double contentMaxWidth;
  final bool allowTwoLineTitle;
  final String title;
  final Widget child;
  final bool showBack, scroll;
  final VoidCallback? onBack;
  final bool backEnabled;
  final List<Widget>? actions;
  final Widget? footer;
  final bool footerInBody;
  final int? tabIndex;
  final EdgeInsets padding;
  final bool preferDesktop;
  @override
  Widget build(BuildContext context) {
    final desktop =
        (preferDesktop || isDesktopLayout(context)) &&
        MediaQuery.sizeOf(context).width >= 900;
    final workspace = desktop && context.watch<AuthProvider>().isAuthenticated;
    final webAccount =
        (WebWorkspaceScope.contains(context) || preferDesktop) &&
        context.watch<AuthProvider>().isAuthenticated;
    final uri = Uri.parse(
      webLocation(ModalRoute.of(context)?.settings.name ?? ''),
    );
    final (
      parentLabel,
      parentPath,
    ) = uri.path == '/sign-to-speech' || uri.path == '/speech-to-sign'
        ? (context.l10n.communication, '/communicate')
        : uri.path.startsWith('/conversations/')
        ? (context.l10n.conversations, '/history')
        : (uri.path.startsWith('/profile/') ||
              uri.path == '/study-reminder' ||
              uri.path == '/notifications')
        ? (context.l10n.profilePage, '/profile')
        : uri.path.startsWith('/admin/')
        ? (context.l10n.admin, '/admin')
        : ('', '');
    Widget footerBar() => Align(
      heightFactor: 1,
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: desktop ? contentMaxWidth : double.infinity,
        ),
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            desktop ? 32 : 20,
            desktop ? 12 : 8,
            desktop ? 32 : 20,
            20,
          ),
          child: Align(
            heightFactor: 1,
            alignment: desktop ? Alignment.centerRight : Alignment.center,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: desktop ? 300 : double.infinity,
              ),
              child: footer!,
            ),
          ),
        ),
      ),
    );
    final belowHeader = <IconButton>[
      if (desktop)
        for (final action in actions ?? <Widget>[])
          if (action is IconButton &&
              action.icon is Icon &&
              (action.icon as Icon).icon == Icons.refresh)
            action,
    ];
    Widget toolbar() => Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: contentMaxWidth),
        child: SizedBox(
          width: double.infinity,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(32, 12, 32, 0),
            child: Wrap(
              alignment: WrapAlignment.end,
              spacing: 8,
              children: [
                for (final action in belowHeader)
                  TextButton.icon(
                    onPressed: action.onPressed,
                    icon: const Icon(Icons.refresh, size: 18),
                    label: Text(action.tooltip ?? context.l10n.refresh),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final mobileTwoLine = allowTwoLineTitle && !desktop;
    final page = Scaffold(
      appBar: AppBar(
        toolbarHeight: mobileTwoLine ? (textScale >= 1.6 ? 68 : 60) : null,
        titleSpacing: mobileTwoLine && showBack ? 0 : null,
        title: desktop
            ? Row(
                children: [
                  TextButton.icon(
                    onPressed: () => openRoot(context, 'S08'),
                    icon: const Icon(Icons.home_outlined, size: 18),
                    label: const Text(
                      'SignVoice',
                      style: TextStyle(fontSize: 14),
                    ),
                  ),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 8),
                    child: Icon(Icons.chevron_right, size: 16),
                  ),
                  if (parentLabel.isNotEmpty) ...[
                    TextButton(
                      onPressed: () => openRoot(context, parentPath),
                      child: Text(
                        parentLabel,
                        style: const TextStyle(fontSize: 14),
                      ),
                    ),
                    const Icon(Icons.chevron_right, size: 16),
                    const SizedBox(width: 8),
                  ],
                  Expanded(
                    child: Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              )
            : mobileTwoLine
            ? Tooltip(
                message: title,
                child: Text(
                  title,
                  maxLines: textScale >= 1.6 ? 1 : 2,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).appBarTheme.titleTextStyle?.copyWith(
                    fontSize: 15.5,
                    height: 1.2,
                  ),
                ),
              )
            : Text(title),
        automaticallyImplyLeading: false,
        leading: showBack && (!desktop || !isRootPage(context))
            ? IconButton(
                tooltip: context.l10n.back,
                onPressed: backEnabled
                    ? onBack ?? () => backOrHome(context)
                    : null,
                icon: const Icon(Icons.chevron_left),
              )
            : null,
        actions: [
          for (final action in actions ?? <Widget>[])
            if (!belowHeader.contains(action)) action,
          if (webAccount &&
              context.watch<NotificationService?>() != null &&
              context.watch<AuthProvider>().user?.isGuest != true)
            const NotificationBell(),
          if (webAccount) const WebAccountMenu(),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Divider(
            height: 1,
            color: Theme.of(context).colorScheme.outlineVariant,
          ),
        ),
      ),
      body: ThemeMotifBackdrop(
        enabled: AppScope.maybeOf(context)?.backgroundMotion ?? false,
        child: SafeArea(
          top: false,
          child: Column(
            children: [
              if (belowHeader.isNotEmpty) toolbar(),
              Expanded(
                child: Align(
                  alignment: Alignment.topCenter,
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      maxWidth: desktop ? contentMaxWidth : double.infinity,
                    ),
                    child: scroll
                        ? SingleChildScrollView(
                            padding:
                                desktop && padding == const EdgeInsets.all(20)
                                ? const EdgeInsets.all(32)
                                : padding,
                            child: child,
                          )
                        : Padding(
                            padding:
                                desktop && padding == const EdgeInsets.all(20)
                                ? const EdgeInsets.all(32)
                                : padding,
                            child: child,
                          ),
                  ),
                ),
              ),
              if (footer != null && (tabIndex != null || footerInBody))
                footerBar(),
            ],
          ),
        ),
      ),
      // Keep transient snackbars above a fixed action instead of covering it.
      bottomNavigationBar: tabIndex != null && !workspace
          ? AppNavigationBar(selectedIndex: tabIndex!)
          : footer == null || footerInBody || tabIndex != null
          ? null
          : SafeArea(top: false, child: footerBar()),
    );
    final titled = Title(
      title: '$title · SignVoice',
      color: Theme.of(context).colorScheme.primary,
      child: FocusTraversalGroup(
        policy: ReadingOrderTraversalPolicy(),
        child: page,
      ),
    );
    return workspace && !WebWorkspaceScope.contains(context)
        ? WebWorkspace(child: titled)
        : titled;
  }
}

/// Variable-height cards form columns without imposing a fixed aspect ratio.
class AdaptiveCardGrid extends StatelessWidget {
  const AdaptiveCardGrid({
    super.key,
    required this.children,
    this.preferDesktop = false,
  });
  final List<Widget> children;
  final bool preferDesktop;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      var columns =
          preferDesktop &&
              constraints.maxWidth >= 720 &&
              MediaQuery.textScalerOf(context).scale(1) < 1.6
          ? ((constraints.maxWidth + 16) / 376).floor().clamp(1, 3)
          : 1;
      if (columns > 2 &&
          children.length > columns &&
          children.length % columns == 1) {
        columns--;
      }
      final width = (constraints.maxWidth - (columns - 1) * 16) / columns;
      return Wrap(
        spacing: 16,
        runSpacing: 16,
        children: [
          for (final child in children) SizedBox(width: width, child: child),
        ],
      );
    },
  );
}

class AppNavigationBar extends StatelessWidget {
  const AppNavigationBar({super.key, required this.selectedIndex});
  final int selectedIndex;
  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final scheme = Theme.of(context).colorScheme;
    final ext = Theme.of(context).extension<SignVoiceThemeExtension>();
    final highContrast = MediaQuery.highContrastOf(context);
    final canManage = auth.isStaff;
    final screens = [
      'S08',
      'S22',
      '/app/lop-cua-toi',
      'S20',
      'S25',
      if (canManage) 'admin',
    ];
    Widget activePill(IconData icon) {
      if (highContrast || ext == null) return Icon(icon);
      return Container(
        width: 64,
        height: 32,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          gradient: ext.primaryGradient,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Icon(icon, color: scheme.onPrimary),
      );
    }
    return NavigationBar(
      indicatorColor: !highContrast && ext != null ? Colors.transparent : null,
      selectedIndex: selectedIndex < screens.length ? selectedIndex : 4,
      onDestinationSelected: (index) {
        if (index != selectedIndex) {
          openRoot(context, screens[index]);
        }
      },
      destinations: [
        NavigationDestination(
          icon: const Icon(Icons.home_outlined),
          selectedIcon: activePill(Icons.home),
          label: context.l10n.home,
        ),
        NavigationDestination(
          icon: const Icon(Icons.school_outlined),
          selectedIcon: activePill(Icons.school_rounded),
          label: context.l10n.learning,
        ),
        NavigationDestination(
          icon: const Icon(Icons.groups_outlined),
          selectedIcon: activePill(Icons.groups),
          label: context.l10n.classesTab,
        ),
        NavigationDestination(
          icon: const Icon(Icons.history),
          selectedIcon: activePill(Icons.history),
          label: context.l10n.history,
        ),
        NavigationDestination(
          icon: const Icon(Icons.person_outline),
          selectedIcon: activePill(Icons.person),
          label: context.l10n.profile,
        ),
        if (canManage)
          NavigationDestination(
            icon: const Icon(Icons.admin_panel_settings_outlined),
            selectedIcon: activePill(Icons.admin_panel_settings),
            label: context.l10n.admin,
          ),
      ],
    );
  }
}

class AppButton extends StatelessWidget {
  const AppButton(
    this.label, {
    super.key,
    required this.onPressed,
    this.icon,
    this.color,
    this.secondary = false,
    this.outlined = false,
    this.compact = false,
    this.busy = false,
    this.fill,
    this.maxWidth = 420,
    this.semanticLabel,
  });
  final bool? fill;
  final double maxWidth;
  final String label;
  final String? semanticLabel;
  final VoidCallback? onPressed;
  final IconData? icon;
  final Color? color;
  final bool secondary, outlined, compact, busy;
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final c = color ?? scheme.primary;
    final onColor = color == null
        ? scheme.onPrimary
        : c.computeLuminance() > .179
        ? Colors.black
        : Colors.white;
    final style = ButtonStyle(
      minimumSize: WidgetStateProperty.all(
        Size(compact ? 0 : double.infinity, compact ? 44 : 56),
      ),
      padding: WidgetStateProperty.all(
        const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      ),
      shape: WidgetStateProperty.all(
        RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      textStyle: WidgetStateProperty.all(
        Theme.of(context).textTheme.labelLarge!
            .copyWith(fontWeight: FontWeight.w700, fontSize: 15),
      ),
      foregroundColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled)
            ? Theme.of(context).disabledColor
            : (outlined || secondary ? c : onColor),
      ),
      backgroundColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled)
            ? c.withAlpha(25)
            : (outlined
                  ? Colors.transparent
                  : secondary
                  ? c.withAlpha(22)
                  : c),
      ),
      backgroundBuilder: (outlined || secondary || color != null)
          ? (context, states, child) => child ?? const SizedBox.shrink()
          : null,
      side: outlined ? WidgetStateProperty.all(BorderSide(color: c)) : null,
    );
    final content = Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (busy) ...[
          const SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2),
          ),
          const SizedBox(width: 8),
        ] else if (icon != null) ...[
          Icon(icon, size: 19),
          const SizedBox(width: 8),
        ],
        Flexible(child: Text(label, textAlign: TextAlign.center)),
      ],
    );
    final button = FilledButton(
      onPressed: busy ? null : onPressed,
      style: style,
      child: semanticLabel == null
          ? content
          : Semantics(
              label: semanticLabel,
              excludeSemantics: true,
              child: content,
            ),
    );
    if (!compact &&
        context.findAncestorWidgetOfExactType<ActionGroup>() == null &&
        (fill == false || fill == null && isDesktopLayout(context))) {
      return Align(
        heightFactor: 1,
        alignment: Alignment.centerLeft,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: maxWidth),
          child: SizedBox(width: double.infinity, child: button),
        ),
      );
    }
    return button;
  }
}

class ThemeGradientProgressBar extends StatelessWidget {
  const ThemeGradientProgressBar({
    super.key,
    this.value,
    this.minHeight,
    this.borderRadius,
    this.backgroundColor,
    this.semanticsLabel,
    this.semanticsValue,
  });

  final double? value;
  final double? minHeight;
  final BorderRadius? borderRadius;
  final Color? backgroundColor;
  final String? semanticsLabel;
  final String? semanticsValue;

  @override
  Widget build(BuildContext context) {
    final ext = Theme.of(context).extension<SignVoiceThemeExtension>();
    final highContrast = MediaQuery.highContrastOf(context);
    if (highContrast || ext == null) {
      return LinearProgressIndicator(
        value: value,
        minHeight: minHeight,
        borderRadius: borderRadius ?? BorderRadius.zero,
        backgroundColor: backgroundColor,
        semanticsLabel: semanticsLabel,
        semanticsValue: semanticsValue,
      );
    }
    return ShaderMask(
      blendMode: BlendMode.srcIn,
      shaderCallback: (bounds) => ext.primaryGradient.createShader(bounds),
      child: LinearProgressIndicator(
        value: value,
        minHeight: minHeight,
        borderRadius: borderRadius ?? BorderRadius.zero,
        color: Colors.white,
        backgroundColor: Colors.white.withAlpha(42),
        semanticsLabel: semanticsLabel,
        semanticsValue: semanticsValue,
      ),
    );
  }
}

class ActionGroup extends StatelessWidget {
  const ActionGroup({super.key, required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, size) {
      final wide =
          size.maxWidth >= 620 &&
          MediaQuery.textScalerOf(context).scale(1) < 1.5;
      final columns = wide ? math.max(1, math.min(children.length, 3)) : 1;
      final itemWidth = (size.maxWidth - 12 * (columns - 1)) / columns;
      return Wrap(
        spacing: 12,
        runSpacing: 12,
        children: [
          for (final child in children)
            SizedBox(width: itemWidth, child: child),
        ],
      );
    },
  );
}

class AppCard extends StatefulWidget {
  const AppCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.color,
    this.borderColor,
    this.onTap,
  });
  final Widget child;
  final EdgeInsets padding;
  final Color? color, borderColor;
  final VoidCallback? onTap;
  @override
  State<AppCard> createState() => _AppCardState();
}

class _AppCardState extends State<AppCard> {
  bool focused = false;
  @override
  Widget build(BuildContext context) {
    final child = widget.child, padding = widget.padding;
    final color = widget.color, borderColor = widget.borderColor;
    final onTap = widget.onTap;
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: color ?? scheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(
          color: focused
              ? scheme.primary
              : borderColor ?? scheme.outlineVariant,
          width: focused ? 2 : 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        canRequestFocus: onTap != null,
        onFocusChange: (value) => setState(() => focused = value),
        mouseCursor: onTap == null
            ? SystemMouseCursors.basic
            : SystemMouseCursors.click,
        hoverColor: onTap == null
            ? Colors.transparent
            : scheme.primary.withAlpha(16),
        focusColor: scheme.primary.withAlpha(40),
        child: Padding(padding: padding, child: child),
      ),
    );
  }
}

class BodyText extends StatelessWidget {
  const BodyText(this.text, {super.key, this.center = false, this.color});
  final String text;
  final bool center;
  final Color? color;
  @override
  Widget build(BuildContext context) => Text(
    text,
    textAlign: center ? TextAlign.center : null,
    style: TextStyle(
      fontSize: 14,
      height: 1.6,
      color: color ?? Theme.of(context).colorScheme.onSurfaceVariant,
    ),
  );
}

class Heading extends StatelessWidget {
  const Heading(this.text, {super.key, this.size = 22, this.center = false});
  final String text;
  final double size;
  final bool center;
  @override
  Widget build(BuildContext context) => Text(
    text,
    textAlign: center ? TextAlign.center : null,
    style: TextStyle(fontSize: size, height: 1.3, fontWeight: FontWeight.w800),
  );
}

class SignVoiceBadge extends StatelessWidget {
  const SignVoiceBadge(
    this.text, {
    super.key,
    this.color = AppColors.blue,
    this.icon,
  });
  final String text;
  final Color color;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(
      color: color.withAlpha(22),
      borderRadius: BorderRadius.circular(30),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          Icon(icon, color: color, size: 13),
          const SizedBox(width: 5),
        ],
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ),
      ],
    ),
  );
}

class Notice extends StatelessWidget {
  const Notice(
    this.text, {
    super.key,
    this.color = AppColors.blue,
    this.icon = Icons.info_outline,
  });
  final String text;
  final Color color;
  final IconData icon;
  @override
  Widget build(BuildContext context) => AppCard(
    color: color.withAlpha(15),
    borderColor: color.withAlpha(45),
    padding: const EdgeInsets.all(14),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 19, color: color),
        const SizedBox(width: 10),
        Expanded(
          child: BodyText(text, color: Theme.of(context).colorScheme.onSurface),
        ),
      ],
    ),
  );
}

class IconTile extends StatelessWidget {
  const IconTile({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.onTap,
    this.color,
    this.trailing,
    this.compact = false,
  });
  final IconData icon;
  final String title;
  final String? subtitle;
  final Color? color;
  final VoidCallback? onTap;
  final Widget? trailing;
  final bool compact;
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final tint = color ?? scheme.primary;
    final boxSize = compact ? 36.0 : 42.0;
    final tile = ListTile(
      dense: compact,
      visualDensity: compact ? const VisualDensity(vertical: -2) : null,
      minVerticalPadding: compact ? 6 : null,
      horizontalTitleGap: compact ? 12 : null,
      minLeadingWidth: compact ? boxSize : null,
      contentPadding: compact
          ? const EdgeInsets.symmetric(horizontal: 12, vertical: 2)
          : const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      leading: Container(
        width: boxSize,
        height: boxSize,
        decoration: BoxDecoration(
          color: tint.withAlpha(compact ? 28 : 20),
          borderRadius: BorderRadius.circular(compact ? 10 : 12),
        ),
        child: Icon(icon, color: tint, size: compact ? 20 : 24),
      ),
      title: Text(
        title,
        style: TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
          height: compact ? 1.25 : null,
          color: scheme.onSurface,
        ),
      ),
      subtitle: subtitle == null
          ? null
          : Text(
              subtitle!,
              style: TextStyle(
                fontSize: 12,
                height: compact ? 1.25 : null,
                color: scheme.onSurfaceVariant,
              ),
            ),
      trailing:
          trailing ??
          (onTap != null
              ? Icon(Icons.chevron_right, size: compact ? 18 : 20)
              : null),
    );
    return AppCard(
      padding: EdgeInsets.zero,
      onTap: onTap,
      child: compact
          ? ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: tile,
            )
          : tile,
    );
  }
}

class EmptyView extends StatelessWidget {
  const EmptyView({
    super.key,
    required this.title,
    required this.description,
    this.icon = Icons.history,
    this.action,
  });
  final String title, description;
  final IconData icon;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 36),
    child: Column(
      children: [
        Icon(icon, size: 58, color: Theme.of(context).colorScheme.outline),
        const SizedBox(height: 18),
        Heading(title, size: 19, center: true),
        const SizedBox(height: 10),
        BodyText(description, center: true),
        if (action != null) ...[const SizedBox(height: 24), action!],
      ],
    ),
  );
}

class Logo extends StatelessWidget {
  const Logo({super.key, this.size = 48, this.white = false});
  static const brandTileStart = Color(0xFF2563EB);
  static const brandTileEnd = Color(0xFF1D4ED8);
  static const markColor = Colors.white;
  final double size;
  final bool white;
  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: white ? Colors.white.withAlpha(46) : brandTileStart,
        gradient: white
            ? null
            : const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [brandTileStart, brandTileEnd],
              ),
        borderRadius: BorderRadius.circular(size * .3),
        border: white
            ? Border.all(color: Colors.white.withAlpha(115), width: 1.2)
            : dark
            ? Border.all(
                color: const Color(0xFF60A5FA).withAlpha(115),
                width: 1,
              )
            : null,
        boxShadow: white
            ? null
            : [
                BoxShadow(
                  color: brandTileEnd.withAlpha(dark ? 110 : 65),
                  blurRadius: size * .24,
                  offset: Offset(0, size * .08),
                ),
              ],
      ),
      child: CustomPaint(painter: _LogoPainter(markColor)),
    );
  }
}

class _LogoPainter extends CustomPainter {
  _LogoPainter(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 40, size.height / 40);
    final p = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5
      ..strokeCap = StrokeCap.round;
    canvas.drawPath(
      Path()
        ..moveTo(14, 26)
        ..quadraticBezierTo(14, 21, 19, 17),
      p,
    );
    canvas.drawLine(const Offset(19, 12), const Offset(19, 22), p);
    canvas.drawLine(const Offset(23, 15), const Offset(23, 22), p);
    canvas.drawLine(const Offset(27, 17), const Offset(27, 22), p);
    canvas.drawPath(
      Path()
        ..moveTo(14, 26)
        ..quadraticBezierTo(20, 30, 25, 27),
      p,
    );
    canvas.drawPath(
      Path()
        ..moveTo(29, 22)
        ..quadraticBezierTo(33, 25, 31, 27),
      p,
    );
    p.strokeWidth = 1.8;
    canvas.drawPath(
      Path()
        ..moveTo(31, 28)
        ..quadraticBezierTo(34, 30, 32, 33),
      p,
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(_LogoPainter oldDelegate) => color != oldDelegate.color;
}

class PulseOrb extends StatefulWidget {
  const PulseOrb({
    super.key,
    required this.icon,
    this.color = AppColors.teal,
    this.animate = false,
    this.onTap,
    this.label,
  });
  final IconData icon;
  final Color color;
  final bool animate;
  final VoidCallback? onTap;
  final String? label;
  @override
  State<PulseOrb> createState() => _PulseOrbState();
}

class _PulseOrbState extends State<PulseOrb>
    with SingleTickerProviderStateMixin {
  late final AnimationController controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1700),
  );
  void _syncAnimation() {
    if (widget.animate &&
        !MediaQuery.disableAnimationsOf(context) &&
        TickerMode.valuesOf(context).enabled) {
      if (!controller.isAnimating) controller.repeat();
    } else {
      controller.stop();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncAnimation();
  }

  @override
  void didUpdateWidget(covariant PulseOrb oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncAnimation();
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
    height: 210,
    width: 210,
    child: AnimatedBuilder(
      animation: controller,
      builder: (context, child) {
        final phase =
            widget.animate && !MediaQuery.of(context).disableAnimations
            ? controller.value
            : 0.0;
        return Stack(
          alignment: Alignment.center,
          children: [
            for (var i = 0; i < 3; i++)
              Container(
                width: 125 + i * 24 + phase * 16,
                height: 125 + i * 24 + phase * 16,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: widget.color.withAlpha(14 - i * 3),
                ),
              ),
            Semantics(
              button: widget.onTap != null,
              label: widget.label,
              child: Material(
                shape: const CircleBorder(),
                color: widget.color,
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: widget.onTap,
                  child: SizedBox(
                    width: 112,
                    height: 112,
                    child: Icon(widget.icon, color: Colors.white, size: 48),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    ),
  );
}

class Waveform extends StatefulWidget {
  const Waveform({super.key, this.active = true, this.color = AppColors.teal});
  final bool active;
  final Color color;
  @override
  State<Waveform> createState() => _WaveformState();
}

class _WaveformState extends State<Waveform>
    with SingleTickerProviderStateMixin {
  late final AnimationController controller = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 2),
  );

  void _syncAnimation() {
    if (widget.active &&
        !MediaQuery.disableAnimationsOf(context) &&
        TickerMode.valuesOf(context).enabled) {
      if (!controller.isAnimating) controller.repeat();
    } else {
      controller.stop();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncAnimation();
  }

  @override
  void didUpdateWidget(covariant Waveform oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncAnimation();
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
    height: 48,
    child: AnimatedBuilder(
      animation: controller,
      builder: (context, child) => Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: List.generate(24, (i) {
          final t = widget.active && !MediaQuery.of(context).disableAnimations
              ? controller.value
              : 0;
          final height = 8 + (math.sin(i * .9 + t * math.pi * 2).abs() * 30);
          return Container(
            width: 5,
            height: height,
            margin: const EdgeInsets.symmetric(horizontal: 2),
            decoration: BoxDecoration(
              color: widget.color,
              borderRadius: BorderRadius.circular(5),
            ),
          );
        }),
      ),
    ),
  );
}

void toast(BuildContext context, String message) {
  final scheme = Theme.of(context).colorScheme;
  toastification.dismissAll();
  toastification.show(
    context: context,
    title: Semantics(liveRegion: true, child: Text(message)),
    type: ToastificationType.info,
    style: ToastificationStyle.flat,
    alignment: Alignment.topRight,
    autoCloseDuration: const Duration(seconds: 5),
    backgroundColor: scheme.surface,
    foregroundColor: scheme.onSurface,
    primaryColor: scheme.primary,
    borderRadius: BorderRadius.circular(16),
    showProgressBar: false,
    closeOnClick: true,
  );
}

Future<String?> editText(
  BuildContext context, {
  required String title,
  required String initial,
}) async {
  final controller = TextEditingController(text: initial);
  final result = await showDialog<String>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      constraints: const BoxConstraints(maxWidth: 640),
      title: Text(title),
      content: TextField(controller: controller, maxLines: 4, autofocus: true),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialogContext),
          child: Text(context.l10n.cancel),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(dialogContext, controller.text.trim()),
          child: Text(context.l10n.save),
        ),
      ],
    ),
  );
  // Đợi dialog hoàn tất animation trước khi huỷ controller của TextField.
  await Future<void>.delayed(const Duration(milliseconds: 250));
  controller.dispose();
  return result;
}

Future<bool> confirm(
  BuildContext context, {
  required String title,
  required String message,
  bool destructive = false,
  String? confirmLabel,
  String? cancelLabel,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(cancelLabel ?? context.l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            style: destructive
                ? FilledButton.styleFrom(
                    backgroundColor: Theme.of(context).colorScheme.error,
                    foregroundColor: Theme.of(context).colorScheme.onError,
                  )
                : null,
            child: Text(confirmLabel ?? context.l10n.confirm),
          ),
        ],
      ),
    ) ??
    false;

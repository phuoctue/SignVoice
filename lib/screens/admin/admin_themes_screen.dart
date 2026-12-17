import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/app_state.dart';
import '../../core/app_theme_models.dart';
import '../../features/profile/theme_picker_sheet.dart';
import '../../l10n/l10n.dart';
import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/user_error.dart';
import '../../widgets/load_error_notice.dart';
import '../../widgets/ui.dart';

class AdminThemesScreen extends StatefulWidget {
  const AdminThemesScreen({super.key});

  @override
  State<AdminThemesScreen> createState() => _AdminThemesScreenState();
}

class _AdminThemesScreenState extends State<AdminThemesScreen> {
  List<AppThemeItem> _themes = const [];
  bool _seasonalEnabled = true;
  String? _activeSeasonalKey;
  String _defaultThemeKey = 'default';
  bool _loading = true;
  bool _busy = false;
  String? _error;

  AuthProvider get _auth => context.read<AuthProvider>();
  AdminWorkspaceService get _service => context.read<AdminWorkspaceService>();
  bool get _canWrite => _auth.can('themes:write');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rawThemes = await _service.adminThemes();
      final appearance = await _service.adminAppearance();
      if (!mounted) return;
      final parsed =
          rawThemes.map(AppThemeItem.fromJson).toList()
            ..sort((a, b) => a.order.compareTo(b.order));
      setState(() {
        _themes = parsed;
        _seasonalEnabled = appearance['seasonalEnabled'] == true;
        final key = appearance['activeSeasonalThemeKey'];
        _activeSeasonalKey = key is String && key.trim().isNotEmpty
            ? key.trim()
            : null;
        final defKey = appearance['defaultThemeKey'];
        _defaultThemeKey = defKey is String && defKey.trim().isNotEmpty
            ? defKey.trim()
            : 'default';
      });
    } catch (failure) {
      if (!mounted) return;
      setState(() => _error = userError(failure));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _refreshClientAppearance() {
    final state = AppScope.maybeOf(context);
    if (state != null) unawaited(state.refreshAppearance(force: true));
  }

  Future<void> _runWrite(Future<void> Function() action, String okMsg) async {
    if (!_canWrite || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
      if (!mounted) return;
      _refreshClientAppearance();
      await _load();
      if (mounted) toast(context, okMsg);
    } catch (failure) {
      if (mounted) setState(() => _error = userError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _saveSeasonal() => _runWrite(
    () => _service.updateAdminAppearance({
      'seasonalEnabled': _seasonalEnabled,
      'activeSeasonalThemeKey': _activeSeasonalKey,
    }),
    context.l10n.adminThemesSavedSeasonal,
  );

  Future<void> _toggleEnabled(AppThemeItem item, bool enabled) => _runWrite(
    () => _service.updateTheme(item.key, {'enabled': enabled}),
    enabled
        ? context.l10n.adminThemesEnabledToast(item.name)
        : context.l10n.adminThemesDisabledToast(item.name),
  );

  Future<void> _moveTheme(int index, int delta) {
    final target = index + delta;
    if (target < 0 || target >= _themes.length) return Future.value();
    final next = List<AppThemeItem>.of(_themes);
    final moved = next.removeAt(index);
    next.insert(target, moved);
    return _runWrite(
      () => _service.reorderThemes(next.map((e) => e.key).toList()),
      context.l10n.adminThemesReorderedToast,
    );
  }

  Future<void> _confirmDelete(AppThemeItem item) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        final l10n = dialogContext.l10n;
        return AlertDialog(
          title: Text(l10n.adminThemesDeleteTitle),
          content: Text(l10n.adminThemesDeleteMessage(item.name)),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: Text(l10n.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext, true),
              child: Text(l10n.adminThemesDeleteAction),
            ),
          ],
        );
      },
    );
    if (confirmed == true && mounted) {
      await _runWrite(
        () => _service.deleteTheme(item.key),
        context.l10n.adminThemesDeletedToast(item.name),
      );
    }
  }

  Future<void> _openEditor([AppThemeItem? existing]) async {
    final payload = await showAdaptivePanel<AdminRecord>(
      context: context,
      maxWidth: 620,
      builder: (_) => _AdminThemeEditorSheet(existing: existing),
    );
    if (payload == null || !mounted) return;
    if (existing == null) {
      await _runWrite(
        () => _service.createTheme(payload),
        context.l10n.adminThemesCreatedToast,
      );
    } else {
      final updatedName = (payload['name'] as String?) ?? existing.name;
      await _runWrite(
        () => _service.updateTheme(existing.key, payload),
        context.l10n.adminThemesUpdatedToast(updatedName),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final canWrite = context.watch<AuthProvider>().can('themes:write');
    final scheme = Theme.of(context).colorScheme;
    final l10n = context.l10n;
    final seasonalOptions = _themes
        .where((item) => item.enabled && item.isSeasonal)
        .toList();
    final previewConfig = AppearanceConfig(
      themes: _themes.isEmpty ? builtInThemes : _themes,
      seasonalEnabled: _seasonalEnabled,
      activeSeasonalThemeKey: _activeSeasonalKey,
    );
    final currentlyVisible = resolveActiveTheme(previewConfig, 'seasonal');

    return AppPage(
      title: l10n.adminThemesTitle,
      scroll: false,
      actions: [
        if (canWrite)
          IconButton(
            tooltip: l10n.adminThemesAddTooltip,
            onPressed: _busy ? null : () => _openEditor(),
            icon: const Icon(Icons.add),
          ),
        IconButton(
          tooltip: l10n.refresh,
          onPressed: _loading || _busy ? null : _load,
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            if (_loading || _busy) const LinearProgressIndicator(),
            if (_error != null) ...[
              const SizedBox(height: 8),
              LoadErrorNotice(
                locale: Localizations.localeOf(context),
                error: _error!,
                onRetry: _loading ? null : _load,
              ),
            ],
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.adminThemesSeasonalHeading,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    l10n.adminThemesSeasonalPreview(currentlyVisible.name),
                    style: TextStyle(
                      fontSize: 13,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(l10n.adminThemesEnableSeasonal),
                    value: _seasonalEnabled,
                    onChanged: canWrite && !_busy
                        ? (value) => setState(() => _seasonalEnabled = value)
                        : null,
                  ),
                  DropdownButtonFormField<String?>(
                    isExpanded: true,
                    initialValue: seasonalOptions.any(
                      (t) => t.key == _activeSeasonalKey,
                    )
                        ? _activeSeasonalKey
                        : null,
                    decoration: InputDecoration(
                      labelText: l10n.adminThemesSeasonalOverrideLabel,
                    ),
                    items: [
                      DropdownMenuItem<String?>(
                        value: null,
                        child: Text(
                          l10n.adminThemesSeasonalAuto,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      for (final item in seasonalOptions)
                        DropdownMenuItem<String?>(
                          value: item.key,
                          child: Text(
                            item.name,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: canWrite && !_busy
                        ? (value) => setState(() => _activeSeasonalKey = value)
                        : null,
                  ),
                  if (canWrite) ...[
                    const SizedBox(height: 12),
                    AppButton(
                      l10n.adminThemesSaveSeasonal,
                      fill: true,
                      busy: _busy,
                      onPressed: _busy ? null : _saveSeasonal,
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            Text(
              l10n.adminThemesListHeading(_themes.length),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            for (var i = 0; i < _themes.length; i++) ...[
              _AdminThemeRow(
                item: _themes[i],
                isProtectedDefault:
                    _themes[i].isDefault || _themes[i].key == _defaultThemeKey,
                canWrite: canWrite && !_busy,
                canMoveUp: i > 0,
                canMoveDown: i < _themes.length - 1,
                onToggleEnabled: (v) => _toggleEnabled(_themes[i], v),
                onMoveUp: () => _moveTheme(i, -1),
                onMoveDown: () => _moveTheme(i, 1),
                onEdit: () => _openEditor(_themes[i]),
                onDelete: () => _confirmDelete(_themes[i]),
              ),
              const SizedBox(height: 8),
            ],
          ],
        ),
      ),
    );
  }
}

class _AdminThemeRow extends StatelessWidget {
  const _AdminThemeRow({
    required this.item,
    required this.isProtectedDefault,
    required this.canWrite,
    required this.canMoveUp,
    required this.canMoveDown,
    required this.onToggleEnabled,
    required this.onMoveUp,
    required this.onMoveDown,
    required this.onEdit,
    required this.onDelete,
  });

  final AppThemeItem item;
  final bool isProtectedDefault;
  final bool canWrite;
  final bool canMoveUp;
  final bool canMoveDown;
  final ValueChanged<bool> onToggleEnabled;
  final VoidCallback onMoveUp;
  final VoidCallback onMoveDown;
  final VoidCallback onEdit;
  final VoidCallback onDelete;

  String _seasonLabel(AppLocalizations l10n, String? season) => switch (season) {
    'SPRING' => l10n.adminThemesSeasonSpring,
    'SUMMER' => l10n.adminThemesSeasonSummer,
    'AUTUMN' => l10n.adminThemesSeasonAutumn,
    'WINTER' => l10n.adminThemesSeasonWinter,
    _ => l10n.themeSeasonalTitle,
  };

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final l10n = context.l10n;
    final tokens = Theme.of(context).brightness == Brightness.dark
        ? item.palette.dark
        : item.palette.light;
    final kindLabel = item.isSeasonal
        ? _seasonLabel(l10n, item.season)
        : l10n.adminThemesKindStandard;
    return AppCard(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ThemeArtworkPreview(
                theme: item,
                width: 64,
                height: 44,
                borderRadius: BorderRadius.circular(10),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.name,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: scheme.onSurface,
                      ),
                    ),
                    Text(
                      '${item.key} · $kindLabel',
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(height: 4),
                    ThemePaletteDots(tokens: tokens),
                  ],
                ),
              ),
              Switch(
                value: item.enabled,
                onChanged: canWrite && !isProtectedDefault
                    ? onToggleEnabled
                    : null,
              ),
            ],
          ),
          if (item.tagline.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              item.tagline,
              style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
            ),
          ],
          if (canWrite) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 4,
              children: [
                IconButton(
                  tooltip: l10n.adminThemesMoveUp,
                  onPressed: canMoveUp ? onMoveUp : null,
                  icon: const Icon(Icons.arrow_upward, size: 18),
                ),
                IconButton(
                  tooltip: l10n.adminThemesMoveDown,
                  onPressed: canMoveDown ? onMoveDown : null,
                  icon: const Icon(Icons.arrow_downward, size: 18),
                ),
                TextButton.icon(
                  key: ValueKey('admin-theme-edit-${item.key}'),
                  onPressed: onEdit,
                  icon: const Icon(Icons.edit_outlined, size: 16),
                  label: Text(l10n.adminThemesEditAction),
                ),
                if (!isProtectedDefault)
                  TextButton.icon(
                    key: ValueKey('admin-theme-delete-${item.key}'),
                    onPressed: onDelete,
                    icon: const Icon(Icons.delete_outline, size: 16),
                    label: Text(l10n.adminThemesDeleteAction),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _AdminThemeEditorSheet extends StatefulWidget {
  const _AdminThemeEditorSheet({this.existing});

  final AppThemeItem? existing;

  @override
  State<_AdminThemeEditorSheet> createState() => _AdminThemeEditorSheetState();
}

class _AdminThemeEditorSheetState extends State<_AdminThemeEditorSheet> {
  final _form = GlobalKey<FormState>();
  late final TextEditingController _key;
  late final TextEditingController _name;
  late final TextEditingController _tagline;
  late final TextEditingController _lightPrimary;
  late final TextEditingController _lightAccent;
  late final TextEditingController _lightBg;
  late final TextEditingController _darkPrimary;
  late final TextEditingController _darkAccent;
  late final TextEditingController _darkBg;

  late String _kind;
  String? _season;
  late String _artworkKey;
  late String _motif;

  @override
  void initState() {
    super.initState();
    final item = widget.existing ?? builtInDefaultTheme;
    _key = TextEditingController(text: widget.existing?.key ?? '');
    _name = TextEditingController(text: widget.existing?.name ?? '');
    _tagline = TextEditingController(text: widget.existing?.tagline ?? '');
    _lightPrimary = TextEditingController(
      text: toHexColor(item.palette.light.primary),
    );
    _lightAccent = TextEditingController(
      text: toHexColor(item.palette.light.accent),
    );
    _lightBg = TextEditingController(
      text: toHexColor(item.palette.light.background),
    );
    _darkPrimary = TextEditingController(
      text: toHexColor(item.palette.dark.primary),
    );
    _darkAccent = TextEditingController(
      text: toHexColor(item.palette.dark.accent),
    );
    _darkBg = TextEditingController(
      text: toHexColor(item.palette.dark.background),
    );
    _kind = item.kind;
    _season = item.season;
    _artworkKey = bundledThemeArtworkKeys.contains(item.artworkKey)
        ? item.artworkKey
        : 'default';
    _motif = bundledThemeMotifs.contains(item.motif) ? item.motif : 'none';
  }

  @override
  void dispose() {
    for (final c in [
      _key,
      _name,
      _tagline,
      _lightPrimary,
      _lightAccent,
      _lightBg,
      _darkPrimary,
      _darkAccent,
      _darkBg,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  Color _resolveContrast(
    Color nextPrimary,
    Color originalPrimary,
    Color originalContrast,
  ) {
    if (nextPrimary == originalPrimary ||
        contrastRatio(originalContrast, nextPrimary) >= 4.5) {
      return originalContrast;
    }
    return contrastRatio(Colors.white, nextPrimary) >=
            contrastRatio(const Color(0xFF0F172A), nextPrimary)
        ? Colors.white
        : const Color(0xFF0F172A);
  }

  ThemePaletteSet _draftPalette() {
    final base = (widget.existing ?? builtInDefaultTheme).palette;
    final lp = tryParseHexColor(_lightPrimary.text) ?? base.light.primary;
    final dp = tryParseHexColor(_darkPrimary.text) ?? base.dark.primary;
    return ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: lp,
        primaryContrast: _resolveContrast(
          lp,
          base.light.primary,
          base.light.primaryContrast,
        ),
        accent: tryParseHexColor(_lightAccent.text) ?? base.light.accent,
        surface: base.light.surface,
        surfaceAlt: base.light.surfaceAlt,
        background: tryParseHexColor(_lightBg.text) ?? base.light.background,
        text: base.light.text,
        mutedText: base.light.mutedText,
        border: base.light.border,
      ),
      dark: ThemePaletteTokens(
        primary: dp,
        primaryContrast: _resolveContrast(
          dp,
          base.dark.primary,
          base.dark.primaryContrast,
        ),
        accent: tryParseHexColor(_darkAccent.text) ?? base.dark.accent,
        surface: base.dark.surface,
        surfaceAlt: base.dark.surfaceAlt,
        background: tryParseHexColor(_darkBg.text) ?? base.dark.background,
        text: base.dark.text,
        mutedText: base.dark.mutedText,
        border: base.dark.border,
      ),
    );
  }

  String? _validateHex(String? value) =>
      tryParseHexColor(value) == null ? context.l10n.adminThemesHexError : null;

  void _submit() {
    if (!_form.currentState!.validate()) return;
    final palette = _draftPalette();
    final existing = widget.existing;
    final name = _name.text.trim();
    final tagline = _tagline.text.trim();
    final season = _kind == 'SEASONAL' ? _season : null;
    if (existing == null) {
      Navigator.of(context).pop(<String, dynamic>{
        'key': _key.text.trim().toLowerCase(),
        'name': name,
        'tagline': tagline,
        'kind': _kind,
        'season': season,
        'artworkKey': _artworkKey,
        'motif': _motif,
        'palette': palette.toJson(),
      });
      return;
    }
    final patch = <String, dynamic>{
      if (name != existing.name) 'name': name,
      if (tagline != existing.tagline) 'tagline': tagline,
      if (_kind != existing.kind) 'kind': _kind,
      if (season != existing.season) 'season': season,
      if (_artworkKey != existing.artworkKey) 'artworkKey': _artworkKey,
      if (_motif != existing.motif) 'motif': _motif,
      if (palette != existing.palette) 'palette': palette.toJson(),
    };
    if (patch.isEmpty) {
      Navigator.of(context).pop();
      return;
    }
    Navigator.of(context).pop(patch);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final palette = _draftPalette();
    final contrastOk = palette.light.meetsWcagAA && palette.dark.meetsWcagAA;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          16,
          16,
          16,
          16 + MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: SingleChildScrollView(
          child: Form(
            key: _form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  widget.existing == null
                      ? l10n.adminThemesCreateTitle
                      : l10n.adminThemesEditTitle(widget.existing!.name),
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 12),
                if (widget.existing == null) ...[
                  TextFormField(
                    key: const ValueKey('admin-theme-field-key'),
                    controller: _key,
                    decoration: InputDecoration(
                      labelText: l10n.adminThemesSlugLabel,
                      hintText: l10n.adminThemesSlugHint,
                    ),
                    validator: (v) {
                      final trimmed = (v ?? '').trim().toLowerCase();
                      final valid =
                          trimmed.length >= 2 &&
                          trimmed.length <= 40 &&
                          trimmed != 'seasonal' &&
                          RegExp(
                            r'^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$',
                          ).hasMatch(trimmed);
                      return valid ? null : l10n.adminThemesSlugError;
                    },
                  ),
                  const SizedBox(height: 10),
                ],
                TextFormField(
                  key: const ValueKey('admin-theme-field-name'),
                  controller: _name,
                  decoration: InputDecoration(
                    labelText: l10n.adminThemesNameLabel,
                  ),
                  validator: (v) =>
                      (v ?? '').trim().isEmpty ? l10n.adminThemesNameError : null,
                ),
                const SizedBox(height: 10),
                TextFormField(
                  key: const ValueKey('admin-theme-field-tagline'),
                  controller: _tagline,
                  decoration: InputDecoration(
                    labelText: l10n.adminThemesTaglineLabel,
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: _kind,
                  decoration: InputDecoration(
                    labelText: l10n.adminThemesKindLabel,
                  ),
                  items: [
                    DropdownMenuItem(
                      value: 'STANDARD',
                      child: Text(l10n.adminThemesKindStandard),
                    ),
                    DropdownMenuItem(
                      value: 'SEASONAL',
                      child: Text(l10n.themeSeasonalTitle),
                    ),
                  ],
                  onChanged: (v) => setState(() {
                    _kind = v ?? 'STANDARD';
                    if (_kind == 'SEASONAL') _season ??= 'SPRING';
                  }),
                ),
                if (_kind == 'SEASONAL') ...[
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: _season ?? 'SPRING',
                    decoration: InputDecoration(
                      labelText: l10n.adminThemesSeasonLabel,
                    ),
                    items: [
                      DropdownMenuItem(
                        value: 'SPRING',
                        child: Text(l10n.adminThemesSeasonSpring),
                      ),
                      DropdownMenuItem(
                        value: 'SUMMER',
                        child: Text(l10n.adminThemesSeasonSummer),
                      ),
                      DropdownMenuItem(
                        value: 'AUTUMN',
                        child: Text(l10n.adminThemesSeasonAutumn),
                      ),
                      DropdownMenuItem(
                        value: 'WINTER',
                        child: Text(l10n.adminThemesSeasonWinter),
                      ),
                    ],
                    onChanged: (v) => setState(() => _season = v),
                  ),
                ],
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: _artworkKey,
                  decoration: InputDecoration(
                    labelText: l10n.adminThemesArtworkLabel,
                  ),
                  items: [
                    for (final key in bundledThemeArtworkKeys)
                      DropdownMenuItem(value: key, child: Text(key)),
                  ],
                  onChanged: (v) => setState(() => _artworkKey = v ?? 'default'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  isExpanded: true,
                  initialValue: _motif,
                  decoration: InputDecoration(
                    labelText: l10n.adminThemesMotifLabel,
                  ),
                  items: [
                    for (final motif in bundledThemeMotifs)
                      DropdownMenuItem(value: motif, child: Text(motif)),
                  ],
                  onChanged: (v) => setState(() => _motif = v ?? 'none'),
                ),
                const SizedBox(height: 12),
                Text(
                  l10n.adminThemesLightPaletteHeading,
                  style: Theme.of(context).textTheme.labelLarge,
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        key: const ValueKey('admin-theme-light-primary'),
                        controller: _lightPrimary,
                        decoration: const InputDecoration(labelText: 'Primary'),
                        validator: _validateHex,
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextFormField(
                        key: const ValueKey('admin-theme-light-accent'),
                        controller: _lightAccent,
                        decoration: const InputDecoration(labelText: 'Accent'),
                        validator: _validateHex,
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextFormField(
                        key: const ValueKey('admin-theme-light-bg'),
                        controller: _lightBg,
                        decoration: InputDecoration(
                          labelText: l10n.adminThemesBackgroundColorLabel,
                        ),
                        validator: _validateHex,
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  l10n.adminThemesDarkPaletteHeading,
                  style: Theme.of(context).textTheme.labelLarge,
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        key: const ValueKey('admin-theme-dark-primary'),
                        controller: _darkPrimary,
                        decoration: const InputDecoration(labelText: 'Primary'),
                        validator: _validateHex,
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextFormField(
                        key: const ValueKey('admin-theme-dark-accent'),
                        controller: _darkAccent,
                        decoration: const InputDecoration(labelText: 'Accent'),
                        validator: _validateHex,
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextFormField(
                        key: const ValueKey('admin-theme-dark-bg'),
                        controller: _darkBg,
                        decoration: InputDecoration(
                          labelText: l10n.adminThemesBackgroundColorLabel,
                        ),
                        validator: _validateHex,
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                  ],
                ),
                if (!contrastOk) ...[
                  const SizedBox(height: 10),
                  Notice(l10n.adminThemesContrastWarning),
                ],
                const SizedBox(height: 16),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(
                      onPressed: () => Navigator.of(context).pop(),
                      child: Text(l10n.cancel),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      key: const ValueKey('admin-theme-submit'),
                      onPressed: _submit,
                      child: Text(l10n.save),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

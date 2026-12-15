import '../../l10n/l10n.dart';

import 'dart:async';

import '../../core/navigation.dart';
import '../../widgets/ui.dart' as common;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../../providers/auth_provider.dart';
import '../../services/api/api_config.dart';
import '../../services/api/api_client.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import '../../widgets/public_catalog_page.dart';
import '../auth/auth_screens.dart';
import 'collection_widgets.dart';
import 'collection_links.dart';
import 'collection_permissions.dart';
import 'learning_widgets.dart';
import 'personal_word_form.dart';

abstract class _CollectionPageState<T extends StatefulWidget> extends State<T> {
  LearningRecord? data;
  String? error, action;
  bool loading = true;
  int page = 1, request = 0;
  String query = '';
  final search = TextEditingController();
  Timer? searchDebounce;
  LearningService get service => context.read<LearningService>();
  String get path;
  List<LearningRecord> get items => (data?['items'] as List? ?? [])
      .map((row) => LearningRecord.from(row as Map))
      .toList();
  int get pages => (data?['pagination']?['pages'] as num? ?? 1).toInt();
  int get total => (data?['pagination']?['total'] as num? ?? 0).toInt();
  @override
  void initState() {
    super.initState();
    ApiClient.instance.libraryChanged.addListener(_libraryUpdated);
    data = service.cachedCollection(path);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) load();
    });
  }

  @override
  void dispose() {
    ApiClient.instance.libraryChanged.removeListener(_libraryUpdated);
    request++;
    searchDebounce?.cancel();
    search.dispose();
    super.dispose();
  }

  void _libraryUpdated() {
    if (mounted) load();
  }

  Future<void> load({int? nextPage, bool force = false}) async {
    if (force) service.invalidatePages();
    final current = ++request;
    setState(() {
      page = nextPage ?? page;
      loading = true;
      error = null;
    });
    try {
      final value = await service.collectionRead(
        path,
        page: page,
        search: query,
      );
      if (mounted && current == request) {
        final lastPage = (value['pagination']?['pages'] as num? ?? 1)
            .toInt()
            .clamp(1, 10000);
        if (page > lastPage) {
          await load(nextPage: lastPage);
          return;
        }
        setState(() => data = value);
      }
    } catch (e) {
      if (mounted && current == request) {
        setState(() {
          data = null;
          error = collectionError(e, context: context);
        });
      }
    } finally {
      if (mounted && current == request) setState(() => loading = false);
    }
  }

  Future<void> perform(String key, Future<void> Function() operation) async {
    if (!mounted || action != null) return;
    setState(() => action = key);
    try {
      await operation();
    } catch (e) {
      if (mounted) toast(context, collectionError(e, context: context));
    } finally {
      if (mounted) setState(() => action = null);
    }
  }

  Widget searchField(String label) => TextField(
    controller: search,
    maxLength: 80,
    textInputAction: TextInputAction.search,
    decoration: InputDecoration(
      labelText: label,
      counterText: '',
      prefixIcon: const Icon(Icons.search),
      suffixIcon: IconButton(
        tooltip: context.l10n.learnSearch,
        onPressed: () {
          searchDebounce?.cancel();
          query = search.text.trim();
          load(nextPage: 1);
        },
        icon: const Icon(Icons.arrow_forward),
      ),
    ),
    onChanged: (value) {
      searchDebounce?.cancel();
      searchDebounce = Timer(const Duration(milliseconds: 350), () {
        if (mounted) {
          query = value.trim();
          load(nextPage: 1);
        }
      });
    },
    onSubmitted: (value) {
      searchDebounce?.cancel();
      query = value.trim();
      load(nextPage: 1);
    },
  );
  Widget status({required String empty, required String explanation}) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (loading)
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 16),
          child: LinearProgressIndicator(),
        ),
      if (error != null) ...[
        Notice(error!),
        TextButton(
          onPressed: () => load(force: true),
          child: Text(context.l10n.retry),
        ),
      ],
      if (!loading && error == null && items.isEmpty)
        EmptyView(
          title: empty,
          description: explanation,
          icon: Icons.collections_bookmark_outlined,
        ),
      if (!loading && error == null && pages > 1)
        LearningPager(
          page: page,
          pages: pages,
          onPage: (value) => load(nextPage: value),
        ),
      if (!loading && total > 0 && pages > 1)
        Text(
          context.l10n.restP0ItemsPageP1P2(total, page, pages),
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodySmall,
        ),
    ],
  );
  Widget list(
    Widget header,
    Widget Function(LearningRecord) card, {
    required String empty,
    required String explanation,
  }) {
    final content = ListView.builder(
      key: PageStorageKey(path),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: pageInsets(context),
      itemCount: 3,
      itemBuilder: (context, index) => index == 0
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                header,
                if (context.l10n.localeName == 'en')
                  Text(context.l10n.learnVietnameseContent),
              ],
            )
          : index == 2
          ? status(empty: empty, explanation: explanation)
          : Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: AdaptiveCardGrid(
                children: [for (final item in items) card(item)],
              ),
            ),
    );
    return isDesktopLayout(context)
        ? content
        : RefreshIndicator(onRefresh: () => load(force: true), child: content);
  }
}

class SignCollectionsScreen extends StatefulWidget {
  const SignCollectionsScreen({super.key, this.saveEntryId});
  final String? saveEntryId;
  @override
  State<SignCollectionsScreen> createState() => _SignCollectionsScreenState();
}

class _SignCollectionsScreenState
    extends _CollectionPageState<SignCollectionsScreen> {
  @override
  String get path => '/sign-collections';
  bool get picking => widget.saveEntryId != null;
  Future<void> choose(LearningRecord row) =>
      perform('choose-${row['_id']}', () async {
        if (picking) {
          await service.addCollectionEntries('${row['_id']}', [
            widget.saveEntryId!,
          ]);
          if (!mounted) return;
          if (Navigator.canPop(context)) {
            Navigator.pop(context, true);
          } else {
            replaceAppRoute(context, '/collections/${row['_id']}');
          }
        } else {
          await pushAppRoute(context, '/collections/${row['_id']}');
          if (mounted) await load();
        }
      });
  Future<void> create() async {
    if (action != null) return;
    final row = await editSignCollection(context);
    if (!mounted || row == null) return;
    if (picking) {
      await choose(row);
    } else {
      await pushAppRoute(context, '/collections/${row['_id']}');
      if (mounted) await load(force: true);
    }
  }

  Future<void> enterCode() async {
    final code = await showDialog<String>(
      context: context,
      builder: (_) => const _ShareCodeDialog(),
    );
    if (!mounted || code == null) return;
    await pushAppRoute(
      context,
      code == '/collections/discover' ? code : '/collections/shared/$code',
    );
    if (mounted) await load();
  }

  @override
  Widget build(BuildContext context) => AppPage(
    title: picking
        ? context.l10n.restAddToCollectionShort
        : context.l10n.restCollections,
    showBack: picking,
    tabIndex: picking ? null : 1,
    scroll: false,
    padding: EdgeInsets.zero,
    actions: [
      IconButton(
        tooltip: context.l10n.refresh,
        onPressed: loading ? null : () => load(force: true),
        icon: const Icon(Icons.refresh),
      ),
    ],
    child: list(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!picking) ...[
            const LearningTabs(selected: 2),
            const SizedBox(height: 24),
          ],
          Heading(
            picking
                ? context.l10n.restChooseACollectionToSaveTheSign
                : context.l10n.restSignCollections,
            size: 24,
          ),
          const SizedBox(height: 8),
          BodyText(
            picking
                ? context.l10n.restChooseAnExistingCollectionOrCreateOne
                : context.l10n.restGroupSignsBySituationAndReviewYourWay,
          ),
          const SizedBox(height: 20),
          searchField(context.l10n.restSearchCollections),
          const SizedBox(height: 12),
          if (isDesktopLayout(context))
            Wrap(
              spacing: 12,
              runSpacing: 12,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                CollectionAction(
                  context.l10n.restCreateCollection,
                  inline: true,
                  icon: Icons.add,
                  onPressed: action == null ? create : null,
                ),
                if (!picking) ...[
                  CollectionAction(
                    context.l10n.restExplorePublicCollections,
                    inline: true,
                    outlined: true,
                    icon: Icons.public_outlined,
                    onPressed: action == null
                        ? () => pushAppRoute(context, '/collections/discover')
                        : null,
                  ),
                  TextButton.icon(
                    onPressed: action == null ? enterCode : null,
                    icon: const Icon(Icons.link),
                    label: Text(context.l10n.restIHaveACodeOrLink),
                  ),
                ],
              ],
            )
          else ...[
            CollectionAction(
              context.l10n.restCreateCollection,
              icon: Icons.add,
              onPressed: action == null ? create : null,
            ),
            if (!picking) ...[
              const SizedBox(height: 12),
              CollectionAction(
                context.l10n.restExplorePublicCollections,
                outlined: true,
                onPressed: action == null
                    ? () => pushAppRoute(context, '/collections/discover')
                    : null,
                icon: Icons.public_outlined,
              ),
              const SizedBox(height: 12),
              CollectionAction(
                context.l10n.restIHaveACodeOrLink,
                outlined: true,
                onPressed: action == null ? enterCode : null,
                icon: Icons.link,
              ),
            ],
          ],
          const SizedBox(height: 16),
        ],
      ),
      (row) => AppCard(
        onTap: action == null ? () => choose(row) : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ExcludeSemantics(
                child: SignPhoto(
                  collectionAvatarSource(row),
                  width: 64,
                  height: 72,
                  word: '${row['name']}',
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Heading('${row['name']}', size: 18),
                    const SizedBox(height: 6),
                    if ((row['wordCount'] as num? ?? 0) == 0 && !picking)
                      TextButton.icon(
                        onPressed: () => pushAppRoute(
                          context,
                          '/collections/${row['_id']}/add',
                        ),
                        icon: const Icon(Icons.add, size: 18),
                        label: Text(context.l10n.restAddYourFirstSign),
                      )
                    else
                      Text(
                        context.l10n.restP0SignsP1DueForReview(
                          row['wordCount'] ?? 0,
                          row['reviewCount'] ?? 0,
                        ),
                      ),
                    if ((row['personalWordCount'] as num? ?? 0) > 0)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(
                          context.l10n.restIncludesP0OfYourPersonalWords(
                            row['personalWordCount'],
                          ),
                        ),
                      ),
                    if (row['shared'] == true)
                      Padding(
                        padding: EdgeInsets.only(top: 6),
                        child: Text(
                          row['discoverable'] == true
                              ? context.l10n.restPublicInExplore
                              : context.l10n.restSharedByLink,
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              action == 'choose-${row['_id']}'
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.chevron_right),
            ],
          ),
        ),
      ),
      empty: picking
          ? context.l10n.restYouHaveNoCollectionsYet
          : context.l10n.restStartWithASmallCollection,
      explanation: picking
          ? context.l10n.restCreateACollectionToSaveThisSign
          : context.l10n.restForExampleDoctorSVisitOrEverydayCommunication,
    ),
  );
}

class _ShareCodeDialog extends StatefulWidget {
  const _ShareCodeDialog();
  @override
  State<_ShareCodeDialog> createState() => _ShareCodeDialogState();
}

class _ShareCodeDialogState extends State<_ShareCodeDialog> {
  final text = TextEditingController(), form = GlobalKey<FormState>();
  String? pasteError;
  bool pasting = false;
  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  void open() {
    if (form.currentState!.validate()) {
      Navigator.pop(context, parseCollectionLink(text.text));
    }
  }

  Future<void> paste() async {
    if (pasting) return;
    setState(() {
      pasting = true;
      pasteError = null;
    });
    try {
      final value = await Clipboard.getData(Clipboard.kTextPlain);
      if (!mounted) return;
      final copied = value?.text?.trim() ?? '';
      if (copied.isEmpty) {
        setState(
          () => pasteError = context.l10n.restNoCodeOrLinkInTheClipboard,
        );
      } else if (copied.length > 4096) {
        setState(
          () => pasteError =
              context.l10n.restContentIsTooLongCopyJustTheCollection,
        );
      } else {
        text.text = copied;
        text.selection = TextSelection.collapsed(offset: copied.length);
        setState(() {});
        form.currentState!.validate();
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => pasteError =
              context.l10n.restUnableToReadTheClipboardPressAndHold,
        );
      }
    } finally {
      if (mounted) setState(() => pasting = false);
    }
  }

  @override
  Widget build(BuildContext context) => Dialog(
    insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
    child: SizedBox(
      width: 440,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    context.l10n.restImportCollection,
                    style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
                  ),
                ),
                IconButton(
                  tooltip: context.l10n.restCloseImportDialog,
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: 400,
              child: Form(
                key: form,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    BodyText(context.l10n.restPasteALinkOrCodeYouReceivedTo),
                    const SizedBox(height: 20),
                    TextFormField(
                      controller: text,
                      enabled: !pasting,
                      keyboardType: TextInputType.url,
                      textInputAction: TextInputAction.done,
                      autocorrect: false,
                      enableSuggestions: false,
                      minLines: 2,
                      maxLines: 3,
                      maxLength: 4096,
                      decoration: InputDecoration(
                        labelText: context.l10n.restShareLinkOrCode,
                        hintText: context.l10n.restPasteHere,
                        alignLabelWithHint: true,
                        counterText: '',
                        errorMaxLines: 3,
                      ),
                      onChanged: (_) => setState(() => pasteError = null),
                      onFieldSubmitted: (_) => open(),
                      validator: (value) =>
                          parseCollectionLink(value ?? '') == null
                          ? context.l10n.restUseACollectionLinkOrA32Character
                          : null,
                    ),
                    const SizedBox(height: 12),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: CollectionAction(
                        pasting
                            ? context.l10n.restPasting
                            : context.l10n.restPasteFromClipboard,
                        outlined: true,
                        onPressed: pasting ? null : paste,
                        icon: Icons.content_paste_outlined,
                      ),
                    ),
                    if (pasteError != null)
                      Text(
                        pasteError!,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                        ),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: CollectionAction(
                context.l10n.restPreviewReceivedCollection,
                icon: Icons.preview_outlined,
                onPressed: text.text.trim().isEmpty || pasting ? null : open,
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: CollectionAction(
                context.l10n.restExplorePublicCollections,
                outlined: true,
                onPressed: () =>
                    Navigator.pop(context, '/collections/discover'),
                icon: Icons.public_outlined,
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class SignCollectionScreen extends StatefulWidget {
  const SignCollectionScreen({super.key, required this.id});
  final String id;
  @override
  State<SignCollectionScreen> createState() => _SignCollectionScreenState();
}

class _SignCollectionScreenState
    extends _CollectionPageState<SignCollectionScreen> {
  @override
  String get path => '/sign-collections/${widget.id}';
  String? expanded;
  LearningRecord get collection =>
      LearningRecord.from(data?['collection'] as Map? ?? {});
  Future<void> add() async {
    if (action != null) return;
    final choice = await showAdaptivePanel<String>(
      context: context,
      maxWidth: 560,
      builder: (sheet) => SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Heading(
                    context.l10n.restAddWordsToCollection,
                    size: 22,
                  ),
                ),
                IconButton(
                  tooltip: context.l10n.learnClose,
                  onPressed: () => Navigator.pop(sheet),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: 16),
            CollectionAction(
              context.l10n.restChooseFromLibrary,
              icon: Icons.menu_book_outlined,
              onPressed: () => Navigator.pop(sheet, 'library'),
            ),
            const SizedBox(height: 12),
            CollectionAction(
              context.l10n.restCreatePersonalWord,
              outlined: true,
              icon: Icons.edit_outlined,
              onPressed: () => Navigator.pop(sheet, 'create'),
            ),
            const SizedBox(height: 12),
            CollectionAction(
              context.l10n.restAddExistingPersonalWord,
              outlined: true,
              icon: Icons.inventory_2_outlined,
              onPressed: () => Navigator.pop(sheet, 'existing'),
            ),
            const SizedBox(height: 16),
            BodyText(
              context.l10n.restOnlyYouCanSeePersonalWordsPreviouslyCreated,
            ),
          ],
        ),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'create') {
      await editPersonalWord(context, service, collectionId: widget.id);
    } else {
      await pushAppRoute(
        context,
        '/collections/${widget.id}/${choice == 'existing' ? 'personal' : 'add'}',
      );
    }
    if (mounted) await load(force: true);
  }

  final fullWords = <String, LearningRecord>{};
  final openedWords = <String>{};
  Future<void> editPrivate(LearningRecord item) =>
      perform('edit-private', () async {
        final word = item['imageDeferred'] == true
            ? await service.collectionWord(widget.id, '${item['_id']}')
            : item;
        if (!mounted) return;
        if (await editPersonalWord(
              context,
              service,
              collectionId: widget.id,
              word: word,
            ) &&
            mounted) {
          fullWords.remove('${item['_id']}');
          await load(force: true);
        }
      });
  Future<void> expandWord(LearningRecord item, bool open) async {
    setState(() {
      final id = '${item['_id']}';
      if (open) {
        openedWords.add(id);
        expanded = id;
      } else {
        openedWords.remove(id);
        if (expanded == id) expanded = null;
      }
    });
    if (open &&
        item['imageDeferred'] == true &&
        !fullWords.containsKey('${item['_id']}')) {
      await perform('image-${item['_id']}', () async {
        final word = await service.collectionWord(widget.id, '${item['_id']}');
        if (mounted) {
          setState(() {
            if (fullWords.length >= 5) fullWords.remove(fullWords.keys.first);
            fullWords['${item['_id']}'] = {
              ...item,
              ...word,
              'thumbnailUrl': word['imageUrl'],
              'imageUrls': ['${word['imageUrl'] ?? ''}']
                  .where((s) => s.isNotEmpty)
                  .toList(),
            };
          });
        }
      });
    }
  }

  Future<void> quiz() => perform('quiz', () async {
    final quiz = await service.startCollectionQuiz(widget.id);
    if (!mounted) return;
    await pushAppRoute(context, '/learn/quiz/${quiz['_id']}');
    if (mounted) await load(force: true);
  });
  Future<bool> confirm(String title, String message) => common.confirm(
    context,
    title: title,
    message: message,
    destructive: true,
    confirmLabel: context.l10n.learnDelete,
    cancelLabel: context.l10n.learnKeep,
  );
  Future<void> requestReview() async {
    if (action != null) return;
    final submit = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: Text(context.l10n.restResubmitContentForReview),
        content: Text(
          context.l10n.restSendTheCurrentNameCoverImageDescriptionAnd,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(context.l10n.restKeepEditing),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(context.l10n.restSubmitForReview),
          ),
        ],
      ),
    );
    if (submit != true || !mounted) return;
    await perform('review', () async {
      await service.requestCollectionReview(widget.id);
      if (mounted) {
        toast(context, context.l10n.restCollectionResubmittedForReview);
        await load(force: true);
      }
    });
  }

  Future<void> menu(String value) async {
    if (action != null) return;
    final copy = context.l10n;
    if (value == 'edit') {
      final updated = await editSignCollection(context, collection: collection);
      if (updated != null && mounted) {
        setState(() => data!['collection'] = {...collection, ...updated});
      }
    }
    if (value == 'share') {
      if (!mounted) return;
      final desktop = isDesktopLayout(context);
      final scheme = Theme.of(context).colorScheme;
      if (desktop) {
        await showDialog<void>(
          context: context,
          barrierDismissible: false,
          builder: (_) => Dialog(
            backgroundColor: scheme.surface,
            surfaceTintColor: Colors.transparent,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(24),
              side: BorderSide(color: scheme.outlineVariant),
            ),
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: 460,
                maxHeight: MediaQuery.sizeOf(context).height * 0.86,
              ),
              child: _CollectionShareDialog(
                id: widget.id,
                initial: collection,
                service: service,
                showHandle: false,
              ),
            ),
          ),
        );
      } else {
        await showModalBottomSheet<void>(
          context: context,
          isScrollControlled: true,
          useSafeArea: true,
          isDismissible: false,
          enableDrag: false,
          backgroundColor: scheme.surface,
          shape: const RoundedRectangleBorder(
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          builder: (sheetContext) => ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(sheetContext).height * 0.88,
            ),
            child: _CollectionShareDialog(
              id: widget.id,
              initial: collection,
              service: service,
              showHandle: true,
            ),
          ),
        );
      }
      if (mounted) await load(force: true);
    }
    if (value == 'requests') {
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) =>
            CollectionRequestsDialog(id: widget.id, service: service),
      );
    }
    if (value == 'delete' &&
        await confirm(
          copy.restConfirmDeleteCollection,
          copy.restDictionaryWordsNotesAndProgressAreKeptPersonal,
        )) {
      if (!mounted) return;
      await perform('delete', () async {
        await service.deleteCollection(widget.id);
        if (mounted) {
          if (Navigator.of(context).canPop()) {
            Navigator.pop(context);
          } else {
            replaceAppRoute(context, '/learn?tab=2');
          }
        }
      });
    }
  }

  Future<void> note(LearningRecord item) async {
    final value = await editSignNote(
      context,
      '${item['_id']}',
      initial: '${item['personalNote'] ?? ''}',
    );
    if (value == null || !mounted) return;
    setState(() {
      for (final row in data!['items'] as List) {
        if (row['_id'] == item['_id']) row['personalNote'] = value;
      }
    });
  }

  Future<void> remove(LearningRecord item) async {
    final personal = item['isPersonal'] == true;
    if (!await confirm(
      personal
          ? context.l10n.restConfirmDeletePersonalWord
          : context.l10n.restRemoveSignFromCollection,
      personal
          ? context.l10n.restThePersonalWordAndItsImagesWillBe
          : context.l10n.restYouCanStillFindThisSignInThe,
    )) {
      return;
    }
    await perform('remove', () async {
      if (personal) {
        await service.deleteCollectionWord(widget.id, '${item['_id']}');
        fullWords.remove('${item['_id']}');
      } else {
        await service.removeCollectionEntry(widget.id, '${item['_id']}');
      }
      if (mounted) await load(force: true);
    });
  }

  @override
  Widget build(BuildContext context) => AppPage(
    title: context.l10n.learnP0(
      collection['name'] ?? context.l10n.restCollections,
    ),
    contentMaxWidth: 1120,
    scroll: false,
    padding: EdgeInsets.zero,
    actions: [
      IconButton(
        tooltip: context.l10n.restRefreshCollection,
        onPressed: loading || action != null ? null : () => load(force: true),
        icon: const Icon(Icons.refresh),
      ),
      if (data != null)
        PopupMenuButton<String>(
          tooltip: context.l10n.restManageCollection,
          onSelected: menu,
          itemBuilder: (_) => [
            PopupMenuItem(
              value: 'edit',
              child: Text(context.l10n.restEditCollection),
            ),
            if (collection['origin'] == null)
              PopupMenuItem(
                value: 'share',
                child: Text(context.l10n.restShareCollection),
              ),
            if (collection['origin'] == null)
              PopupMenuItem(
                value: 'requests',
                child: Text(context.l10n.collectionRequestsTitle),
              ),
            PopupMenuItem(
              value: 'delete',
              child: Text(context.l10n.restDeleteCollection),
            ),
          ],
        ),
    ],
    child: list(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SignPhoto(
                      collectionAvatarSource(collection),
                      width: 88,
                      height: 88,
                      word: context.l10n.restCollectionCover,
                    ),
                    const SizedBox(width: 20),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Heading(
                            context.l10n.learnP0(
                              collection['name'] ??
                                  context.l10n.restCollections,
                            ),
                            size: 24,
                          ),
                          const SizedBox(height: 8),
                          if ('${collection['description'] ?? ''}'.isNotEmpty) ...[
                            BodyText('${collection['description']}'),
                            const SizedBox(height: 6),
                          ],
                          if (data != null)
                            Text(
                              context.l10n.restP0SignsP1DueForReview(
                                data!['summary']?['total'] ?? total,
                                data!['summary']?['review'] ?? 0,
                              ),
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: Theme.of(
                                  context,
                                ).colorScheme.onSurfaceVariant,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 20),
                ActionGroup(
                  children: [
                    CollectionAction(
                      context.l10n.restAddWords,
                      icon: Icons.playlist_add,
                      onPressed: action == null ? add : null,
                    ),
                    if ((collection['libraryWordCount'] as num? ??
                            collection['wordCount'] as num? ??
                            0) >
                        0)
                      CollectionAction(
                        action == 'quiz'
                            ? context.l10n.learnOpeningReview
                            : context.l10n.restReviewThisCollection,
                        outlined: true,
                        icon: Icons.school_outlined,
                        busy: action == 'quiz',
                        onPressed: data == null || action != null ? null : quiz,
                      ),
                  ],
                ),
                if ((collection['personalWordCount'] as num? ?? 0) > 0) ...[
                  const SizedBox(height: 12),
                  BodyText(
                    context.l10n.restP0PersonalWordsOnlyYouCanSeeThem(
                      collection['personalWordCount'],
                    ),
                  ),
                ],
                if (collection['moderationState'] != null &&
                    collection['moderationState'] != 'CLEAR') ...[
                  const SizedBox(height: 16),
                  Notice(
                    context.l10n.restP0P1YouRetainAllYourDataAnd(
                      collection['moderationState'] == 'BLOCKED'
                          ? context.l10n.restSharingIsBlockedForThisCollection
                          : context.l10n.restThisCollectionIsHiddenFromExplore,
                      collection['moderationReason'] ?? '',
                    ),
                    color: Theme.of(context).colorScheme.error,
                    icon: Icons.warning_amber_rounded,
                  ),
                  const SizedBox(height: 12),
                  CollectionAction(
                    collection['reviewRequestedAt'] != null
                        ? context.l10n.restSubmittedAwaitingReview
                        : context.l10n.restResubmitForReview,
                    outlined: true,
                    icon: Icons.fact_check_outlined,
                    busy: action == 'review',
                    onPressed:
                        action != null ||
                            collection['reviewRequestedAt'] != null
                        ? null
                        : requestReview,
                  ),
                ],
              ],
            ),
          ),
          if (data != null && collection['origin'] == null) ...[
            const SizedBox(height: 12),
            CollectionAction(
              context.l10n.collectionRequestsTitle,
              outlined: true,
              icon: Icons.how_to_reg_outlined,
              onPressed: action == null ? () => menu('requests') : null,
            ),
          ],
          if (total > 0 || query.isNotEmpty) ...[
            const SizedBox(height: 20),
            searchField(context.l10n.restSearchSignsInCollection),
          ],
          const SizedBox(height: 20),
        ],
      ),
      (item) => AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SignPhoto(
                  item['thumbnailUrl'] as String?,
                  width: 64,
                  height: 72,
                  word: '${item['word']}',
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Heading('${item['word']}', size: 19),
                      const SizedBox(height: 4),
                      Text(
                        item['isPersonal'] == true
                            ? context.l10n.restPersonalWordOnlyYouCanSeeIt
                            : learningLabelsFor(context)['${item['stage']}'] ??
                                  context.l10n.learnLearning,
                      ),
                    ],
                  ),
                ),
                PopupMenuButton<String>(
                  tooltip: context.l10n.restOptionsForSignP0(item['word']),
                  onSelected: action != null
                      ? null
                      : (value) => value == 'remove'
                            ? remove(item)
                            : item['isPersonal'] == true
                            ? editPrivate(item)
                            : note(item),
                  itemBuilder: (_) => [
                    PopupMenuItem(
                      value: 'note',
                      child: Text(
                        item['isPersonal'] == true
                            ? context.l10n.restEditPersonalWord
                            : context.l10n.restPrivateNote,
                      ),
                    ),
                    PopupMenuItem(
                      value: 'remove',
                      child: Text(
                        item['isPersonal'] == true
                            ? context.l10n.restDeletePersonalWord
                            : context.l10n.restRemoveFromCollection,
                      ),
                    ),
                  ],
                ),
              ],
            ),
            if ('${item['personalNote'] ?? ''}'.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(
                  '${item['personalNote']}',
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            const SizedBox(height: 12),
            CollectionAction(
              item['isPersonal'] == true
                  ? context.l10n.restEditPersonalWord
                  : '${item['personalNote'] ?? ''}'.isEmpty
                  ? context.l10n.restAddNote
                  : context.l10n.restEditNote,
              outlined: true,
              onPressed: action != null
                  ? null
                  : () => item['isPersonal'] == true
                        ? editPrivate(item)
                        : note(item),
              icon: Icons.edit_note,
            ),
            const SizedBox(height: 12),
            ExpansionTile(
              key: PageStorageKey(
                'collection-${widget.id}-media-${item['_id']}',
              ),
              tilePadding: EdgeInsets.zero,
              title: Text(context.l10n.restViewSignExample),
              onExpansionChanged: (value) => expandWord(item, value),
              children: [
                if (action == 'image-${item['_id']}')
                  const LinearProgressIndicator(),
                if (openedWords.contains('${item['_id']}') &&
                    (item['imageDeferred'] != true ||
                        fullWords.containsKey('${item['_id']}')))
                  LearningWordContent(
                    fullWords['${item['_id']}'] ?? item,
                    quizControls: true,
                    pauseVideo: expanded != '${item['_id']}',
                  ),
                if (openedWords.contains('${item['_id']}') &&
                    item['imageDeferred'] == true &&
                    !fullWords.containsKey('${item['_id']}') &&
                    action != 'image-${item['_id']}')
                  CollectionAction(
                    context.l10n.restLoadPrivateImage,
                    outlined: true,
                    icon: Icons.image_outlined,
                    onPressed: action == null
                        ? () => expandWord(item, true)
                        : null,
                  ),
              ],
            ),
          ],
        ),
      ),
      empty: query.isEmpty
          ? context.l10n.restThisCollectionIsEmpty
          : context.l10n.restNoSignsFound,
      explanation: query.isEmpty
          ? context.l10n.restTapAddWordsToChooseLibrarySignsOr
          : context.l10n.restTryADifferentNameOrSpelling,
    ),
  );
}

class CollectionWordPickerScreen extends StatefulWidget {
  const CollectionWordPickerScreen({
    super.key,
    required this.id,
    this.personal = false,
  });
  final String id;
  final bool personal;
  @override
  State<CollectionWordPickerScreen> createState() =>
      _CollectionWordPickerScreenState();
}

class _CollectionWordPickerScreenState
    extends _CollectionPageState<CollectionWordPickerScreen> {
  @override
  String get path =>
      '/sign-collections/${widget.id}/${widget.personal ? 'personal-words/available' : 'candidates'}';
  final selected = <String>{};
  void returnToCollection() {
    if (Navigator.of(context).canPop()) {
      Navigator.pop(context, true);
    } else {
      replaceAppRoute(context, '/collections/${widget.id}');
    }
  }

  bool exitAllowed = false;
  Future<void> leave() async {
    if (action != null) return;
    if (selected.isNotEmpty) {
      final discard = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          scrollable: true,
          title: Text(context.l10n.restDiscardSelectedWords),
          content: Text(context.l10n.restTheseWordsHaveNotBeenAddedToThe),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(context.l10n.restKeepChoosing),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text(context.l10n.restDiscardSelection),
            ),
          ],
        ),
      );
      if (discard != true || !mounted) return;
    }
    setState(() => exitAllowed = true);
    await WidgetsBinding.instance.endOfFrame;
    if (mounted) returnToCollection();
  }

  Future<void> save() => perform('save', () async {
    if (widget.personal) {
      await service.attachCollectionWords(widget.id, selected.toList());
    } else {
      await service.addCollectionEntries(widget.id, selected.toList());
    }
    if (mounted) {
      setState(() => exitAllowed = true);
      await WidgetsBinding.instance.endOfFrame;
      if (mounted) returnToCollection();
    }
  });
  @override
  Widget build(BuildContext context) => PopScope(
    canPop: action == null && (selected.isEmpty || exitAllowed),
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) leave();
    },
    child: AppPage(
      title: widget.personal
          ? context.l10n.restExistingPersonalWords
          : context.l10n.restAddSigns,
      footerInBody: true,
      actions: [
        TextButton(
          onPressed: selected.isEmpty || action != null
              ? null
              : () => setState(selected.clear),
          child: Text(context.l10n.restDeselect),
        ),
      ],
      scroll: false,
      padding: EdgeInsets.zero,
      footer: CollectionAction(
        action == 'save'
            ? context.l10n.restAdding
            : context.l10n.restAddP0Signs(selected.length),
        icon: Icons.playlist_add,
        busy: action == 'save',
        onPressed: selected.isEmpty || action != null ? null : save,
      ),
      child: list(
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            BodyText(
              widget.personal
                  ? context
                        .l10n
                        .restChooseUngroupedPersonalWordsIncludingWordsYouCreated
                  : context.l10n.restChooseLibraryWordsImagesAndVideosAreShared,
            ),
            const SizedBox(height: 16),
            searchField(context.l10n.restSearchCollectionSigns),
            const SizedBox(height: 16),
          ],
        ),
        (item) => CheckboxListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 8,
            vertical: 8,
          ),
          secondary: ExcludeSemantics(
            child: SignPhoto(
              item['thumbnailUrl'] as String?,
              width: 52,
              height: 60,
            ),
          ),
          title: Text('${item['word']}'),
          subtitle: item['inCollection'] == true
              ? Text(context.l10n.restAlreadyInCollection)
              : null,
          value:
              item['inCollection'] == true ||
              selected.contains('${item['_id']}'),
          onChanged: item['inCollection'] == true || action != null
              ? null
              : (value) => setState(() {
                  if (value == true) {
                    if (selected.length >= 200) {
                      toast(
                        context,
                        context.l10n.restSelectUpTo200WordsAtATime,
                      );
                      return;
                    }
                    selected.add('${item['_id']}');
                  } else {
                    selected.remove('${item['_id']}');
                  }
                }),
        ),
        empty: widget.personal && query.isEmpty
            ? context.l10n.restNoUngroupedPersonalWords
            : context.l10n.restNoSignsFound,
        explanation: widget.personal && query.isEmpty
            ? context.l10n.restReturnToTheCollectionAndChooseAddWords
            : context.l10n.restTryAShorterNameOrADifferentSpelling,
      ),
    ),
  );
}

class _CollectionShareDialog extends StatefulWidget {
  const _CollectionShareDialog({
    required this.id,
    required this.initial,
    required this.service,
    this.showHandle = false,
  });
  final String id;
  final LearningRecord initial;
  final LearningService service;
  final bool showHandle;
  @override
  State<_CollectionShareDialog> createState() => _CollectionShareDialogState();
}

class _CollectionShareDialogState extends State<_CollectionShareDialog> {
  late LearningRecord settings = {...widget.initial};
  late String code = '${widget.initial['shareCode'] ?? ''}';
  late bool discoverable =
      (widget.initial['discoveryRequested'] ??
          widget.initial['discoverable']) ==
      true;
  bool busy = true, ready = false, confirming = false;
  bool showQr = false;
  String? error;
  bool get blocked => settings['moderationState'] == 'BLOCKED';
  bool get restricted =>
      const {'BLOCKED', 'HIDDEN'}.contains(settings['moderationState']);
  bool get hasLibraryWords =>
      (settings['libraryWordCount'] as num? ??
          ((settings['wordCount'] as num? ?? 0) -
              (settings['personalWordCount'] as num? ?? 0))) >
      0;
  String get link =>
      '${Uri.base.resolve(ApiConfig.baseUrl).origin}/bo-suu-tap/chia-se/$code';
  bool get canShare =>
      ready && hasLibraryWords && !blocked && settings['origin'] == null;
  @override
  void initState() {
    super.initState();
    refresh();
  }

  Future<void> refresh() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      widget.service.invalidatePages();
      final value = await widget.service.collectionRead(
        '/sign-collections/${widget.id}',
      );
      if (!mounted) return;
      setState(() {
        settings = LearningRecord.from(value['collection'] as Map);
        code = '${settings['shareCode'] ?? ''}';
        discoverable =
            (settings['discoveryRequested'] ?? settings['discoverable']) ==
            true;
        ready = true;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          ready = false;
          error = collectionError(e, context: context);
        });
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> change(bool enabled) async {
    if (busy || !ready) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final value = await widget.service.shareCollection(widget.id, enabled);
      if (mounted) {
        setState(() {
          code = '${value['shareCode'] ?? ''}';
          discoverable =
              (value['discoveryRequested'] ?? value['discoverable']) == true;
          if (code.isEmpty) showQr = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = collectionError(e, context: context));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> copy(bool link) async {
    try {
      await Clipboard.setData(ClipboardData(text: link ? this.link : code));
      if (mounted) {
        toast(
          context,
          link ? context.l10n.restLinkCopied : context.l10n.restCodeCopied,
        );
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => error = context.l10n.restUnableToCopySelectAndCopyTheCode,
        );
      }
    }
  }

  Future<void> send(BuildContext anchor) async {
    if (busy || code.isEmpty) return;
    final box = anchor.findRenderObject() as RenderBox?;
    final position = box == null
        ? null
        : box.localToGlobal(Offset.zero) & box.size;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await SharePlus.instance.share(
        ShareParams(
          text: context.l10n.restLearnTheP0CollectionOnSignVoiceP1(
            widget.initial['name'] ?? context.l10n.restSigns,
            link,
          ),
          title: context.l10n.restShareASignVoiceCollection,
          sharePositionOrigin: position,
          downloadFallbackEnabled: false,
          mailToFallbackEnabled: false,
        ),
      );
    } catch (_) {
      if (mounted) {
        setState(
          () => error = context.l10n.restUnableToOpenSharingUseCopyLinkAnd,
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> publish(bool enabled) async {
    if (busy || confirming || !ready) return;
    setState(() {
      busy = !enabled;
      confirming = enabled;
      error = null;
    });
    try {
      final value = enabled
          ? await showDialog<LearningRecord>(
              context: context,
              barrierDismissible: false,
              builder: (_) => CollectionPublishDialog(
                id: widget.id,
                initial: settings,
                service: widget.service,
              ),
            )
          : await widget.service.publishCollection(widget.id, false);
      if (mounted && value != null) {
        setState(() {
          code = '${value['shareCode'] ?? ''}';
          discoverable =
              (value['discoveryRequested'] ?? value['discoverable']) == true;
        });
      }
      if (mounted) await refresh();
    } catch (e) {
      if (mounted) setState(() => error = collectionError(e, context: context));
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
          confirming = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final statusColor = discoverable
        ? (dark ? const Color(0xFF4ADE80) : const Color(0xFF166534))
        : scheme.primary;
    final warningColor = dark
        ? const Color(0xFFFBBF24)
        : const Color(0xFF92400E);
    return PopScope(
      canPop: !busy,
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (widget.showHandle)
              Padding(
                padding: const EdgeInsets.only(top: 10, bottom: 2),
                child: Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: scheme.outlineVariant,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
              ),
            Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                widget.showHandle ? 10 : 20,
                20,
                12,
              ),
              child: Row(
                children: [
                  ExcludeSemantics(
                    child: Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        color: scheme.primary.withValues(
                          alpha: dark ? 0.18 : 0.12,
                        ),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(
                        Icons.share_rounded,
                        size: 19,
                        color: scheme.primary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Heading(
                          context.l10n.restShareCollectionDialog,
                          size: 18,
                        ),
                        if (ready && !blocked && code.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: statusColor.withValues(
                                alpha: dark ? 0.16 : 0.11,
                              ),
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(
                                color: statusColor.withValues(
                                  alpha: dark ? 0.4 : 0.3,
                                ),
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                ExcludeSemantics(
                                  child: Icon(
                                    discoverable
                                        ? Icons.public_rounded
                                        : Icons.link_rounded,
                                    size: 13,
                                    color: statusColor,
                                  ),
                                ),
                                const SizedBox(width: 5),
                                Flexible(
                                  child: Text(
                                    discoverable
                                        ? context.l10n.restPublicInExplore
                                        : context.l10n.restSharedByLink,
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: statusColor,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: scheme.outlineVariant),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    BodyText(
                      context.l10n.restShareTheCoverImageAndLibraryWordsYour,
                    ),
                    const SizedBox(height: 14),
                    if (busy) ...[
                      ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: const LinearProgressIndicator(),
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (blocked) ...[
                      Notice(
                        context
                            .l10n
                            .restThisCollectionIsBlockedOthersCannotOpenIts,
                        color: scheme.error,
                        icon: Icons.block_rounded,
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (!hasLibraryWords) ...[
                      Notice(
                        context.l10n.restAddAtLeastOneLibraryWordForOthers,
                        color: warningColor,
                        icon: Icons.info_outline_rounded,
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (error != null) ...[
                      Semantics(
                        liveRegion: true,
                        child: Notice(
                          error!,
                          color: scheme.error,
                          icon: Icons.error_outline_rounded,
                        ),
                      ),
                      const SizedBox(height: 10),
                    ],
                    if (!ready && !busy) ...[
                      CollectionAction(
                        context.l10n.retry,
                        outlined: true,
                        icon: Icons.refresh_rounded,
                        onPressed: refresh,
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (ready && !blocked && code.isNotEmpty) ...[
                      Builder(
                        builder: (anchor) => CollectionAction(
                          context.l10n.restShareViaApp,
                          icon: Icons.share_outlined,
                          busy: busy,
                          onPressed: busy || !canShare
                              ? null
                              : () => send(anchor),
                        ),
                      ),
                      const SizedBox(height: 10),
                      CollectionAction(
                        context.l10n.restCopyLink,
                        outlined: true,
                        icon: Icons.link,
                        onPressed: busy || !canShare ? null : () => copy(true),
                      ),
                      const SizedBox(height: 10),
                      CollectionAction(
                        showQr
                            ? context.l10n.restHideQRCode
                            : context.l10n.restShowQRCode,
                        outlined: true,
                        onPressed: busy || !canShare
                            ? null
                            : () => setState(() => showQr = !showQr),
                        icon: Icons.qr_code_2,
                      ),
                      if (showQr) ...[
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: scheme.surfaceContainerHigh,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: scheme.outlineVariant),
                          ),
                          child: Column(
                            children: [
                              Center(
                                child: Semantics(
                                  image: true,
                                  label: context
                                      .l10n
                                      .restQRCodeOpensTheSharedCollection,
                                  child: ClipRRect(
                                    borderRadius: BorderRadius.circular(14),
                                    child: SizedBox.square(
                                      dimension:
                                          (MediaQuery.sizeOf(context).width -
                                                  112)
                                              .clamp(80.0, 220.0)
                                              .toDouble(),
                                      child: QrImageView(
                                        data: link,
                                        backgroundColor: Colors.white,
                                        padding: const EdgeInsets.all(20),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 10),
                              BodyText(
                                context
                                    .l10n
                                    .restScanWithAnotherPhoneSCameraToOpen,
                                center: true,
                              ),
                            ],
                          ),
                        ),
                      ],
                      const SizedBox(height: 12),
                      Material(
                        color: scheme.surfaceContainerHigh,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                          side: BorderSide(color: scheme.outlineVariant),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Theme(
                              data: Theme.of(
                                context,
                              ).copyWith(dividerColor: Colors.transparent),
                              child: ExpansionTile(
                                clipBehavior: Clip.antiAlias,
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(16),
                                ),
                                collapsedShape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(16),
                                ),
                                tilePadding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 2,
                                ),
                                childrenPadding: const EdgeInsets.fromLTRB(
                                  14,
                                  0,
                                  14,
                                  12,
                                ),
                                leading: ExcludeSemantics(
                                  child: Icon(
                                    Icons.key_rounded,
                                    size: 19,
                                    color: scheme.primary,
                                  ),
                                ),
                                title: Text(
                                  context.l10n.restShareCode,
                                  style: TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w600,
                                    color: scheme.onSurface,
                                  ),
                                ),
                                children: [
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: scheme.surface,
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: scheme.outlineVariant,
                                      ),
                                    ),
                                    child: SelectableText(
                                      code,
                                      semanticsLabel: context.l10n
                                          .restShareCodeP0(code),
                                      style: TextStyle(
                                        fontFamily: 'monospace',
                                        fontSize: 13,
                                        color: scheme.onSurface,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                              child: CollectionAction(
                                context.l10n.restCopyCode,
                                outlined: true,
                                icon: Icons.content_copy,
                                onPressed: busy || !canShare
                                    ? null
                                    : () => copy(false),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                    ],
                    Material(
                      color: discoverable
                          ? scheme.primary.withValues(
                              alpha: dark ? 0.12 : 0.06,
                            )
                          : scheme.surfaceContainerHigh,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: BorderSide(
                          color: discoverable
                              ? scheme.primary.withValues(
                                  alpha: dark ? 0.5 : 0.4,
                                )
                              : scheme.outlineVariant,
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: SwitchListTile.adaptive(
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 6,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                        title: Text(
                          context.l10n.restShowInPublicExplore,
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w600,
                            color: scheme.onSurface,
                          ),
                        ),
                        subtitle: Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(
                            context
                                .l10n
                                .restLetPeopleFindThisCollectionInSignVoiceTurning,
                            style: TextStyle(
                              fontSize: 12.5,
                              height: 1.4,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ),
                        value: discoverable,
                        onChanged:
                            busy ||
                                !ready ||
                                (!canShare || restricted) && !discoverable
                            ? null
                            : publish,
                      ),
                    ),
                    const SizedBox(height: 14),
                    if (code.isNotEmpty)
                      CollectionAction(
                        busy
                            ? context.l10n.restUpdating
                            : context.l10n.restDisableShareCode,
                        outlined: true,
                        danger: true,
                        icon: Icons.link_off,
                        onPressed: busy || !ready ? null : () => change(false),
                      )
                    else
                      CollectionAction(
                        busy
                            ? context.l10n.restEnabling
                            : context.l10n.restEnableSharing,
                        busy: busy,
                        icon: Icons.share_outlined,
                        onPressed: busy || !canShare
                            ? null
                            : () => change(true),
                      ),
                  ],
                ),
              ),
            ),
            Divider(height: 1, color: scheme.outlineVariant),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: busy ? null : () => Navigator.pop(context),
                  child: Text(context.l10n.learnClose),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class PublicSignCollectionsScreen extends StatefulWidget {
  const PublicSignCollectionsScreen({super.key});
  @override
  State<PublicSignCollectionsScreen> createState() =>
      _PublicSignCollectionsScreenState();
}

class _PublicSignCollectionsScreenState
    extends _CollectionPageState<PublicSignCollectionsScreen> {
  String sort = 'newest', topic = '';
  List<LearningRecord> topics = [];
  String? nextCursor;
  @override
  Future<void> load({int? nextPage, bool force = false}) async {
    if (force) service.invalidatePages();
    final append = nextPage == 2 && nextCursor != null;
    final current = ++request;
    setState(() {
      loading = true;
      error = null;
      if (!append) {
        data = null;
        nextCursor = null;
      }
    });
    try {
      final value = await service.collectionDiscovery(
        search: query,
        sort: sort,
        topic: topic,
        cursor: append ? nextCursor! : '',
      );
      if (!mounted || current != request) return;
      setState(() {
        final previous = append ? items : <LearningRecord>[];
        final incoming = (value['items'] as List? ?? []).map(
          (row) => LearningRecord.from(row as Map),
        );
        data = {
          ...value,
          'items': [
            ...previous,
            ...incoming.where(
              (row) => !previous.any((old) => old['_id'] == row['_id']),
            ),
          ],
        };
        topics = (value['topics'] as List? ?? [])
            .map((row) => LearningRecord.from(row as Map))
            .toList();
        nextCursor = value['nextCursor'] as String?;
      });
    } catch (e) {
      if (mounted && current == request) {
        setState(() => error = collectionError(e, context: context));
      }
    } finally {
      if (mounted && current == request) setState(() => loading = false);
    }
  }

  @override
  Widget status({required String empty, required String explanation}) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (loading) const LinearProgressIndicator(),
      if (error != null) ...[
        Notice(error!),
        TextButton(
          onPressed: () => load(force: true),
          child: Text(context.l10n.retry),
        ),
      ],
      if (!loading && error == null && items.isEmpty)
        EmptyView(
          title: empty,
          description: explanation,
          icon: Icons.collections_bookmark_outlined,
        ),
      if (items.isNotEmpty)
        Semantics(
          liveRegion: true,
          child: Text(
            context.l10n.restP0CollectionsLoaded(items.length),
            textAlign: TextAlign.center,
          ),
        ),
      if (nextCursor != null)
        TextButton(
          onPressed: loading || error != null ? null : () => load(nextPage: 2),
          child: Text(context.l10n.restLoadMore),
        ),
    ],
  );
  @override
  String get path => '/shared-collections';
  Future<void> preview(LearningRecord row) async {
    await pushAppRoute(context, '/collections/shared/${row['shareCode']}');
    if (mounted) await load();
  }

  @override
  Widget build(BuildContext context) => PublicCatalogPage(
    title: context.l10n.restPublicCollections,
    current: 'collections',
    scroll: false,
    child: list(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 16,
            runSpacing: 8,
            children: [
              Heading(context.l10n.restPublicCollections, size: 28),
              Tooltip(
                message: context.l10n.restRefreshPublicCollections,
                child: TextButton.icon(
                  onPressed: loading ? null : () => load(force: true),
                  icon: const Icon(Icons.refresh),
                  label: Text(context.l10n.restRefreshPublicCollections),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          BodyText(
            context.l10n.restFindCollectionsPeopleHaveChosenToSharePopularity,
          ),
          const SizedBox(height: 20),
          searchField(context.l10n.restSearchPublicCollections),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            initialValue: sort,
            isExpanded: true,
            decoration: InputDecoration(labelText: context.l10n.learnSort),
            items: [
              DropdownMenuItem(
                value: 'newest',
                child: Text(context.l10n.restNewest),
              ),
              DropdownMenuItem(
                value: 'popular',
                child: Text(context.l10n.restPopular),
              ),
            ],
            onChanged: (value) {
              if (value != null) {
                sort = value;
                load(nextPage: 1);
              }
            },
          ),
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              spacing: 8,
              children: [
                ChoiceChip(
                  label: Text(context.l10n.restAllTopics),
                  selected: topic.isEmpty,
                  onSelected: (_) {
                    topic = '';
                    load(nextPage: 1);
                  },
                ),
                for (final row in topics)
                  ChoiceChip(
                    label: Text('${row['name']}'),
                    selected: topic == row['_id'],
                    onSelected: (_) {
                      topic = '${row['_id']}';
                      load(nextPage: 1);
                    },
                  ),
              ],
            ),
          ),
          const SizedBox(height: 20),
        ],
      ),
      (row) => AppCard(
        onTap: () => preview(row),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: null,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ExcludeSemantics(
                  child: SignPhoto(
                    collectionAvatarSource(row),
                    width: 64,
                    height: 72,
                    word: '${row['name']}',
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Heading('${row['name']}', size: 19),
                      const SizedBox(height: 6),
                      Text(
                        context.l10n.restP0SignsP1Saves(
                          row['wordCount'] ?? 0,
                          row['saveCount'] ?? 0,
                        ),
                      ),
                      if ('${row['description'] ?? ''}'.isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Text(
                          '${row['description']}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                      const SizedBox(height: 8),
                      Text(
                        (row['wordCount'] as num? ?? 0) > 0
                            ? context.l10n.restPreviewCollection
                            : context.l10n.restWaitingForSignUpdates,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.primary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                const Icon(Icons.chevron_right),
              ],
            ),
          ),
        ),
      ),
      empty: query.isEmpty
          ? context.l10n.restNoPublicCollectionsYet
          : context.l10n.restNoMatchingCollections,
      explanation: query.isEmpty
          ? context.l10n.restCommunityCollectionsWillAppearHereExploreThePublic
          : context.l10n.restTryAShorterNameOrDifferentKeyword,
    ),
  );
}

class SharedSignCollectionScreen extends StatefulWidget {
  const SharedSignCollectionScreen({super.key, required this.code});
  final String code;
  @override
  State<SharedSignCollectionScreen> createState() =>
      _SharedSignCollectionScreenState();
}

class _SharedSignCollectionScreenState
    extends _CollectionPageState<SharedSignCollectionScreen> {
  String? expanded;
  @override
  String get path => '/shared-collections/${widget.code}';
  Future<void> report() async {
    if (action != null) return;
    final auth = context.read<AuthProvider>();
    if (!auth.isAuthenticated) {
      await Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) =>
              AuthScreen(returnRoute: '/collections/shared/${widget.code}'),
        ),
      );
      return;
    }
    if (auth.user?.isGuest == true) {
      toast(context, context.l10n.restSignInWithAPermanentAccountToSubmit);
      return;
    }
    final saved = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) =>
          _CollectionReportDialog(service: service, code: widget.code),
    );
    if (saved == true && mounted) {
      toast(context, context.l10n.restReportReceivedStaffWillReviewTheContent);
    }
  }

  Future<void> save() => perform('import', () async {
    final auth = context.read<AuthProvider>();
    if (!auth.isAuthenticated || auth.user?.isGuest == true) {
      await Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) =>
              AuthScreen(returnRoute: '/collections/shared/${widget.code}'),
        ),
      );
      return;
    }
    final value = await service.importCollection(widget.code);
    if (!mounted) return;
    replaceAppRoute(context, '/collections/${value['_id']}');
  });
  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    Widget shell(Widget content) {
      final actions = <Widget>[
        if (data != null)
          IconButton(
            tooltip: context.l10n.restReportCollection,
            onPressed: action == null ? report : null,
            icon: const Icon(Icons.flag_outlined),
          ),
      ];
      if (!auth.isAuthenticated || auth.user?.isGuest == true) {
        return PublicCatalogPage(
          title: context.l10n.restSharedCollection,
          current: 'collections',
          scroll: false,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 8,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: TextButton.icon(
                          onPressed: () =>
                              replaceAppRoute(context, '/collections/discover'),
                          icon: const Icon(Icons.arrow_back),
                          label: Text(context.l10n.restPublicCollections),
                        ),
                      ),
                    ),
                    ...actions,
                  ],
                ),
              ),
              Expanded(child: content),
            ],
          ),
        );
      }
      return AppPage(
        title: context.l10n.restSharedCollection,
        actions: actions,
        scroll: false,
        padding: EdgeInsets.zero,
        child: content,
      );
    }

    return shell(
      list(
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (data != null) ...[
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if ('${data!['collection']['avatarImage'] ?? ''}'
                        .isNotEmpty) ...[
                      Center(
                        child: SignPhoto(
                          collectionAvatarSource(
                            LearningRecord.from(data!['collection'] as Map),
                          ),
                          width: 88,
                          height: 88,
                        ),
                      ),
                      const SizedBox(height: 14),
                    ],
                    Heading('${data!['collection']['name']}', size: 22),
                    if ('${data!['collection']['description'] ?? ''}'
                        .isNotEmpty) ...[
                      const SizedBox(height: 8),
                      BodyText('${data!['collection']['description']}'),
                    ],
                    const SizedBox(height: 12),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: SignVoiceBadge(
                        context.l10n.restP0PublicSigns(total),
                        color: Theme.of(context).colorScheme.primary,
                        icon: Icons.collections_bookmark_outlined,
                      ),
                    ),
                    Divider(
                      height: 24,
                      color: Theme.of(context).colorScheme.outlineVariant,
                    ),
                    if (auth.isAuthenticated &&
                        auth.user?.isGuest != true &&
                        total > 0)
                      CollectionLearningPermission(
                        key: ValueKey(widget.code),
                        code: widget.code,
                        service: service,
                        save: save,
                        saving: action == 'import',
                      )
                    else
                      CollectionAction(
                        action == 'import'
                            ? context.l10n.restSavingCollection
                            : auth.isAuthenticated && auth.user?.isGuest != true
                            ? context.l10n.restSaveToMyCollections
                            : context.l10n.restSignInToSaveCollection,
                        icon: Icons.bookmark_add_outlined,
                        busy: action == 'import',
                        onPressed: action == null && total > 0 ? save : null,
                      ),
                    const SizedBox(height: 10),
                    BodyText(
                      context.l10n.restYouReceiveAnIndependentCopyOfTheLibrary,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ],
          ],
        ),
        (item) => AppCard(
          child: ExpansionTile(
            key: PageStorageKey('shared-${widget.code}-media-${item['_id']}'),
            initiallyExpanded: expanded == item['_id'],
            onExpansionChanged: (open) =>
                setState(() => expanded = open ? '${item['_id']}' : null),
            tilePadding: EdgeInsets.zero,
            title: Text('${item['word']}'),
            leading: ExcludeSemantics(
              child: SignPhoto(
                item['thumbnailUrl'] as String?,
                width: 48,
                height: 52,
              ),
            ),
            children: [
              if (expanded == item['_id'])
                LearningWordContent(item, quizControls: true),
            ],
          ),
        ),
        empty: context.l10n.restNoAvailableWordsInThisCollection,
        explanation: context.l10n.restTheWordsMayHaveBeenRemovedFromThe,
      ),
    );
  }
}

class _CollectionReportDialog extends StatefulWidget {
  const _CollectionReportDialog({required this.service, required this.code});
  final LearningService service;
  final String code;
  @override
  State<_CollectionReportDialog> createState() =>
      _CollectionReportDialogState();
}

class _CollectionReportDialogState extends State<_CollectionReportDialog> {
  final form = GlobalKey<FormState>(), details = TextEditingController();
  String? category, error;
  bool busy = false;
  @override
  void dispose() {
    details.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.service.reportSharedCollection(
        widget.code,
        category!,
        details.text.trim(),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => error = collectionError(e, context: context));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      scrollable: true,
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      title: Text(context.l10n.restReportCollection),
      content: SizedBox(
        width: 420,
        child: Form(
          key: form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BodyText(context.l10n.restChooseAnIssueReportsAreReviewedAndDo),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: context.l10n.restIssueToReport,
                ),
                items: collectionReportLabels(context).entries
                    .map(
                      (e) => DropdownMenuItem(
                        value: e.key,
                        child: Text(
                          e.value,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    )
                    .toList(),
                onChanged: busy
                    ? null
                    : (value) => setState(() => category = value),
                validator: (value) => value == null
                    ? context.l10n.restChooseAnIssueToReview
                    : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: details,
                readOnly: busy,
                minLines: 3,
                maxLines: 6,
                maxLength: 1000,
                decoration: InputDecoration(
                  labelText: context.l10n.restAdditionalDetails,
                ),
                validator: (value) =>
                    category == 'OTHER' && (value?.trim().length ?? 0) < 5
                    ? context.l10n.restDescribeTheIssueUsingAtLeast5Characters
                    : null,
              ),
              if (error != null) Notice(error!),
              const SizedBox(height: 16),
              CollectionAction(
                context.l10n.restSubmitReport,
                icon: Icons.flag_outlined,
                busy: busy,
                onPressed: busy ? null : submit,
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context, false),
          child: Text(context.l10n.cancel),
        ),
      ],
    ),
  );
}

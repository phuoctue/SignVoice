import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';

import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_learning_service.dart';
import '../../services/api/user_error.dart';
import '../../widgets/ui.dart';
import 'admin_ui.dart';
import '../../features/learning/admin_hard_words.dart';

class AdminLearningScreen extends StatefulWidget {
  const AdminLearningScreen({super.key, this.service});
  final AdminLearningService? service;
  @override
  State<AdminLearningScreen> createState() => _AdminLearningScreenState();
}

class _AdminLearningScreenState extends State<AdminLearningScreen> {
  late final service = widget.service ?? createAdminLearningService();
  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    return AppPage(
      title: 'Quản trị học tập',
      scroll: false,
      child: !auth.can('learning:read')
          ? const Center(child: Text('Bạn chưa có quyền xem quản trị học tập.'))
          : _LearningWorkspace(
              key: ValueKey(auth.accountEpoch),
              service: service,
            ),
    );
  }
}

class _LearningWorkspace extends StatefulWidget {
  const _LearningWorkspace({super.key, required this.service});
  final AdminLearningService service;
  @override
  State<_LearningWorkspace> createState() => _LearningWorkspaceState();
}

class _LearningWorkspaceState extends State<_LearningWorkspace> {
  final search = TextEditingController();
  int tab = 0, page = 1, total = 0, request = 0;
  String query = '';
  String? status, error;
  bool loading = true, saving = false;
  AdminLearningOverview? overview;
  List<AdminLearningTopic> topics = [];
  List<AdminLearningLearner> learners = [];
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) load();
    });
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> load() async {
    final ticket = ++request;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final service = widget.service;
      if (tab == 0) {
        final result = await service.overview();
        if (!mounted || ticket != request) return;
        setState(() => overview = result);
      } else if (tab == 1) {
        final result = await service.topics(
          page: page,
          search: query,
          status: status,
        );
        if (!mounted || ticket != request) return;
        setState(() {
          topics = result.items;
          total = result.total;
        });
      } else {
        final result = await service.learners(page: page, search: query);
        if (!mounted || ticket != request) return;
        setState(() {
          learners = result.items;
          total = result.total;
        });
      }
    } catch (failure) {
      if (mounted && ticket == request) {
        setState(
          () => error = userError(
            failure,
            fallback: 'Chưa tải được dữ liệu học tập. Vui lòng thử lại.',
          ),
        );
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  bool canWrite() =>
      mounted && context.read<AuthProvider>().can('learning:write');
  Future<void> move(AdminLearningTopic topic, int direction) async {
    if (!canWrite() || saving) return;
    final index = topics.indexOf(topic),
        target = topics.indexOf(topic) + direction;
    if (target < 0 || target >= topics.length) return;
    final neighbor = topics[target],
        previous = List<AdminLearningTopic>.of(topics);
    final low = topic.order < neighbor.order ? topic.order : neighbor.order;
    final high = topic.order > neighbor.order ? topic.order : neighbor.order;
    final lower = low == high && low == 1000000 ? low - 1 : low;
    final upper = low == high && high < 1000000 ? high + 1 : high;
    final topicOrder = direction < 0 ? lower : upper;
    final neighborOrder = direction < 0 ? upper : lower;
    final auth = context.read<AuthProvider>(),
        epoch = context.read<AuthProvider>().accountEpoch;
    setState(() {
      saving = true;
      topics[index] = neighbor.changed(order: neighborOrder);
      topics[target] = topic.changed(order: topicOrder);
    });
    var neighborSaved = false;
    try {
      // The API updates one topic per call, so compensate the first write on failure.
      await widget.service.updateTopic(neighbor.id, order: neighborOrder);
      neighborSaved = true;
      if (auth.accountEpoch != epoch || !auth.can('learning:write')) {
        if (mounted) await load();
        return;
      }
      await widget.service.updateTopic(topic.id, order: topicOrder);
      if (mounted) await load();
    } catch (_) {
      var restored = !neighborSaved;
      if (neighborSaved &&
          auth.accountEpoch == epoch &&
          auth.can('learning:write')) {
        try {
          await widget.service.updateTopic(neighbor.id, order: neighbor.order);
          restored = true;
        } catch (_) {
          /* Reload below reconciles partial writes. */
        }
      }
      if (!mounted) return;
      setState(() => topics = previous);
      if (!restored) await load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              restored ? 'Chưa đổi được thứ tự. Vui lòng thử lại.' : 'Chưa hoàn tất sắp xếp. Hãy tải lại để kiểm tra thứ tự mới nhất.',
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> update(
    AdminLearningTopic topic, {
    String? status,
    int? order,
  }) async {
    if (!canWrite() || saving) return;
    setState(() => saving = true);
    try {
      await widget.service.updateTopic(topic.id, status: status, order: order);
      if (mounted) await load();
    } catch (failure) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              userError(
                failure,
                fallback: 'Chưa lưu được thay đổi. Dữ liệu cũ được giữ nguyên.',
              ),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> edit(AdminLearningTopic topic) async {
    if (!canWrite() || saving) return;
    final auth = context.read<AuthProvider>();
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _TopicEditor(
        topic: topic,
        service: widget.service,
        auth: auth,
        epoch: auth.accountEpoch,
      ),
    );
    if (mounted && changed == true) await load();
  }

  @override
  Widget build(BuildContext context) {
    final write = context.watch<AuthProvider>().can('learning:write');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SegmentedButton<int>(
          showSelectedIcon: false,
          style: const ButtonStyle(
            minimumSize: WidgetStatePropertyAll(Size(48, 52)),
            padding: WidgetStatePropertyAll(
              EdgeInsets.symmetric(horizontal: 8, vertical: 8),
            ),
          ),
          segments: const [
            ButtonSegment(
              value: 0,
              label: Text('Tổng quan', textAlign: TextAlign.center),
            ),
            ButtonSegment(
              value: 1,
              label: Text('Chủ đề', textAlign: TextAlign.center),
            ),
            ButtonSegment(
              value: 2,
              label: Text('Học viên', textAlign: TextAlign.center),
            ),
          ],
          selected: {tab},
          onSelectionChanged: saving
              ? null
              : (value) {
                  setState(() {
                    tab = value.single;
                    page = 1;
                    query = '';
                    status = null;
                    search.clear();
                  });
                  load();
                },
        ),
        if (!write)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Text('Chỉ xem · Bạn chưa có quyền chỉnh sửa học tập.'),
          ),
        const SizedBox(height: 8),
        Expanded(
          child: RefreshIndicator(
            onRefresh: load,
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                if (tab != 0)
                  SliverToBoxAdapter(
                    child: Column(
                      children: [
                        TextField(
                          controller: search,
                          maxLength: 100,
                          textInputAction: TextInputAction.search,
                          decoration: InputDecoration(
                            labelText: tab == 1 ? 'Tìm chủ đề' : 'Tìm học viên',
                            counterText: '',
                            suffixIcon: IconButton(
                              tooltip: 'Tìm kiếm',
                              constraints: const BoxConstraints(
                                minWidth: 48,
                                minHeight: 48,
                              ),
                              onPressed: saving
                                  ? null
                                  : () {
                                      setState(() {
                                        query = search.text.trim();
                                        page = 1;
                                      });
                                      load();
                                    },
                              icon: const Icon(Icons.search),
                            ),
                          ),
                          onSubmitted: saving
                              ? null
                              : (value) {
                                  setState(() {
                                    query = value.trim();
                                    page = 1;
                                  });
                                  load();
                                },
                        ),
                        if (tab == 1)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: AdminSelectField(
                              label: 'Trạng thái',
                              value: status ?? 'ALL',
                              options: const {
                                'ALL': 'Tất cả',
                                'PUBLISHED': 'Hiển thị',
                                'HIDDEN': 'Đã ẩn',
                              },
                              onChanged: saving
                                  ? null
                                  : (value) {
                                      setState(() {
                                        status = value == 'ALL' ? null : value;
                                        page = 1;
                                      });
                                      load();
                                    },
                            ),
                          ),
                        const SizedBox(height: 12),
                      ],
                    ),
                  ),
                if (loading)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Semantics(
                        label: 'Đang tải dữ liệu học tập',
                        child: const Center(child: CircularProgressIndicator()),
                      ),
                    ),
                  )
                else if (error != null)
                  SliverToBoxAdapter(
                    child: _LearningError(error!, onRetry: load),
                  )
                else if (tab == 0 && overview != null)
                  SliverToBoxAdapter(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        ExpansionTile(
                          title: const Text('Từ khó'),
                          children: [
                            SizedBox(
                              height: MediaQuery.sizeOf(context).height * .65,
                              child: HardWordsSection(service: widget.service),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        _overview(overview!),
                      ],
                    ),
                  )
                else if (tab != 0) ...[
                  if ((tab == 1 ? topics.isEmpty : learners.isEmpty))
                    const SliverToBoxAdapter(
                      child: Padding(
                        padding: EdgeInsets.symmetric(vertical: 24),
                        child: Text(
                          'Chưa có kết quả phù hợp. Hãy thử từ khóa khác.',
                        ),
                      ),
                    ),
                  SliverList.builder(
                    itemCount: tab == 1 ? topics.length : learners.length,
                    itemBuilder: (context, i) => tab == 1
                        ? _topic(topics[i], write)
                        : _learner(learners[i]),
                  ),
                  SliverToBoxAdapter(child: _pagination()),
                ],
                const SliverToBoxAdapter(child: SizedBox(height: 24)),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _overview(AdminLearningOverview data) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      LayoutBuilder(
        builder: (context, box) {
          final single =
              box.maxWidth < 300 ||
              MediaQuery.textScalerOf(context).scale(1) >= 1.5;
          final width = single ? box.maxWidth : (box.maxWidth - 8) / 2;
          return Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final stat in [
                ('Học viên', '${data.learners}'),
                ('Hoạt động 7 ngày', '${data.activeLast7Days}'),
                ('Từ đã nhớ', '${data.wordsRemembered}'),
                ('Tỉ lệ đạt camera', _percent(data.cameraPassRate)),
                (
                  context.l10n.learnCameraNoCameraCount,
                  '${data.cameraNoCamera}',
                ),
                (
                  context.l10n.learnCameraPermissionDeniedCount,
                  '${data.cameraPermissionDenied}',
                ),
              ])
                SizedBox(
                  width: width,
                  child: AppCard(
                    padding: const EdgeInsets.all(12),
                    child: Semantics(
                      label: '${stat.$1}: ${stat.$2}',
                      excludeSemantics: true,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            stat.$2,
                            style: Theme.of(context).textTheme.headlineSmall,
                          ),
                          Text(stat.$1),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
      const SizedBox(height: 16),
      Semantics(
        header: true,
        child: Text(
          'Chủ đề được học nhiều',
          style: Theme.of(context).textTheme.titleMedium,
        ),
      ),
      const SizedBox(height: 8),
      if (data.topTopics.isEmpty) const Text('Chưa có lượt học chủ đề nào.'),
      for (final topic in data.topTopics)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: AppCard(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  topic.title,
                  style: Theme.of(context).textTheme.titleSmall,
                ),
                Text('${topic.learners} học viên'),
                _progress(topic.completionRate, topic.title),
              ],
            ),
          ),
        ),
    ],
  );

  Widget _topic(AdminLearningTopic topic, bool write) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: AppCard(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  topic.title,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              if (write)
                IconButton(
                  tooltip: 'Sửa ${topic.title}',
                  constraints: const BoxConstraints(
                    minWidth: 48,
                    minHeight: 48,
                  ),
                  onPressed: saving ? null : () => edit(topic),
                  icon: const Icon(Icons.edit_outlined),
                ),
            ],
          ),
          if (topic.description.isNotEmpty) Text(topic.description),
          const SizedBox(height: 6),
          Text(
            '${topic.wordCount} từ · ${topic.learners} học viên · Thứ tự ${topic.order}',
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: Chip(label: Text(topic.visible ? 'Hiển thị' : 'Đã ẩn')),
          ),
          _progress(topic.completionRate, topic.title),
          if (write) ...[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Hiển thị chủ đề'),
              subtitle: Text(topic.title),
              value: topic.visible,
              onChanged: saving
                  ? null
                  : (visible) =>
                        update(topic, status: visible ? 'PUBLISHED' : 'HIDDEN'),
            ),
            Wrap(
              spacing: 8,
              children: [
                Tooltip(
                  message: 'Đưa ${topic.title} lên',
                  child: OutlinedButton.icon(
                    style: _touchButton,
                    onPressed: saving || topics.indexOf(topic) == 0
                        ? null
                        : () => move(topic, -1),
                    icon: const Icon(Icons.arrow_upward, size: 18),
                    label: const Text('Lên'),
                  ),
                ),
                Tooltip(
                  message: 'Đưa ${topic.title} xuống',
                  child: OutlinedButton.icon(
                    style: _touchButton,
                    onPressed:
                        saving || topics.indexOf(topic) == topics.length - 1
                        ? null
                        : () => move(topic, 1),
                    icon: const Icon(Icons.arrow_downward, size: 18),
                    label: const Text('Xuống'),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    ),
  );

  Widget _learner(AdminLearningLearner learner) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: AppCard(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              CircleAvatar(
                child: Text(learner.displayName.characters.firstOrNull ?? '?'),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  learner.displayName,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
            ],
          ),
          if (learner.email != null) Text(learner.email!),
          Text(
            '${learner.wordsRemembered} từ đã nhớ · Chuỗi ${learner.streak} ngày',
          ),
          Text('${learner.topicsCompleted} chủ đề hoàn thành'),
          Text(
            'Hoạt động gần nhất: ${learner.lastActiveAt == null ? 'Chưa ghi nhận' : DateFormat('dd/MM/yyyy HH:mm').format(learner.lastActiveAt!.toLocal())}',
          ),
          TextButton.icon(
            style: _touchButton,
            onPressed: () {
              final auth = context.read<AuthProvider>();
              showModalBottomSheet<void>(
                context: context,
                isScrollControlled: true,
                useSafeArea: true,
                builder: (_) => _LearnerDetail(
                  service: widget.service,
                  learner: learner,
                  auth: auth,
                  epoch: auth.accountEpoch,
                ),
              );
            },
            icon: const Icon(Icons.insights_outlined),
            label: Text('Tiến độ ${learner.displayName}'),
          ),
        ],
      ),
    ),
  );

  Widget _pagination() {
    final pages = (total / AdminLearningService.pageSize).ceil().clamp(
      1,
      100000,
    );
    return Column(
      children: [
        Text('$total kết quả · Trang $page/$pages'),
        Wrap(
          spacing: 8,
          children: [
            TextButton(
              style: _touchButton,
              onPressed: page <= 1 || saving
                  ? null
                  : () {
                      setState(() => page--);
                      load();
                    },
              child: const Text('Trang trước'),
            ),
            TextButton(
              style: _touchButton,
              onPressed: page >= pages || saving
                  ? null
                  : () {
                      setState(() => page++);
                      load();
                    },
              child: const Text('Trang sau'),
            ),
          ],
        ),
      ],
    );
  }
}

final _touchButton = TextButton.styleFrom(minimumSize: const Size(48, 48));
String _percent(double value) => '${(value.clamp(0, 1) * 100).round()}%';
Widget _progress(double value, String title) => Padding(
  padding: const EdgeInsets.only(top: 8),
  child: Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text('Hoàn thành ${_percent(value)}'),
      const SizedBox(height: 6),
      LinearProgressIndicator(
        value: value.clamp(0, 1),
        minHeight: 6,
        semanticsLabel: 'Tiến độ $title',
        semanticsValue: _percent(value),
      ),
    ],
  ),
);

class _LearningError extends StatelessWidget {
  const _LearningError(this.message, {required this.onRetry});
  final String message;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 16),
    child: Column(
      children: [
        Semantics(liveRegion: true, child: Text(message)),
        TextButton.icon(
          style: _touchButton,
          onPressed: onRetry,
          icon: const Icon(Icons.refresh),
          label: const Text('Thử lại'),
        ),
      ],
    ),
  );
}

class _TopicEditor extends StatefulWidget {
  const _TopicEditor({
    required this.topic,
    required this.service,
    required this.auth,
    required this.epoch,
  });
  final AdminLearningTopic topic;
  final AdminLearningService service;
  final AuthProvider auth;
  final int epoch;
  @override
  State<_TopicEditor> createState() => _TopicEditorState();
}

class _TopicEditorState extends State<_TopicEditor> {
  final form = GlobalKey<FormState>();
  late final title = TextEditingController(text: widget.topic.title);
  late final description = TextEditingController(
    text: widget.topic.description,
  );
  bool saving = false;
  String? error;
  @override
  void dispose() {
    title.dispose();
    description.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate() ||
        saving ||
        !widget.auth.can('learning:write') ||
        widget.auth.accountEpoch != widget.epoch) {
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await widget.service.updateTopic(
        widget.topic.id,
        title: title.text.trim(),
        description: description.text.trim(),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = userError(
            failure,
            fallback: 'Chưa lưu được chủ đề. Vui lòng thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.auth,
    builder: (context, _) {
      final allowed =
          widget.auth.accountEpoch == widget.epoch &&
          widget.auth.can('learning:write');
      return SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            12,
            20,
            20 + MediaQuery.viewInsetsOf(context).bottom,
          ),
          child: SingleChildScrollView(
            child: Form(
              key: form,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Chỉnh sửa chủ đề',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                      ),
                      IconButton(
                        tooltip: 'Đóng chỉnh sửa',
                        constraints: const BoxConstraints(
                          minWidth: 48,
                          minHeight: 48,
                        ),
                        onPressed: saving ? null : () => Navigator.pop(context),
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                  if (!allowed)
                    const Text(
                      'Quyền chỉnh sửa đã thay đổi. Hãy đóng bảng này.',
                    )
                  else ...[
                    TextFormField(
                      controller: title,
                      enabled: !saving,
                      maxLength: 50,
                      decoration: const InputDecoration(
                        labelText: 'Tên chủ đề',
                      ),
                      validator: (text) => (text ?? '').trim().length < 2
                          ? 'Tên chủ đề cần ít nhất 2 ký tự.'
                          : null,
                    ),
                    TextFormField(
                      controller: description,
                      enabled: !saving,
                      maxLength: 500,
                      minLines: 2,
                      maxLines: 5,
                      decoration: const InputDecoration(labelText: 'Mô tả'),
                    ),
                    if (error != null)
                      Semantics(liveRegion: true, child: Text(error!)),
                    const SizedBox(height: 12),
                    FilledButton(
                      style: _touchButton,
                      onPressed: saving ? null : save,
                      child: Text(saving ? 'Đang lưu…' : 'Lưu thay đổi'),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}

class _LearnerDetail extends StatefulWidget {
  const _LearnerDetail({
    required this.service,
    required this.learner,
    required this.auth,
    required this.epoch,
  });
  final AdminLearningService service;
  final AdminLearningLearner learner;
  final AuthProvider auth;
  final int epoch;
  @override
  State<_LearnerDetail> createState() => _LearnerDetailState();
}

class _LearnerDetailState extends State<_LearnerDetail> {
  String? _revealedEmail;
  bool _revealing = false;
  String? _revealError;
  Future<void> _revealEmail() async {
    if (_revealing) return;
    setState(() {
      _revealing = true;
      _revealError = null;
    });
    try {
      final email = await widget.service.revealLearnerEmail(
        widget.learner.userId,
      );
      if (!mounted ||
          widget.auth.accountEpoch != widget.epoch ||
          !widget.auth.can('learning:read')) {
        return;
      }
      setState(() => _revealedEmail = email);
    } catch (error) {
      if (mounted && widget.auth.accountEpoch == widget.epoch) {
        setState(
          () => _revealError = userError(
            error,
            fallback: 'Không thể xem email. Vui lòng thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _revealing = false);
    }
  }

  late Future<AdminLearningDetail> detail = widget.service.learner(
    widget.learner.userId,
  );
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.auth,
    builder: (context, _) => SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * .8,
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Tiến độ học viên',
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  IconButton(
                    tooltip: 'Đóng tiến độ',
                    constraints: const BoxConstraints(
                      minWidth: 48,
                      minHeight: 48,
                    ),
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              if (widget.auth.accountEpoch != widget.epoch ||
                  !widget.auth.can('learning:read'))
                const Text('Bạn chưa có quyền xem tiến độ học viên.')
              else
                Expanded(
                  child: FutureBuilder<AdminLearningDetail>(
                    future: detail,
                    builder: (context, snapshot) {
                      if (snapshot.hasError) {
                        return _LearningError(
                          userError(
                            snapshot.error,
                            fallback: 'Chưa tải được tiến độ học viên.',
                          ),
                          onRetry: () => setState(
                            () => detail = widget.service.learner(
                              widget.learner.userId,
                            ),
                          ),
                        );
                      }
                      if (!snapshot.hasData) {
                        return const Center(
                          child: CircularProgressIndicator(
                            semanticsLabel: 'Đang tải tiến độ học viên',
                          ),
                        );
                      }
                      final data = snapshot.data!;
                      return ListView(
                        children: [
                          Text(data.learner.displayName),
                          if (data.learner.email != null)
                            Semantics(
                              liveRegion: true,
                              child: Text(
                                _revealedEmail ?? data.learner.email!,
                              ),
                            ),
                          if (data.learner.emailMasked &&
                              _revealedEmail == null)
                            TextButton(
                              style: TextButton.styleFrom(
                                minimumSize: const Size(48, 48),
                              ),
                              onPressed: _revealing ? null : _revealEmail,
                              child: Text(
                                _revealing
                                    ? 'Đang tải email…'
                                    : 'Xem email (có ghi nhật ký)',
                              ),
                            ),
                          if (_revealError != null)
                            Semantics(
                              liveRegion: true,
                              child: Text(_revealError!),
                            ),
                          if (data.topics.isEmpty)
                            const Text('Học viên chưa có tiến độ chủ đề.'),
                          for (final topic in data.topics)
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Text(topic.title),
                                  Text(
                                    '${topic.remembered}/${topic.wordCount} từ đã nhớ${topic.status == 'HIDDEN' ? ' · Chủ đề đã ẩn' : ''}',
                                  ),
                                  _progress(topic.progress, topic.title),
                                ],
                              ),
                            ),
                        ],
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
  );
}

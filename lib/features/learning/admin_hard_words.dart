import 'package:flutter/material.dart';

import '../../services/admin/admin_learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';

class HardWordsSection extends StatefulWidget {
  const HardWordsSection({super.key, required this.service});
  final AdminLearningService service;
  @override
  State<HardWordsSection> createState() => _HardWordsSectionState();
}

class _HardWordsSectionState extends State<HardWordsSection> {
  HardWordsPage? data;
  bool loading = true, failed = false;
  int page = 1, request = 0;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final ticket = ++request;
    setState(() {
      loading = true;
      failed = false;
    });
    try {
      final result = await widget.service.hardWords(page: page);
      if (mounted && ticket == request) setState(() => data = result);
    } catch (_) {
      if (mounted && ticket == request) setState(() => failed = true);
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  String reason(String raw) => switch (raw) {
    'NO_HANDS' => 'Không thấy bàn tay',
    'LOW_LIGHT' => 'Thiếu sáng',
    'TOO_DARK' => 'Thiếu sáng',
    'BLUR' || 'BLURRY' => 'Hình ảnh bị mờ',
    'OUT_OF_FRAME' => 'Bàn tay ngoài khung hình',
    'LOW_CONFIDENCE' => 'Chưa nhận diện rõ',
    _ => 'Lý do khác',
  };
  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: load,
    child: ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(vertical: 12),
      children: [
        if (loading)
          const Center(
            child: CircularProgressIndicator(semanticsLabel: 'Đang tải từ khó'),
          )
        else if (failed)
          NotebookError(
            onRetry: load,
            message: 'Chưa tải được danh sách từ khó.',
          )
        else if (data != null) ...[
          if (data!.items.isEmpty) const Text('Chưa có dữ liệu từ khó.'),
          for (final row in data!.items)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      row['word'] as String,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    Text('Chủ đề: ${row['topicTitle']}'),
                    const SizedBox(height: 8),
                    Text(
                      'Tỷ lệ sai: ${((row['wrongRate'] as num) * 100).round()}% · ${row['wrong']}/${row['attempts']} lượt',
                    ),
                    Text(
                      'Camera thất bại: ${((row['cameraFailureRate'] as num) * 100).round()}% · ${row['cameraFailures']}/${row['cameraAttempts']} lượt',
                    ),
                    const SizedBox(height: 8),
                    if ((row['topCameraReasons'] as List).isEmpty)
                      const Text('Chưa ghi nhận lý do camera thất bại.'),
                    for (final item in row['topCameraReasons'] as List)
                      Text(
                        '${reason(item['reason'] as String)}: ${item['count']} lượt',
                      ),
                  ],
                ),
              ),
            ),
          NotebookPager(
            page: page,
            pages: data!.pagination.totalPages,
            onPage: (value) {
              page = value;
              load();
            },
          ),
        ],
      ],
    ),
  );
}

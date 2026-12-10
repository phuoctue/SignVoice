import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../core/app_state.dart';
import '../../widgets/ui.dart';

const retentionRules =
    'Một ngày học từ hoặc ôn từ/câu được tính vào chuỗi. Ôn câu không tính vào điều kiện nhận thưởng; phần thưởng vẫn dựa trên hoạt động từ. Hôm nay chưa học vẫn giữ chuỗi đến hết ngày; nghỉ trọn một ngày thì bắt đầu lại. Không có đóng băng chuỗi.';
const weeklyMinutesCopy =
    'Tuần từ thứ Hai đến Chủ nhật. Phút học là số phút có hoạt động được máy chủ ghi nhận, không phải thời gian mở ứng dụng.';
const quietHoursCopy =
    'Giờ yên tĩnh: 22:00–08:00. Không nhắc khi đã hoàn thành mục tiêu hôm nay.';

class RetentionSummary extends StatelessWidget {
  const RetentionSummary({super.key, required this.data, this.onEdit});
  final Map data;
  final VoidCallback? onEdit;
  @override
  Widget build(BuildContext context) {
    final weekly = data['weekly'] as Map? ?? {};
    final streak = data['streak'] as Map? ?? {};
    final done = (weekly['done'] as num? ?? 0).toInt();
    final target = (weekly['target'] as num? ?? 35).toInt();
    final ratio = target > 0 ? (done / target).clamp(0.0, 1.0) : 0.0;
    final unit = weekly['unit'] == 'minutes'
        ? context.l10n.learnMinutes
        : context.l10n.learnWords;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            SizedBox(
              width: 48,
              height: 48,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  SizedBox.expand(
                    child: CircularProgressIndicator(
                      value: ratio,
                      semanticsLabel: context.l10n.learnWeeklyGoalP0P1P2(
                        done,
                        target,
                        unit,
                      ),
                      semanticsValue: '${(ratio * 100).round()}%',
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.all(8),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text('${(ratio * 100).round()}%', maxLines: 1),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    context.l10n.learnWeeklyGoal,
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Text(
                    context.l10n.learnP0P1P2P3DayStreak(
                      done,
                      target,
                      unit,
                      streak['days'] ?? 0,
                    ),
                  ),
                ],
              ),
            ),
            if (onEdit != null)
              TextButton(
                onPressed: onEdit,
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                child: Text(context.l10n.learnEditVariant2),
              ),
          ],
        ),
        if (streak['milestone'] != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Semantics(
              liveRegion: true,
              child: Text(
                context.l10n.learnYouStudiedForP0DaysInA(streak['milestone']),
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ),
        if (ratio == 1) Text(context.l10n.learnYouCompletedYourWeeklyGoal),
      ],
    );
  }
}

class RetentionSettings extends StatefulWidget {
  const RetentionSettings({super.key});
  @override
  State<RetentionSettings> createState() => _RetentionSettingsState();
}

class _RetentionSettingsState extends State<RetentionSettings> {
  Map? data;
  final target = TextEditingController();
  String unit = 'words';
  String? message;
  bool started = false, busy = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!started) {
      started = true;
      load();
    }
  }

  Future<void> load() async {
    final state = AppScope.of(context),
        epoch = AppScope.of(context).accountEpoch;
    try {
      final response = await state.service!.api.get('/learning/retention');
      if (!mounted || !state.isCurrent(epoch)) return;
      setState(() {
        data = response['data'] as Map;
        final weekly = data!['weekly'] as Map;
        unit = '${weekly['unit']}';
        target.text = '${weekly['target']}';
        message = null;
      });
    } catch (_) {
      if (mounted && state.isCurrent(epoch)) {
        setState(
          () => message = context.l10n.learnUnableToLoadTheWeeklyGoalPlease,
        );
      }
    }
  }

  Future<void> save() async {
    final amount = int.tryParse(target.text);
    if (amount == null || amount < 1 || amount > 2000) {
      setState(() => message = context.l10n.learnChooseAGoalFrom1To2000);
      return;
    }
    final state = AppScope.of(context),
        epoch = AppScope.of(context).accountEpoch;
    setState(() => busy = true);
    try {
      await state.service!.api.patch(
        '/learning/weekly-goal',
        body: {'unit': unit, 'target': amount},
      );
      if (!mounted || !state.isCurrent(epoch)) return;
      await load();
      if (mounted && state.isCurrent(epoch)) {
        setState(() => message = context.l10n.learnWeeklyGoalSaved);
      }
    } catch (_) {
      if (mounted && state.isCurrent(epoch)) {
        setState(() => message = context.l10n.learnUnableToSavePleaseTryAgain);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  void dispose() {
    target.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AppCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (data != null) ...[
          RetentionSummary(data: data!),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            initialValue: unit,
            decoration: InputDecoration(
              labelText: context.l10n.learnWeeklyGoalUnit,
            ),
            items: [
              DropdownMenuItem(
                value: 'words',
                child: Text(context.l10n.learnWordsVariant2),
              ),
              DropdownMenuItem(
                value: 'minutes',
                child: Text(context.l10n.learnMinutesVariant2),
              ),
            ],
            onChanged: busy ? null : (value) => setState(() => unit = value!),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: target,
            enabled: !busy,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              labelText: context.l10n.learnWeeklyGoal,
              helperText: context.l10n.learnFrom1To2000,
            ),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: busy ? null : save,
            child: Text(
              busy
                  ? context.l10n.learnSaving
                  : context.l10n.learnSaveWeeklyGoal,
            ),
          ),
        ] else
          TextButton(
            onPressed: load,
            child: Text(context.l10n.learnLoadWeeklyGoal),
          ),
        if (message != null) Semantics(liveRegion: true, child: Text(message!)),
        const SizedBox(height: 12),
        Text(context.l10n.learnChooseAWeeklyNumberOfWordsOr),
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          title: Text(context.l10n.learnDetails),
          leading: Icon(Icons.info_outline),
          children: [
            Text(context.l10n.learnTheWeekRunsFromMondayToSunday),
            SizedBox(height: 8),
            Text(context.l10n.learnADayStudyingWordsOrReviewingWords),
          ],
        ),
      ],
    ),
  );
}

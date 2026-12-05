import 'package:flutter/material.dart';

import '../../core/app_state.dart';
import '../../widgets/user_avatar.dart';

class AvatarRewardPicker extends StatefulWidget {
  const AvatarRewardPicker({super.key});
  @override
  State<AvatarRewardPicker> createState() => _AvatarRewardPickerState();
}

class _AvatarRewardPickerState extends State<AvatarRewardPicker> {
  Map? data;
  int? epoch;
  bool busy = false;
  String? error;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = AppScope.of(context);
    if (epoch != state.accountEpoch) {
      epoch = state.accountEpoch;
      data = null;
      load();
    }
  }

  Future<void> load() async {
    final state = AppScope.of(context), owner = stateEpoch;
    try {
      final result = await state.service!.api.get('/rewards');
      if (mounted && state.isCurrent(owner)) {
        setState(() => data = result['data'] as Map?);
      }
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => error = 'Chưa tải được ảnh đại diện.');
      }
    }
  }

  int get stateEpoch => epoch!;
  Future<void> select(String key) async {
    final state = AppScope.of(context), owner = state.accountEpoch;
    setState(() => busy = true);
    try {
      final saved = await state.saveSettings({'avatarPicture': key});
      if (!saved) throw StateError('save');
      if (!mounted || !state.isCurrent(owner)) return;
      await state.loadRewardEquipment();
      await load();
    } catch (_) {
      if (mounted && state.isCurrent(owner)) {
        setState(() => error = 'Chưa đổi được ảnh. Hãy thử lại.');
      }
    } finally {
      if (mounted && state.isCurrent(owner)) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final grants = ((data?['grants'] as List?) ?? []).whereType<Map>();
    final pictures = ((data?['catalog'] as List?) ?? []).whereType<Map>().where(
      (r) => r['kind'] == 'AVATAR_PICTURE',
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Ảnh đại diện đã nhận',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final picture in pictures)
              Builder(
                builder: (context) {
                  final grant = grants
                      .where((g) => g['definitionId'] == picture['_id'])
                      .firstOrNull;
                  return SizedBox(
                    width: 140,
                    child: OutlinedButton(
                      onPressed: grant == null || busy
                          ? null
                          : () => select('${picture['avatarKey']}'),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Column(
                          children: [
                            Opacity(
                              opacity: grant == null ? 0.35 : 1.0,
                              child: ColorFiltered(
                                colorFilter: ColorFilter.mode(
                                  grant == null
                                      ? Colors.grey
                                      : Colors.transparent,
                                  grant == null
                                      ? BlendMode.saturation
                                      : BlendMode.dst,
                                ),
                                child: RewardAvatarPicture(
                                  avatarKey: '${picture['avatarKey']}',
                                ),
                              ),
                            ),
                            Text(
                              '${picture['name']}${grant?['equipped'] == true ? ' ✓' : ''}',
                              textAlign: TextAlign.center,
                            ),
                            Text(
                              grant == null
                                  ? '${picture['description']}'
                                  : 'Đã nhận',
                              textAlign: TextAlign.center,
                            ),
                            Text(
                              [
                                'Thường',
                                'Hiếm',
                                'Sử thi',
                                'Huyền thoại',
                              ][((int.tryParse(
                                                '${picture['avatarKey']}'
                                                    .split('-')
                                                    .last,
                                              ) ??
                                              1) -
                                          1)
                                      .clamp(0, 23) ~/
                                  6],
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
          ],
        ),
        TextButton(
          onPressed: busy ? null : () => select(''),
          child: const Text('Dùng màu đại diện mặc định'),
        ),
        if (error != null) Semantics(liveRegion: true, child: Text(error!)),
      ],
    );
  }
}

import 'package:flutter/material.dart';

import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../widgets/ui.dart';

enum CommunicationMode { signToSpeech, speechToSign }

class CommunicationModeSwitch extends StatelessWidget {
  const CommunicationModeSwitch({
    super.key,
    required this.active,
    required this.onChanged,
  });

  final CommunicationMode active;
  final ValueChanged<CommunicationMode> onChanged;

  static const _activeTeal = Color(0xFF0F766E);

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final trackColor = dark
        ? scheme.surfaceContainerHighest.withValues(alpha: 0.65)
        : scheme.surfaceContainerLow;

    Widget segment({
      required CommunicationMode mode,
      required Key buttonKey,
      required IconData icon,
      required String label,
      required Color activeColor,
    }) {
      final selected = active == mode;
      final fg = selected ? Colors.white : scheme.onSurface;
      return Expanded(
        child: Semantics(
          button: true,
          selected: selected,
          label: label,
          child: Material(
            key: buttonKey,
            color: selected ? activeColor : Colors.transparent,
            borderRadius: BorderRadius.circular(11),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: selected ? null : () => onChanged(mode),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 9),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      icon,
                      size: 16,
                      color: selected
                          ? Colors.white
                          : (mode == CommunicationMode.speechToSign
                                ? AppColors.teal
                                : scheme.primary),
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        label,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 13,
                          height: 1.2,
                          fontWeight: FontWeight.w700,
                          color: fg,
                        ),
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

    return Container(
      key: const ValueKey('communication-mode-switch'),
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: trackColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Row(
        children: [
          segment(
            mode: CommunicationMode.signToSpeech,
            buttonKey: const ValueKey('comm-mode-sign-to-speech'),
            icon: Icons.videocam_outlined,
            label: 'Ký hiệu → Giọng nói',
            activeColor: AppColors.blue,
          ),
          const SizedBox(width: 4),
          segment(
            mode: CommunicationMode.speechToSign,
            buttonKey: const ValueKey('comm-mode-speech-to-sign'),
            icon: Icons.mic_none,
            label: 'Giọng nói → Ký hiệu',
            activeColor: _activeTeal,
          ),
        ],
      ),
    );
  }
}

class CommunicationHub extends StatelessWidget {
  const CommunicationHub({super.key});
  @override
  Widget build(BuildContext context) => AppPage(
    title: 'Giao tiếp',
    showBack: false,
    contentMaxWidth: 1080,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Heading('Bạn muốn giao tiếp theo cách nào?', size: 24),
        const SizedBox(height: 8),
        const BodyText(
          'Chọn công cụ phù hợp. Camera và microphone chỉ bật khi bạn cho phép.',
        ),
        const SizedBox(height: 16),
        CommunicationModeSwitch(
          active: CommunicationMode.signToSpeech,
          onChanged: (mode) => openScreen(
            context,
            mode == CommunicationMode.signToSpeech ? 'S10' : 'S15',
          ),
        ),
        const SizedBox(height: 20),
        AdaptiveCardGrid(
          children: [
            for (final item in <(String, String, IconData, String)>[
              (
                'Ký hiệu → Giọng nói',
                'Dùng camera nhận diện ký hiệu và chuyển thành lời nói.',
                Icons.back_hand_outlined,
                '/sign-to-speech',
              ),
              (
                'Giọng nói → Ký hiệu',
                'Nói hoặc nhập văn bản để xem ký hiệu tương ứng.',
                Icons.mic_none,
                '/speech-to-sign',
              ),
            ])
              AppCard(
                onTap: () => openScreen(context, item.$4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      item.$3,
                      size: 32,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    const SizedBox(height: 14),
                    Heading(item.$1, size: 19),
                    const SizedBox(height: 8),
                    BodyText(item.$2),
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      onPressed: () => openScreen(context, item.$4),
                      icon: const Icon(Icons.arrow_forward, size: 18),
                      iconAlignment: IconAlignment.end,
                      label: const Text('Bắt đầu'),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ],
    ),
  );
}

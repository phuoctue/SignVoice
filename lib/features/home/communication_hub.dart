import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../core/app_theme_models.dart';
import '../../core/navigation.dart';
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

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final stack = textScale >= 1.35;
    final trackColor = dark
        ? scheme.surfaceContainerHighest.withValues(alpha: 0.65)
        : scheme.surfaceContainerLow;
    final trackBlend = Color.alphaBlend(trackColor, scheme.surface);

    Widget segment({
      required CommunicationMode mode,
      required Key buttonKey,
      required IconData icon,
      required String label,
      required Color activeColor,
      required Color activeForeground,
    }) {
      final selected = active == mode;
      final fg = selected ? activeForeground : scheme.onSurface;
      final inactiveIcon = accessibleColorOn(
        activeColor,
        trackBlend,
        fallback: scheme.onSurface,
      );
      final labelWidget = Text(
        label,
        maxLines: stack ? 2 : 1,
        overflow: TextOverflow.ellipsis,
        textAlign: TextAlign.center,
        style: TextStyle(
          fontSize: stack ? 13 : 12.5,
          letterSpacing: stack ? 0 : -0.1,
          height: 1.2,
          fontWeight: FontWeight.w700,
          color: fg,
        ),
      );
      final pill = Semantics(
        container: true,
        button: true,
        selected: selected,
        child: Material(
          key: buttonKey,
          color: selected ? activeColor : Colors.transparent,
          borderRadius: BorderRadius.circular(11),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: selected ? null : () => onChanged(mode),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: EdgeInsets.symmetric(
                  horizontal: stack ? 12 : 6,
                  vertical: 8,
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      icon,
                      size: stack ? 17 : 15,
                      color: selected ? activeForeground : inactiveIcon,
                    ),
                    SizedBox(width: stack ? 6 : 4),
                    if (stack)
                      Flexible(child: labelWidget)
                    else
                      Flexible(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: labelWidget,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      return stack ? pill : Expanded(child: pill);
    }

    final signSegment = segment(
      mode: CommunicationMode.signToSpeech,
      buttonKey: const ValueKey('comm-mode-sign-to-speech'),
      icon: Icons.videocam_outlined,
      label: context.l10n.restSignSpeech,
      activeColor: scheme.primary,
      activeForeground: scheme.onPrimary,
    );
    final speechSegment = segment(
      mode: CommunicationMode.speechToSign,
      buttonKey: const ValueKey('comm-mode-speech-to-sign'),
      icon: Icons.mic_none,
      label: context.l10n.restSpeechSign,
      activeColor: scheme.secondary,
      activeForeground: scheme.onSecondary,
    );

    return Container(
      key: const ValueKey('communication-mode-switch'),
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: trackColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: stack
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                signSegment,
                const SizedBox(height: 4),
                speechSegment,
              ],
            )
          : Row(
              children: [
                signSegment,
                const SizedBox(width: 4),
                speechSegment,
              ],
            ),
    );
  }
}

class CommunicationHub extends StatelessWidget {
  const CommunicationHub({super.key});
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AppPage(
      title: context.l10n.restCommunicate,
      showBack: false,
      contentMaxWidth: 1080,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Heading(context.l10n.restHowWouldYouLikeToCommunicate, size: 24),
          const SizedBox(height: 8),
          BodyText(context.l10n.restChooseAToolYourCameraAndMicrophoneTurn),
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
              for (final item in <(String, String, IconData, String, bool)>[
                (
                  context.l10n.restSignSpeech,
                  context.l10n.restUseTheCameraToRecognizeSignsAndTurn,
                  Icons.back_hand_outlined,
                  '/sign-to-speech',
                  true,
                ),
                (
                  context.l10n.restSpeechSign,
                  context.l10n.restSpeakOrTypeVietnameseToSeeTheCorresponding,
                  Icons.mic_none,
                  '/speech-to-sign',
                  false,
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
                        color: item.$5 ? scheme.primary : scheme.secondary,
                      ),
                      const SizedBox(height: 14),
                      Heading(item.$1, size: 19),
                      const SizedBox(height: 8),
                      BodyText(item.$2),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        style: item.$5
                            ? null
                            : FilledButton.styleFrom(
                                backgroundColor: scheme.secondary,
                                foregroundColor: scheme.onSecondary,
                              ),
                        onPressed: () => openScreen(context, item.$4),
                        icon: const Icon(Icons.arrow_forward, size: 18),
                        iconAlignment: IconAlignment.end,
                        label: Text(context.l10n.learnStart),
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
}

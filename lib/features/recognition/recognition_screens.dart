import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../l10n/l10n.dart';
import '../../widgets/ui.dart';
import '../../services/sign_ai/speech_output.dart';
import '../../services/sign_ai/speech_input.dart';
import '../speech/speech_screens.dart';
import 'live_camera_screen.dart';

class PermissionScreen extends StatelessWidget {
  const PermissionScreen({super.key, required this.camera, this.input});
  final bool camera;
  final SpeechInput? input;

  @override
  Widget build(BuildContext context) {
    if (camera) return const LiveCameraScreen();
    return SpeechCaptureScreen(input: input);
  }
}

class CameraScreen extends StatefulWidget {
  const CameraScreen({super.key, this.status = 0});
  // 0: sẵn sàng, 1: thành công, 2: thất bại.
  final int status;
  @override
  State<CameraScreen> createState() => _CameraScreenState();
}

class _CameraScreenState extends State<CameraScreen> {
  int errorType = 0;
  static const errors = [
    'Không thấy tay',
    'Nhiều bàn tay',
    'Ánh sáng yếu',
    'Ký hiệu chưa hỗ trợ',
  ];
  static const tips = [
    'Đưa một bàn tay vào khung hình.',
    'Chỉ đặt một bàn tay trong khung.',
    'Di chuyển đến nơi có ánh sáng tốt hơn.',
    'Ký hiệu này chưa có trong dữ liệu demo.',
  ];
  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final statusColor = widget.status == 1
        ? AppColors.green
        : widget.status == 2
        ? AppColors.red
        : Colors.white54;
    return Scaffold(
      backgroundColor: const Color(0xFF111827),
      appBar: AppBar(
        backgroundColor: const Color(0xFF111827),
        foregroundColor: Colors.white,
        title: const Text('Nhận diện ký hiệu'),
        leading: IconButton(
          tooltip: 'Quay lại',
          onPressed: () => backOrHome(context),
          icon: const Icon(Icons.chevron_left),
        ),
        actions: [
          IconButton(
            tooltip: 'Hướng dẫn',
            icon: const Icon(Icons.help_outline),
            onPressed: () => toast(
              context,
              'Đưa một bàn tay vào khung, giữ ổn định và đủ sáng.',
            ),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Container(
                  width: double.infinity,
                  decoration: BoxDecoration(
                    color: const Color(0xFF1F2937),
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(color: statusColor, width: 2),
                  ),
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.back_hand_outlined,
                            size: 76,
                            color: Colors.white.withAlpha(95),
                          ),
                          const SizedBox(height: 18),
                          const Padding(
                            padding: EdgeInsets.all(16),
                            child: Text(
                              'Đưa một bàn tay vào khung hình',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                color: Colors.white70,
                                fontSize: 14,
                              ),
                            ),
                          ),
                        ],
                      ),
                      Positioned(
                        top: 14,
                        left: 14,
                        right: 14,
                        child: Row(
                          children: [
                            SignVoiceBadge(
                              widget.status == 1
                                  ? 'Nhận diện thành công'
                                  : widget.status == 2
                                  ? errors[errorType]
                                  : 'Camera demo',
                              color: widget.status == 0
                                  ? Theme.of(context).colorScheme.secondary
                                  : statusColor,
                            ),
                          ],
                        ),
                      ),
                      const Positioned(
                        bottom: 16,
                        child: Text(
                          'Khung xem trước mô phỏng',
                          style: TextStyle(color: Colors.white54, fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            Flexible(
              flex: 0,
              child: Container(
                constraints: BoxConstraints(
                  maxHeight: MediaQuery.of(context).size.height * .58,
                ),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.surface,
                  borderRadius: const BorderRadius.vertical(
                    top: Radius.circular(28),
                  ),
                ),
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (widget.status == 0) ...[
                        const AppCard(
                          child: BodyText(
                            'Kết quả sẽ hiển thị ở đây...',
                            center: true,
                          ),
                        ),
                        const SizedBox(height: 14),
                        const BodyText(
                          'Giữ tay ổn định để ứng dụng nhận diện.',
                          center: true,
                        ),
                        const SizedBox(height: 16),
                        Row(
                          children: [
                            Expanded(
                              child: AppButton(
                                'Demo thành công',
                                compact: true,
                                secondary: true,
                                onPressed: () =>
                                    openScreen(context, 'S11', replace: true),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: AppButton(
                                'Demo thất bại',
                                compact: true,
                                secondary: true,
                                color: AppColors.red,
                                onPressed: () =>
                                    openScreen(context, 'S12', replace: true),
                              ),
                            ),
                          ],
                        ),
                      ] else if (widget.status == 1) ...[
                        AppCard(
                          borderColor: AppColors.green.withAlpha(100),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const SignVoiceBadge(
                                'Kết quả mô phỏng • 96%',
                                color: AppColors.green,
                              ),
                              const SizedBox(height: 12),
                              Heading(state.detectedSign, size: 28),
                              const SizedBox(height: 14),
                              const LinearProgressIndicator(
                                value: .96,
                                color: AppColors.green,
                                backgroundColor: Color(0xFFE2E8F0),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: state.detectedSign,
                          decoration: const InputDecoration(
                            labelText: 'Đổi ký hiệu demo',
                          ),
                          items: signs
                              .map(
                                (s) => DropdownMenuItem(
                                  value: s.name,
                                  child: Text(s.name),
                                ),
                              )
                              .toList(),
                          onChanged: (v) {
                            if (v != null) {
                              state.update(() => state.detectedSign = v);
                            }
                          },
                        ),
                        const SizedBox(height: 16),
                        AppButton(
                          'Thêm vào câu',
                          icon: Icons.add,
                          onPressed: () {
                            state.addWord(state.detectedSign);
                            openScreen(
                              context,
                              state.autoSpeak ? 'S14' : 'S13',
                            );
                          },
                        ),
                        TextButton(
                          onPressed: () =>
                              openScreen(context, 'S10', replace: true),
                          child: const Text('Nhận diện tiếp'),
                        ),
                      ] else ...[
                        Notice(
                          tips[errorType],
                          color: AppColors.red,
                          icon: Icons.error_outline,
                        ),
                        const SizedBox(height: 14),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: List.generate(
                            errors.length,
                            (i) => ChoiceChip(
                              label: Text(errors[i]),
                              selected: errorType == i,
                              onSelected: (_) => setState(() => errorType = i),
                            ),
                          ),
                        ),
                        const SizedBox(height: 16),
                        AppButton(
                          'Thử lại',
                          icon: Icons.refresh,
                          onPressed: () =>
                              openScreen(context, 'S10', replace: true),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class SentenceScreen extends StatelessWidget {
  const SentenceScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return AppPage(
      title: 'Tạo câu',
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          AppButton(
            'Phát giọng nói',
            icon: Icons.volume_up_outlined,
            onPressed: state.sentence.isEmpty
                ? null
                : () => openScreen(context, 'S14'),
          ),
          const SizedBox(height: 10),
          AppButton(
            'Lưu lịch sử',
            secondary: true,
            icon: Icons.save_outlined,
            onPressed: state.sentence.isEmpty
                ? null
                : () async {
                    if (state.guest) {
                      openScreen(context, 'S06');
                      return;
                    }
                    final success = await state.saveConversation(
                      state.sentenceText,
                      ConversationDirection.signToSpeech,
                    );
                    if (!context.mounted) return;
                    if (success) {
                      openScreen(context, 'SS03');
                    } else {
                      toast(
                        context,
                        state.error ?? 'Không lưu được hội thoại.',
                      );
                    }
                  },
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppCard(
            borderColor: Theme.of(context).colorScheme.primary.withAlpha(90),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (state.sentence.isEmpty)
                  const EmptyView(
                    title: 'Chưa có từ trong câu',
                    description: 'Nhận diện ký hiệu hoặc chỉnh sửa để tạo câu.',
                    icon: Icons.back_hand_outlined,
                  )
                else ...[
                  Heading(state.sentenceText, size: 26),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: List.generate(
                      state.sentence.length,
                      (i) => InputChip(
                        label: Text(state.sentence[i]),
                        onDeleted: () =>
                            state.update(() => state.sentence.removeAt(i)),
                        backgroundColor: Theme.of(
                          context,
                        ).colorScheme.primaryContainer,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 18),
          AppButton(
            'Thêm từ',
            icon: Icons.add,
            outlined: true,
            onPressed: () async {
              final word = await editText(
                context,
                title: 'Thêm từ vào câu',
                initial: '',
              );
              if (!context.mounted || word == null) return;
              state.addWord(word);
            },
          ),
          const SizedBox(height: 6),
          TextButton.icon(
            icon: const Icon(Icons.videocam_outlined),
            label: const Text('Nhận diện tiếp'),
            onPressed: () => openScreen(context, 'S10'),
          ),
          const SizedBox(height: 10),
          AppButton(
            'Xóa từ cuối',
            icon: Icons.backspace_outlined,
            secondary: true,
            onPressed: state.sentence.isEmpty
                ? null
                : () => state.update(() => state.sentence.removeLast()),
          ),
          const SizedBox(height: 10),
          AppButton(
            'Chỉnh sửa câu',
            icon: Icons.edit_outlined,
            secondary: true,
            onPressed: () async {
              final text = await editText(
                context,
                title: 'Chỉnh sửa câu',
                initial: state.sentence.join(' '),
              );
              if (context.mounted && text != null) {
                state.update(() {
                  state.sentence.clear();
                  if (text.isNotEmpty) {
                    state.sentence.add(text.replaceFirst(RegExp(r'\.$'), ''));
                  }
                });
              }
            },
          ),
          const SizedBox(height: 10),
          AppButton(
            'Xóa tất cả',
            icon: Icons.delete_outline,
            color: AppColors.red,
            secondary: true,
            onPressed: state.sentence.isEmpty
                ? null
                : () => state.update(() => state.sentence.clear()),
          ),
        ],
      ),
    );
  }
}

class VoicePlaybackScreen extends StatefulWidget {
  const VoicePlaybackScreen({super.key});
  @override
  State<VoicePlaybackScreen> createState() => _VoicePlaybackScreenState();
}

class _VoicePlaybackScreenState extends State<VoicePlaybackScreen>
    with WidgetsBindingObserver {
  bool playing = false;
  final speech = SpeechOutput();
  String? speechError;
  bool needsVoice = false;
  int playbackGeneration = 0;
  bool checkingVoice = false, _returningFromSettings = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _returningFromSettings) {
      _returningFromSettings = false;
      unawaited(checkVoice());
    }
    if (state == AppLifecycleState.paused) unawaited(stopPlayback());
  }

  Future<void> checkVoice() async {
    if (checkingVoice || playing) return;
    final generation = ++playbackGeneration;
    setState(() => checkingVoice = true);
    try {
      final language = AppScope.of(context).speechLanguage;
      final available = await speech.refreshVoice(language);
      if (!mounted || generation != playbackGeneration) return;
      final l10n = context.l10n;
      final name = l10n.voiceName(language);
      setState(() {
        needsVoice = !available;
        speechError = available
            ? l10n.voiceReady(name)
            : l10n.voiceMissing(name);
      });
    } catch (_) {
      if (mounted && generation == playbackGeneration) {
        setState(
          () => speechError = 'Chưa kiểm tra được bộ đọc. Bấm Phát để thử lại.',
        );
      }
    } finally {
      if (mounted) setState(() => checkingVoice = false);
    }
  }

  Future<void> play() async {
    if (checkingVoice) return;
    final state = AppScope.of(context);
    if (state.sentenceText.isEmpty) {
      return;
    }
    final generation = ++playbackGeneration;
    setState(() {
      playing = true;
      speechError = null;
      needsVoice = false;
    });
    try {
      await speech.speak(
        state.sentenceText,
        language: state.speechLanguage,
        speed: state.speechSpeed,
        pitch: state.speechPitch,
      );
    } catch (error) {
      if (mounted && generation == playbackGeneration) {
        setState(() {
          needsVoice = error is MissingVoiceException;
          final l10n = context.l10n;
          speechError = needsVoice
              ? l10n.voiceMissing(l10n.voiceName(state.speechLanguage))
              : l10n.commVoiceUnavailable;
        });
      }
    } finally {
      if (mounted && generation == playbackGeneration) {
        setState(() => playing = false);
      }
    }
  }

  Future<void> stopPlayback() async {
    playbackGeneration++;
    await speech.stop();
    if (mounted) setState(() => playing = false);
  }

  Future<void> installVoice() async {
    _returningFromSettings = true;
    final opened = await speech.openVoiceSettings();
    if (mounted && !opened) {
      toast(
        context,
        context.l10n.voiceSettingsPath,
      );
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    playbackGeneration++;
    speech.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final l10n = context.l10n;
    final voice = l10n.voiceName(state.speechLanguage);
    return AppPage(
      title: 'Phát giọng nói',
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          AppButton(
            'Lưu vào lịch sử',
            secondary: true,
            icon: Icons.save_outlined,
            onPressed: state.sentence.isEmpty
                ? null
                : () async {
                    if (state.guest) {
                      openScreen(context, 'S06');
                      return;
                    }
                    final success = await state.saveConversation(
                      state.sentenceText,
                      ConversationDirection.signToSpeech,
                    );
                    if (!context.mounted) return;
                    if (success) {
                      openScreen(context, 'SS03');
                    } else {
                      toast(
                        context,
                        state.error ?? 'Không lưu được hội thoại.',
                      );
                    }
                  },
          ),
          TextButton(
            onPressed: () => backOrHome(context),
            child: const Text('Quay lại chỉnh sửa'),
          ),
        ],
      ),
      child: Column(
        children: [
          const SizedBox(height: 24),
          PulseOrb(
            icon: Icons.volume_up_outlined,
            color: Theme.of(context).colorScheme.primary,
            animate: playing,
            label: playing ? 'Dừng đọc' : 'Phát giọng nói',
            onTap: state.sentence.isEmpty
                ? null
                : () => playing ? stopPlayback() : play(),
          ),
          BodyText(
            playing ? l10n.voiceReading(voice) : 'Bấm Phát để đọc văn bản',
            center: true,
          ),
          const SizedBox(height: 18),
          Heading(
            state.sentenceText.isEmpty
                ? 'Chưa có nội dung để đọc.'
                : state.sentenceText,
            size: 28,
            center: true,
          ),
          const SizedBox(height: 24),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              IconButton.filled(
                tooltip: playing ? 'Dừng đọc' : 'Phát',
                iconSize: 32,
                onPressed: state.sentence.isEmpty
                    ? null
                    : () async {
                        if (playing) {
                          await stopPlayback();
                        } else {
                          await play();
                        }
                      },
                icon: Icon(playing ? Icons.stop : Icons.play_arrow),
              ),
              const SizedBox(width: 16),
              IconButton.outlined(
                tooltip: 'Phát lại',
                iconSize: 30,
                onPressed: state.sentence.isEmpty ? null : play,
                icon: const Icon(Icons.replay),
              ),
            ],
          ),
          const SizedBox(height: 28),
          Notice(
            speechError ?? l10n.voiceDevice(voice),
          ),
          if (needsVoice && speech.canOpenVoiceSettings) ...[
            const SizedBox(height: 12),
            AppButton(
              l10n.voiceInstall(voice),
              icon: Icons.download_outlined,
              onPressed: installVoice,
            ),
            TextButton(
              onPressed: checkingVoice ? null : checkVoice,
              child: Text(
                checkingVoice
                    ? 'Đang kiểm tra giọng…'
                    : 'Kiểm tra lại giọng đã cài',
              ),
            ),
          ],
        ],
      ),
    );
  }
}

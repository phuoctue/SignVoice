import '../../l10n/localized_error.dart';
import '../../l10n/l10n.dart';

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_state.dart';
import '../../core/navigation.dart';
import '../../core/theme.dart';
import '../../services/sign_ai/speech_input.dart';
import '../../widgets/ui.dart';
import '../home/communication_hub.dart';
import 'sign_sequence_panel.dart';

const _maxSpeechTextLength = 2000;
const _tealAction = Color(0xFF0F766E);

String microphoneRecoveryMessage(String error, {String locale = 'vi'}) {
  final copy = lookupAppLocalizations(Locale(locale));
  if (locale == 'en') {
    final message = error.toLowerCase();
    if (message.contains('không kết nối được dịch vụ') ||
        message.contains('network')) {
      return copy.restSpeechNetworkError;
    }
    if (message.contains('chưa nghe rõ') ||
        message.contains('no_match') ||
        message.contains('speech_timeout') ||
        message.contains('no-speech')) {
      return copy.restSpeechNoSpeechError;
    }
    if (message.contains('chưa được hỗ trợ') ||
        message.contains('not-available')) {
      return copy.restSpeechNotAvailableError;
    }
    if (message.contains('quyền') ||
        message.contains('cho phép') ||
        message.contains('permission') ||
        message.contains('not-allowed')) {
      return defaultTargetPlatform == TargetPlatform.android
          ? copy.restUnableToAccessTheMicrophoneOpenAndroidSettings
          : copy.restMicrophonePermissionRecovery;
    }
    return copy.restSpeechRecognitionError;
  }
  if (defaultTargetPlatform == TargetPlatform.android) {
    final message = error.toLowerCase();
    if (message.contains('cài đặt trang web') ||
        message.contains('quyền trang web')) {
      return 'Chưa truy cập được microphone. Mở Cài đặt Android → Ứng dụng → SignVoice → Thông tin ứng dụng → Quyền → Microphone, chọn Cho phép rồi thử lại.';
    }
  }
  return error;
}

class _SpeechToSignSnapshot {
  _SpeechToSignSnapshot({
    this.typed = '',
    this.text = '',
    this.lookedUp = '',
    this.segments,
    this.heardSpeech = false,
  });
  String typed;
  String text;
  String lookedUp;
  List<Map<String, dynamic>>? segments;
  bool heardSpeech;
}

final Map<String, _SpeechToSignSnapshot> _speechSessionCache = {};

void clearSpeechToSignSessionCache() => _speechSessionCache.clear();

class SpeechCaptureScreen extends StatelessWidget {
  const SpeechCaptureScreen({
    super.key,
    this.listening = false,
    this.input,
    this.sequenceLoader = loadSignSequence,
  });

  // Legacy route parameter does not fabricate an active recording.
  final bool listening;
  final SpeechInput? input;
  final SequenceLoader sequenceLoader;

  @override
  Widget build(BuildContext context) =>
      _SpeechToSignWorkspace(input: input, sequenceLoader: sequenceLoader);
}

class TranscriptScreen extends StatefulWidget {
  const TranscriptScreen({
    super.key,
    this.fullscreen = false,
    this.input,
    this.sequenceLoader = loadSignSequence,
  });

  final bool fullscreen;
  final SpeechInput? input;
  final SequenceLoader sequenceLoader;

  @override
  State<TranscriptScreen> createState() => _TranscriptScreenState();
}

class _TranscriptScreenState extends State<TranscriptScreen> {
  double _fullscreenFontSize = 36;

  void _changeFullscreenSize(double delta) => setState(
    () => _fullscreenFontSize = (_fullscreenFontSize + delta)
        .clamp(18, 72)
        .toDouble(),
  );

  @override
  Widget build(BuildContext context) {
    if (!widget.fullscreen) {
      return _SpeechToSignWorkspace(
        input: widget.input,
        sequenceLoader: widget.sequenceLoader,
      );
    }
    final state = context
        .dependOnInheritedWidgetOfExactType<AppScope>()
        ?.notifier;
    final text = state?.transcript ?? '';
    return Scaffold(
      backgroundColor: const Color(0xFF0B1220),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  IconButton(
                    tooltip: context.l10n.learnClose,
                    onPressed: () => backOrHome(context),
                    icon: const Icon(Icons.close, color: Colors.white),
                  ),
                  Expanded(
                    child: Text(
                      context.l10n.restFullScreen,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white70),
                    ),
                  ),
                  IconButton(
                    tooltip: context.l10n.restDecreaseTextSize,
                    onPressed: () => _changeFullscreenSize(-6),
                    icon: const Icon(Icons.remove, color: Colors.white),
                  ),
                  IconButton(
                    tooltip: context.l10n.restIncreaseTextSize,
                    onPressed: () => _changeFullscreenSize(6),
                    icon: const Icon(Icons.add, color: Colors.white),
                  ),
                ],
              ),
            ),
            Expanded(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(28),
                  child: Text(
                    text,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: _fullscreenFontSize,
                      height: 1.4,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(24),
              child: AppButton(
                context.l10n.back,
                outlined: true,
                color: Colors.white,
                onPressed: () => backOrHome(context),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SpeechToSignWorkspace extends StatefulWidget {
  const _SpeechToSignWorkspace({
    this.input,
    this.sequenceLoader = loadSignSequence,
  });

  final SpeechInput? input;
  final SequenceLoader sequenceLoader;

  @override
  State<_SpeechToSignWorkspace> createState() => _SpeechToSignWorkspaceState();
}

class _SpeechToSignWorkspaceState extends State<_SpeechToSignWorkspace>
    with WidgetsBindingObserver {
  late final SpeechInput _input;
  final _quickInput = TextEditingController();
  final _transcript = TextEditingController();
  final _transcriptFocus = FocusNode();
  final _sequenceController = SignSequenceController();
  double _fontSize = 18;
  bool _heardSpeech = false;
  bool _loadingSequence = false;
  bool _savingHistory = false;
  bool _savedHistory = false;
  bool _hydrated = false;
  String _lookedUp = '';
  String? _fieldError;
  List<Map<String, dynamic>>? _segments;
  String _cacheKey = '__local__';

  @override
  void initState() {
    super.initState();
    _input = widget.input ?? DeviceSpeechInput.instance;
    _input.addListener(_onSpeechChanged);
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = context
        .dependOnInheritedWidgetOfExactType<AppScope>()
        ?.notifier;
    final key = state?.accountId ?? '__local__';
    if (!_hydrated || key != _cacheKey) {
      _hydrated = true;
      _cacheKey = key;
      final cached = _speechSessionCache[key];
      final stateText = state?.transcript ?? '';
      if (cached != null) {
        _quickInput.text = cached.typed;
        final restoredText = stateText.isNotEmpty ? stateText : cached.text;
        _transcript.text = restoredText;
        _lookedUp = cached.lookedUp;
        _heardSpeech = cached.heardSpeech;
        if (cached.segments != null && cached.lookedUp == restoredText.trim()) {
          _segments = cached.segments!
              .map((item) => Map<String, dynamic>.from(item))
              .toList();
        }
      } else if (stateText.isNotEmpty) {
        _transcript.text = stateText;
      }
    }
  }

  void _persistSnapshot() {
    _speechSessionCache[_cacheKey] = _SpeechToSignSnapshot(
      typed: _quickInput.text,
      text: _transcript.text,
      lookedUp: _lookedUp,
      segments: _segments
          ?.map((item) => Map<String, dynamic>.from(item))
          .toList(),
      heardSpeech: _heardSpeech,
    );
  }

  void _onSpeechChanged() {
    if (!mounted) return;
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    final heard = _input.text.trim();
    if (heard.isNotEmpty) {
      _heardSpeech = true;
      if (_transcript.text != _input.text) {
        _transcript.text = _input.text;
        _transcript.selection = TextSelection.collapsed(
          offset: _transcript.text.length,
        );
      }
      _fieldError = null;
      _savedHistory = false;
    }
    if (state != null &&
        (state.microphoneAllowed != _input.permissionGranted ||
            (heard.isNotEmpty && state.transcript != _input.text))) {
      state.update(() {
        state.microphoneAllowed = _input.permissionGranted;
        if (heard.isNotEmpty) {
          state.transcript = _input.text;
          state.transcriptDirection = ConversationDirection.speechToText;
        }
      });
    }
    _persistSnapshot();
    setState(() {});
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      unawaited(_input.cancel());
    }
  }

  Future<void> _toggleMic() async {
    if (_input.busy) return;
    if (_input.listening) {
      await _input.stop();
    } else {
      await _input.start();
    }
    if (mounted) _onSpeechChanged();
  }

  void _setTranscript(
    String value, {
    ConversationDirection? direction,
    bool resetSaved = true,
  }) {
    if (_transcript.text != value) {
      _transcript.text = value;
      _transcript.selection = TextSelection.collapsed(offset: value.length);
    }
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    state?.update(() {
      state.transcript = value;
      if (direction != null) state.transcriptDirection = direction;
    });
    if (resetSaved) _savedHistory = false;
    _fieldError = null;
    _persistSnapshot();
  }

  String? _validateText(String value) {
    if (value.trim().isEmpty) {
      return context.l10n.restPleaseEnterVietnameseTextItCannotBeEmpty;
    }
    if (value.length > _maxSpeechTextLength) {
      return context.l10n.restTextMustContain12000Characters;
    }
    return null;
  }

  Future<void> _translate() async {
    if (_loadingSequence || _input.listening) return;
    final quick = _quickInput.text.trim();
    final source = quick.isNotEmpty ? quick : _transcript.text;
    final validation = _validateText(source);
    if (validation != null) {
      setState(() => _fieldError = validation);
      _transcriptFocus.requestFocus();
      return;
    }
    if (quick.isNotEmpty) {
      _quickInput.clear();
      _setTranscript(quick, direction: ConversationDirection.text);
    } else {
      final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
      state?.update(() => state.transcript = source.trim());
    }
    setState(() {
      _fieldError = null;
      _lookedUp = source.trim();
    });
    _persistSnapshot();
    await _sequenceController.load(source.trim());
  }

  Future<void> _copyText() async {
    final validation = _validateText(_transcript.text);
    if (validation != null) {
      setState(() => _fieldError = validation);
      return;
    }
    await Clipboard.setData(ClipboardData(text: _transcript.text.trim()));
    if (mounted) toast(context, context.l10n.restTextCopied);
  }

  Future<void> _saveHistory() async {
    final validation = _validateText(_transcript.text);
    if (validation != null) {
      setState(() => _fieldError = validation);
      _transcriptFocus.requestFocus();
      return;
    }
    final state = context.getInheritedWidgetOfExactType<AppScope>()?.notifier;
    if (state == null) return;
    if (state.guest) {
      openScreen(context, 'S06');
      return;
    }
    setState(() => _savingHistory = true);
    try {
      final direction = _heardSpeech
          ? ConversationDirection.speechToText
          : state.transcriptDirection;
      final success = await state.saveConversation(
        _transcript.text.trim(),
        direction,
      );
      if (!mounted) return;
      if (success) {
        setState(() => _savedHistory = true);
        toast(context, context.l10n.restTextSavedToConversationHistory);
      } else {
        toast(
          context,
          localizedStoredError(context.l10n, state.error) ??
              context.l10n.restUnableToSaveConversation,
        );
      }
    } finally {
      if (mounted) setState(() => _savingHistory = false);
    }
  }

  void _resetAll() {
    if (_input.listening) return;
    _quickInput.clear();
    _setTranscript('', direction: ConversationDirection.text);
    _sequenceController.clear();
    _speechSessionCache.remove(_cacheKey);
    setState(() {
      _heardSpeech = false;
      _lookedUp = '';
      _segments = null;
      _fieldError = null;
      _savedHistory = false;
    });
  }

  void _changeFontSize(double delta) =>
      setState(() => _fontSize = (_fontSize + delta).clamp(16, 40).toDouble());

  @override
  void dispose() {
    _persistSnapshot();
    _input.removeListener(_onSpeechChanged);
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_input.cancel());
    _quickInput.dispose();
    _transcript.dispose();
    _transcriptFocus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = _transcript.text;
    final retrying = _input.error != null && !_input.listening;
    final transcribed =
        _heardSpeech && !_input.listening && text.trim().isNotEmpty;
    final micTitle = _input.listening
        ? context.l10n.restListening
        : retrying
        ? context.l10n.restNothingCapturedYet
        : transcribed
        ? context.l10n.restTranscriptReceived
        : context.l10n.restMicrophoneOff;
    final micButtonLabel = _input.busy
        ? context.l10n.restWaiting
        : _input.listening
        ? context.l10n.restStop
        : retrying
        ? context.l10n.retry
        : transcribed
        ? context.l10n.restSpeakAgain
        : context.l10n.restTurnOnMicrophone;
    final visibleCount = _segments
        ?.where((s) => s['type'] != 'punctuation')
        .length;
    final hasAnyInput =
        text.isNotEmpty ||
        _quickInput.text.isNotEmpty ||
        _segments != null ||
        _fieldError != null;

    final micStatus = Row(
      children: [
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: (_input.listening ? AppColors.red : AppColors.teal)
                .withValues(alpha: 0.18),
            shape: BoxShape.circle,
          ),
          child: Icon(
            _input.listening ? Icons.mic : Icons.mic_none,
            size: 20,
            color: _input.listening ? AppColors.red : AppColors.teal,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                micTitle,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSurface,
                ),
              ),
              if (_input.listening)
                Text(
                  context.l10n.restPleaseSpeakClearlyInVietnamese,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
            ],
          ),
        ),
      ],
    );
    final micToggle = FilledButton.icon(
      key: const ValueKey('speech-mic-toggle'),
      style: FilledButton.styleFrom(
        backgroundColor: _input.listening ? AppColors.red : _tealAction,
        foregroundColor: Colors.white,
        minimumSize: const Size(0, 40),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      onPressed: _input.busy ? null : _toggleMic,
      icon: _input.busy
          ? const SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: Colors.white,
              ),
            )
          : Icon(_input.listening ? Icons.stop : Icons.mic, size: 16),
      label: Text(
        micButtonLabel,
        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
      ),
    );
    return AppPage(
      title: context.l10n.restCommunicate,
      contentMaxWidth: 960,
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          CommunicationModeSwitch(
            active: CommunicationMode.speechToSign,
            onChanged: (mode) {
              if (mode == CommunicationMode.signToSpeech) {
                unawaited(_input.cancel());
                openScreen(context, 'S10', replace: true);
              }
            },
          ),
          const SizedBox(height: 10),
          // Compact 1-row Mic Dock right below the mode switch.
          Container(
            key: const ValueKey('speech-mic-panel'),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            decoration: BoxDecoration(
              color: dark ? const Color(0xFF0E2C33) : const Color(0xFFF0FDFA),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: (_input.listening ? AppColors.red : AppColors.teal)
                    .withValues(alpha: 0.45),
              ),
            ),
            child: LayoutBuilder(
              builder: (context, constraints) {
                if (constraints.maxWidth < 420 &&
                    MediaQuery.textScalerOf(context).scale(1) > 1.4) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [micStatus, const SizedBox(height: 8), micToggle],
                  );
                }
                return Row(
                  children: [
                    Expanded(child: micStatus),
                    const SizedBox(width: 8),
                    micToggle,
                  ],
                );
              },
            ),
          ),
          if (_input.error != null) ...[
            const SizedBox(height: 8),
            Notice(
              microphoneRecoveryMessage(
                _input.error!,
                locale: context.l10n.localeName,
              ),
              color: AppColors.red,
              icon: Icons.warning_amber_outlined,
            ),
          ],
          const SizedBox(height: 10),
          // Text input + Translate button in ONE row, plus compact transcript editor.
          AppCard(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  context.l10n.restEnterVietnameseTextToTranslateIntoSigns,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: scheme.onSurface,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  key: const ValueKey('communicate-translate-row'),
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Expanded(
                      child: TextField(
                        key: const ValueKey('communicate-input'),
                        controller: _quickInput,
                        textInputAction: TextInputAction.send,
                        enabled: !_input.listening,
                        onChanged: (_) {
                          _persistSnapshot();
                          setState(() {});
                        },
                        onSubmitted: (_) => unawaited(_translate()),
                        decoration: InputDecoration(
                          hintText: context.l10n.restExampleXinChOCMNVietnamese,
                          isDense: true,
                          contentPadding: EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 12,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton.icon(
                      key: const ValueKey('communicate-submit'),
                      style: FilledButton.styleFrom(
                        backgroundColor: _tealAction,
                        foregroundColor: Colors.white,
                        minimumSize: const Size(0, 44),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 10,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      onPressed: _loadingSequence || _input.listening
                          ? null
                          : _translate,
                      icon: const Icon(Icons.send_outlined, size: 16),
                      label: Text(
                        _loadingSequence
                            ? context.l10n.restTranslating
                            : context.l10n.restTranslate,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 4,
                  runSpacing: 4,
                  children: [
                    Text(
                      context.l10n.restTranscript,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: scheme.onSurface,
                      ),
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _CompactToolIcon(
                          tooltip: context.l10n.restDecreaseTextSize,
                          icon: Icons.remove,
                          onPressed: () => _changeFontSize(-4),
                        ),
                        _CompactToolIcon(
                          tooltip: context.l10n.restIncreaseTextSize,
                          icon: Icons.add,
                          onPressed: () => _changeFontSize(4),
                        ),
                        _CompactToolIcon(
                          tooltip: context.l10n.restCopy,
                          icon: Icons.copy_outlined,
                          onPressed: text.trim().isEmpty ? null : _copyText,
                        ),
                        _CompactToolIcon(
                          tooltip: context.l10n.restFullScreen,
                          icon: Icons.fullscreen,
                          onPressed: text.trim().isEmpty
                              ? null
                              : () => openScreen(context, 'S19'),
                        ),
                        _CompactToolIcon(
                          tooltip: context.l10n.restClear,
                          icon: Icons.refresh,
                          onPressed: _input.listening || !hasAnyInput
                              ? null
                              : _resetAll,
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                TextField(
                  key: const ValueKey('transcript-editor'),
                  controller: _transcript,
                  focusNode: _transcriptFocus,
                  minLines: 2,
                  maxLines: 5,
                  readOnly: _input.listening,
                  keyboardType: TextInputType.multiline,
                  textCapitalization: TextCapitalization.sentences,
                  style: TextStyle(
                    fontSize: _fontSize,
                    height: 1.35,
                    fontWeight: FontWeight.w600,
                  ),
                  decoration: InputDecoration(
                    hintText: context.l10n.restYourSpeechOrTextAppearsHere,
                    isDense: true,
                    contentPadding: const EdgeInsets.all(12),
                    errorText: _fieldError,
                  ),
                  onChanged: (value) {
                    _setTranscript(
                      value,
                      direction: _heardSpeech
                          ? ConversationDirection.speechToText
                          : ConversationDirection.text,
                    );
                    setState(() {});
                  },
                ),
                const SizedBox(height: 6),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    text.trim().isNotEmpty &&
                            text.trim() != _lookedUp &&
                            !_input.listening &&
                            !_loadingSequence
                        ? Text(
                            context.l10n.restTapTranslateToSeeSigns,
                            style: TextStyle(
                              fontSize: 12,
                              color: scheme.onSurfaceVariant,
                            ),
                          )
                        : const SizedBox.shrink(),
                    Text(
                      context.l10n.restP0P1Characters(
                        text.length,
                        _maxSpeechTextLength,
                      ),
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  key: const ValueKey('speech-save-history'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(double.infinity, 42),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: _savingHistory || text.trim().isEmpty
                      ? null
                      : _saveHistory,
                  icon: const Icon(Icons.bookmark_added_outlined, size: 18),
                  label: Text(
                    _savingHistory
                        ? context.l10n.learnSaving
                        : context.l10n.restSaveThisConversation,
                  ),
                ),
                if (_savedHistory) ...[
                  const SizedBox(height: 8),
                  Notice(
                    context.l10n.restTextSavedToConversationHistory,
                    color: AppColors.green,
                    icon: Icons.check_circle_outline,
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 10),
          // Sign sequence results immediately below the input card.
          AppCard(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        context.l10n.restIllustrativeSigns,
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    if (visibleCount != null && visibleCount > 0)
                      SignVoiceBadge(
                        context.l10n.learnP0Signs(visibleCount),
                        color: AppColors.teal,
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                SignSequencePanel(
                  text: text,
                  loader: widget.sequenceLoader,
                  controller: _sequenceController,
                  showTriggerButton: false,
                  initialSegments: _segments,
                  onLoadingChanged: (busy) {
                    if (mounted && _loadingSequence != busy) {
                      setState(() => _loadingSequence = busy);
                    }
                  },
                  onSegmentsChanged: (loaded) {
                    if (!mounted) return;
                    setState(() => _segments = loaded);
                    _persistSnapshot();
                  },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _CompactToolIcon extends StatelessWidget {
  const _CompactToolIcon({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: tooltip,
    onPressed: onPressed,
    iconSize: 18,
    visualDensity: VisualDensity.compact,
    padding: EdgeInsets.zero,
    constraints: const BoxConstraints.tightFor(width: 34, height: 34),
    icon: Icon(icon),
  );
}

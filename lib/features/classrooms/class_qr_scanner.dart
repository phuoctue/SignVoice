import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../../l10n/l10n.dart';
import '../../services/sign_ai/media_access_error.dart';
import 'classroom_service.dart';

/// Accept only SignVoice join links; scanned URLs are never opened.
String? classCodeFromQr(String input) {
  final uri = Uri.tryParse(input.trim());
  if (uri == null) return null;
  if (uri.hasAuthority &&
      (uri.scheme != 'https' ||
          !{
            'signvoice.id.vn',
            'signvoice-test.onrender.com',
          }.contains(uri.host) ||
          uri.userInfo.isNotEmpty ||
          uri.hasPort)) {
    return null;
  }
  return classCodeFromInput(input);
}

class ClassQrScanner extends StatefulWidget {
  const ClassQrScanner({super.key});

  @override
  State<ClassQrScanner> createState() => _ClassQrScannerState();
}

class _ClassQrScannerState extends State<ClassQrScanner>
    with WidgetsBindingObserver {
  final controller = MobileScannerController(formats: [BarcodeFormat.qrCode]);
  bool completed = false;
  String? invalid;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (completed || controller.value.isStarting) return;
    if (state == AppLifecycleState.resumed) {
      unawaited(controller.start());
    } else {
      unawaited(controller.stop());
    }
  }

  Future<void> _detected(BarcodeCapture capture) async {
    if (!mounted || completed || ModalRoute.of(context)?.isCurrent != true) {
      return;
    }
    for (final barcode in capture.barcodes) {
      final code = classCodeFromQr(barcode.rawValue ?? '');
      if (code == null) continue;
      completed = true;
      try {
        await controller.stop();
      } catch (_) {
        // Return the code even if native stop fails; disposal still runs.
      }
      if (mounted && ModalRoute.of(context)?.isCurrent == true) {
        Navigator.pop(context, code);
      }
      return;
    }
    if (mounted) setState(() => invalid = context.l10n.classQrInvalid);
  }

  Future<void> _toggleTorch() async {
    try {
      await controller.toggleTorch();
    } catch (_) {
      // Ignore hardware torch failures on unsupported devices.
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(controller.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      backgroundColor: Colors.black,
      body: ValueListenableBuilder<MobileScannerState>(
        valueListenable: controller,
        builder: (context, state, _) {
          final hasError = state.error != null;
          final torchAvailable =
              !hasError && state.torchState != TorchState.unavailable;
          final torchOn = state.torchState == TorchState.on;
          return Stack(
            fit: StackFit.expand,
            children: [
              MobileScanner(
                controller: controller,
                onDetect: _detected,
                errorBuilder: (context, error) => SafeArea(
                  child: Center(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(24, 72, 24, 24),
                      child: Container(
                        constraints: const BoxConstraints(maxWidth: 360),
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: scheme.surface,
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: scheme.outlineVariant),
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            ExcludeSemantics(
                              child: Icon(
                                error.errorCode ==
                                        MobileScannerErrorCode.permissionDenied
                                    ? Icons.no_photography_outlined
                                    : Icons.videocam_off_outlined,
                                size: 36,
                                color: scheme.primary,
                              ),
                            ),
                            const SizedBox(height: 12),
                            Text(
                              error.errorCode ==
                                      MobileScannerErrorCode.permissionDenied
                                  ? t.classQrPermission
                                  : t.classQrUnavailable,
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 15,
                                height: 1.4,
                                color: scheme.onSurface,
                              ),
                              semanticsLabel:
                                  error.errorCode ==
                                      MobileScannerErrorCode.permissionDenied
                                  ? t.classQrPermission
                                  : t.classQrUnavailable,
                            ),
                            const SizedBox(height: 16),
                            if (error.errorCode ==
                                MobileScannerErrorCode.permissionDenied)
                              TextButton(
                                style: TextButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                ),
                                onPressed: () async {
                                  final opened = await openMediaAppSettings();
                                  if (!opened && context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: Text(t.classQrSettingsFailed),
                                      ),
                                    );
                                  }
                                },
                                child: Text(t.classQrOpenSettings),
                              ),
                            TextButton(
                              style: TextButton.styleFrom(
                                minimumSize: const Size(48, 48),
                              ),
                              onPressed: () => controller.start(),
                              child: Text(t.retry),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              if (!hasError)
                IgnorePointer(
                  child: CustomPaint(
                    key: const Key('qr-overlay-frame'),
                    painter: _QrOverlayPainter(accentColor: scheme.primary),
                    size: Size.infinite,
                  ),
                ),
              SafeArea(
                bottom: false,
                child: Align(
                  alignment: Alignment.topCenter,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    child: Row(
                      children: [
                        _ScannerCircleButton(
                          key: const Key('qr-close'),
                          icon: Icons.close_rounded,
                          tooltip: t.learnClose,
                          onPressed: () => Navigator.maybePop(context),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Semantics(
                            header: true,
                            child: Text(
                              t.classScanQr,
                              textAlign: TextAlign.center,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        if (torchAvailable)
                          _ScannerCircleButton(
                            key: const Key('qr-torch'),
                            icon: torchOn
                                ? Icons.flash_on_rounded
                                : Icons.flash_off_rounded,
                            tooltip: torchOn
                                ? t.classQrTorchOff
                                : t.classQrTorchOn,
                            active: torchOn,
                            onPressed: _toggleTorch,
                          )
                        else
                          const SizedBox(width: 48, height: 48),
                      ],
                    ),
                  ),
                ),
              ),
              if (invalid != null || !hasError)
                SafeArea(
                  top: false,
                  child: Align(
                    alignment: Alignment.bottomCenter,
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 360),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                          decoration: BoxDecoration(
                            color: invalid != null
                                ? const Color(0xE67F1D1D)
                                : const Color(0xCC0F172A),
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: invalid != null
                                  ? const Color(0xFFFCA5A5)
                                  : Colors.white.withValues(alpha: 0.2),
                            ),
                          ),
                          child: invalid != null
                              ? Semantics(
                                  liveRegion: true,
                                  child: Text(
                                    invalid!,
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 14,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                )
                              : Text(
                                  t.classQrHint,
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 14,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _ScannerCircleButton extends StatelessWidget {
  const _ScannerCircleButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.onPressed,
    this.active = false,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback onPressed;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: active ? scheme.primary : const Color(0x990F172A),
      shape: CircleBorder(
        side: BorderSide(
          color: active ? scheme.primary : Colors.white.withValues(alpha: 0.22),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: IconButton(
        tooltip: tooltip,
        constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
        color: active ? scheme.onPrimary : Colors.white,
        onPressed: onPressed,
        icon: Icon(icon),
      ),
    );
  }
}

class _QrOverlayPainter extends CustomPainter {
  const _QrOverlayPainter({required this.accentColor});

  final Color accentColor;

  @override
  void paint(Canvas canvas, Size size) {
    final boxSide = math
        .min(size.width * 0.68, size.height * 0.34)
        .clamp(160.0, 260.0);
    final rect = Rect.fromCenter(
      center: Offset(size.width / 2, size.height * 0.45),
      width: boxSide,
      height: boxSide,
    );
    const radius = Radius.circular(20);
    final rrect = RRect.fromRectAndRadius(rect, radius);

    final scrimPath = Path()
      ..addRect(Offset.zero & size)
      ..addRRect(rrect)
      ..fillType = PathFillType.evenOdd;
    canvas.drawPath(scrimPath, Paint()..color = const Color(0x8F000000));

    canvas.drawRRect(
      rrect,
      Paint()
        ..color = Colors.white.withValues(alpha: 0.28)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2,
    );

    const corner = 26.0;
    const r = 20.0;
    final bracketPaint = Paint()
      ..color = accentColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round;

    final path = Path()
      // Top-left
      ..moveTo(rect.left, rect.top + corner)
      ..lineTo(rect.left, rect.top + r)
      ..quadraticBezierTo(rect.left, rect.top, rect.left + r, rect.top)
      ..lineTo(rect.left + corner, rect.top)
      // Top-right
      ..moveTo(rect.right - corner, rect.top)
      ..lineTo(rect.right - r, rect.top)
      ..quadraticBezierTo(rect.right, rect.top, rect.right, rect.top + r)
      ..lineTo(rect.right, rect.top + corner)
      // Bottom-right
      ..moveTo(rect.right, rect.bottom - corner)
      ..lineTo(rect.right, rect.bottom - r)
      ..quadraticBezierTo(rect.right, rect.bottom, rect.right - r, rect.bottom)
      ..lineTo(rect.right - corner, rect.bottom)
      // Bottom-left
      ..moveTo(rect.left + corner, rect.bottom)
      ..lineTo(rect.left + r, rect.bottom)
      ..quadraticBezierTo(rect.left, rect.bottom, rect.left, rect.bottom - r)
      ..lineTo(rect.left, rect.bottom - corner);

    canvas.drawPath(path, bracketPaint);
  }

  @override
  bool shouldRepaint(_QrOverlayPainter oldDelegate) =>
      oldDelegate.accentColor != accentColor;
}

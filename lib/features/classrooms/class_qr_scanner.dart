import 'dart:async';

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

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(controller.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(t.classScanQr)),
      body: Column(
        children: [
          Expanded(
            child: MobileScanner(
              controller: controller,
              onDetect: _detected,
              errorBuilder: (context, error) => Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        error.errorCode ==
                                MobileScannerErrorCode.permissionDenied
                            ? t.classQrPermission
                            : t.classQrUnavailable,
                        textAlign: TextAlign.center,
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
          if (invalid != null)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Semantics(liveRegion: true, child: Text(invalid!)),
              ),
            ),
        ],
      ),
    );
  }
}

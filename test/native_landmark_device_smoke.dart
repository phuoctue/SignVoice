// Manual device smoke entry, separate from production navigation and unit tests.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/native_landmark_source.dart';

void main() => runApp(const MaterialApp(home: _Smoke()));

class _Smoke extends StatefulWidget {
  const _Smoke();
  @override
  State<_Smoke> createState() => _SmokeState();
}

class _SmokeState extends State<_Smoke> {
  NativeLandmarkSource? source;
  StreamSubscription<LandmarkFrame>? subscription;
  Timer? timer;
  String message = 'Starting local camera';
  int frames = 0;
  double first = 0, last = 0, processing = 0;
  bool front = true;

  @override
  void initState() {
    super.initState();
    unawaited(start());
  }

  Future<void> start() async {
    await stop();
    frames = 0;
    processing = 0;
    final current = NativeLandmarkSource(front: front);
    source = current;
    subscription = current.frames.listen(
      (frame) {
        if (frames++ == 0) first = frame.timestampMs;
        last = frame.timestampMs;
        processing += frame.processingMs;
        if (mounted) {
          setState(
            () => message =
                'Frames: $frames / ${frame.fps.toStringAsFixed(2)} Hz / ${current.delegate}',
          );
        }
      },
      onError: (Object error) {
        debugPrint('LANDMARK_SMOKE_ERROR $error');
        if (mounted) setState(() => message = error.toString());
      },
    );
    try {
      await current.start();
      timer = Timer(const Duration(seconds: 15), () async {
        final fps = frames > 1 ? (frames - 1) * 1000 / (last - first) : 0;
        final summary =
            'LANDMARK_SMOKE frames=$frames fps=${fps.toStringAsFixed(2)} '
            'processingMs=${(frames == 0 ? 0 : processing / frames).toStringAsFixed(2)} '
            'delegate=${current.delegate} front=$front';
        debugPrint(summary);
        await stop();
        if (mounted) setState(() => message = summary);
      });
    } catch (error) {
      debugPrint('LANDMARK_SMOKE_START_ERROR $error');
      if (mounted) setState(() => message = error.toString());
    }
  }

  Future<void> stop() async {
    timer?.cancel();
    timer = null;
    final previous = source;
    source = null;
    await previous?.stop();
    await subscription?.cancel();
    subscription = null;
  }

  @override
  void dispose() {
    unawaited(stop());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Local landmark smoke')),
    body: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          Text(message),
          ElevatedButton(onPressed: start, child: const Text('Retry camera')),
          ElevatedButton(
            onPressed: () {
              front = !front;
              unawaited(start());
            },
            child: const Text('Switch lens'),
          ),
          ElevatedButton(onPressed: stop, child: const Text('Stop camera')),
        ],
      ),
    ),
  );
}

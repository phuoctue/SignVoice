import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

const featureDimensions = 134;
const featureSchema = 'signvoice-hands-pose-134-v1';
const maxFrames = 128;

class LandmarkSample {
  const LandmarkSample({
    required this.timestampMs,
    required this.hands,
    required this.pose,
  });
  final double timestampMs;
  final List<List<List<double>>?> hands;
  final List<List<double>> pose;
}

class LandmarkClip {
  const LandmarkClip({
    required this.frames,
    required this.fps,
    required this.aspect,
    required this.mirrored,
    required this.dominantHand,
  });
  final List<LandmarkSample> frames;
  final double fps, aspect;
  final bool mirrored;
  final String dominantHand;
}

class CaptureQuality {
  const CaptureQuality({
    required this.invalid,
    required this.sourceFrames,
    required this.durationMs,
    required this.fps,
    required this.poseCoverage,
    required this.maxHandGapMs,
  });
  final bool invalid;
  final int sourceFrames;
  final double durationMs, fps, poseCoverage;
  final List<double> maxHandGapMs;
}

class NormalizedClip {
  const NormalizedClip({
    this.wristPalm,
    this.shoulderAnchored = false,
    this.bridgedHands = false,
    this.bridgeCredit = 1,
    required this.frames,
    required this.fps,
    required this.features,
    required this.mask,
    required this.timestampsMs,
    required this.mirrored,
    required this.dominantHand,
    this.dominantHandAdapted = false,
    required this.capture,
  });
  final int frames;
  final double? wristPalm;
  final bool shoulderAnchored;

  /// Channels 132 and 133 retain detector presence across interpolated hands.
  final bool bridgedHands;
  final double bridgeCredit;
  int get dimensions => featureDimensions;
  final double fps;
  final List<double> features, timestampsMs;
  final List<int> mask;
  final bool mirrored, dominantHandAdapted;
  final String dominantHand;
  final CaptureQuality capture;
}

class TemplateReview {
  const TemplateReview({
    required this.dominantHand,
    required this.motion,
    required this.reviewed,
    this.policyAllowed = false,
  });
  final String dominantHand, motion;
  final bool reviewed;

  /// Backend published this template under an allowed status; does not imply
  /// manual QC. Mirrors web `TemplateReview.policyAllowed`.
  final bool policyAllowed;
}

/// Extraction diagnostics, not calibrated learner thresholds: accepted only for
/// policy-allowed templates (same list as apps/website matcher.ts).
const _policyDiagnosticFlags = {
  'LOW_HAND_COVERAGE',
  'LOW_POSE_COVERAGE',
  'MISSING_ACTIVE_HAND_SAMPLES',
  'MISSING_ACTIVE_POSE_SAMPLES',
  'HAND_NEAR_FRAME_EDGE',
  'INCOMPLETE_VIDEO_DECODE',
};

class SignTemplate {
  const SignTemplate({
    required this.frames,
    required this.fps,
    required this.scale,
    required this.features,
    required this.mask,
    required this.timestampsMs,
    required this.dominantHand,
    required this.motion,
    required this.usable,
    this.mirrored = false,
    this.allowMirror = false,
  });
  final int frames;
  final double fps, scale;
  final List<int> features, mask;
  final List<double> timestampsMs;
  final String dominantHand, motion;
  final bool mirrored, allowMirror, usable;
}

/// Same span the web capture passes to recordingDurationMs: first-to-last
/// template timestamp (kept identical for duration parity).
double templateActiveDurationMs(SignTemplate template) =>
    template.timestampsMs.last - template.timestampsMs.first;

/// D1 stores only mask-valid int16s. Observed mask excludes filled gaps.
SignTemplate adaptD1Template(
  Map<String, dynamic> packed,
  TemplateReview review,
) {
  final frames = packed['frames'], feature = packed['features'];
  if (packed['version'] != 1 ||
      packed['featureSchema'] != featureSchema ||
      packed['dimensions'] != 134 ||
      frames is! int ||
      frames < 2 ||
      frames > maxFrames ||
      feature is! Map ||
      feature['encoding'] != 'gzip-base64-int16-le' ||
      feature['scale'] is! num ||
      !(feature['scale'] as num).isFinite ||
      feature['scale'] <= 0 ||
      feature['count'] is! int ||
      feature['count'] < 0 ||
      feature['count'] > frames * 134) {
    throw const FormatException('Invalid D1 envelope');
  }
  final count = frames * 134;
  List<int> unpack(dynamic envelope) {
    if (envelope is! Map ||
        envelope['encoding'] != 'base64-bitset-lsb0' ||
        envelope['count'] != count ||
        envelope['data'] is! String ||
        (envelope['data'] as String).length > ((count + 7) ~/ 8) * 2) {
      throw const FormatException('Invalid D1 mask');
    }
    final bytes = base64Decode(envelope['data']);
    if (bytes.length != (count + 7) ~/ 8) {
      throw const FormatException('Invalid D1 mask length');
    }
    return List.generate(count, (i) => (bytes[i >> 3] >> (i & 7)) & 1);
  }

  final valid = unpack(packed['mask']),
      observed = unpack(packed['observedMask']);
  if (valid.reduce((a, b) => a + b) != feature['count'] ||
      List.generate(count, (i) => observed[i] > valid[i]).any((v) => v)) {
    throw const FormatException('Inconsistent D1 masks');
  }
  if (feature['data'] is! String ||
      (feature['data'] as String).length > (count * 2 + 1024) * 2) {
    throw const FormatException('D1 payload too large');
  }
  final sink = _BoundedBytes(feature['count'] * 2);
  final decoder = gzip.decoder.startChunkedConversion(sink);
  decoder.add(base64Decode(feature['data']));
  decoder.close();
  if (sink.bytes.length != feature['count'] * 2) {
    throw const FormatException('Truncated D1 features');
  }
  final bytes = ByteData.sublistView(Uint8List.fromList(sink.bytes));
  var cursor = 0;
  final values = List.generate(
    count,
    (i) => valid[i] == 0 ? 0 : bytes.getInt16(cursor++ * 2, Endian.little),
  );
  final quality = packed['quality'];
  if (quality is! Map ||
      quality['qcFlags'] is! List ||
      packed['allowMirror'] is! bool ||
      packed['timestampsMs'] is! List ||
      packed['fps'] is! num) {
    throw const FormatException('Invalid D1 metadata');
  }
  final result = SignTemplate(
    frames: frames,
    fps: (packed['fps'] as num).toDouble(),
    scale: 1 / (feature['scale'] as num),
    features: values,
    mask: observed,
    timestampsMs: (packed['timestampsMs'] as List)
        .map((v) => (v as num).toDouble())
        .toList(),
    dominantHand: review.dominantHand,
    motion: review.motion,
    allowMirror: packed['allowMirror'],
    usable:
        (review.reviewed || review.policyAllowed) &&
        quality['quantizationClippedValues'] == 0 &&
        (quality['qcFlags'] as List).every(
          (v) =>
              v == 'MANUAL_QC_REQUIRED' ||
              v == 'UNCALIBRATED_POLICY' ||
              (review.policyAllowed && _policyDiagnosticFlags.contains(v)),
        ),
  );
  decodeTemplate(result);
  return result;
}

class _BoundedBytes implements Sink<List<int>> {
  _BoundedBytes(this.limit);
  final int limit;
  final bytes = <int>[];
  @override
  void add(List<int> data) {
    if (bytes.length + data.length > limit) {
      throw const FormatException('Invalid D1 inflated size');
    }
    bytes.addAll(data);
  }

  @override
  void close() {}
}

NormalizedClip decodeTemplate(SignTemplate t) {
  if (t.frames < 2 ||
      t.frames > maxFrames ||
      !t.scale.isFinite ||
      t.scale <= 0 ||
      !t.fps.isFinite ||
      t.fps <= 0 ||
      t.features.length != t.frames * 134 ||
      t.mask.length != t.features.length ||
      t.timestampsMs.length != t.frames ||
      !['left', 'right'].contains(t.dominantHand) ||
      !['static', 'dynamic'].contains(t.motion)) {
    throw const FormatException('Invalid template schema');
  }
  final features = List<double>.filled(t.features.length, double.nan);
  for (var i = 0; i < features.length; i++) {
    final v = t.features[i], bit = t.mask[i];
    if (v < -32768 ||
        v > 32767 ||
        (bit != 0 && bit != 1) ||
        !(v * t.scale).isFinite) {
      throw const FormatException('Invalid quantized feature');
    }
    if (bit == 1) {
      features[i] = v * t.scale;
    }
  }
  for (var i = 0; i < t.frames; i++) {
    if (!t.timestampsMs[i].isFinite ||
        (i > 0 && t.timestampsMs[i] <= t.timestampsMs[i - 1])) {
      throw const FormatException('Invalid template timestamps');
    }
  }
  return NormalizedClip(
    frames: t.frames,
    fps: t.fps,
    features: features,
    mask: List.of(t.mask),
    timestampsMs: List.of(t.timestampsMs),
    mirrored: t.mirrored,
    dominantHand: t.dominantHand,
    capture: CaptureQuality(
      invalid: false,
      sourceFrames: t.frames,
      durationMs: t.timestampsMs.last - t.timestampsMs.first,
      fps: t.fps,
      poseCoverage: 1,
      maxHandGapMs: [0, 0],
    ),
  );
}

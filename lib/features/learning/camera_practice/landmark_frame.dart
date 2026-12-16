/// Raw upright, unreflected MediaPipe coordinates, before D1 normalization.
/// Hands use anatomical left/right slots and MediaPipe's 21-point order.
class LandmarkFrame {
  const LandmarkFrame({
    required this.timestampMs,
    required this.aspect,
    required this.hands,
    required this.pose,
    this.handConfidence = const [null, null],
    this.fps = 0,
    this.processingMs = 0,
    this.front = true,
    this.mirrored = false,
  });

  final double timestampMs;
  final double aspect;
  final List<List<List<double>>?> hands;

  /// 33 points in MediaPipe order, each [x, y, z, visibility]. Missing = NaN.
  final List<List<double>> pose;

  /// SDK handedness scores, not detector/presence probabilities.
  final List<double?> handConfidence;
  final double fps;
  final double processingMs;
  final bool front;
  final bool mirrored;
}

enum LandmarkSourceStatus {
  stopped,
  starting,
  running,
  permissionDenied,
  unavailable,
}

class LandmarkSourceException implements Exception {
  const LandmarkSourceException(this.code, this.message, {this.diagnostic});
  final String code;
  final String message;
  final String? diagnostic;
  @override
  String toString() => message;
}

/// start failures throw; runtime failures use frames.addError and stop capture.
/// stop is idempotent; start may be called again after stop or an error.
abstract interface class LandmarkSource {
  Stream<LandmarkFrame> get frames;
  LandmarkSourceStatus get status;
  Future<void> start();
  Future<void> stop();
}

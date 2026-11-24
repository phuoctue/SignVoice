import 'camera_capture_native.dart' as platform;
import 'camera_types.dart';
export 'camera_types.dart';

SignCamera createSignCamera({required bool front}) =>
    platform.createSignCamera(front: front);

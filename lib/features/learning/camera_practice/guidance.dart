import 'landmark_frame.dart';
import 'matcher.dart' show activeHandSlot;
import 'template.dart';

/// one: the v2 scorer compares only the signing hand and either hand works.
enum HandsNeeded { one, two }

enum LiveHands { ok, none, second }

/// Mirrors apps/website `handsNeeded`. A template with no hand in signing
/// space also reads [HandsNeeded.two] (about 3% of READY templates).
HandsNeeded? handsNeededOf(SignTemplate template) {
  try {
    return activeHandSlot(decodeTemplate(template)) == null
        ? HandsNeeded.two
        : HandsNeeded.one;
  } catch (_) {
    return null;
  }
}

/// Reasons that mean "a hand was missing, hidden or out of frame".
const handReasons = {
  'NO_HANDS',
  'NO_USABLE_HANDS',
  'HAND_COVERAGE',
  'HAND_GAP',
};

class LiveHints {
  const LiveHints(this.hands, {required this.edge, required this.shoulders});
  final LiveHands hands;
  final bool edge, shoulders;
}

const _edge = .02, _shoulderVisibility = .5;

/// Coarse per-frame framing check for the recording chips; never feeds the score.
LiveHints liveHints(LandmarkFrame frame, HandsNeeded? need) {
  final hands = [
    for (final hand in frame.hands)
      if (hand != null && hand.length == 21) hand,
  ];
  final edge = hands.any(
    (hand) => hand.any(
      (p) =>
          p[0] < _edge || p[0] > 1 - _edge || p[1] < _edge || p[1] > 1 - _edge,
    ),
  );
  final shoulders = [11, 12].every((i) {
    if (i >= frame.pose.length) return false;
    final p = frame.pose[i];
    return p.length >= 4 &&
        p[3] >= _shoulderVisibility &&
        p[0] > 0 &&
        p[0] < 1 &&
        p[1] > 0 &&
        p[1] < 1;
  });
  return LiveHints(
    hands.isEmpty
        ? LiveHands.none
        : need == HandsNeeded.two && hands.length < 2
        ? LiveHands.second
        : LiveHands.ok,
    edge: edge,
    shoulders: shoulders,
  );
}

import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import numpy as np

from .hand_selection import HandSelection, hand_size, primary_face, primary_pose


FIXTURE = json.loads((Path(__file__).parents[1] / 'apps/website/lib/sign-practice/__fixtures__/hand-selection.json').read_text())
HAND = np.array(FIXTURE['hand'])


def moved(scale=1., x=0., y=0.):
    return (HAND - HAND[0]) * scale + HAND[0] + [x, y, 0]


def pose(scale=1., x=.5):
    p = np.tile([x, .45, 0, 1.], (33, 1))
    p[11] = [x - .17 * scale, .5, 0, 1]
    p[12] = [x + .17 * scale, .5, 0, 1]
    return p


class HandSelectionTests(unittest.TestCase):
    def test_primary_wrist_wins_against_a_nearby_secondary_wrist(self):
        for mirrored in (False, True):
            for wrist in (15, 16):
                primary, background = pose(), pose(.252 / .34, .8)
                primary[wrist, :2], background[wrist, :2] = [.65, .52], [.73, .52]
                hands = [moved(.26, .17, -.16), moved(.22, .25, -.16)]
                if mirrored:
                    for points in [primary, background, *hands]:
                        points[:, 0] = 1 - points[:, 0]
                for bodies in ([primary, background], [background, primary]):
                    for reverse in (False, True):
                        selection = HandSelection()
                        for stamp in (0, 125, 250, 375):
                            with self.subTest(mirrored=mirrored, wrist=wrist, reverse=reverse, stamp=stamp):
                                indices, chosen = selection.select(hands[::-1] if reverse else hands, bodies, stamp=stamp)
                                self.assertIs(chosen, primary)
                                self.assertEqual(indices, [1] if reverse else [0])

    def test_secondary_wrist_must_be_strictly_closer_in_shoulder_widths(self):
        for mirrored in (False, True):
            for primary_x, background_x, background_width, expected in (
                    (.59, .70, .252, [0]), (.59, .69, .252, []), (.65, .65, .252, [0]), (.59, .68, .1, [0])):
                primary, background = pose(), pose(background_width / .34, .8)
                primary[15, :2], background[15, :2] = [primary_x, .52], [background_x, .52]
                hands = [moved(.26, .17, -.16)]
                if mirrored:
                    for points in [primary, background, *hands]:
                        points[:, 0] = 1 - points[:, 0]
                selection = HandSelection()
                for stamp in (0, 125, 250, 375):
                    with self.subTest(mirrored=mirrored, primary_x=primary_x, background_x=background_x, stamp=stamp):
                        self.assertEqual(selection.select(hands, [primary, background], stamp=stamp)[0], expected)

    def test_background_wrist_cannot_choose_the_primary_with_foreground_hands_down(self):
        primary, background = pose(), pose(.252 / .34, .8)
        primary[[15, 16], :2] = [[.4, .94], [.6, .94]]
        background[15, :2] = [.8, .45]
        hands = [moved(.5, .32, -.23)]
        for primed in (False, True):
            for bodies in ([primary, background], [background, primary]):
                selection = HandSelection()
                if primed:
                    selection.select([], [primary], stamp=-125)
                for stamp in (0, 125, 250, 375):
                    indices, chosen = selection.select(hands, bodies, stamp=stamp)
                    self.assertIs(chosen, primary)
                    self.assertEqual(indices, [])

    def test_centered_foreground_face_vetoes_lone_background_pose_even_on_its_wrist(self):
        background = pose(.252 / .34, .8)
        background[15, :2] = [.8, .45]
        selection = HandSelection()
        for stamp in (0, 125, 250, 375):
            self.assertEqual(selection.select([moved(.5, .32, -.23)], [background],
                stamp=stamp, subject=np.array([.5, .25, .2]))[0], [])

    def test_secondary_wrist_beats_nearby_primary_forearm_but_not_an_exact_tie(self):
        for mirrored in (False, True):
            for arm_y, expected in ((.45, [0]), (.46, [])):
                primary, background = pose(), pose(.252 / .34, .8)
                primary[13, :2], primary[15, :2] = [.2, arm_y], [.9, arm_y]
                background[15, :2] = [.8, .45]
                hands = [moved(.5, .32, -.23)]
                if mirrored:
                    for points in [primary, background, *hands]:
                        points[:, 0] = 1 - points[:, 0]
                selection = HandSelection()
                for stamp in (0, 125, 250, 375):
                    self.assertEqual(selection.select(hands, [primary, background], stamp=stamp)[0], expected)

    def test_low_false_face_cannot_suppress_the_centered_primary_wrist_onset(self):
        primary = pose()
        primary[0, :2] = [.5, .35]
        primary[15, :3] = moved(.2)[0]
        self.assertEqual(HandSelection().select([moved(.2)], [primary],
            subject=np.array([.52, .78, .36]))[0], [0])

    def test_gap_then_immediate_pose_acceptance_never_releases_a_stale_slot(self):
        from .gesturesign_word import HolisticDetector
        detector = HolisticDetector.__new__(HolisticDetector)
        detector.selection = HandSelection()
        detector.pending = None
        primary = pose()
        hand = moved(.3)
        frame = np.full((543, 3), np.nan, np.float32)
        frame[468:489] = hand
        self.assertFalse(np.isfinite(detector.select_frame(frame, 1, 0, [primary])[468:489]).any())
        detector.select_frame(np.full_like(frame, np.nan), 1, 125, [primary])
        primary[15, :3] = hand[0]
        self.assertTrue(np.isfinite(detector.select_frame(frame, 1, 250, [primary])[468:489]).all())
        self.assertEqual(detector.selection.confirmed_previous, [])
        self.assertIsNone(detector.confirmed_frame)

    def test_buffer_release_ignores_out_of_range_or_nonmatching_slots(self):
        from .gesturesign_word import HolisticDetector
        detector = HolisticDetector.__new__(HolisticDetector)
        detector.selection = HandSelection()
        first = np.full((543, 3), np.nan, np.float32)
        first[468:489] = moved(.3)
        second = np.full_like(first, np.nan)
        second[522:543] = moved(.3)
        detector.pending = (first, [468], 0)
        def malformed_confirmation(*args, **kwargs):
            detector.selection.confirmed_previous = [0, 1]
            return [0], None
        with patch.object(detector.selection, 'select', side_effect=malformed_confirmation):
            detector.select_frame(second, 1, 125)
        self.assertIsNone(detector.confirmed_frame)

    def test_adjacent_opposite_slots_never_release_each_others_buffer(self):
        from .gesturesign_word import HolisticDetector
        detector = HolisticDetector.__new__(HolisticDetector)
        detector.selection = HandSelection()
        detector.pending = None
        first = np.full((543, 3), np.nan, np.float32)
        first[468:489] = moved(.2)
        detector.select_frame(first, 1, 0)
        second = np.full_like(first, np.nan)
        second[522:543] = moved(.2)
        primary = pose()
        primary[16, :3] = moved(.2)[0]
        self.assertTrue(np.isfinite(detector.select_frame(second, 1, 125, [primary])[522:543]).all())
        self.assertIsNone(detector.confirmed_frame)

    def test_first_primary_wrist_or_forearm_frame_never_waits_for_confirmation(self):
        primary = pose()
        primary[13] = [.2, .68, 0, 1]
        primary[15] = [.9, .68, 0, 1]
        primary[14:17:2, 3] = 0
        for hand in (moved(.2), moved(.2, .42)):
            selection = HandSelection()
            self.assertEqual(selection.select([hand], [primary], stamp=0)[0], [0])
            self.assertEqual(selection.confirmed_previous, [])

    def test_only_large_plausible_hand_is_immediate_without_pose(self):
        self.assertEqual(HandSelection().select([HAND])[0], [0])
        self.assertEqual(HandSelection().select([moved(.2)])[0], [])

    def test_corner_face_cannot_override_pose_wrist_evidence(self):
        primary = pose(x=.51)
        hands = [moved(.5), moved(.5, .2)]
        primary[[15, 16], :3] = [h[0] for h in hands]
        selection = HandSelection()
        for i in range(18):
            subject = np.array([.18, .2, .16]) if i < 3 or 13 <= i <= 16 else np.array([.51, .35, .2])
            indices, chosen = selection.select(hands, [primary], stamp=i * 125, subject=subject)
            self.assertIs(chosen, primary)
            self.assertEqual(len(indices), 2)

    def test_primary_pose_requires_three_consecutive_challenger_wins(self):
        primary, other = pose(.7, .3), pose(.7, .8)
        hands = [moved(.5, -.18)]
        primary[15, :3] = hands[0][0]
        other[15, :3] = moved(.5, .32)[0]
        selection = HandSelection()
        self.assertIs(selection.select(hands, [other, primary], stamp=0)[1], primary)
        challenger_hands = [moved(.5, .32)]
        other[[11, 12]] = pose(1.3, .8)[[11, 12]]
        for i, expected in enumerate([primary, primary, other], 1):
            bodies = [other, primary] if i % 2 else [primary, other]
            self.assertIs(selection.select(challenger_hands, bodies, stamp=i * 125)[1], expected)
        selection.reset()
        self.assertIs(selection.select(hands, [primary], stamp=0)[1], primary)
        self.assertIsNone(selection.select(hands, [], stamp=125, subject=np.array([.8, .2, .2]))[1])

    def test_foreground_identity_beats_background_wrist_on_acquisition(self):
        primary, other = pose(.65, .8), pose(1., .3)
        hands = [moved(.5, .32)]
        primary[15, :3] = hands[0][0]
        self.assertIs(HandSelection().select(hands, [other, primary])[1], other)

    def test_corner_face_keeps_word_stream_onset_at_zero(self):
        from .gesturesign_stream import WordStream
        from .gesturesign_word import HolisticDetector
        primary = pose(x=.51)
        primary[15, :3] = HAND[0]
        detector = HolisticDetector.__new__(HolisticDetector)
        detector.selection = HandSelection()
        detector.model = Mock()
        detector.face_model = Mock()
        detector.face_model.process.return_value.detections = [SimpleNamespace(location_data=SimpleNamespace(
            relative_bounding_box=SimpleNamespace(xmin=.1, ymin=.12, width=.16, height=.16)))]
        landmarks = lambda rows: SimpleNamespace(landmark=[SimpleNamespace(x=x, y=y, z=z) for x, y, z in rows])
        body = SimpleNamespace(landmark=[SimpleNamespace(x=x, y=y, z=z, visibility=v) for x, y, z, v in primary])
        detector.model.process.return_value = SimpleNamespace(face_landmarks=None, pose_landmarks=body,
            left_hand_landmarks=landmarks(HAND), right_hand_landmarks=None)
        with patch('ai_service.gesturesign_stream.HolisticDetector', return_value=detector), patch('ai_service.gesturesign_stream.WordRecognizer'):
            stream = WordStream('unused')
            stream.reset(explicit=True)
            for i in range(3):
                stream.process(dict(timestamp_ms=i * 125, sequence=i), np.zeros((480, 480, 3), np.uint8))
            self.assertEqual(list(stream.timestamps), [0, 125, 250])

    def test_adjacent_confirmed_same_side_accepts_changed_hand_extent(self):
        selection = HandSelection()
        for stamp in (0, 125):
            selection.select([moved(.4)], stamp=stamp, sides=['left'])
        self.assertEqual(selection.select([HAND], stamp=250, sides=['left'])[0], [0])
        self.assertEqual(selection.select([HAND], stamp=375, sides=['right'])[0], [])

    def test_confirmed_small_hand_survives_pose_relative_size_dip(self):
        primary = pose()
        primary[15, :3] = HAND[0]
        selection = HandSelection()
        for stamp in (0, 125):
            selection.select([moved(.4)], [primary], stamp=stamp, sides=['left'])
        self.assertEqual(selection.select([moved(.2)], [primary], stamp=250, sides=['left'])[0], [0])
        self.assertEqual(HandSelection().select([moved(.2)], [primary], sides=['left'])[0], [0])

    def test_evaluator_counts_background_hands_across_the_entire_composite(self):
        from .evaluate_hand_selection import wrong_person_hands
        frame = np.full((543, 3), np.nan)
        frame[468:489] = moved(1, -.23, -.38)
        frame[522:543] = moved(1, -.11, -.38)
        self.assertEqual(wrong_person_hands(frame, [[.8, .8]], [[.31, .3]], 1.), 2)
        frame[522:543] = moved(1, .32, .12)
        self.assertEqual(wrong_person_hands(frame, [[.8, .8]], [[.31, .3]], 1.), 1)

    def test_pose_wrist_confirms_extended_arm_outside_shoulder_radius(self):
        primary = pose()
        primary[15] = [.05, .98, 0, 1]
        primary[16] = [.7, .7, 0, 1]
        selection = HandSelection()
        hands = [moved(1, -.43, .3)]
        self.assertEqual(selection.select(hands, [primary], stamp=0)[0], [0])
        self.assertEqual(selection.select(hands, [primary], stamp=125)[0], [0])

    def test_large_same_size_wrist_jump_must_reconfirm(self):
        current, intruder = [moved(1, -.26)], [moved(1, .26)]
        for aspect in (.75, 1., 16 / 9):
            with self.subTest(aspect=aspect):
                selection = HandSelection()
                selection.select(current, aspect=aspect, stamp=0)
                self.assertEqual(selection.select(current, aspect=aspect, stamp=125)[0], [0])
                self.assertEqual(selection.select(intruder, aspect=aspect, stamp=250)[0], [])
                self.assertEqual(selection.select(current, aspect=aspect, stamp=375)[0], [0])
                self.assertEqual(selection.select(intruder, aspect=aspect, stamp=500)[0], [])
                self.assertEqual(selection.select(intruder, aspect=aspect, stamp=625)[0], [0])

    def test_fast_small_hand_confirms_without_losing_its_first_frame(self):
        selection = HandSelection()
        selection.select([moved(.2)], stamp=0)
        self.assertEqual(selection.select([moved(.2, y=-.21)], stamp=125)[0], [0])
        self.assertEqual(selection.confirmed_previous, [0])

    def test_foreshortened_fingertip_keeps_a_nondegenerate_palm(self):
        partial = HAND.copy()
        partial[8] = partial[7] + .04 * (partial[6] - partial[5])
        self.assertGreater(hand_size(partial, 1.), 0)

    def test_eight_samples_keep_first_confirmed_hand_across_xyz_and_jpeg(self):
        from .gesturesign_stream import WordStream
        from .gesturesign_word import HolisticDetector, finish_features
        for sources in ('xxxxxxxx', 'jxjxjxjx', 'xjxjxjxj'):
            with self.subTest(sources=sources):
                detector = HolisticDetector.__new__(HolisticDetector)
                detector.selection = HandSelection()
                detector.face_model = Mock()
                detector.face_model.process.return_value.detections = []
                detector.model = Mock()
                detector.model.process.return_value = SimpleNamespace(face_landmarks=None, pose_landmarks=None,
                    left_hand_landmarks=SimpleNamespace(landmark=[SimpleNamespace(x=x, y=y, z=z) for x, y, z in HAND]), right_hand_landmarks=None)
                raw = np.full((543, 3), np.nan, np.float32)
                raw[468:489] = HAND
                def recognize(frames, stamps):
                    finish_features(frames, stamps)
                    return dict(candidates=[dict(label='test', score=.9)])
                with patch('ai_service.gesturesign_stream.HolisticDetector', return_value=detector), patch('ai_service.gesturesign_stream.WordRecognizer') as model:
                    model.return_value.recognize.side_effect = recognize
                    stream = WordStream('unused')
                    stream.reset(explicit=True)
                    for i, source in enumerate(sources):
                        result = stream.process(dict(timestamp_ms=i * 125, sequence=i, width=640, height=480),
                            np.zeros((480, 640, 3), np.uint8) if source == 'j' else None,
                            raw if source == 'x' else None)
                        self.assertEqual(result['hands'], 1)
                    self.assertEqual(list(stream.timestamps), list(range(0, 1000, 125)))
                    self.assertTrue(np.isfinite(stream.frames[0][468:489]).all())
                    self.assertAlmostEqual(stream.aspect, 4 / 3)
                    self.assertEqual(stream.end_segment()['confirmed'], 'test')

    def test_word_window_releases_first_frame_only_after_confirmation(self):
        from .gesturesign_stream import WordStream
        from .gesturesign_word import HolisticDetector
        detector = HolisticDetector.__new__(HolisticDetector)
        detector.selection = HandSelection()
        detector.face_model = Mock()
        detector.face_model.process.return_value.detections = []
        detector.model = Mock()
        detector.model.process.return_value = SimpleNamespace(face_landmarks=None, pose_landmarks=None,
            left_hand_landmarks=SimpleNamespace(landmark=[SimpleNamespace(x=x, y=y, z=z) for x, y, z in moved(.2)]), right_hand_landmarks=None)
        with patch('ai_service.gesturesign_stream.HolisticDetector', return_value=detector), patch('ai_service.gesturesign_stream.WordRecognizer') as model:
            model.return_value.recognize.return_value = dict(candidates=[dict(label='test', score=.9)])
            stream = WordStream('unused')
            stream.reset(explicit=True)
            for i in range(8):
                result = stream.process(dict(timestamp_ms=i * 125, sequence=i), np.zeros((480, 640, 3), np.uint8))
                self.assertEqual(result['hands'], int(i > 0))
            self.assertEqual(list(stream.timestamps), list(range(0, 1000, 125)))
            self.assertTrue(np.isfinite(stream.frames[0][468:489]).all())
            self.assertEqual(stream.end_segment()['confirmed'], 'test')
            model.return_value.recognize.assert_called_once()

    def test_foreground_pose_wrist_gate_even_when_other_person_pose_is_missing(self):
        primary = pose()
        primary[15] = [.45, .95, 0, .2]
        primary[16] = [.65, .95, 0, .2]
        selection = HandSelection()
        for stamp in (0, 33):
            self.assertEqual(selection.select([moved(.4, -.35, -.3)], [primary], stamp=stamp)[0], [])

    def test_largest_central_face_rejects_holistic_pose_of_background_person(self):
        def face(x, width):
            return SimpleNamespace(location_data=SimpleNamespace(relative_bounding_box=SimpleNamespace(
                xmin=x, ymin=.1, width=width, height=width)))
        subject = primary_face([face(.05, .08), face(.4, .2)], 1.)
        self.assertAlmostEqual(subject[0], .5)
        selection = HandSelection()
        background = pose(.5, .1)
        background[0, :2] = [.1, .15]
        for stamp in (0, 125):
            self.assertEqual(selection.select([HAND], [background], stamp=stamp, subject=subject)[0], [])

    def test_holistic_masks_unconfirmed_hands_and_resets_between_clients(self):
        from .gesturesign_word import HolisticDetector
        detector = HolisticDetector.__new__(HolisticDetector)
        detector.selection = HandSelection()
        detector.stamp = 0
        detector.face_model = Mock()
        detector.face_model.process.return_value.detections = []
        detector.model = Mock()
        detector.model.process.return_value = SimpleNamespace(face_landmarks=None, pose_landmarks=None,
            left_hand_landmarks=SimpleNamespace(landmark=[SimpleNamespace(x=x, y=y, z=z) for x, y, z in moved(.2)]), right_hand_landmarks=None)
        detector.reset()
        image = np.zeros((480, 640, 3), np.uint8)
        self.assertFalse(np.isfinite(detector.detect(image, 0)[468:489]).any())
        self.assertTrue(np.isfinite(detector.detect(image, 125)[468:489]).all())
        self.assertEqual(detector.confirmed_frame[1], 0)
        self.assertTrue(np.isfinite(detector.confirmed_frame[0][468:489]).all())
        detector.reset()
        self.assertFalse(np.isfinite(detector.detect(image, 250)[468:489]).any())
        detector.close()
        detector.face_model.close.assert_called_once()

    def test_reachable_intruder_belongs_to_other_pose_wrist(self):
        primary, background = pose(), pose(.5, .12)
        primary[15] = [.48, .68, 0, 1]
        background[15] = [.12, .4, 0, 1]
        hands = [HAND, moved(.5, -.36, -.28)]
        selection = HandSelection()
        selection.select(hands, [primary, background], stamp=0)
        self.assertEqual(selection.select(hands, [primary, background], stamp=33)[0], [0])

    def test_primary_signer_and_small_corner_intruder(self):
        primary, background = pose(), pose(.45, .1)
        self.assertIs(primary_pose([background, primary], 4 / 3), primary)
        selection = HandSelection()
        hands = [moved(.15, -.39, -.3), HAND]
        self.assertEqual(selection.select(hands, [background, primary], 4 / 3, 0)[0], [1])
        self.assertEqual(selection.select(hands, [background, primary], 4 / 3, 33)[0], [1])

    def test_geometry_and_handedness(self):
        self.assertGreater(hand_size(HAND, 1), 0)
        impossible = HAND.copy()
        impossible[8, 0] = 20
        for points in [HAND[:20], np.tile(HAND[0], (21, 1)), impossible, HAND * float('nan')]:
            self.assertEqual(hand_size(points, 1), 0)
        selection = HandSelection()
        for stamp in (0, 33):
            self.assertEqual(selection.select([HAND], stamp=stamp, scores=[.3])[0], [])

    def test_two_hands_motion_order_and_occlusion(self):
        selection = HandSelection()
        hands = [moved(1, -.2), moved(.7, .2)]
        selection.select(hands, [pose()], stamp=0)
        self.assertEqual(len(selection.select(hands, [pose()], stamp=125)[0]), 2)
        self.assertEqual(len(selection.select(hands[::-1], [pose()], stamp=250)[0]), 2)
        self.assertEqual(selection.select([], [pose()], stamp=375)[0], [])
        self.assertEqual(len(selection.select(hands, [pose()], stamp=500)[0]), 2)

    def test_consecutive_confirmation_jump_and_reset(self):
        selection = HandSelection()
        hands = [moved(.2)]
        selection.select(hands, stamp=0)
        selection.select([], stamp=33)
        self.assertEqual(selection.select(hands, stamp=66)[0], [])
        self.assertEqual(selection.select(hands, stamp=99)[0], [0])
        self.assertEqual(selection.select([moved(.25, -.4, -.4)], stamp=132)[0], [])
        self.assertEqual(selection.select(hands, stamp=165)[0], [0])
        self.assertEqual(selection.select(hands, stamp=1000)[0], [])
        selection.reset()
        self.assertEqual(selection.select(hands, stamp=1010)[0], [])

    def test_fallback_and_aligned_result_arrays(self):
        selection = HandSelection()
        hands = [HAND, moved(.7, .25), moved(.3, -.4, -.4)]
        result = SimpleNamespace(hand_landmarks=[[SimpleNamespace(x=x, y=y, z=z) for x, y, z in h] for h in hands],
            handedness=[[SimpleNamespace(score=.95)] for _ in hands], hand_world_landmarks=hands)
        self.assertEqual(len(selection.result(result, 640, 640, 0).hand_landmarks), 2)
        filtered = selection.result(result, 640, 640, 33)
        self.assertEqual(len(filtered.hand_landmarks), 2)
        self.assertEqual(len(filtered.handedness), 2)
        self.assertEqual(len(filtered.hand_world_landmarks), 2)
        self.assertEqual(len(result.hand_landmarks), 3)


if __name__ == '__main__':
    unittest.main()

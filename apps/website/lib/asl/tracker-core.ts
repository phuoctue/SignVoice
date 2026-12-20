/**
 * MediaPipe landmarkers -> 543-point frames. Shared by the tracker worker and
 * the dev-only benchmark page.
 *
 * Which landmarkers run depends on the model's feature set (decided by the
 * landmark benchmark, pipeline/reports/bench.md): `hands_pose` runs the Hand
 * and Pose landmarkers; `hands_pose_lips` runs the Holistic landmarker, which
 * also gives the face mesh the lip features need. Every file comes from this
 * site (assets.ts).
 */
import {
  FilesetResolver,
  HandLandmarker,
  HolisticLandmarker,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import { assembleFrame, type DetectedHand } from './assemble';
import { assetUrl } from './assets';
import type { FeatureSet } from './features';
import type { Frame } from './landmarks';
import { HandSelection } from '../hand-selection';

export type Delegate = 'GPU' | 'CPU';

export interface TrackerOptions {
  featureSet: FeatureSet;
  delegate: Delegate;
}

export interface Detected {
  frame: Frame;
  poses: number;
  hands: number;
}

export interface Tracker {
  delegate: Delegate;
  detect(image: ImageBitmap | HTMLVideoElement, timestampMs: number): Detected;
  close(): void;
}

type Image = ImageBitmap | HTMLVideoElement;
const aspect = (image: Image) => 'videoWidth' in image ? image.videoWidth / image.videoHeight : image.width / image.height;

interface Prefetched {
  stream(): ReadableStreamDefaultReader<Uint8Array>;
}

/**
 * Starts downloading a .task model now and hands MediaPipe a stream that
 * yields it once complete. MediaPipe loads its WASM runtime before it reads
 * the model, so the two downloads run in parallel instead of one after the
 * other. Call stream() again for a retry (e.g. on the CPU delegate).
 */
function prefetch(url: string): Prefetched {
  const bytes = fetch(url).then(async (response) => {
    if (!response.ok) throw new Error(`${url.split('/').pop() ?? url}: HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  });
  // Handled where the stream is read; this only keeps an early failure from being "unhandled".
  bytes.catch(() => undefined);
  return {
    stream: () =>
      new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            controller.enqueue(await bytes);
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        },
      }).getReader(),
  };
}

const points = (list: { x: number; y: number; z: number }[] | undefined) =>
  (list ?? []).map((p) => ({ x: p.x, y: p.y, z: p.z }));

async function handsAndPose(
  delegate: Delegate,
  models: { hand: Prefetched; pose: Prefetched },
): Promise<Tracker> {
  const fileset = await FilesetResolver.forVisionTasks(assetUrl('mediapipeWasm'));
  const hand = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: models.hand.stream(), delegate },
    runningMode: 'VIDEO',
    numHands: 4,
  });
  const pose = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: models.pose.stream(), delegate },
    runningMode: 'VIDEO',
    numPoses: 3,
  });
  const selection = new HandSelection();
  return {
    delegate,
    detect(image: Image, t: number): Detected {
      const h = hand.detectForVideo(image, t);
      const p = pose.detectForVideo(image, t);
      const hands: DetectedHand[] = h.landmarks.map((lm, i) => ({
        points: points(lm),
        label: h.handedness[i]?.[0]?.categoryName ?? '',
      }));
      const selected = selection.select(h.landmarks.map((points, i) => ({ points, score: h.handedness[i]?.[0]?.score, side: h.handedness[i]?.[0]?.categoryName })), p.landmarks, aspect(image), t);
      const firstPose = selected.pose;
      const accepted = selected.indices.map(i => hands[i]);
      return {
        frame: assembleFrame({ hands: accepted, pose: firstPose ? points(firstPose) : null }),
        poses: firstPose ? 1 : 0,
        hands: accepted.length,
      };
    },
    close() {
      hand.close();
      pose.close();
    },
  };
}

async function holistic(delegate: Delegate, task: Prefetched, poseTask: Prefetched): Promise<Tracker> {
  const fileset = await FilesetResolver.forVisionTasks(assetUrl('mediapipeWasm'));
  const model = await HolisticLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: task.stream(), delegate },
    runningMode: 'VIDEO',
  });
  let body: PoseLandmarker;
  try {
    body = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: poseTask.stream(), delegate },
      runningMode: 'VIDEO', numPoses: 3,
    });
  } catch (error) { model.close(); throw error; }
  const selection = new HandSelection();
  return {
    delegate,
    detect(image: Image, t: number): Detected {
      const r = model.detectForVideo(image, t);
      const hands: DetectedHand[] = [];
      const left = r.leftHandLandmarks[0];
      const right = r.rightHandLandmarks[0];
      if (left) hands.push({ points: points(left), side: 'left' });
      if (right) hands.push({ points: points(right), side: 'right' });
      const selected = selection.select(hands.map(h => ({ points: [...h.points], side: h.side })), body.detectForVideo(image, t).landmarks, aspect(image), t);
      const pose = selected.pose;
      const holisticNose = r.poseLandmarks[0]?.[0], primaryNose = pose?.[0];
      const samePerson = primaryNose && holisticNose && Math.hypot((primaryNose.x - holisticNose.x) * aspect(image), primaryNose.y - holisticNose.y) < .15;
      const face = samePerson ? r.faceLandmarks[0] : undefined;
      if (!samePerson) selection.clearHands();
      const accepted = samePerson ? selected.indices.map(i => hands[i]) : [];
      return {
        frame: assembleFrame({
          hands: accepted,
          pose: samePerson ? points(r.poseLandmarks[0]) : pose ? points(pose) : null,
          face: face ? points(face) : null,
        }),
        poses: pose ? 1 : 0,
        hands: accepted.length,
      };
    },
    close() {
      model.close();
      body.close();
    },
  };
}

/** Builds the landmarkers, falling back from the GPU to the CPU delegate. */
export async function createTracker(opts: TrackerOptions): Promise<Tracker> {
  const models = assetUrl('mediapipeModels');
  let build: (delegate: Delegate) => Promise<Tracker>;
  if (opts.featureSet === 'hands_pose_lips') {
    const model = prefetch(`${models}holistic_landmarker.task`);
    const pose = prefetch(assetUrl('poseModel'));
    build = (delegate) => holistic(delegate, model, pose);
  } else {
    const tasks = {
      hand: prefetch(assetUrl('handModel')),
      pose: prefetch(assetUrl('poseModel')),
    };
    build = (delegate) => handsAndPose(delegate, tasks);
  }
  if (opts.delegate === 'GPU') {
    try {
      return await build('GPU');
    } catch {
      // No WebGL2 (e.g. in a worker without OffscreenCanvas support): use the CPU.
    }
  }
  return build('CPU');
}

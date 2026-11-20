"use client";

import { useEffect, useRef } from "react";
import {
  buildHandPaths,
  interpolateXinChaoPose,
  XIN_CHAO_KEYFRAMES,
  XIN_CHAO_LOOP_MS,
  XIN_CHAO_STATIC_POSE_INDEX,
} from "./xin-chao-keyframes";

const initialPaths = buildHandPaths(XIN_CHAO_KEYFRAMES[XIN_CHAO_STATIC_POSE_INDEX]);

export function HandDemo() {
  const landmarksRef = useRef<SVGGElement>(null);
  const palmRef = useRef<SVGPathElement>(null);
  const bonesRef = useRef<SVGPathElement>(null);
  const jointsRef = useRef<SVGPathElement>(null);
  const tipsRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const applyPaths = (paths: ReturnType<typeof buildHandPaths>, poseIndex: number, animating: boolean) => {
      palmRef.current?.setAttribute("d", paths.palm);
      bonesRef.current?.setAttribute("d", paths.bones);
      jointsRef.current?.setAttribute("d", paths.joints);
      tipsRef.current?.setAttribute("d", paths.tips);
      const group = landmarksRef.current;
      if (group) {
        group.dataset.poseIndex = String(poseIndex);
        group.dataset.animating = String(animating);
      }
    };

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frameId = 0;

    const startOrStop = () => {
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
      if (motion.matches) {
        applyPaths(initialPaths, XIN_CHAO_STATIC_POSE_INDEX, false);
        return;
      }
      const startedAt = performance.now();
      const tick = (now: number) => {
        const progress = ((now - startedAt) % XIN_CHAO_LOOP_MS) / XIN_CHAO_LOOP_MS;
        const poseIndex = Math.floor(progress * XIN_CHAO_KEYFRAMES.length) % XIN_CHAO_KEYFRAMES.length;
        const pose = interpolateXinChaoPose(progress);
        applyPaths(buildHandPaths(pose), poseIndex, true);
        frameId = requestAnimationFrame(tick);
      };
      frameId = requestAnimationFrame(tick);
    };

    startOrStop();
    motion.addEventListener("change", startOrStop);
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
      motion.removeEventListener("change", startOrStop);
    };
  }, []);

  return <section className="demo-frame" aria-labelledby="demo-word">
    <div className="demo-heading">
      <p><span aria-hidden="true" /> Mô phỏng 21 khớp bàn tay</p>
      <h2 id="demo-word">Xin chào</h2>
    </div>
    <svg className="hand-demo" width={360} height={270} viewBox="0 0 360 270" role="img" aria-labelledby="hand-demo-title">
      <title id="hand-demo-title">Sơ đồ bàn tay 21 khớp minh họa chuyển động đưa tay lên trán rồi hướng ra ngoài cho “Xin chào”</title>
      <circle className="hand-orbit" cx="180" cy="140" r="99" />
      <circle className="hand-orbit" cx="180" cy="140" r="124" />
      <path className="hand-motion-guide" d="M232 204C242 146 238 82 216 54C198 32 174 24 148 24" />
      <path className="hand-motion-arrow" d="M161 17l-13 7 11 9" />
      <g
        ref={landmarksRef}
        className="hand-landmarks"
        data-pose-index={String(XIN_CHAO_STATIC_POSE_INDEX)}
        data-animating="false"
      >
        <path ref={palmRef} className="hand-palm" d={initialPaths.palm} />
        <path ref={bonesRef} className="hand-bones" d={initialPaths.bones} />
        <path ref={jointsRef} className="hand-joints" d={initialPaths.joints} />
        <path ref={tipsRef} className="hand-tips" d={initialPaths.tips} />
      </g>
    </svg>
    <small className="demo-caption">Minh họa ký hiệu “Xin chào” đưa tay lên trán rồi hướng ra ngoài. Mở video trong từ điển để học chi tiết.</small>
  </section>;
}

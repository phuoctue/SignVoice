"use client";

import { useState } from "react";
import { Icon } from "../components/ui/icon";

const landmarks = [
  [182, 246],
  [144, 209], [111, 179], [87, 153], [69, 131],
  [147, 160], [128, 121], [121, 88], [116, 61],
  [176, 149], [169, 104], [167, 66], [167, 36],
  [205, 155], [212, 111], [222, 78], [232, 54],
  [226, 170], [246, 142], [261, 119], [273, 99],
];

const lines = [
  [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [17, 0],
];
const bones = lines.map(line => `M${line.map(index => landmarks[index].join(" ")).join("L")}`).join(" ");
const joints = landmarks.map(([x, y]) => `M${x - 5} ${y}a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z`).join(" ");

const signs = [
  { word: "Xin chào", motion: "wave", guide: "M79 103q95-65 199-10m-15-17 15 17-22 6" },
  { word: "Cảm ơn", motion: "forward", guide: "M144 124q25-46 91-65m-20-6 20 6-12 17" },
  { word: "Tạm biệt", motion: "away", guide: "M113 111q77-29 171 27m-9-20 9 20-22 2" },
] as const;

export function HandDemo() {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(false);
  const sign = signs[selected];

  return <section className="demo-frame" aria-labelledby="demo-word" data-playing={playing} data-motion={sign.motion}>
    <div className="demo-heading">
      <p><span aria-hidden="true" /> Mô phỏng chuyển động</p>
      <h2 id="demo-word" aria-live="polite">{sign.word}</h2>
    </div>
    <svg id="greeting-hand" className="hand-demo" viewBox="0 0 360 270" role="img" aria-labelledby="hand-demo-title">
      <title id="hand-demo-title">{`Sơ đồ bàn tay minh họa chuyển động cho “${sign.word}”`}</title>
      <circle className="hand-orbit" cx="180" cy="140" r="99" />
      <circle className="hand-orbit" cx="180" cy="140" r="124" />
      <path className="hand-motion-guide" d={sign.guide} />
      <g className="hand-landmarks" key={sign.motion}
        onAnimationEnd={() => setPlaying(false)}>
        <path className="hand-palm" d="M182 246L144 209 147 160 176 149 205 155 226 170Z" />
        <path className="hand-bones" d={bones} />
        <path className="hand-joints" d={joints} />
      </g>
    </svg>
    <fieldset className="demo-choices"><legend className="sr-only">Chọn ví dụ</legend>
      {signs.map(({ word }, index) => <button key={word} type="button" aria-pressed={selected === index}
        onClick={() => { setSelected(index); setPlaying(false); }}>{word}</button>)}
    </fieldset>
    <div className="demo-bottom">
      <button type="button" className="button demo-control" aria-controls="greeting-hand"
        onClick={() => setPlaying(!playing)}>
        {playing ? <span className="demo-pause" aria-hidden="true" /> : <Icon name="play" />}
        {playing ? "Dừng minh họa" : "Phát minh họa"}
      </button>
      <small>Sơ đồ minh họa, hãy xem video mục từ để học cách ký.</small>
    </div>
  </section>;
}

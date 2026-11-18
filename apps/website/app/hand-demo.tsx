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

export function HandDemo() {
  const [playing, setPlaying] = useState(false);

  return <div className="demo-frame" data-playing={playing}>
    <div className="demo-heading">
      <h2>Xin chào</h2>
      <p>Mở lòng bàn tay và vẫy nhẹ.</p>
    </div>
    <svg id="greeting-hand" className="hand-demo" viewBox="0 0 360 270" role="img" aria-labelledby="hand-demo-title">
      <title id="hand-demo-title">Minh họa ký hiệu Xin chào bằng sơ đồ các khớp bàn tay</title>
      <path className="hand-motion-guide" d="M39 106a119 119 0 0 1 15-39m255-1a116 116 0 0 1 15 39" />
      <g className="hand-landmarks">
        <path className="hand-palm" d="M182 246L144 209 147 160 176 149 205 155 226 170Z" />
        {lines.map((line) => <polyline key={line.join("-")} points={line.map(index => landmarks[index].join(",")).join(" ")} />)}
        {landmarks.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={5} />)}
      </g>
    </svg>
    <button type="button" className="button primary demo-control" aria-controls="greeting-hand"
      onClick={() => setPlaying(!playing)}>
      {playing ? <span className="demo-pause" aria-hidden="true" /> : <Icon name="play" />}
      {playing ? "Tạm dừng minh họa" : "Phát minh họa"}
    </button>
  </div>;
}

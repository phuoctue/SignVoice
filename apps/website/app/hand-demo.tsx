const landmarks = [
  [182, 246],
  [144, 209], [111, 179], [87, 153], [69, 131],
  [147, 160], [128, 121], [121, 88], [116, 61],
  [176, 149], [169, 104], [167, 66], [167, 36],
  [205, 155], [212, 111], [222, 78], [232, 54],
  [226, 170], [246, 142], [261, 119], [273, 99],
] as const;

const palmEdges = [[0, 1], [0, 5], [5, 9], [9, 13], [13, 17], [17, 0]] as const;
const fingerChains = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
] as const;

const polyline = (indices: readonly number[]) => `M${indices.map((index) => landmarks[index].join(" ")).join("L")}`;
const palmBones = palmEdges.map((edge) => polyline(edge)).join(" ");
const jointPath = (indices: readonly number[]) =>
  indices.map((index) => {
    const [x, y] = landmarks[index];
    return `M${x - 5} ${y}a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z`;
  }).join(" ");

export function HandDemo() {
  return <section className="demo-frame" aria-labelledby="demo-word">
    <div className="demo-heading">
      <p><span aria-hidden="true" /> Mô phỏng 21 khớp bàn tay</p>
      <h2 id="demo-word">Xin chào</h2>
    </div>
    <svg className="hand-demo" width={360} height={270} viewBox="0 0 360 270" role="img" aria-labelledby="hand-demo-title">
      <title id="hand-demo-title">Sơ đồ bàn tay 21 khớp minh họa chuyển động cho “Xin chào”</title>
      <circle className="hand-orbit" cx="180" cy="140" r="99" />
      <circle className="hand-orbit" cx="180" cy="140" r="124" />
      <path className="hand-motion-guide" d="M79 103q95-65 199-10" />
      <path className="hand-motion-arrow" d="M263 76l15 17-22 6" />
      <g className="hand-landmarks">
        <path className="hand-palm" d="M182 246L144 209 147 160 176 149 205 155 226 170Z" />
        <path className="hand-bones" d={palmBones} />
        <path className="hand-joints" d={jointPath([0])} />
        {fingerChains.map((chain, index) => {
          const [rootX, rootY] = landmarks[chain[0]];
          return <g className={`hand-finger hand-finger-${index + 1}`} key={chain[0]}
            style={{ transformOrigin: `${rootX}px ${rootY}px` }}>
            <path className="hand-bones" d={polyline(chain)} />
            <path className="hand-joints" d={jointPath(chain.slice(0, -1))} />
            <path className="hand-tips" d={jointPath([chain[chain.length - 1]])} />
          </g>;
        })}
      </g>
    </svg>
    <small className="demo-caption">Minh họa động tác vẫy tay. Mở video trong từ điển để học chi tiết.</small>
  </section>;
}

"""Compare Python/TypeScript selection on a public evaluator landmark cache."""
import argparse
import json
from pathlib import Path
import subprocess

import numpy as np

from .hand_selection import HandSelection


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', required=True, type=Path)
    args = parser.parse_args()
    observations, expected = [], []
    paths = sorted(args.cache.glob('*.npz'))
    if not paths:
        raise ValueError('No public evaluator cache files found')
    for path in paths:
        data = np.load(path)
        selection = HandSelection()
        for at, (frame, body, stamp) in enumerate(zip(data['frames'], data['poses'], data['stamps'])):
            hands, sides = [], []
            for start, side in ((468, 'left'), (522, 'right')):
                if np.isfinite(frame[start:start + 21]).all():
                    hands.append(frame[start:start + 21])
                    sides.append(side)
            poses = [body] if body.shape == (33, 4) and np.isfinite(body[:, :2]).all() else []
            aspect = float(data['aspect'])
            expected.append(selection.select(hands, poses, aspect, float(stamp), sides=sides)[0])
            point = lambda p: dict(zip(('x', 'y', 'z', 'visibility'), map(float, p)))
            observations.append(dict(reset=at == 0, hands=[dict(points=[point(p) for p in hand], side=side) for hand, side in zip(hands, sides)],
                                     poses=[[point(p) for p in pose] for pose in poses], aspect=aspect, stamp=float(stamp)))
    module = (Path(__file__).parents[1] / 'apps/website/lib/hand-selection.ts').resolve().as_uri()
    script = f"""
import {{ readFileSync }} from 'node:fs';
import {{ HandSelection }} from {json.dumps(module)};
const filter = new HandSelection();
const results = JSON.parse(readFileSync(0, 'utf8')).map(row => {{
  if (row.reset) filter.reset();
  return filter.select(row.hands, row.poses, row.aspect, row.stamp).indices;
}});
process.stdout.write(JSON.stringify(results));
"""
    result = subprocess.run(['node', '--input-type=module', '-e', script], input=json.dumps(observations, allow_nan=False),
                            text=True, capture_output=True, check=True, encoding='utf-8')
    actual = json.loads(result.stdout)
    if actual != expected:
        first = next(i for i, pair in enumerate(zip(actual, expected)) if pair[0] != pair[1])
        raise AssertionError(f'Parity differs at observation {first}: TypeScript {actual[first]}, Python {expected[first]}')
    print(f'Python/TypeScript parity: {len(expected)} observations across {len(paths)} public clip variants passed')


if __name__ == '__main__':
    main()

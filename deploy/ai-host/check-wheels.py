"""Audit artifact availability only; image pip check separately verifies resolution."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--dest',type=Path,required=True)
args=parser.parse_args()
root=Path(__file__).resolve().parents[2]
pins=set()
for source in ('ai_service/requirements-lock.txt','ai_service/gesturesign_runtime/requirements-lock.txt'):
    for line in (root/source).read_text().splitlines():
        if line and not line.startswith('#'):
            assert '==' in line,line
            pins.add(line)
pins.update(['mediapipe==0.10.18','mediapipe==1.0.0','wheel==0.48.0'])
results=[]
for pin in sorted(pins):
    dest=args.dest/pin.replace('==','-')
    dest.mkdir(parents=True,exist_ok=True)
    command=[sys.executable,'-m','pip','--isolated','download','--index-url','https://pypi.org/simple',
        '--platform','manylinux2014_aarch64','--platform','manylinux_2_17_aarch64',
        '--platform','manylinux_2_27_aarch64','--platform','manylinux_2_28_aarch64',
        '--python-version','311','--implementation','cp','--abi','cp311',
        '--only-binary=:all:','--no-deps','--dest',str(dest),pin]
    completed=subprocess.run(command,check=False,capture_output=True,text=True)
    (dest/'pip.log').write_text(completed.stdout+completed.stderr,encoding='utf-8')
    row=dict(pin=pin,exit=completed.returncode,wheels=[p.name for p in dest.glob('*.whl')])
    results.append(row)
    print(json.dumps(row),flush=True)
(args.dest/'results.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
# Missing original MediaPipe wheels are expected; fail for any other missing artifact.
expected={'mediapipe==0.10.21','mediapipe==0.10.32'}
raise SystemExit(0 if {r['pin'] for r in results if r['exit']}==expected else 1)

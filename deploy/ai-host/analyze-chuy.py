"""Reduce temporary canonical landmark dumps to per-frame counts/distances only."""
import argparse
import csv
import json
from pathlib import Path
import sys
import numpy as np

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('evidence',type=Path)
parser.add_argument('--project',type=Path,default=Path(__file__).resolve().parents[2])
args=parser.parse_args()
sys.path.insert(0,str(args.project))
from ai_service.vendor.gesturesign.landmarks import LIPS

base=args.evidence
folder=base/'diagnostic'
variants=['windows21','linux21','linux18']
parts=dict(face=list(range(468)),lips=list(LIPS),left=list(range(468,489)),pose=list(range(489,522)),right=list(range(522,543)))


def load(variant,suffix):
    with np.load(folder/(variant+'-'+suffix+'-landmarks.npz'),allow_pickle=False) as data:
        return {key:data[key].copy() for key in data.files}


def compare(a,b,indices,mask):
    aa=a['landmarks'][:,indices];bb=b['landmarks'][:,indices]
    valid=np.isfinite(aa).all(axis=2)&np.isfinite(bb).all(axis=2)&mask[:,None]
    distances=np.sqrt(np.square(aa[:,:,:2]-bb[:,:,:2]).sum(axis=2))[valid]
    absolute=np.abs(aa-bb)[valid]
    return dict(points=int(valid.sum()),xy_rms=float(np.sqrt(np.mean(distances**2))) if distances.size else None,
        xy_p95=float(np.percentile(distances,95)) if distances.size else None,
        xyz_max_abs=float(absolute.max()) if absolute.size else None,
        nan_mask_different=int((np.isfinite(aa).all(axis=2)!=np.isfinite(bb).all(axis=2))[mask].sum()))


data={v:load(v,'canonical-0') for v in variants}
mask=~data['windows21']['tail']
assert all(np.array_equal(data[v]['stamps'],data['windows21']['stamps']) for v in variants)
diagnostics={v:json.loads((folder/(v+'-diagnostic.json')).read_text(encoding='utf-8')) for v in variants}
assert len({diagnostics[v][1]['input_sha256'] for v in variants})==1
summary=dict(frames=len(mask),source_frames=int(mask.sum()),identical_canonical_input=True,
    predictions={},cross={},within={},resources={})
for v in variants:
    summary['predictions'][v]=[]
    for row in diagnostics[v]:
        reduced={k:row[k] for k in ['top','first_event_sequence','landmark_presence','input_sha256']}
        reduced['windows']=[{k:value for k,value in window.items() if k!='embedding'} for window in row['windows']]
        summary['predictions'][v].append(reduced)
    summary['within'][v]=[{part:compare(data[v],load(v,'canonical-'+str(repeat)),indices,mask) for part,indices in parts.items()} for repeat in [1,2]]
reference=json.loads((base/'windows21.metadata.json').read_text(encoding='utf-8'))
for v in variants[1:]:
    summary['cross'][v]={part:compare(data['windows21'],data[v],indices,mask) for part,indices in parts.items()}
    metadata=json.loads((base/(v+'.metadata.json')).read_text(encoding='utf-8'))
    common=set(metadata['mediapipe_resources'])&set(reference['mediapipe_resources'])
    summary['resources'][v]=dict(common=len(common),different=[name for name in sorted(common) if metadata['mediapipe_resources'][name]!=reference['mediapipe_resources'][name]],vendor_identical=metadata['vendor_sha256']==reference['vendor_sha256'])
summary['linux_arrays_identical']=np.array_equal(data['linux21']['landmarks'],data['linux18']['landmarks'],equal_nan=True)
rows=[]
for index in range(len(mask)):
    row=dict(sequence=index,timestamp_ms=float(data['windows21']['stamps'][index]),tail=bool(data['windows21']['tail'][index]))
    one=np.zeros(len(mask),bool);one[index]=True
    for v in variants:
        row[v+'_sampled']=bool(data[v]['sampled'][index])
        for part,indices in parts.items():row[v+'_'+part+'_points']=int(np.isfinite(data[v]['landmarks'][index,indices]).all(axis=1).sum())
    for v in variants[1:]:
        for part,indices in parts.items():row[v+'_'+part+'_xy_rms']=compare(data['windows21'],data[v],indices,one)['xy_rms']
    rows.append(row)
with (base/'chuy-per-frame.csv').open('w',encoding='utf-8',newline='') as stream:
    writer=csv.DictWriter(stream,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
(base/'chuy-summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
print('Reduced canonical diagnostic: '+str(summary['source_frames'])+' source frames; raw data stays in scratch.')

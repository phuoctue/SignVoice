"""Local-only paired probe. Reuses production WordStream/features without tuning.

Inputs must be the owner-designated reference folders, never recordings/own_feats.
Raw diagnostic frames/landmarks belong in scratch, not in git or a cloud upload.
"""
import argparse
import ast
import hashlib
import json
import os
from pathlib import Path
import platform
import struct
import sys
import time
import unicodedata

OPTIONS=dict(static_image_mode=False,model_complexity=1,smooth_landmarks=True,
    enable_segmentation=False,refine_face_landmarks=False,
    min_detection_confidence=.5,min_tracking_confidence=.5)


def normalize(value):
    return unicodedata.normalize('NFC',value).replace('_',' ').lower().strip()


def digest(path):
    value=hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda:stream.read(1024*1024),b''):value.update(block)
    return value.hexdigest()


def checked_roots(args):
    roots={'small':Path(args.samples_small).resolve(),'drive':Path(args.samples_drive).resolve()}
    for key,root in roots.items():
        assert root.is_dir() and root.name==('samples_small' if key=='small' else 'samples_for_drive'),root
    return roots


def make_manifest(args):
    roots=checked_roots(args)
    labels=json.loads((args.project/'ai_service/models/gesturesign_208/model200_labels.json').read_text(encoding='utf-8'))['words']
    known={normalize(x) for x in labels}
    control=json.loads(args.bench.read_text(encoding='utf-8'))
    controls={item['video'].replace('\\','/').split('/samples_small/',1)[1]:(index,normalize(item['word'])) for index,item in enumerate(control)}
    rows=[]
    for key,root in roots.items():
        for path in sorted(root.rglob('*.mp4')):
            resolved=path.resolve()
            assert resolved.is_relative_to(root),path
            relative=path.relative_to(root)
            assert not {'recordings','own_feats','trash','failed'} & {p.lower() for p in relative.parts}
            label=normalize(path.parent.name)
            index=None
            if key=='small' and relative.as_posix() in controls:index,label=controls[relative.as_posix()]
            rows.append(dict(id=key+'/'+relative.as_posix(),root=key,path=relative.as_posix(),
                label=label,in_vocab=label in known,control_order=index,bytes=path.stat().st_size,sha256=digest(path)))
    rows.sort(key=lambda r:(r['control_order'] is None,r['control_order'] if r['control_order'] is not None else 0,r['id']))
    assert len({r['id'] for r in rows})==len(rows)
    assert sum(r['control_order'] is not None for r in rows)==36
    document=dict(schema=1,created_utc=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),
        roots={key:root.name for key,root in roots.items()},labels=labels,clips=rows)
    args.output.write_text(json.dumps(document,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(dict(files=len(rows),by_root={key:sum(r['root']==key for r in rows) for key in roots},
        in_vocab=sum(r['in_vocab'] for r in rows),unique_bytes=len({r['sha256'] for r in rows}),
        label_count=len({r['label'] for r in rows}))),flush=True)


def run(args):
    sys.path.insert(0,str(args.project))
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.diag_dir.mkdir(parents=True,exist_ok=True)
    os.environ['MPLCONFIGDIR']=str(args.diag_dir/('mpl-'+args.variant))
    import cv2
    import mediapipe as mp
    import numpy as np
    import onnxruntime as ort
    from ai_service.gesturesign_stream import WordStream
    from ai_service.gesturesign_word import HolisticDetector,WordRecognizer
    expected='0.10.18' if args.variant=='linux18' else '0.10.21'
    assert mp.__version__==expected,(mp.__version__,expected)
    assert platform.system()==('Windows' if args.variant=='windows21' else 'Linux')
    # Verify the copied constructor options against source; do not modify production guards.
    tree=ast.parse((args.project/'ai_service/gesturesign_word.py').read_text(encoding='utf-8'))
    calls=[node for node in ast.walk(tree) if isinstance(node,ast.Call) and isinstance(node.func,ast.Attribute) and node.func.attr=='Holistic']
    assert len(calls)==1 and {k.arg:ast.literal_eval(k.value) for k in calls[0].keywords}==OPTIONS
    roots=checked_roots(args)
    manifest=json.loads(args.manifest.read_text(encoding='utf-8'))
    clips=manifest['clips']
    if args.control_only:clips=[r for r in clips if r['control_order'] is not None]
    diagnostic=next(r for r in clips if r['control_order'] is not None and r['label']==normalize('chú ý'))
    packages=Path(mp.__file__).parent
    metadata=dict(variant=args.variant,python=sys.version,platform=platform.platform(),
        mediapipe=mp.__version__,numpy=np.__version__,opencv=cv2.__version__,onnxruntime=ort.__version__,
        opencv_build=cv2.getBuildInformation(),
        options=OPTIONS,manifest_sha256=digest(args.manifest),source_sha256={name:digest(args.project/'ai_service'/name) for name in ['gesturesign_word.py','gesturesign_stream.py']},
        vendor_sha256={name:digest(args.project/'ai_service/vendor/gesturesign'/name) for name in ['__init__.py','features.py','landmarks.py','resample.py','types.py']},
        mediapipe_resources={p.relative_to(packages).as_posix():digest(p) for extension in ['*.tflite','*.binarypb'] for p in packages.rglob(extension)})
    args.output.with_suffix('.metadata.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')

    class Detector:
        def __init__(self):
            self.model=mp.solutions.holistic.Holistic(**OPTIONS)
            self.index=0
            self.values={}
        def detect(self,image):
            result=HolisticDetector.detect(self,image)
            self.values[self.index]=result.copy()
            return result

    detector=Detector()
    recognizer=WordRecognizer(args.project/'ai_service/models/gesturesign_208')
    stream=WordStream.__new__(WordStream)
    stream.detector=detector
    stream.recognizer=recognizer
    stream.reset()  # The production worker also warms once before acquiring a client.
    windows=[]
    include_vectors=False
    original_recognize=recognizer.recognize
    def traced(frames,stamps):
        result=original_recognize(frames,stamps)
        entry=dict(frames=len(frames),first_ms=float(stamps[0]),last_ms=float(stamps[-1]),candidates=result['candidates'])
        if include_vectors:entry.update(features_sha256=hashlib.sha256(result['features'].tobytes()).hexdigest(),embedding=result['embedding'].tolist())
        windows.append(entry)
        return result
    recognizer.recognize=traced

    def prepare(clip):
        root=roots[clip['root']]
        path=(root/clip['path']).resolve()
        assert path.is_relative_to(root) and digest(path)==clip['sha256'],'Input changed or escaped approved root'
        capture=cv2.VideoCapture(str(path))
        rate=capture.get(cv2.CAP_PROP_FPS)
        assert capture.isOpened() and rate>0,'Unreadable public clip'
        frames=[]
        index=0;due=0.
        backend=capture.getBackendName()
        try:
            while True:
                ok,image=capture.read()
                if not ok:break
                stamp=index*1000/rate
                index+=1
                if stamp+.001<due:continue
                due+=125
                factor=min(1.,640/max(image.shape[:2]))
                if factor<1:image=cv2.resize(image,(round(image.shape[1]*factor),round(image.shape[0]*factor)))
                ok,jpeg=cv2.imencode('.jpg',image,[cv2.IMWRITE_JPEG_QUALITY,92])
                assert ok
                image=cv2.imdecode(jpeg,cv2.IMREAD_COLOR)
                frames.append((stamp,image,False))
        finally:capture.release()
        assert frames,'No readable frames'
        last,image,_=frames[-1]
        frames.extend((last+125*i,np.zeros_like(image),True) for i in range(1,6))
        return frames,dict(fps=rate,backend=backend,decoded_frames=index)

    def evaluate(clip,frames,video,save=None):
        nonlocal include_vectors
        include_vectors=save is not None
        started=time.perf_counter()
        stream.reset()
        detector.values={}
        windows.clear()
        top=[];events=[];pixels=hashlib.sha256()
        first_sequence=None
        for index,(stamp,image,tail) in enumerate(frames):
            detector.index=index
            pixels.update(struct.pack('!d',stamp));pixels.update(image.tobytes())
            result=stream.process(dict(sequence=index,timestamp_ms=stamp),image)
            if result['events']:
                events.extend(result['events'])
                if not top:top=result['candidates'];first_sequence=index
        row=dict(id=clip['id'],label=clip['label'],root=clip['root'],in_vocab=clip['in_vocab'],
            control_order=clip['control_order'],top=top,events=events,windows=list(windows),
            first_event_sequence=first_sequence,frame_count=len(frames),sampled=len(detector.values),
            input_sha256=pixels.hexdigest(),video=video,seconds=time.perf_counter()-started)
        values=np.full((len(frames),543,3),np.nan,np.float32)
        mask=np.zeros(len(frames),bool)
        for index,value in detector.values.items():values[index]=value;mask[index]=True
        row['landmark_presence']={name:int(np.isfinite(values[:,indices,0]).all(axis=1).sum()) for name,indices in
            [('face',list(range(468))),('left',list(range(468,489))),('pose',list(range(489,522))),('right',list(range(522,543)))]}
        if save is not None:
            np.savez_compressed(save,landmarks=values,sampled=mask,
                stamps=np.array([x[0] for x in frames]),tail=np.array([x[2] for x in frames]))
        return row

    try:
        native_frames,video=prepare(diagnostic)
        np.savez_compressed(args.diag_dir/(args.variant+'-native-input.npz'),
            images=np.stack([x[1] for x in native_frames]),stamps=np.array([x[0] for x in native_frames]),
            tail=np.array([x[2] for x in native_frames]))
        diagnostics=[evaluate(diagnostic,native_frames,video,args.diag_dir/(args.variant+'-native-landmarks.npz'))]
        if args.variant=='windows21' and not args.canonical.exists():
            np.savez_compressed(args.canonical,images=np.stack([x[1] for x in native_frames]),
                stamps=np.array([x[0] for x in native_frames]),tail=np.array([x[2] for x in native_frames]))
        with np.load(args.canonical,allow_pickle=False) as canonical:
            frames=list(zip(canonical['stamps'],canonical['images'],canonical['tail']))
        for repeat in range(3):
            diagnostics.append(evaluate(diagnostic,frames,dict(source='identical Windows decoded JPEG pixels'),
                args.diag_dir/(args.variant+'-canonical-'+str(repeat)+'-landmarks.npz')))
        # Isolate post-detector math/segmentation using the same Windows landmarks.
        reference_path=args.diag_dir/'windows21-canonical-0-landmarks.npz'
        with np.load(reference_path,allow_pickle=False) as reference:
            reference_values=reference['landmarks'].copy()
            reference_sampled=reference['sampled'].copy()
        actual_detect=detector.detect
        def fixed_detect(image):
            assert reference_sampled[detector.index],'Sampling differs for identical timestamps'
            result=reference_values[detector.index].copy()
            detector.values[detector.index]=result
            return result
        detector.detect=fixed_detect
        try:
            diagnostics.append(evaluate(diagnostic,frames,dict(source='identical Windows landmarks'),
                args.diag_dir/(args.variant+'-fixed-landmarks.npz')))
        finally:detector.detect=actual_detect
        (args.diag_dir/(args.variant+'-diagnostic.json')).write_text(json.dumps(diagnostics,ensure_ascii=False,indent=2),encoding='utf-8')
        if args.diagnostics_only:return
        # Independent clips reset the graph; partition only after the shared
        # diagnostic so each process verifies the same canonical input first.
        part,total=map(int,args.partition.split('/'))
        assert 0<=part<total<=8
        clips=[clip for index,clip in enumerate(clips) if index%total==part]
        completed=set()
        if args.resume and args.output.exists():
            completed={json.loads(line)['id'] for line in args.output.read_text(encoding='utf-8').splitlines() if line}
        with args.output.open('a' if args.resume else 'w',encoding='utf-8') as output:
            for index,clip in enumerate(clips):
                if clip['id'] in completed:continue
                try:
                    frames,video=prepare(clip)
                    row=evaluate(clip,frames,video)
                except (OSError,ValueError,AssertionError,cv2.error) as error:
                    row={**clip,'top':[],'events':[],'error':str(error)[:300]}
                output.write(json.dumps(row,ensure_ascii=False)+'\n');output.flush()
                if index%25==0:print(json.dumps(dict(variant=args.variant,processed=index+1,total=len(clips))),flush=True)
    finally:detector.model.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['manifest','run'])
    parser.add_argument('--project',type=Path,default=Path(__file__).resolve().parents[2])
    parser.add_argument('--samples-small',required=True)
    parser.add_argument('--samples-drive',required=True)
    parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--bench',type=Path)
    parser.add_argument('--manifest',type=Path)
    parser.add_argument('--variant',choices=['windows21','linux21','linux18'])
    parser.add_argument('--diag-dir',type=Path)
    parser.add_argument('--canonical',type=Path)
    parser.add_argument('--diagnostics-only',action='store_true')
    parser.add_argument('--control-only',action='store_true')
    parser.add_argument('--resume',action='store_true')
    parser.add_argument('--partition',default='0/1',help='Zero-based part/count for independent clips')
    args=parser.parse_args()
    if args.action=='manifest':
        assert args.bench is not None
        make_manifest(args)
    else:
        assert all([args.manifest,args.variant,args.diag_dir,args.canonical])
        run(args)


if __name__=='__main__':main()

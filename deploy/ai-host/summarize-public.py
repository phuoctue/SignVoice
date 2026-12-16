"""Export aggregate metrics/public predictions only; never export frames or landmarks."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import shutil


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('evidence',type=Path)
    parser.add_argument('destination',type=Path)
    args=parser.parse_args()
    source=args.evidence
    target=args.destination
    manifest=read(source/'manifest.json')
    clips=manifest['clips']
    ids={r['id'] for r in clips}
    assert len(ids)==len(clips)
    variants=['windows21','linux21','linux18']
    data={}
    for variant in variants:
        rows=[json.loads(line) for line in (source/(variant+'.jsonl')).read_text(encoding='utf-8').splitlines() if line]
        assert len(rows)==len(clips) and {r['id'] for r in rows}==ids,(variant,len(rows))
        data[variant]={r['id']:r for r in rows}
        assert all(data[variant][r['id']]['label']==r['label'] and data[variant][r['id']]['in_vocab']==r['in_vocab'] for r in clips)

    def labels(row):
        return [entry['label'] for entry in row['top']]

    def correct(variant,clip,k=1):
        return clip['label'] in labels(data[variant][clip['id']])[:k]

    def metric(variant,selected):
        rows=[data[variant][r['id']] for r in selected]
        return dict(n=len(rows),top1=sum(correct(variant,r) for r in selected),
            top3=sum(correct(variant,r,3) for r in selected),
            no_publication=sum(not r['top'] for r in rows),errors=sum('error' in r for r in rows))

    groups=dict(all=clips,in_vocab=[r for r in clips if r['in_vocab']],
        out_of_vocab=[r for r in clips if not r['in_vocab']],
        controls=[r for r in clips if r['control_order'] is not None])
    for root in ['small','drive']:
        groups[root]=[r for r in clips if r['root']==root]
        groups[root+'_in_vocab']=[r for r in groups[root] if r['in_vocab']]
    summary=dict(schema=1,manifest_sha256=sha(source/'manifest.json'),
        source_files=len(clips),unique_file_sha256=len({r['sha256'] for r in clips}),
        label_count=len({r['label'] for r in clips}),
        metrics={v:{name:metric(v,selected) for name,selected in groups.items()} for v in variants},
        paired={},metadata={},result_sha256={v:sha(source/(v+'.jsonl')) for v in variants})
    for name in ['cpu-quota-change','quota4-diagnostic-check','linux-partition-resume','linux-partition-diagnostic-check']:
        if (source/(name+'.json')).exists():summary[name]=read(source/(name+'.json'))
    for variant in variants:
        metadata=read(source/(variant+'.metadata.json'))
        assert metadata['manifest_sha256']==summary['manifest_sha256'],variant
        summary['metadata'][variant]={k:metadata[k] for k in ['python','platform','mediapipe','numpy','opencv','opencv_build','onnxruntime','options','source_sha256','vendor_sha256','mediapipe_resources']}
    for variant in variants[1:]:
        reference=data['windows21']
        current=data[variant]
        summary['paired'][variant]={}
        for name,selected in groups.items():
            summary['paired'][variant][name]=dict(n=len(selected),
                same_top1=sum(labels(reference[r['id']])[:1]==labels(current[r['id']])[:1] for r in selected),
                same_input=sum(reference[r['id']]['input_sha256']==current[r['id']]['input_sha256'] for r in selected if 'input_sha256' in reference[r['id']] and 'input_sha256' in current[r['id']]),
                both_correct=sum(correct('windows21',r) and correct(variant,r) for r in selected),
                windows_only_correct=sum(correct('windows21',r) and not correct(variant,r) for r in selected),
                linux_only_correct=sum(not correct('windows21',r) and correct(variant,r) for r in selected),
                both_wrong=sum(not correct('windows21',r) and not correct(variant,r) for r in selected))
    diagnostic=read(source/'chuy-summary.json')
    summary['chuy']={k:diagnostic[k] for k in ['frames','source_frames','identical_canonical_input','cross','within','resources','linux_arrays_identical']}
    summary['chuy']['predictions']={v:[{k:r[k] for k in ['top','first_event_sequence','landmark_presence']} for r in diagnostic['predictions'][v]] for v in variants}
    summary['chuy']['feature_hashes']={v:[[w['features_sha256'] for w in r['windows']] for r in diagnostic['predictions'][v]] for v in variants}
    target.mkdir(parents=True,exist_ok=True)
    columns=['id','sha256','root','label','in_vocab','control_order']
    for v in variants:columns.extend(v+'_'+k for k in ['top1','top2','top3','score1','first_event_sequence','frame_count','sampled','input_sha256','error'])
    with (target/'predictions.csv').open('w',encoding='utf-8',newline='') as stream:
        writer=csv.DictWriter(stream,fieldnames=columns);writer.writeheader()
        for clip in clips:
            result={k:clip[k] for k in columns[:6]}
            for v in variants:
                row=data[v][clip['id']]
                top=row['top']
                for i in range(3):result[v+'_top'+str(i+1)]=top[i]['label'] if len(top)>i else ''
                result[v+'_score1']=top[0]['score'] if top else ''
                for key in ['first_event_sequence','frame_count','sampled','input_sha256','error']:result[v+'_'+key]=row.get(key,'')
            writer.writerow(result)
    with (target/'predictions.csv').open(encoding='utf-8',newline='') as stream:
        differences=[r for r in csv.DictReader(stream) if any(r['windows21_top1']!=r[v+'_top1'] for v in variants[1:])]
    with (target/'disagreements.csv').open('w',encoding='utf-8',newline='') as stream:
        writer=csv.DictWriter(stream,fieldnames=columns);writer.writeheader();writer.writerows(differences)
    summary['disagreement_rows']=len(differences)
    summary['probe_sha256']=sha(Path(__file__).with_name('investigate-public.py'))
    (target/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    shutil.copyfile(source/'chuy-per-frame.csv',target/'chuy-per-frame.csv')
    print(json.dumps(dict(metrics=summary['metrics'],paired=summary['paired']),ensure_ascii=False,indent=2))


if __name__=='__main__':main()

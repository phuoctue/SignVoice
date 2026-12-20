"""SignVoice letter and digit tracking and recognition."""
import os
import sys
# Keep Vietnamese diagnostics readable in Windows terminals and redirected logs.
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
# Leave CPU capacity for MediaPipe and capture while TensorFlow matches sequences.
os.environ.setdefault("TF_NUM_INTRAOP_THREADS", "2")
os.environ.setdefault("TF_NUM_INTEROP_THREADS", "1")
import json
import time
from pathlib import Path
from collections import deque
import numpy as np

GLYPH_BUNDLE=json.loads(Path(__file__).with_name('model_bundle.json').read_text(encoding='utf-8'))
GLYPH_HASHES={name:file['sha256'] for name,file in GLYPH_BUNDLE['files'].items() if name!='recognizer_config.json'}
GLYPH_DIR=Path(__file__).parent/'models'/GLYPH_BUNDLE['directory']

# BEGIN SHARED SIGNVOICE CODE — same definitions as this notebook CELL 4.
SCHEMA = "signvoice_hybrid_v5"
DYNAMIC_LABELS = {"ă", "â", "ê", "ô", "ơ", "ư"}
SEQUENCE_STEPS = 24
DOMAIN_CONFUSIONS = [("1","d"),("2","v"),("4","b"),("6","y"),("7","l"),("8","l")]

EXTRACTOR_VERSION = "stable_two_hand_v6_camera640"
TRACKED_PIPELINES = {"stable_two_hand_v1","stable_two_hand_v2","stable_two_hand_v3","stable_two_hand_v4","stable_two_hand_v5",EXTRACTOR_VERSION,"stable_two_hand_v6_camera640"}
COMPOUND_LETTER_LABELS = {"ă","â","ê","ô","ơ","ư"}

class HandSlotTracker:
    """Associate observed hands using motion and shape, including crossed wrists."""
    def __init__(self,max_gap=.90):
        self.max_gap=max_gap;self.reset()
    def reset(self):self.previous={}
    def assign(self,found,now):
        from itertools import permutations
        self.previous={slot:info for slot,info in self.previous.items() if 0<=now-info['time']<=self.max_gap}
        if not found:return []
        found=found[:2]
        positions=[np.array([abs(item[2][0]),item[2][3]],np.float32) for item in found]
        if not self.previous:slots=[1] if len(found)==1 else [0,1]
        else:
            best=None
            for slots in permutations((0,1),len(found)):
                cost=0.
                for item,pos,slot in zip(found,positions,slots):
                    old=self.previous.get(slot)
                    if old is None:cost+=.45;continue
                    dt=min(max(now-old['time'],0.),.25)
                    step=old['velocity']*dt
                    step*=min(1.,.15/max(float(np.linalg.norm(step)),1e-6))
                    cost+=float(np.linalg.norm(pos-old['position']-step))
                    raw=item[1];flipped=raw.copy();flipped[:,0]*=-1
                    # Handedness can flicker during occlusion; it is weak evidence.
                    cost+=.12*min(float(np.linalg.norm(raw-old['pose'])),float(np.linalg.norm(flipped-old['pose'])))/np.sqrt(63)
                    if len(item)>4 and item[4] and old['category'] and item[4]!=old['category']:cost+=.06
                if best is None or cost<best[0]:best=(cost,slots)
            slots=best[1]
        assigned=[]
        for item,pos,slot in zip(found,positions,slots):
            old=self.previous.get(slot)
            category=(old['category'] if old and old['category'] else item[4] if len(item)>4 else '')
            detected=item[4] if len(item)>4 else ''
            if category and detected and category!=detected:
                local=item[1].copy();local[:,0]*=-1
                wrist=item[2].copy();wrist[0]*=-1
                item=(item[0],local,wrist,item[3],category)
            dt=now-old['time'] if old else 0.
            velocity=(.5*old['velocity']+.5*(pos-old['position'])/dt) if old and .01<=dt<=.35 else np.zeros(2,np.float32)
            self.previous[slot]={'position':pos,'velocity':velocity,'pose':item[1].copy(),'category':category,'time':now}
            assigned.append((slot,item))
        return assigned

def repair_short_hand_gaps(pose,wrist,times,max_gap=.20):
    """Interpolate only short, bracketed omissions of the same tracked hand."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3).copy()
    w=np.asarray(wrist,np.float32).reshape(-1,2,4).copy();times=np.asarray(times)
    for hand in range(2):
        valid=np.flatnonzero(np.any(p[:,hand]!=0,axis=(1,2)))
        for left,right in zip(valid[:-1],valid[1:]):
            elapsed=times[right]-times[left]
            if right-left<=1 or elapsed<=0 or elapsed>max_gap:continue
            for i in range(left+1,right):
                alpha=float((times[i]-times[left])/elapsed)
                p[i,hand]=(1-alpha)*p[left,hand]+alpha*p[right,hand]
                w[i,hand]=(1-alpha)*w[left,hand]+alpha*w[right,hand]
    return p.reshape(-1,126),w.reshape(-1,8)

class OpenCVHandMotion:
    """Track real hand texture between frames; hints guide re-detection only."""
    def __init__(self):self.reset()
    def reset(self):
        self.gray=None;self.stamp=None;self.tracks=[];self.arrows=[];self.motion_mask=None
    def begin(self,rgb,stamp):
        import cv2
        gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY);self.arrows=[]
        usable=(self.gray is not None and self.gray.shape==gray.shape and
                self.stamp is not None and 0<stamp-self.stamp<=350)
        self.motion_mask=np.zeros_like(gray)
        if usable:
            for track in self.tracks:
                points=track['points']
                if len(points)<6:continue
                moved,status,_=cv2.calcOpticalFlowPyrLK(self.gray,gray,points,None,
                    winSize=(21,21),maxLevel=3,criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,20,.03))
                if moved is None:continue
                back,back_status,_=cv2.calcOpticalFlowPyrLK(gray,self.gray,moved,None,
                    winSize=(21,21),maxLevel=3)
                if back is None:continue
                old=points.reshape(-1,2);new=moved.reshape(-1,2)
                good=(status.ravel()!=0)&(back_status.ravel()!=0)&(np.linalg.norm(back.reshape(-1,2)-old,axis=1)<1.5)
                good&=(new[:,0]>=0)&(new[:,0]<gray.shape[1])&(new[:,1]>=0)&(new[:,1]<gray.shape[0])
                delta=new-old;shift=np.median(delta[good],axis=0) if good.sum()>=6 else None
                if shift is None:track['points']=np.empty((0,1,2),np.float32);continue
                # Reject incoherent/background flow instead of inventing a hand.
                good&=np.linalg.norm(delta-shift,axis=1)<max(3.,float(np.linalg.norm(shift))*.6)
                if good.sum()<6:track['points']=np.empty((0,1,2),np.float32);continue
                shift=np.median(delta[good],axis=0);track['box']+=np.tile(shift,2)
                track['wrist']+=shift;track['points']=new[good].reshape(-1,1,2).astype(np.float32)
                for a,b in zip(old[good][::4],new[good][::4]):self.arrows.append((a.copy(),b.copy()))
                x0,y0,x1,y1=np.round(track['box']).astype(int)
                x0,x1=np.clip([x0,x1],0,gray.shape[1]);y0,y1=np.clip([y0,y1],0,gray.shape[0])
                if x1>x0 and y1>y0:
                    diff=cv2.absdiff(gray[y0:y1,x0:x1],self.gray[y0:y1,x0:x1])
                    self.motion_mask[y0:y1,x0:x1]=cv2.threshold(diff,18,255,cv2.THRESH_BINARY)[1]
            self.tracks=[t for t in self.tracks if len(t['points'])>=6 and stamp-t['observed']<=350]
        else:self.tracks=[]
        self.gray=gray;self.stamp=stamp
    def missing_bounds(self,hands):
        if self.gray is None:return None
        h,w=self.gray.shape
        visible=[np.array([hand[0].x*w,hand[0].y*h]) for hand in hands]
        for track in self.tracks:
            radius=max(float(np.max(track['box'][2:]-track['box'][:2])),24.)
            if any(np.linalg.norm(point-track['wrist'])<radius*.65 for point in visible):continue
            lo=track['box'][:2]-radius*.7;hi=track['box'][2:]+radius*.7
            x0,y0=np.floor(np.maximum(lo,0)).astype(int);x1,y1=np.ceil(np.minimum(hi,[w,h])).astype(int)
            if x1-x0>=32 and y1-y0>=32:return (x0,y0,x1,y1)
        return None
    def observe(self,hands):
        import cv2
        if self.gray is None:return
        h,w=self.gray.shape;fresh=[]
        for hand in hands:
            xy=np.array([[p.x*w,p.y*h] for p in hand],np.float32)
            mask=np.zeros_like(self.gray)
            cv2.fillConvexPoly(mask,cv2.convexHull(np.round(xy).astype(np.int32)),255)
            points=cv2.goodFeaturesToTrack(self.gray,maxCorners=32,qualityLevel=.03,minDistance=4,mask=mask)
            if points is not None and len(points)>=6:
                fresh.append(dict(points=points,box=np.r_[xy.min(axis=0),xy.max(axis=0)],wrist=xy[0].copy(),observed=self.stamp))
        # Keep a short texture track of an unobserved hand to search its new ROI.
        for track in self.tracks:
            radius=max(float(np.max(track['box'][2:]-track['box'][:2])),24.)
            if not any(np.linalg.norm(track['wrist']-np.array([hand[0].x*w,hand[0].y*h]))<radius*.65 for hand in hands):
                fresh.append(track)
        self.tracks=fresh[:2]

class ResilientHandLandmarker:
    """Keep VIDEO observations; merge distinct IMAGE detections on loss of a hand."""
    def __init__(self,task,video=True,opencv_assist=False):
        self.task=str(task);self.video=video;self.detector=None;self.fallback=None
        self.last_retry=-100000;self.recovered=False;self.last_pair=None;self.pair_stamp=-100000;self.clahe=None
        self.target_hands=2;self.search_regions=True;self.retry_index=0
        self.motion=OpenCVHandMotion() if opencv_assist and video else None
        self.last_observed=None;self.observed_stamp=-100000
    def __enter__(self):
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        self.detector=vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=self.task),
            running_mode=vision.RunningMode.VIDEO if self.video else vision.RunningMode.IMAGE,
            num_hands=2,min_hand_detection_confidence=.35,min_hand_presence_confidence=.35,min_tracking_confidence=.5))
        return self
    def close(self):
        if self.detector:self.detector.close();self.detector=None
        if self.fallback:self.fallback.close();self.fallback=None
    def __exit__(self,*args):self.close()
    @staticmethod
    def points(hand):return np.array([[p.x,p.y] for p in hand],np.float32)
    @classmethod
    def duplicate(cls,a,b):
        a,b=cls.points(a),cls.points(b)
        radius=max(float(np.linalg.norm(a-a[0],axis=1).max()),float(np.linalg.norm(b-b[0],axis=1).max()),.025)
        palm=[0,5,9,13,17]
        return (float(np.linalg.norm(a[0]-b[0]))<.40*radius and
                float(np.median(np.linalg.norm(a-b,axis=1)))<.28*radius) or (
                float(np.median(np.linalg.norm(a[palm]-b[palm],axis=1)))<.18*radius and
                float(np.median(np.linalg.norm(a-b,axis=1)))<.38*radius)
    @classmethod
    def merge(cls,primary,recovered):
        from copy import deepcopy
        merged=deepcopy(primary)
        for i,hand in enumerate(recovered.hand_landmarks or []):
            if len(merged.hand_landmarks)>=2:break
            if any(cls.duplicate(hand,old) for old in merged.hand_landmarks):continue
            merged.hand_landmarks.append(hand)
            merged.handedness.append(recovered.handedness[i])
            merged.hand_world_landmarks.append(recovered.hand_world_landmarks[i])
        return merged
    def _retry(self,image,result,stamp):
        self.recovered=False
        count=len(result.hand_landmarks or [])
        recently_bimanual=self.last_pair is not None and stamp-self.pair_stamp<=900
        delay=250 if count==0 or recently_bimanual else 750
        if count<self.target_hands and stamp-self.last_retry>=delay:
            self.last_retry=stamp
            import cv2,mediapipe as mp
            from mediapipe.tasks import python
            from mediapipe.tasks.python import vision
            if self.fallback is None:
                self.fallback=vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
                    base_options=python.BaseOptions(model_asset_path=self.task),running_mode=vision.RunningMode.IMAGE,
                    num_hands=2,min_hand_detection_confidence=.35,min_hand_presence_confidence=.35))
            rgb=image.numpy_view();height,width=rgb.shape[:2]
            self.retry_index+=1;attempt=self.retry_index%3;retry_image=image;bounds=None
            flow_bounds=self.motion.missing_bounds(result.hand_landmarks or []) if self.motion and self.search_regions else None
            if self.search_regions and count==1 and not recently_bimanual and attempt==0:
                # Search the other side at higher effective palm resolution.
                # This is enabled for the alphabet when a second visible hand
                # (e.g. touching the head) can hide the signing hand.
                x=float(result.hand_landmarks[0][0].x)
                x0,x1=(int(.40*width),width) if x<.5 else (0,int(.60*width))
                crop=np.ascontiguousarray(rgb[:,x0:x1])
                retry_image=mp.Image(image_format=mp.ImageFormat.SRGB,data=crop);bounds=(x0,0,x1,height)
            if count<2 and recently_bimanual:
                # Search only the recently observed missing hand; never replay its old landmarks.
                missing=[h for h in self.last_pair if not any(self.duplicate(h,v) for v in result.hand_landmarks)]
                if missing:
                    pts=self.points(missing[0]);lo=pts.min(axis=0);hi=pts.max(axis=0)
                    pad=max(float((hi-lo).max())*.80,.08)
                    x0,y0=np.floor(np.maximum(lo-pad,0)*[width,height]).astype(int)
                    x1,y1=np.ceil(np.minimum(hi+pad,1)*[width,height]).astype(int)
                    if x1-x0>=32 and y1-y0>=32:
                        crop=np.ascontiguousarray(rgb[y0:y1,x0:x1])
                        retry_image=mp.Image(image_format=mp.ImageFormat.SRGB,data=crop);bounds=(x0,y0,x1,y1)
            if flow_bounds is not None:
                x0,y0,x1,y1=flow_bounds
                crop=np.ascontiguousarray(rgb[y0:y1,x0:x1])
                retry_image=mp.Image(image_format=mp.ImageFormat.SRGB,data=crop);bounds=flow_bounds
            if self.search_regions and bounds is None and count==0 and self.last_observed is not None and 0<stamp-self.observed_stamp<=350:
                # A temporarily lost single signing hand needs a search ROI too.
                # Previously only a last observed pair could guide re-acquisition.
                pts=np.concatenate([self.points(hand) for hand in self.last_observed])
                lo=pts.min(axis=0);hi=pts.max(axis=0);pad=max(float((hi-lo).max())*.5,.07)
                x0,y0=np.floor(np.maximum(lo-pad,0)*[width,height]).astype(int)
                x1,y1=np.ceil(np.minimum(hi+pad,1)*[width,height]).astype(int)
                if x1-x0>=48 and y1-y0>=48:
                    retry_image=mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(rgb[y0:y1,x0:x1]));bounds=(x0,y0,x1,y1)
            if bounds is None and attempt==1:
                lab=cv2.cvtColor(rgb,cv2.COLOR_RGB2LAB)
                if self.clahe is None:self.clahe=cv2.createCLAHE(clipLimit=2.,tileGridSize=(8,8))
                lab[:,:,0]=self.clahe.apply(lab[:,:,0])
                enhanced=np.ascontiguousarray(cv2.cvtColor(lab,cv2.COLOR_LAB2RGB))
                retry_image=mp.Image(image_format=mp.ImageFormat.SRGB,data=enhanced)
            if flow_bounds is None and self.search_regions and count==1 and not recently_bimanual and attempt==2:
                # Zoom the visible hand and its surrounding support-hand area.
                # This also initializes tracking when two palms overlap at entry.
                points=self.points(result.hand_landmarks[0]) if result.hand_landmarks else None
                if points is not None:
                    lo=points.min(axis=0);hi=points.max(axis=0)
                    pad=max(float((hi-lo).max())*.85,.12)
                    x0,y0=np.floor(np.maximum(lo-pad,0)*[width,height]).astype(int)
                    x1,y1=np.ceil(np.minimum(hi+pad,1)*[width,height]).astype(int)
                    if x1-x0>=48 and y1-y0>=48:
                        crop=np.ascontiguousarray(rgb[y0:y1,x0:x1])
                        retry_image=mp.Image(image_format=mp.ImageFormat.SRGB,data=crop);bounds=(x0,y0,x1,y1)
            # Bound recovery work to one extra inference per retry. Several full
            # IMAGE passes on every missing support hand starved camera sampling.
            found=self.fallback.detect(retry_image)
            if bounds is not None:
                x0,y0,x1,y1=bounds
                for hand in found.hand_landmarks:
                    for lm in hand:
                        lm.x=(x0+lm.x*(x1-x0))/width;lm.y=(y0+lm.y*(y1-y0))/height;lm.z*=float(x1-x0)/width
            result=self.merge(result,found)
            self.recovered=len(result.hand_landmarks)>count
        if len(result.hand_landmarks)==2:
            from copy import deepcopy
            self.last_pair=deepcopy(result.hand_landmarks);self.pair_stamp=stamp
        if result.hand_landmarks:
            from copy import deepcopy
            self.last_observed=deepcopy(result.hand_landmarks);self.observed_stamp=stamp
        return result
    def detect_for_video(self,image,timestamp_ms):
        if self.motion:self.motion.begin(image.numpy_view(),timestamp_ms)
        result=self.detector.detect_for_video(image,timestamp_ms)
        result=self._retry(image,result,timestamp_ms)
        if self.motion:self.motion.observe(result.hand_landmarks or [])
        return result
    def detect(self,image):
        # Independent IMAGE inputs must not inherit another image's retry timer/ROI.
        self.last_retry=-100000;self.last_pair=None;self.pair_stamp=-100000
        self.last_observed=None;self.observed_stamp=-100000
        return self._retry(image,self.detector.detect(image),0)

class SigningContextTracker:
    """A coarse eye/face anchor; no identity storage or extra model download."""
    def __init__(self,model_path=None):
        import cv2
        self.detector=None
        if model_path is not None:
            from mediapipe.tasks import python
            from mediapipe.tasks.python import vision
            self.detector=vision.FaceDetector.create_from_options(vision.FaceDetectorOptions(
                base_options=python.BaseOptions(model_asset_path=str(model_path)),min_detection_confidence=.5))
        self.eyes=cv2.CascadeClassifier(cv2.data.haarcascades+'haarcascade_eye_tree_eyeglasses.xml')
        self.anchor=np.zeros(4,np.float32);self.last_seen=-np.inf;self.next_check=-np.inf
        self.reference_scale=0.;self.reference_seen=-np.inf
    def update(self,frame,now):
        import cv2
        if now>=self.next_check:
            self.next_check=now+.40
            h,w=frame.shape[:2];factor=min(1.,640/w)
            gray=cv2.cvtColor(cv2.resize(frame,(round(w*factor),round(h*factor))),cv2.COLOR_BGR2GRAY)
            candidates=[]
            if self.detector is not None:
                import mediapipe as mp
                result=self.detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(frame,cv2.COLOR_BGR2RGB)))
                for detection in result.detections:
                    if len(detection.keypoints)<2:continue
                    eyes=np.array([[point.x,point.y*h/w] for point in detection.keypoints[:2]],np.float32)
                    scale=2.3*float(np.linalg.norm(eyes[1]-eyes[0]))
                    center=eyes.mean(axis=0)
                    if .035<scale<.9:candidates.append(np.array([center[0],center[1],scale,1.],np.float32))
            elif not self.eyes.empty():
                eyes=self.eyes.detectMultiScale(gray,1.05,4,minSize=(12,12))
                for i,(x,y,bw,bh) in enumerate(eyes):
                    a=np.array([x+bw/2,y+bh/2])
                    for xx,yy,ww,hh in eyes[i+1:]:
                        b=np.array([xx+ww/2,yy+hh/2]);distance=float(np.linalg.norm(a-b))
                        if abs(a[1]-b[1])>.30*distance or not 1.8<distance/max((bw+ww)/2,1)<3.8:continue
                        if max(bw,ww)/max(min(bw,ww),1)>1.8:continue
                        center=(a+b)/2;scale=2.3*distance/(w*factor)
                        if not .07<scale<.70:continue
                        candidates.append(np.array([center[0]/(w*factor),center[1]/(w*factor),scale,1.],np.float32))
            if candidates:
                best=max(candidates,key=lambda a:float(a[2]))
                # A masked eye must not be accepted as a whole face. Require a
                # plausible pair, and retain the foreground scale during brief
                # occlusion rather than switching to smaller background faces.
                scale_ok=now-self.reference_seen>10. or best[2]>=.70*self.reference_scale
                consistent=now-self.last_seen>1.2 or np.linalg.norm(best[:2]-self.anchor[:2])<1.5*self.anchor[2]
                if scale_ok and consistent:
                    self.anchor=best;self.last_seen=now
                    self.reference_scale=float(best[2]);self.reference_seen=now
        if now-self.last_seen>1.2:return np.zeros(4,np.float32)
        return self.anchor.copy()
    def close(self):
        if self.detector is not None:self.detector.close();self.detector=None

def foreground_hand_result(result,width,height,context=None,min_radius=.025):
    """Discard tiny background hands before they can change tracking slots."""
    from copy import deepcopy
    out=deepcopy(result);keep=[]
    anchor=np.asarray(context if context is not None else np.zeros(4),np.float32)
    # A folded supporting fist is smaller than an open palm. Do not remove it
    # merely because a large, nearby face supplied the scale reference.
    threshold=max(.012,.10*float(anchor[2])) if anchor[3]>0 else min_radius
    for i,hand in enumerate(result.hand_landmarks or []):
        points=np.array([[lm.x,lm.y*height/width,lm.z] for lm in hand],np.float32)
        radius=float(np.linalg.norm(points-points[:1],axis=1).max())
        if radius<threshold:continue
        if anchor[3]>0 and abs(float(points[0,0])-float(anchor[0]))>max(.35,4*float(anchor[2])):continue
        keep.append(i)
    out.hand_landmarks=[result.hand_landmarks[i] for i in keep]
    out.handedness=[result.handedness[i] for i in keep]
    out.hand_world_landmarks=[result.hand_world_landmarks[i] for i in keep]
    return out

def unit(x):
    x = np.asarray(x, np.float32)
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-8)

def features_from_result(result, width, height, legacy=False, allow_low_hands=False, tracker=None, now=0., keep_both_hands=False):
    """126 pose coordinates + 8 wrist/scale values, same for train and camera.

    Single hand always occupies slot 1. For the new schema, canonicalize the
    detector's handedness so a mirrored one-hand image has the same pose.
    Display mirroring is independent of the image passed to MediaPipe.
    Live inference accepts low wrists; the default preserves existing TRAIN caches.
    """
    found = []
    for i, landmarks in enumerate(result.hand_landmarks or []):
        pts = np.asarray([[p.x*width, p.y*height, p.z*width] for p in landmarks], np.float32)
        wrist = pts[0].copy()
        local = pts - wrist
        radius = float(np.linalg.norm(local, axis=1).max())
        if radius <= 1e-6 or not np.isfinite(pts).all():
            continue
        if (not allow_low_hands and wrist[1]/height > .82) or radius/width < .012:
            continue  # TRAIN rest-hand filter; live never imposes an absolute wrist-height gate.
        local /= radius
        category = ""
        if getattr(result, "handedness", None) and i < len(result.handedness):
            category = result.handedness[i][0].category_name
        direction = -1.0 if not legacy and category == "Left" else 1.0
        local[:,0] *= direction
        found.append((float(wrist[0]), local,
                      np.array([direction*wrist[0]/width, wrist[1]/width, radius/width, wrist[1]/height], np.float32), landmarks, category))
    found.sort(key=lambda item: item[0])
    pose, wrist = np.zeros((2,21,3), np.float32), np.zeros((2,4), np.float32)
    # A hanging second hand in a full-body video must not change the signing hand's slot.
    if len(found)==2 and not keep_both_hands:
        higher,lower=sorted(found,key=lambda item:item[2][1])
        if (lower[2][3]>.55 and lower[2][1]-higher[2][1]>2.5*max(higher[2][2],lower[2][2])
                and np.mean(lower[1][[8,12,16,20],1])>.25):
            found=[higher]
    selected = found[:2]
    slots = [1] if len(selected) == 1 else list(range(len(selected)))
    assigned=tracker.assign(selected,now) if tracker is not None else zip(slots,selected)
    for slot, item in assigned:
        pose[slot], wrist[slot] = item[1], item[2]
    return pose.reshape(126), wrist.reshape(8), [item[3] for item in selected]

def prepare_sign_sequence(pose,wrist,observed=None):
    """Remove only clearly stationary, downward rest hands; preserve supporting hands."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3).copy()
    w=np.asarray(wrist,np.float32).reshape(-1,2,4).copy()
    measured=None if observed is None else np.asarray(observed,bool).reshape(-1,2).copy()
    if measured is not None and len(measured)!=len(p):raise ValueError('Observation mask length differs from pose')
    present=np.any(p!=0,axis=(2,3));n=len(p)
    if n>=6:
        for hand in range(2):
            other=1-hand;ids=np.flatnonzero(present[:,hand]);other_ids=np.flatnonzero(present[:,other])
            if len(ids)<6 or len(other_ids)<6:continue
            radius=max(float(np.median(w[ids,hand,2])),.015)
            xy=w[ids,hand,:2].copy();xy[:,0]=np.abs(xy[:,0])
            span=float(np.linalg.norm(np.quantile(xy,.9,axis=0)-np.quantile(xy,.1,axis=0)))/radius
            other_xy=w[other_ids,other,:2].copy();other_xy[:,0]=np.abs(other_xy[:,0])
            other_span=float(np.linalg.norm(np.quantile(other_xy,.9,axis=0)-np.quantile(other_xy,.1,axis=0)))/max(float(np.median(w[other_ids,other,2])),.015)
            low=float(np.median(w[ids,hand,3]))
            downward=float(np.median(p[ids,hand][:,[8,12,16,20],1]))>.20
            resting=(low>.78 and low-float(np.quantile(w[other_ids,other,3],.2))>.18
                     and span<.45 and float(p[ids,hand].std(axis=0).mean())<.045
                     and downward and other_span>.75)
            if resting:
                p[:,hand]=0;w[:,hand]=0;present[:,hand]=False
                if measured is not None:measured[:,hand]=False
    # A one-hand sign may switch slots after a detector reset. Canonicalize only
    # sequences without sustained simultaneous evidence; do not flatten real bimanual signs.
    if int(np.all(present,axis=1).sum())<3:
        single=present.sum(axis=1)==1;from_zero=single & present[:,0]
        p[from_zero,1]=p[from_zero,0];w[from_zero,1]=w[from_zero,0]
        p[from_zero,0]=0;w[from_zero,0]=0
        if measured is not None:
            measured[from_zero,1]=measured[from_zero,0];measured[from_zero,0]=False
    if measured is not None:
        measured &= np.any(p!=0,axis=(2,3))
        return p.reshape(-1,126),w.reshape(-1,8),measured
    return p.reshape(-1,126),w.reshape(-1,8)

def resample(seq, length=40):
    seq=np.asarray(seq,np.float32)
    if not len(seq):raise ValueError('Empty sign sequence')
    t=np.linspace(0,len(seq)-1,length)
    left=np.floor(t).astype(int);right=np.minimum(left+1,len(seq)-1)
    alpha=(t-left).reshape((-1,)+(1,)*(seq.ndim-1))
    return ((1-alpha)*seq[left]+alpha*seq[right]).astype(np.float32)

def gesture_interval(pose,wrist,context=None):
    """Trim observable rest only at the two boundaries, never between sign steps."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3);w=np.asarray(wrist,np.float32).reshape(-1,2,4)
    present=np.any(p!=0,axis=(2,3));ids=np.flatnonzero(present.any(axis=1))
    if len(ids)<3:raise ValueError('Fewer than 3 usable hand frames')
    first,last=int(ids[0]),int(ids[-1]+1)
    elevation=np.min(np.where(present,w[:,:,3],np.inf),axis=1)
    low,high=np.quantile(elevation[ids],[.1,.9])
    downward=np.all(~present | (np.mean(p[:,:,[8,12,16,20],1],axis=2)>.12),axis=1)
    rest=np.zeros(len(p),bool)
    if high-low>.12:rest=downward & (elevation>low+.65*(high-low))
    if context is not None and len(context)==len(p):
        anchor=np.asarray(context,np.float32);valid=anchor[:,3]>0
        relative=(w[:,:,1]-anchor[:,1,None])/np.maximum(anchor[:,2,None],.02)
        below=np.all(~present | (relative>3.),axis=1)
        rest|=valid & downward & below
    active=ids[~rest[ids]]
    if len(active)>=6:
        if rest[ids[:3]].all():first=int(active[0])
        if rest[ids[-3:]].all():last=int(active[-1]+1)
    return first,last

def trim_gesture(pose, wrist, dynamic=False, keep_full_motion=False,context=None):
    """Use the clip's elevation range; keep the full interval between sign phases."""
    pose,wrist=np.asarray(pose,np.float32),np.asarray(wrist,np.float32)
    ids=np.flatnonzero(np.any(pose!=0,axis=1))
    if len(ids)<3:raise ValueError('Fewer than 3 usable hand frames')
    if keep_full_motion:
        first,last=gesture_interval(pose,wrist,context)
        return pose[first:last].copy(),wrist[first:last].copy()
    y=wrist.reshape(-1,2,4)[:,:,3].copy()
    present=np.any(pose.reshape(-1,2,21,3)!=0,axis=(2,3));y[~present]=np.inf
    elevation=y.min(axis=1);low,high=np.quantile(elevation[ids],[.10,.90])
    if high-low>.06:
        margin=float(np.clip(.40*(high-low),.05,.12 if dynamic else .09))
        raised=ids[elevation[ids]<=min(.82,low+margin)]
        if len(raised)>=3:
            # Two frames of context retain the first/last movement without long rest tails.
            padding=2 if dynamic else 0
            ids=ids[(ids>=raised[0]-padding)&(ids<=raised[-1]+padding)]
    return pose[ids].copy(),wrist[ids].copy()

def shape_descriptor(pose):
    """Balance image orientation, palm-local pose, finger bends and thumb contacts."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3)
    present=np.any(p!=0,axis=(2,3));n=len(p)
    palm=p[:,:,[5,9,13,17]].mean(axis=2)-p[:,:,0]
    axis_y=unit(palm)
    across=p[:,:,5]-p[:,:,17]
    axis_x=unit(across-np.sum(across*axis_y,axis=-1,keepdims=True)*axis_y)
    axis_z=unit(np.cross(axis_x,axis_y))
    basis=np.stack([axis_x,axis_y,axis_z],axis=-1)
    local=np.einsum('nhjc,nhck->nhjk',p,basis)
    scale=np.maximum(np.median(np.linalg.norm(p[:,:,[5,9,13,17]]-p[:,:,:1],axis=-1),axis=-1),.10)
    bends,extensions=[],[]
    for base in (1,5,9,13,17):
        joints=[0,base,base+1,base+2,base+3]
        for j in (1,2,3):
            a,b,c=(p[:,:,joints[k]] for k in (j-1,j,j+1))
            angle=np.arccos(np.clip(np.sum(unit(a-b)*unit(c-b),axis=-1),-1,1))/np.pi
            bends.append(np.where(present,angle,0))
        bones=np.linalg.norm(np.diff(p[:,:,base:base+4],axis=2),axis=-1).sum(axis=-1)
        extension=np.linalg.norm(p[:,:,base+3]-p[:,:,base],axis=-1)/np.maximum(bones,1e-5)
        extensions.append(np.where(present,np.clip(extension,0,1),0))
    distances=[];tips=[4,8,12,16,20]
    pairs=[(t,0) for t in tips]+[(t,m) for t in tips for m in [1,5,9,13,17]]
    pairs += [(a,b) for i,a in enumerate(tips) for b in tips[i+1:]]
    for a,b in pairs:
        d=np.linalg.norm(p[:,:,a]-p[:,:,b],axis=-1)/scale
        distances.append(np.where(present,np.clip(d,0,4)/4,0))
    blocks=[unit(p.reshape(n,-1))*.40,unit(local.reshape(n,-1))*.40,
            unit(np.stack(bends,axis=-1).reshape(n,-1))*.70,
            unit(np.stack(distances,axis=-1).reshape(n,-1))*.70,
            unit(np.stack(extensions,axis=-1).reshape(n,-1))*.70,
            present.astype(np.float32)*.10]
    return unit(np.concatenate(blocks,axis=1))

def representative_frames(pose, wrist, count=3):
    """Medoid of stable elevated poses, not the last frame or lowest-motion rest."""
    pose,wrist = trim_gesture(pose,wrist,False)
    if len(pose) > 60:
        ids = np.linspace(0,len(pose)-1,60,dtype=int)
        pose,wrist = pose[ids],wrist[ids]
    d = shape_descriptor(pose)
    speed = np.linalg.norm(np.diff(pose,axis=0,prepend=pose[:1]),axis=1)
    stable = np.flatnonzero(speed <= np.quantile(speed,.60))
    if len(stable) < 3:
        stable = np.arange(len(pose))
    sim = d[stable] @ d[stable].T
    central = stable[np.argmax(np.median(sim,axis=1))]
    close = np.argsort(-(d @ d[central]))[:max(count,len(d)//3)]
    close = close[np.argsort(speed[close],kind="stable")]
    ids = np.unique(np.r_[central, close[:max(0,count-1)]])
    return pose[ids]

def metric_descriptor(descriptor,metric):
    if metric is None:
        return descriptor
    return unit((descriptor-metric['metric_mean'])/metric['metric_std'])

def phase_resample(pose,wrist,length=40):
    """Give both ordered phases equal duration when a clear change point exists."""
    pose,wrist=np.asarray(pose,np.float32),np.asarray(wrist,np.float32)
    n=len(pose)
    if n<6:return resample(pose,length),resample(wrist,length)
    shape=shape_descriptor(pose)
    raw=wrist.reshape(n,2,4);path=np.zeros((n,2,2),np.float32)
    present=np.any(pose.reshape(n,2,21,3)!=0,axis=(2,3))
    for hand in range(2):
        ids=np.flatnonzero(present[:,hand])
        if len(ids):
            scale=max(float(np.median(raw[ids,hand,2])),.015)
            path[ids,hand]=np.clip((raw[ids,hand,:2]-raw[ids[0],hand,:2])/scale,-5,5)*.06
    features=np.concatenate([shape,path.reshape(n,4)],axis=1).astype(np.float64)
    sums=np.cumsum(features,axis=0);square=np.cumsum(np.sum(features*features,axis=1))
    minimum=max(3,int(n*.15));candidates=np.arange(minimum,n-minimum+1)
    left=square[candidates-1]-np.sum(sums[candidates-1]**2,axis=1)/candidates
    right=(square[-1]-square[candidates-1])-np.sum((sums[-1]-sums[candidates-1])**2,axis=1)/(n-candidates)
    best=int(candidates[np.argmin(left+right)])
    total=float(square[-1]-np.sum(sums[-1]**2)/n)
    cost=float(np.min(left+right))
    first=sums[best-1]/best;second=(sums[-1]-sums[best-1])/(n-best)
    separated=np.linalg.norm(first[:-4]-second[:-4])>.12 or np.linalg.norm(first[-4:]-second[-4:])>.025
    if total>1e-6 and cost<.80*total and separated:
        half=length//2
        return (np.concatenate([resample(pose[:best],half),resample(pose[best:],length-half)]),
                np.concatenate([resample(wrist[:best],half),resample(wrist[best:],length-half)]))
    return resample(pose,length),resample(wrist,length)

def resample_hand_sequence(pose,wrist,length):
    """Do not linearly invent a hand between a missing and an observed frame."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3)
    w=np.asarray(wrist,np.float32).reshape(-1,2,4)
    out_p=resample(p,length);out_w=resample(w,length)
    t=np.linspace(0,len(p)-1,length);left=np.floor(t).astype(int);right=np.ceil(t).astype(int)
    valid=np.any(p!=0,axis=(2,3));nearest=np.rint(t).astype(int)
    for hand in range(2):
        mixed=valid[left,hand]!=valid[right,hand]
        out_p[mixed,hand]=p[nearest[mixed],hand];out_w[mixed,hand]=w[nearest[mixed],hand]
    return out_p.reshape(length,126),out_w.reshape(length,8)

def motion_evidence(pose,wrist):
    """Measure movement only within observations of each real hand, never from zeros."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3)
    w=np.asarray(wrist,np.float32).reshape(-1,2,4)
    present=np.any(p!=0,axis=(2,3));shape=0.;path=0.
    for hand in range(2):
        ids=np.flatnonzero(present[:,hand])
        if len(ids)<3:continue
        shape=max(shape,float(np.linalg.norm(p[ids,hand]-p[ids[0],hand],axis=(1,2)).max()/np.sqrt(63)))
        xy=w[ids,hand,:2].copy();xy[:,0]=np.abs(xy[:,0])
        scale=max(float(np.median(w[ids,hand,2])),.015)
        travel=8*np.tanh(((xy-xy[:1])/scale)/8)*.10
        path=max(path,float(np.linalg.norm(travel,axis=1).max()))
    return shape,path

def sequence_descriptor(pose,wrist,length=SEQUENCE_STEPS,metric=None):
    version=int(np.asarray((metric or {}).get("sequence_version",1)).item())
    pose,wrist=resample_hand_sequence(pose,wrist,length) if version>=3 else (resample(pose,length),resample(wrist,length))
    shape=metric_descriptor(shape_descriptor(pose),metric)
    p=pose.reshape(length,2,21,3);w=wrist.reshape(length,2,4)
    present=np.any(p!=0,axis=(2,3));path=np.zeros((length,2,2),np.float32)
    version=int(np.asarray((metric or {}).get('sequence_version',1)).item())
    global_xy=w[:,:,:2].copy()
    if version>=2:global_xy[:,:,0]=np.abs(global_xy[:,:,0])
    for hand in range(2):
        ids=np.flatnonzero(present[:,hand])
        if not len(ids):continue
        scale=max(float(np.median(w[ids,hand,2])),.015)
        motion=(global_xy[ids,hand]-global_xy[ids[0],hand])/scale
        path[ids,hand]=(8*np.tanh(motion/8)*.10 if version>=2 else np.clip(motion,-5,5)*.06)
    if version<2:return np.concatenate([shape,path.reshape(length,4)],axis=1).astype(np.float32)
    # Inter-hand spacing separates coordinated two-hand gestures with similar shapes.
    geometry=np.zeros((length,4),np.float32);both=present.all(axis=1)
    scale=np.maximum(np.mean(w[:,:,2],axis=1),.015)
    delta=(global_xy[:,1]-global_xy[:,0])/scale[:,None]
    geometry[both,:2]=8*np.tanh(delta[both]/8)*.10
    geometry[both,2]=np.clip(np.log(np.maximum(w[both,1,2],1e-5)/np.maximum(w[both,0,2],1e-5)),-2,2)*.10
    geometry[:,3]=both.astype(np.float32)*.25
    return np.concatenate([shape,path.reshape(length,4),geometry],axis=1).astype(np.float32)

def dtw_distances(query, templates, band=5, template_norms=None):
    """Batched banded DTW: all templates in one NumPy dynamic program."""
    q,t = np.asarray(query,np.float32),np.asarray(templates,np.float32)
    norms=np.sum(t*t,axis=2) if template_norms is None else template_norms
    costs = np.maximum(norms[:,:,None]+np.sum(q*q,axis=1)[None,None,:]
                       -2*np.einsum('mid,jd->mij',t,q,optimize=True),0)
    n,m = t.shape[1],len(q)
    previous = np.full((len(t),m+1),np.inf,np.float32);previous[:,0]=0
    for i in range(1,n+1):
        current = np.full_like(previous,np.inf)
        for j in range(max(1,i-band),min(m,i+band)+1):
            current[:,j] = costs[:,i-1,j-1] + np.minimum(np.minimum(previous[:,j],current[:,j-1]),previous[:,j-1])
        previous = current
    # A fixed divisor keeps distances comparable across equal-length windows.
    # Mean endpoint phases are less sensitive to a single noisy boundary frame.
    start=np.sum((t[:,:3].mean(axis=1)-q[:3].mean(axis=0))**2,axis=1)
    finish=np.sum((t[:,-3:].mean(axis=1)-q[-3:].mean(axis=0))**2,axis=1)
    endpoint=start+finish
    return previous[:,m]/max(n,m)+.10*endpoint

def class_max(values, template_labels, classes):
    result=np.full(classes,-np.inf,np.float32)
    np.maximum.at(result,template_labels,values)
    result[np.bincount(template_labels,minlength=classes)==0]=-1.
    return result

def relative_probabilities(scores, temperature=.08):
    logits = (np.asarray(scores,np.float32)-np.max(scores))/max(float(temperature),.01)
    exp = np.exp(np.clip(logits,-80,0))
    return exp/max(float(exp.sum()),1e-8)

def normalize_pose(pose, mean, std):
    pad = np.all(pose==0,axis=-1,keepdims=True)
    return np.where(pad,0,(pose-mean)/std).astype(np.float32)

def keras_custom_objects(tf):
    @tf.keras.utils.register_keras_serializable(package="SignVoice")
    class L2Normalize(tf.keras.layers.Layer):
        def call(self,inputs):
            return tf.math.l2_normalize(inputs,axis=-1)
    @tf.keras.utils.register_keras_serializable(package="SignVoice")
    class TemporalAttention(tf.keras.layers.Layer):
        def __init__(self,**kwargs):
            super().__init__(**kwargs);self.supports_masking=True
        def build(self,input_shape):
            self.w=self.add_weight(name="att_w",shape=(input_shape[-1],1),initializer="glorot_uniform",trainable=True)
            self.b=self.add_weight(name="att_b",shape=(1,),initializer="zeros",trainable=True)
        def call(self,inputs,mask=None):
            score=tf.squeeze(tf.matmul(inputs,self.w)+self.b,-1)
            if mask is not None:
                score=tf.where(mask,score,tf.cast(-1e9,score.dtype))
            return tf.reduce_sum(inputs*tf.nn.softmax(score,axis=1)[...,None],axis=1)
        def compute_output_shape(self,input_shape):
            return (input_shape[0],input_shape[-1])
        def compute_mask(self,inputs,mask=None):
            return None
    @tf.keras.utils.register_keras_serializable(package="SignVoice")
    class CosineClassifier(tf.keras.layers.Layer):
        def __init__(self,num_classes,scale=24.,**kwargs):
            super().__init__(**kwargs);self.num_classes=num_classes;self.scale=scale
        def build(self,input_shape):
            self.kernel=self.add_weight(shape=(int(input_shape[-1]),self.num_classes),initializer="glorot_uniform",trainable=True)
        def call(self,inputs):
            return tf.matmul(tf.math.l2_normalize(inputs,-1),tf.math.l2_normalize(self.kernel,0))*self.scale
        def get_config(self):
            return {**super().get_config(),"num_classes":self.num_classes,"scale":self.scale}
    return {"L2Normalize":L2Normalize,"L2NormalizationLayer":L2Normalize,
            "TemporalAttention":TemporalAttention,"CosineClassifier":CosineClassifier}

class StableDecision:
    """Time-based EMA, margin rejection, dwell and a short dynamic latch."""
    def __init__(self, labels, margin=.025, minimum=.55,dynamic_margin=.035,dynamic_minimum=.45,dynamic_labels=None,static_dwell=.25):
        self.static_dwell=static_dwell
        self.dynamic_labels=set(DYNAMIC_LABELS if dynamic_labels is None else dynamic_labels)
        self.labels=list(labels);self.margin=margin;self.minimum=minimum
        self.dynamic_margin=dynamic_margin;self.dynamic_minimum=dynamic_minimum;self.reset()
    def reset(self):
        self.smoothed=None;self.last_time=None;self.candidate=None;self.since=0.
        self.confirmed=None;self.last_good=0.;self.latch_until=0.
    def update(self,scores,now,dynamic_ready=False):
        scores=np.asarray(scores,np.float32)
        readiness=np.asarray(dynamic_ready,bool)
        if readiness.ndim and readiness.shape!=scores.shape:raise ValueError('Readiness phải khớp số nhãn.')
        def ready_for(index):return bool(readiness) if readiness.ndim==0 else bool(readiness[index])
        raw_order=np.argsort(-scores);raw_top=int(raw_order[0])
        raw_gap=float(scores[raw_top]-scores[raw_order[1]]) if len(raw_order)>1 else 1.
        completed=(ready_for(raw_top) and self.labels[raw_top] in self.dynamic_labels
                   and scores[raw_top]>=self.dynamic_minimum and raw_gap>=self.dynamic_margin)
        if self.smoothed is None or completed:
            self.smoothed=scores.copy()
        else:
            alpha=1-np.exp(-max(now-self.last_time,0)/.16)
            self.smoothed += alpha*(scores-self.smoothed)
        self.last_time=now
        ranked=np.argsort(-self.smoothed)
        top=int(ranked[0]);gap=float(self.smoothed[top]-self.smoothed[ranked[1]]) if len(ranked)>1 else 1.
        dynamic=self.labels[top] in self.dynamic_labels
        minimum=self.dynamic_minimum if dynamic else self.minimum
        margin=self.dynamic_margin if dynamic else self.margin
        reliable=float(self.smoothed[top])>=minimum and gap>=margin and (not dynamic or ready_for(top))
        if reliable:
            if top != self.candidate:
                self.candidate=top;self.since=now
            dwell=0. if dynamic else self.static_dwell
            if not dynamic and gap>=max(.04,2*margin) and self.smoothed[top]>=.80:
                dwell=min(dwell,.10)
            if now-self.since+1e-6 >= dwell:
                locked=(self.confirmed is not None and self.labels[self.confirmed] in self.dynamic_labels
                        and now<self.latch_until and not dynamic)
                if not locked:
                    self.confirmed=top;self.last_good=now
                    if dynamic:self.latch_until=now+.35
        else:
            self.candidate=None
        if self.confirmed is not None and now>self.latch_until and now-self.last_good>.30:
            self.confirmed=None
        return self.confirmed,ranked,gap,reliable

class CompletedSignHold:
    """Keep a completed compound sign while its final pose is held."""
    def __init__(self):self.clear()
    def clear(self):self.anchor=None;self.last_hand=None;self.wrist=None;self.present=None
    def capture(self,pose,now,wrist=None):
        self.anchor=shape_descriptor(np.asarray(pose)[None])[0];self.last_hand=now
        self.wrist=None if wrist is None else np.asarray(wrist).reshape(2,4).copy()
        self.present=np.any(np.asarray(pose).reshape(2,21,3)!=0,axis=(1,2))
    def update(self,pose,now,wrist=None):
        if self.anchor is None:return False
        if not np.any(pose):
            if now-self.last_hand>.60:self.clear();return False
            return True
        desc=shape_descriptor(np.asarray(pose)[None])[0]
        if float(desc@self.anchor)<.97:self.clear();return False
        if self.wrist is not None and wrist is not None:
            current=np.asarray(wrist).reshape(2,4)
            common=self.present & np.any(np.asarray(pose).reshape(2,21,3)!=0,axis=(1,2))
            xy=np.stack([np.abs(current[:,0]),current[:,1]],axis=1)
            anchor_xy=np.stack([np.abs(self.wrist[:,0]),self.wrist[:,1]],axis=1)
            moved=np.linalg.norm(xy-anchor_xy,axis=1)>np.maximum(.04,.8*self.wrist[:,2])
            if np.any(common & moved):self.clear();return False
        self.last_hand=now;return True

class GestureBuffer:
    def __init__(self,max_seconds=6.,sample_hz=15,gap_seconds=.60,repair_gaps=False):
        self.gap_seconds=gap_seconds;self.repair_gaps=repair_gaps
        self.max_seconds=max_seconds;self.period=1/sample_hz;self.frames=deque();self.last_hand=None;self.next_sample=None
    def clear(self):
        self.frames.clear();self.last_hand=None;self.next_sample=None
    def add(self,pose,wrist,now,context=None):
        has_hand=bool(np.any(pose))
        if not has_hand and (self.last_hand is None or now-self.last_hand>self.gap_seconds):
            self.clear();return False
        if self.last_hand is not None and now-self.last_hand>self.gap_seconds:
            self.clear()
        if has_hand:self.last_hand=now
        if self.next_sample is not None and now<self.next_sample-.001:
            return False
        self.next_sample=now+self.period if self.next_sample is None else max(self.next_sample+self.period,now)
        anchor=np.zeros(4,np.float32) if context is None else np.asarray(context,np.float32)
        self.frames.append((now,np.asarray(pose,np.float32).copy(),np.asarray(wrist,np.float32).copy(),anchor.copy()))
        while self.frames and now-self.frames[0][0]>self.max_seconds:
            self.frames.popleft()
        return True  # Deliberately never clear because motion is large.
    def windows(self):
        if not self.frames:
            return []
        end=self.frames[-1][0];result=[];seen=set()
        for seconds in (.8,1.3,2.,3.,4.5,6.):
            selected=[f for f in self.frames if end-f[0]<=seconds]
            if sum(np.any(f[1]) for f in selected)>=6 and selected[-1][0]-selected[0][0]>=.35 and len(selected) not in seen:
                seen.add(len(selected))
                p=np.array([f[1] for f in selected]);w=np.array([f[2] for f in selected])
                observed=np.any(p.reshape(-1,2,21,3)!=0,axis=(2,3))
                if self.repair_gaps:p,w=repair_short_hand_gaps(p,w,[f[0] for f in selected])
                result.append((p,w,np.array([f[3] for f in selected]),np.array([f[0] for f in selected]),observed))
        return result

def finger_spread_features(pose):
    """Rotation/scale-invariant index-middle separation; no label assumptions."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3)
    present=np.any(p!=0,axis=(2,3));hand=np.argmax(present,axis=1)
    p=p[np.arange(len(p)),hand]
    a=p[:,8]-p[:,5];b=p[:,12]-p[:,9]
    angle=np.arccos(np.clip(np.sum(unit(a)*unit(b),axis=1),-1.,1.))/np.pi
    palm_width=np.linalg.norm(p[:,5]-p[:,17],axis=1)
    gap=np.linalg.norm(p[:,8]-p[:,12],axis=1)/np.maximum(palm_width,1e-6)
    result=np.stack([angle,gap],axis=1).astype(np.float32)
    result[present.sum(axis=1)!=1]=np.nan
    result[palm_width<1e-4]=np.nan
    return result

def fit_finger_spread_refiner(train_clips,labels):
    """One vote per TRAIN video; validation/test never define the geometry."""
    groups=[]
    for name in ('u','v'):
        values=[]
        for clip in train_clips:
            if clip['label']!=name:continue
            value=finger_spread_features(representative_frames(clip['pose'],clip['wrist']))
            value=value[np.isfinite(value).all(axis=1)]
            if len(value):values.append(np.median(value,axis=0))
        groups.append(np.asarray(values,np.float32).reshape(-1,2))
    counts=[len(g) for g in groups]
    result={'revision':'finger_spread_v1','labels':['u','v'],'enabled':False,
            'train_videos':counts,'penalty_per_distance':.10,'max_penalty':.20,
            'max_distance':3.,'candidate_gap':.12,'minimum_score':.55}
    if not all(name in labels for name in ('u','v')) or min(counts)<2:
        result['reason']='Cần ít nhất hai video train hợp lệ cho mỗi nhãn U/V.';return result
    centers=np.array([np.median(g,axis=0) for g in groups],np.float32)
    residual=np.concatenate([g-center for g,center in zip(groups,centers)])
    scale=np.maximum(np.sqrt(np.mean(residual*residual,axis=0)),[.025,.12]).astype(np.float32)
    separation=float(np.linalg.norm((centers[0]-centers[1])/scale))
    result.update(centers=centers.tolist(),scale=scale.tolist(),separation=separation,
                  open_label=('u','v')[int(np.argmax(centers[:,1]))])
    # Overlapping/inconsistent train groups cannot justify a forced U/V rule.
    correct=[np.argmin(np.linalg.norm((g[:,None]-centers[None])/scale,axis=2),axis=1)==i
             for i,g in enumerate(groups)]
    result['train_consistency']=float(np.mean([c.mean() for c in correct]))
    result['enabled']=bool(separation>=2. and all(c.all() for c in correct))
    result['reason']='TRAIN geometry separates U/V.' if result['enabled'] else 'Mẫu train U/V chồng lấn; không ép nhãn.'
    return result

def refine_finger_spread(scores,current,labels,config,active):
    """Only lower contradicted U/V scores; never inflate confidence."""
    rule=config.get('finger_spread_refiner',{})
    if not rule.get('enabled',False):return scores
    indices=[labels.index(name) for name in rule['labels']]
    if not np.all(active[indices]):return scores
    current_scores=np.asarray(scores,np.float32)
    candidate=float(current_scores[indices].max())
    if candidate<float(rule['minimum_score']) or candidate<current_scores[active].max()-float(rule['candidate_gap']):return scores
    feature=finger_spread_features(np.asarray(current)[None])[0]
    if not np.isfinite(feature).all():return scores
    centers=np.asarray(rule['centers'],np.float32);scale=np.asarray(rule['scale'],np.float32)
    distances=np.linalg.norm((feature-centers)/scale,axis=1)
    if distances.min()>float(rule['max_distance']):return scores
    penalty=np.minimum(float(rule['max_penalty']),float(rule['penalty_per_distance'])*(distances-distances.min()))
    result=current_scores.copy();result[indices]-=penalty
    return result


def finger_context_features(pose):
    """Spread, absolute finger direction and four finger extension ratios."""
    raw=np.asarray(pose,np.float32).reshape(-1,2,21,3)
    present=np.any(raw!=0,axis=(2,3));p=raw[np.arange(len(raw)),np.argmax(present,axis=1)]
    direction=np.concatenate([unit(p[:,8]-p[:,5]),unit(p[:,12]-p[:,9])],axis=1)
    extension=[]
    for base in (5,9,13,17):
        length=np.linalg.norm(np.diff(p[:,base:base+4],axis=1),axis=2).sum(axis=1)
        extension.append(np.linalg.norm(p[:,base+3]-p[:,base],axis=1)/np.maximum(length,1e-6))
    return np.concatenate([finger_spread_features(pose),direction,np.stack(extension,axis=1)],axis=1)

def recover_template_poses(descriptor,arrays):
    """Invert TRAIN whitening on the unit sphere; raw coordinate block keeps geometry."""
    v=np.asarray(descriptor,np.float64)*np.asarray(arrays['metric_std'],np.float64)
    mean=np.asarray(arrays['metric_mean'],np.float64)
    a=np.sum(v*v,axis=1);b=2*np.sum(v*mean,axis=1);c=float(np.sum(mean*mean)-1.)
    scale=(-b+np.sqrt(np.maximum(b*b-4*a*c,0)))/(2*np.maximum(a,1e-12))
    recovered=(v*scale[:,None]+mean)[:,:126].astype(np.float32)
    hands=recovered.reshape(-1,2,21,3)
    hands[np.linalg.norm(hands.reshape(-1,2,63),axis=2)<1e-5]=0
    return recovered

def single_hand_sequence(pose,wrist):
    """Use the nearer/larger observed hand for a one-hand alphabet or digit."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3)
    w=np.asarray(wrist,np.float32).reshape(-1,2,4)
    valid=np.any(p!=0,axis=(2,3));choice=np.argmax(np.where(valid,w[:,:,2],-1.),axis=1)
    out=np.zeros_like(p);out_w=np.zeros_like(w);ids=np.arange(len(p))
    out[:,1]=p[ids,choice];out_w[:,1]=w[ids,choice]
    return out.reshape(-1,126),out_w.reshape(-1,8)

def finger_anatomy_features(pose):
    """Five fingers: joint bends, extension, reach and pairwise tip gaps."""
    p=np.asarray(pose,np.float32).reshape(-1,2,21,3)
    valid=np.any(p!=0,axis=(2,3));p=p[np.arange(len(p)),np.argmax(valid,axis=1)]
    palm=np.maximum(np.median(np.linalg.norm(p[:,[5,9,13,17]]-p[:,:1],axis=-1),axis=1),1e-6)
    angles=[];extension=[];reach=[];gaps=[]
    for base in (1,5,9,13,17):
        joint=[0,base,base+1,base+2,base+3]
        for j in (1,2,3):
            a,b,c=(p[:,joint[k]] for k in (j-1,j,j+1))
            angles.append(np.arccos(np.clip(np.sum(unit(a-b)*unit(c-b),axis=-1),-1.,1.))/np.pi)
        bones=np.linalg.norm(np.diff(p[:,base:base+4],axis=1),axis=-1).sum(axis=1)
        extension.append(np.linalg.norm(p[:,base+3]-p[:,base],axis=-1)/np.maximum(bones,1e-6))
        reach.append(np.linalg.norm(p[:,base+3]-p[:,0],axis=-1)/palm)
    tips=(4,8,12,16,20)
    for i,a in enumerate(tips):
        for b in tips[i+1:]:gaps.append(np.linalg.norm(p[:,a]-p[:,b],axis=-1)/palm)
    result=np.stack(angles+extension+reach+gaps,axis=1).astype(np.float32)
    result[valid.sum(axis=1)!=1]=np.nan
    return result

def fit_digit_anatomy(arrays,labels):
    """Derive all references from stored TRAIN templates, including singletons."""
    if 'static' not in arrays:return {'enabled':False}
    poses=recover_template_poses(arrays['static'],arrays)
    f=finger_anatomy_features(poses);y=arrays['static_y']
    valid=np.isfinite(f).all(axis=1)&np.isin(y,[i for i,name in enumerate(labels) if name.isdigit()])
    f,y=f[valid],y[valid]
    ids=np.unique(y)
    if len(ids)<2:return {'enabled':False}
    residual=np.concatenate([f[y==i]-np.median(f[y==i],axis=0) for i in ids])
    floor=np.array([.07]*15+[.08]*5+[.18]*5+[.18]*10,np.float32)
    scale=np.maximum(np.sqrt(np.mean(residual*residual,axis=0)),floor)
    return dict(enabled=True,revision='five_fingers_v1',features=f.tolist(),feature_y=y.tolist(),scale=scale.tolist(),
                penalty=.16,max_penalty=.30,max_distance=2.5)

def refine_digit_anatomy(scores,current,labels,rule,active):
    if not rule.get('enabled'):return scores
    feature=finger_anatomy_features(np.asarray(current)[None])[0]
    if not np.isfinite(feature).all():return scores
    f=np.asarray(rule['features'],np.float32);y=np.asarray(rule['feature_y'],np.int64)
    distance=np.sqrt(np.mean(((f-feature)/np.asarray(rule['scale'],np.float32))**2,axis=1))
    by_class=class_max(-distance,y,len(labels));valid=np.isin(np.arange(len(labels)),y)&active
    if not valid.any():return scores
    nearest=float((-by_class)[valid].min())
    if nearest>float(rule['max_distance']):return scores
    result=np.asarray(scores,np.float32).copy()
    result[valid]-=np.minimum(float(rule['max_penalty']),float(rule['penalty'])*np.maximum(-by_class[valid]-nearest,0))
    return result

def fit_finger_context_refiner(arrays,labels):
    names=[name for name in ('u','v','h','r','2') if name in labels]
    if not all(name in names for name in ('u','v')):return {'enabled':False}
    pose=recover_template_poses(arrays['static'],arrays)
    features=finger_context_features(pose);indices=arrays['static_y']
    valid=np.isfinite(features).all(axis=1)&np.isin(indices,[labels.index(name) for name in names])
    features=features[valid];indices=indices[valid]
    groups=[features[indices==labels.index(name)] for name in names]
    if any(len(g)==0 for g in groups):return {'enabled':False}
    residual=[g-np.median(g,axis=0) for g in groups]
    second=np.mean([np.mean(r*r,axis=0) for r in residual],axis=0)
    scale=np.maximum(np.sqrt(second),[.025,.12]+[.15]*6+[.07]*4).astype(np.float32)
    start_pose=recover_template_poses(arrays['temporal'][:,0,:len(arrays['metric_mean'])],arrays)
    start=finger_context_features(start_pose);start_valid=np.isfinite(start).all(axis=1)
    endpoint_pose=recover_template_poses(arrays['temporal'][:,-1,:len(arrays['metric_mean'])],arrays)
    endpoint=finger_context_features(endpoint_pose);endpoint_valid=np.isfinite(endpoint).all(axis=1)
    return {'enabled':True,'revision':'uv_context_v1','labels':names,
            'features':features.tolist(),'feature_labels':[labels[int(i)] for i in indices],
            'scale':scale.tolist(),'start_features':np.nan_to_num(start).tolist(),
            'start_valid':start_valid.tolist(),'endpoint_features':np.nan_to_num(endpoint).tolist(),
            'endpoint_valid':endpoint_valid.tolist(),'max_distance':4.,
            'static_penalty':.10,'max_static_penalty':.20,
            'endpoint_penalty':.10,'max_endpoint_penalty':.35,'start_tolerance':4.,'endpoint_tolerance':3.}

def static_anatomy_features(pose):
    """Finger bends, thumb contacts and spread; independent of the class name."""
    return np.concatenate([finger_anatomy_features(pose),finger_spread_features(pose)],axis=1)

def fit_static_anatomy(arrays,labels):
    if 'static' not in arrays:return {'enabled':False}
    poses=recover_template_poses(arrays['static'],arrays)
    features=static_anatomy_features(poses);y=arrays['static_y']
    valid=np.isfinite(features).all(axis=1)&np.array([len(labels[i])==1 and labels[i] not in COMPOUND_LETTER_LABELS for i in y])
    f,y=features[valid],y[valid];ids=np.unique(y)
    if len(ids)<2:return {'enabled':False}
    variance=np.mean([np.mean((f[y==i]-np.median(f[y==i],axis=0))**2,axis=0) for i in ids],axis=0)
    scale=np.maximum(np.sqrt(variance),[.07]*15+[.08]*5+[.18]*5+[.18]*10+[.025,.12])
    return dict(enabled=True,revision='all_static_anatomy_v1',features=f.tolist(),feature_y=y.tolist(),scale=scale.tolist(),
                penalty=.22,tolerance=.20,max_penalty=.50,max_distance=2.5)

def refine_static_anatomy(scores,current,rule,active):
    if not rule.get('enabled'):return scores
    feature=static_anatomy_features(np.asarray(current)[None])[0]
    if not np.isfinite(feature).all():return scores
    y=np.asarray(rule['feature_y'],np.int64)
    distance=np.sqrt(np.mean(((np.asarray(rule['features'],np.float32)-feature)/np.asarray(rule['scale'],np.float32))**2,axis=1))
    by_class=-class_max(-distance,y,len(scores));available=np.isin(np.arange(len(scores)),y);valid=available&active
    if not valid.any():return scores
    nearest=float(by_class[available].min())
    if nearest>float(rule['max_distance']):return scores
    result=np.asarray(scores,np.float32).copy()
    result[valid]-=np.minimum(float(rule['max_penalty']),float(rule['penalty'])*np.maximum(by_class[valid]-nearest-float(rule['tolerance']),0))
    return result

def finger_context_distances(current,config):
    rule=config.get('finger_context_refiner',{})
    if not rule.get('enabled',False):return None
    feature=finger_context_features(np.asarray(current)[None])[0]
    if not np.isfinite(feature).all():return None
    scale=np.asarray(rule['scale'],np.float32)
    distances=np.linalg.norm((np.asarray(rule['features'],np.float32)-feature)/scale,axis=1)
    by_class={name:float(distances[np.asarray(rule['feature_labels'])==name].min()) for name in rule['labels']}
    return rule,feature,by_class

def refine_finger_context_static(scores,current,labels,config,active):
    info=finger_context_distances(current,config)
    if info is None:return scores
    rule,feature,distances=info
    if not all(active[labels.index(name)] for name in ('u','v')):return scores
    candidate=max(float(scores[labels.index(name)]) for name in ('u','v'))
    if candidate<.55 or candidate<float(np.max(scores[active]))-.12:return scores
    distances={name:distance for name,distance in distances.items() if active[labels.index(name)]}
    nearest=min(distances.values())
    if nearest>float(rule['max_distance']):return scores
    result=np.asarray(scores,np.float32).copy()
    for name,distance in distances.items():
        result[labels.index(name)]-=min(float(rule['max_static_penalty']),float(rule['static_penalty'])*max(0.,distance-nearest))
    return result

def refine_finger_context_endpoints(similarity,current,shape,labels,arrays,config,start_pose,active):
    """Reject compound endpoints anatomically inconsistent with a clear U/V pose."""
    info=finger_context_distances(current,config)
    if info is None:return similarity
    rule,feature,distances=info
    winner=labels[int(np.argmax(np.where(active,shape,-1.)))]
    if winner not in ('u','v') or shape[labels.index(winner)]<.75:return similarity
    nearest=min(distances['u'],distances['v'])
    if nearest>float(rule['max_distance']):return similarity
    endpoints=np.asarray(rule['endpoint_features'],np.float32)
    gap=np.linalg.norm((endpoints-feature)/np.asarray(rule['scale'],np.float32),axis=1)-nearest
    dynamic=np.isin(np.asarray(labels)[arrays['temporal_y']],list(config.get('compound_letter_labels',COMPOUND_LETTER_LABELS)))
    valid=np.asarray(rule['endpoint_valid'],bool)&dynamic
    consistent=np.asarray(rule['endpoint_valid'],bool)&(gap<=float(rule['endpoint_tolerance']))
    mismatch=np.maximum(gap,0)
    start=finger_context_features(np.asarray(start_pose)[None])[0]
    if np.isfinite(start).all():
        start_distance=np.linalg.norm((np.asarray(rule['start_features'],np.float32)-start)/np.asarray(rule['scale'],np.float32),axis=1)
        usable=np.asarray(rule['start_valid'],bool)
        mismatch[usable]+=np.maximum(start_distance[usable]-float(rule['start_tolerance']),0)
        consistent &= usable&(start_distance<=float(rule['start_tolerance']))
    result=np.asarray(similarity,np.float32).copy()
    result[valid]-=np.minimum(float(rule['max_endpoint_penalty']),float(rule['endpoint_penalty'])*mismatch[valid])
    result[dynamic&~consistent]=-1.
    return result


class HybridRecognizer:
    def __init__(self,labels,arrays,config,embed=None,centers=None,mean=None,std=None):
        self.labels=list(labels);self.arrays=arrays;self.config=config;self.embed=embed
        self.centers=centers;self.mean=mean;self.std=std
        self.dynamic_labels=set(config.get('dynamic_labels',DYNAMIC_LABELS))
        self.dynamic=np.isin(self.labels,list(self.dynamic_labels));self.set_mode('all')
        self.digit_anatomy=config.get('digit_anatomy_refiner') or fit_digit_anatomy(arrays,self.labels)
        self.static_anatomy=config.get('static_anatomy_refiner') or fit_static_anatomy(arrays,self.labels)
        self.shape_dim=len(arrays.get('metric_mean',[]));self.motion_v2=int(np.asarray(arrays.get('sequence_version',1)).item())>=2
        self.two_hand_templates=np.array([],np.int64)
        if arrays.get('temporal') is not None:
            template=arrays['temporal']
            self.required_shape_motion=np.linalg.norm(template[:,:,:self.shape_dim]-template[:,:1,:self.shape_dim],axis=2).max(axis=1)
            self.required_path_motion=np.linalg.norm(template[:,:,self.shape_dim:self.shape_dim+4],axis=2).max(axis=1)
            if config.get('retain_both_hands'):
                recovered=recover_template_poses(template[:,:,:self.shape_dim].reshape(-1,self.shape_dim),arrays)
                presence=np.any(recovered.reshape(len(template),SEQUENCE_STEPS,2,21,3)!=0,axis=(3,4))
                self.two_hand_templates=np.flatnonzero(np.all(presence,axis=2).sum(axis=1)>=max(3,int(.15*SEQUENCE_STEPS)))

    def set_mode(self,mode):
        if mode not in ('all','letters','digits'):raise ValueError('Sai chế độ nhận diện.')
        self.mode=mode
        self._dtw_banks={}
        self.active=np.array([len(name)==1 and (mode=='all' or name.isdigit()==(mode=='digits')) for name in self.labels])
        if not self.active.any():raise ValueError('Bộ model không có nhãn cho chế độ '+mode)
    def _dtw_bank(self,ids):
        # Templates never change during a session. Reuse the contiguous bank
        # and squared norms across suffix windows instead of copying it each time.
        key=ids.tobytes()
        if key not in self._dtw_banks:
            source=self.arrays['temporal']
            bank=source if np.array_equal(ids,np.arange(len(source))) else source[ids]
            self._dtw_banks[key]=(bank,np.sum(bank*bank,axis=2))
        return self._dtw_banks[key]
    def setting(self,key,default):
        if self.mode=='digits':policy={'neural_weight':0.,'prediction_interval':.08,'static_dwell':.15,**self.config.get('digit_policy',{})}
        else:policy={'prediction_interval':.10 if self.mode=='letters' else .25}
        return policy.get(key,self.config.get(key,default))
    def domain_collision(self,scores):
        if self.mode!='all':return None
        top=int(np.argmax(scores))
        if self.dynamic[top] or len(self.labels[top])!=1:return None
        digits=np.array([i for i,name in enumerate(self.labels) if len(name)==1 and name.isdigit()],int)
        letters=np.array([i for i,name in enumerate(self.labels) if len(name)==1 and not name.isdigit() and not self.dynamic[i]],int)
        if not len(digits) or not len(letters):return None
        number=int(digits[np.argmax(scores[digits])]);letter=int(letters[np.argmax(scores[letters])])
        minimum=float(self.setting('min_score',.55))
        # Only known near-overlaps can be ambiguous. Two high cosine scores do
        # not establish identical anatomy (e.g. 3/B, 5/E, 2/H, 7/S or 9/X).
        pair=(self.labels[number],self.labels[letter])
        near_overlaps={('1','d'),('2','v'),('6','y'),('7','l')}
        if pair in near_overlaps and min(float(scores[number]),float(scores[letter]))>=minimum and abs(float(scores[number]-scores[letter]))<.06:
            return self.labels[number].upper()+'/'+self.labels[letter].upper()
        return None
    def components(self,pose,wrist,windows=None,static_pose=None,context=None):
        pose,wrist=np.asarray(pose,np.float32),np.asarray(wrist,np.float32)
        if len(pose)==0:
            raise ValueError("No hand frames")
        if self.motion_v2:pose,wrist=prepare_sign_sequence(pose,wrist)
        # Median of recent poses reduces detector jitter without averaging a whole sign.
        current=np.median(pose[-min(3,len(pose)):],axis=0) if static_pose is None else np.asarray(static_pose,np.float32)
        current=single_hand_sequence(current[None],np.median(wrist[-min(3,len(wrist)):],axis=0)[None])[0][0]
        desc=metric_descriptor(shape_descriptor(current[None]),self.arrays)[0]
        shape=class_max(self.arrays['static']@desc,self.arrays['static_y'],len(self.labels))
        digit_mask=np.array([len(name)==1 and name.isdigit() for name in self.labels])
        letter_mask=np.array([len(name)==1 and not name.isdigit() for name in self.labels])
        raw_shape=shape.copy();letter_active=self.active & letter_mask if self.mode=='all' else self.active
        shape=refine_finger_spread(shape,current,self.labels,self.config,letter_active)
        shape=refine_finger_context_static(shape,current,self.labels,self.config,letter_active)
        if self.mode in ('digits','all'):
            digit_shape=refine_digit_anatomy(raw_shape,current,self.labels,self.digit_anatomy,self.active & digit_mask)
            shape[digit_mask]=digit_shape[digit_mask]
        shape=refine_static_anatomy(shape,current,self.static_anatomy,self.active & (digit_mask | letter_mask))
        temporal=np.full(len(self.labels),-1.,np.float32)
        dynamic_ready=np.zeros(len(self.labels),bool)
        ending=shape_descriptor(pose[-min(4,len(pose)):])
        endpoint_stable=(len(pose)>=4 and float(np.linalg.norm(ending-ending[-1],axis=1).max())
                         <=float(self.config.get('endpoint_stability',.10)))
        event_scores=None;event_quality=-np.inf;neural_pose=pose;neural_wrist=wrist
        candidates=[(pose,wrist,context)] if windows is None else windows
        if not np.any(self.dynamic & self.active & endpoint_stable):candidates=[]
        for candidate in candidates:
            p,w=candidate[:2];anchor=candidate[2] if len(candidate)>2 else None
            if self.motion_v2:p,w=prepare_sign_sequence(p,w)
            if len(p)<6:
                continue
            try:
                p,w=trim_gesture(p,w,True,keep_full_motion=self.config.get('feature_pipeline') in TRACKED_PIPELINES,context=anchor)
            except ValueError:continue
            if len(p)<6:continue
            if float(np.any(p!=0,axis=1).mean())<.65:continue
            shape_motion,wrist_motion=motion_evidence(p,w)
            trajectory=sequence_descriptor(p,w,metric=self.arrays)
            if shape_motion<.025 and wrist_motion<.04:
                continue
            ids=np.flatnonzero(self.active[self.arrays['temporal_y']])
            similarity=np.full(len(self.arrays['temporal']),-1.,np.float32)
            if len(ids):
                bank,norms=self._dtw_bank(ids)
                similarity[ids]=1-.5*dtw_distances(trajectory,bank,template_norms=norms)
            matching_pose,matching_wrist=p,w
            both=np.all(np.any(p.reshape(-1,2,21,3)!=0,axis=(2,3)),axis=1)
            if len(self.two_hand_templates) and both.sum()>=3:
                swapped_pose=p.reshape(-1,2,21,3)[:,::-1].reshape(-1,126)
                swapped_wrist=w.reshape(-1,2,4)[:,::-1].reshape(-1,8)
                swapped=sequence_descriptor(swapped_pose,swapped_wrist,metric=self.arrays)
                ids=self.two_hand_templates[self.active[self.arrays['temporal_y'][self.two_hand_templates]]]
                alternate=np.full(len(ids),-1.,np.float32)
                if len(ids):
                    bank,norms=self._dtw_bank(ids)
                    alternate=1-.5*dtw_distances(swapped,bank,template_norms=norms)
                combined=similarity.copy();combined[ids]=np.maximum(similarity[ids],alternate)
                winner=int(np.argmax(combined))
                if combined[winner]>similarity[winner]:matching_pose,matching_wrist=swapped_pose,swapped_wrist
                similarity=combined
            if self.motion_v2:
                required_both=self.arrays['template_hand_presence']
                # One visible hand cannot validate a template requiring sustained two-hand evidence.
                insufficient=(required_both>=.40) & ((both.mean()<np.maximum(.20,.50*required_both)) | (both.sum()<3))
                similarity[insufficient]=-1.

            similarity=refine_finger_context_endpoints(similarity,current,shape,self.labels,self.arrays,self.config,p[0],self.active)
            # A held single pose must not masquerade as a full two-step template.
            templates=self.arrays['temporal']
            required_shape=self.required_shape_motion
            required_path=self.required_path_motion
            observed_shape=float(np.linalg.norm(trajectory[:,:self.shape_dim]-trajectory[:1,:self.shape_dim],axis=1).max())
            # A zero-motion template channel carries no evidence of a second step.
            # Require an informative channel and enough observed motion in that channel.
            if 'template_motion_evidence' in self.arrays:
                evidence=self.arrays['template_motion_evidence'];required_shape=evidence[:,0];required_path=evidence[:,1]
                shape_steps=(required_shape>.025) & (shape_motion>=np.maximum(.35*required_shape,.025))
            else:
                shape_steps=(required_shape>.05) & (observed_shape>=np.maximum(.35*required_shape,.05))
            path_steps=(required_path>.02) & (wrist_motion>=np.maximum(.35*required_path,.02))
            has_steps=shape_steps | path_steps
            dynamic_templates=self.dynamic[self.arrays['temporal_y']]
            similarity[dynamic_templates & ~has_steps]=-1.
            window_scores=class_max(similarity,self.arrays['temporal_y'],len(self.labels))
            window_scores[~self.active]=-1.
            eligible=self.dynamic & self.active & (window_scores>0) & endpoint_stable
            dynamic_ready |= eligible
            window_scores[self.dynamic & ~eligible]=-1.
            temporal=np.maximum(temporal,window_scores)
            order=np.argsort(-window_scores)
            gap=float(window_scores[order[0]]-window_scores[order[1]]) if len(order)>1 else 1.
            if self.dynamic[order[0]] and gap>=float(self.setting('dynamic_margin',.015)):
                # A complete sign in a longer window must not be hidden by a
                # perfectly static suffix winning a shorter window.
                quality=float(window_scores[order[0]])+.25*gap
                if quality>event_quality:
                    event_scores=window_scores;event_quality=quality;neural_pose=matching_pose;neural_wrist=matching_wrist
        if event_scores is not None:temporal=event_scores
        neural_static=np.full(len(self.labels),-1.,np.float32)
        neural_sequence=neural_static.copy()
        if self.embed is not None and self.centers is not None and (float(self.setting('neural_weight',0.))>0 or self.config.get('evaluate_neural_components',False)):
            has_dynamic=bool(np.any(self.dynamic & self.active))
            batch=np.stack([np.tile(current,(40,1)),resample(neural_pose)]) if has_dynamic else np.tile(current,(1,40,1))
            vectors=unit(self.embed(normalize_pose(batch,self.mean,self.std)))
            neural_static=vectors[0]@self.centers.T
            if has_dynamic:neural_sequence=vectors[1]@self.centers.T
        return shape,temporal,neural_static,neural_sequence,dynamic_ready
    def combine(self,parts):
        shape,temporal,neural_static,neural_sequence,ready=parts
        weight=float(self.setting('neural_weight',.20)) if self.embed is not None else 0.
        scores=(1-weight)*shape+weight*neural_static
        if self.mode=='all':
            digit_mask=np.array([len(name)==1 and name.isdigit() for name in self.labels])
            scores[digit_mask]=shape[digit_mask]  # Exactly the same digit branch as mode N.
        scores[self.dynamic | ~self.active]=-1.
        # Compare complete sequences against complete sequences. Do not require
        # DTW to beat a cosine measured on just the best static frame.
        ready_mask=np.full(len(self.labels),bool(ready),bool) if np.ndim(ready)==0 else np.asarray(ready,bool)
        if ready_mask.any():
            sequence_scores=(1-weight)*temporal+weight*neural_sequence
            sequence_scores[self.dynamic]-=float(self.setting('dynamic_penalty',.0))
            sequence_scores[~self.active | (self.dynamic & ~ready_mask)]=-1.
            order=np.argsort(-sequence_scores);winner=int(order[0])
            gap=float(sequence_scores[order[0]]-sequence_scores[order[1]]) if len(order)>1 else 1.
            if self.dynamic[winner] and gap>=float(self.setting('dynamic_margin',.015)):
                scores=sequence_scores
        return scores
    def predict(self,pose,wrist,windows=None,context=None,return_ready_mask=False):
        parts=self.components(pose,wrist,windows,context=context)
        scores=self.combine(parts);ready=parts[-1]
        if return_ready_mask:return scores,ready
        return scores,(bool(ready) if np.ndim(ready)==0 else bool(ready[int(np.argmax(scores))]))
class LiveSession:
    """Exactly the same causal decision loop for webcam and notebook evaluation."""
    def __init__(self,recognizer):
        self.recognizer=recognizer;self.events=[]
        self.last_output=None;self.last_scores=None
        self.buffer=GestureBuffer(max_seconds=float(recognizer.config.get('buffer_seconds',6.)),sample_hz=float(recognizer.config.get('sample_hz',15)),
                                  gap_seconds=float(recognizer.config.get('tracking_gap_seconds',.60)),
                                  repair_gaps=recognizer.config.get('feature_pipeline') in TRACKED_PIPELINES)
        self.decision=StableDecision(recognizer.labels,float(recognizer.config.get('min_margin',.025)),float(recognizer.config.get('min_score',.55)),
                                     float(recognizer.config.get('min_dynamic_margin',.035)),float(recognizer.config.get('min_dynamic_score',.45)),recognizer.dynamic_labels)
        self.hold=CompletedSignHold();self.reset()
    def reset(self):
        # Mode switches must refresh the decision thresholds as well as scores.
        self.decision.margin=float(self.recognizer.setting('min_margin',.025))
        self.decision.minimum=float(self.recognizer.setting('min_score',.55))
        self.decision.dynamic_margin=float(self.recognizer.setting('min_dynamic_margin',.035))
        self.decision.dynamic_minimum=float(self.recognizer.setting('min_dynamic_score',.45))
        self.decision.static_dwell=float(self.recognizer.setting('static_dwell',.25))
        self.buffer.clear();self.decision.reset();self.hold.clear();self.output=None
        self.last_prediction=-np.inf;self.last_active=None;self.last_emitted=None
    def update(self,pose,wrist,now,allow_prediction=True,context=None):
        was_held=self.hold.anchor is not None;keep_held=self.hold.update(pose,now,wrist)
        if was_held and not keep_held:
            self.decision.reset();self.buffer.clear();self.output=None;self.last_emitted=None
        self.buffer.add(pose,wrist,now,context)
        if np.any(pose):self.last_active=now
        elif self.last_active is None or now-self.last_active>float(self.recognizer.config.get('tracking_gap_seconds',.60)):
            self.decision.reset();self.hold.clear();self.output=None;self.last_emitted=None
        if not allow_prediction or not np.any(pose) or keep_held or not self.buffer.frames or now-self.last_prediction<float(self.recognizer.setting('prediction_interval',.15)):
            return self.output
        self.last_prediction=now
        recent=list(self.buffer.frames)
        p=np.array([item[1] for item in recent]);w=np.array([item[2] for item in recent])
        anchor=np.array([item[3] for item in recent])
        scores,ready=self.recognizer.predict(p,w,self.buffer.windows(),context=anchor,return_ready_mask=True)
        collision=self.recognizer.domain_collision(scores)
        confirmed,ranked,gap,reliable=self.decision.update(scores if collision is None else np.full_like(scores,-1.),now,ready)
        if collision is not None:
            ranked=np.argsort(-scores);gap=float(scores[ranked[0]]-scores[ranked[1]])
            self.decision.smoothed=scores.copy();self.decision.confirmed=None;confirmed=None
        probabilities=relative_probabilities(self.decision.smoothed,self.recognizer.config.get('temperature',.08))
        shown_ready=bool(ready) if np.ndim(ready)==0 else bool(ready[int(ranked[0])])
        self.output=(confirmed,ranked,gap,reliable,probabilities,shown_ready)
        self.last_output=self.output;self.last_scores=self.decision.smoothed.copy()
        if self.recognizer.mode in ('letters','digits') and confirmed is None and self.decision.confirmed is None:self.last_emitted=None
        if confirmed is not None and confirmed!=self.last_emitted:
            self.events.append({'time':round(now,3),'label':self.recognizer.labels[confirmed]})
            self.last_emitted=confirmed
            if self.recognizer.dynamic[confirmed]:
                self.hold.capture(np.median(p[-3:],axis=0),now,np.median(w[-3:],axis=0));self.buffer.clear()
        return self.output
# END SHARED SIGNVOICE CODE

def validate_runtime(config,folder):
    """Check the feature extractor before loading TensorFlow or opening a camera."""
    import sys
    import importlib.metadata as metadata
    trained=config.get('versions',{})
    mismatches=[]
    for package in ('mediapipe','opencv-contrib-python'):
        expected=trained.get(package)
        if not expected:
            continue
        try:
            actual=metadata.version(package)
        except metadata.PackageNotFoundError:
            actual='chưa cài'
        if actual!=expected:
            # ARM has no 0.10.32 wheel. Only the pinned glyph bundle may use Tasks 1.0.0.
            import platform,hashlib
            if (package=='mediapipe' and expected=='0.10.32' and actual=='1.0.0' and
                    platform.system()=='Linux' and platform.machine()=='aarch64' and
                    hashlib.sha256((Path(folder)/'recognizer_config.json').read_bytes()).hexdigest()==
                    GLYPH_BUNDLE['manifest_sha256']):
                continue
            mismatches.append(f'{package}: máy={actual}, train={expected}')
    if mismatches:
        executable="'"+sys.executable.replace("'","''")+"'"
        specs=' '.join(f'"{package}=={trained[package]}"' for package in ('mediapipe','opencv-contrib-python') if trained.get(package))
        install=f'& {executable} -m pip install --upgrade {specs}'
        raise RuntimeError('Thư viện trích xuất landmark không khớp bộ model:\n  '+
                           '\n  '.join(mismatches)+'\nĐóng chương trình rồi chạy trong PowerShell:\n'+
                           install+
                           '\nKhông cần train lại chỉ vì lỗi phiên bản thư viện. '
                           'Cảnh báo TensorFlow về GPU Windows/placeholder không phải nguyên nhân dừng này.')

def load_bundle(folder):
    folder=Path(folder)
    import hashlib
    for name,expected in GLYPH_BUNDLE['files'].items():
        path=folder/name
        if path.is_symlink() or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=expected['sha256']:
            raise ValueError(f'Thiếu hoặc sai tệp chữ/số {name}. Chạy python -m ai_service.install_model.')
    config=json.loads((folder/'recognizer_config.json').read_text(encoding='utf-8'))
    validate_runtime(config,folder)
    arrays_path=folder/'recognizer_v5.npz'
    import tensorflow as tf
    custom=keras_custom_objects(tf)
    model=tf.keras.models.load_model(folder/'embedding_model_v2.keras',custom_objects=custom,compile=False)
    if model.input_shape!=(None,40,126):
        raise ValueError(f'Sai input model: {model.input_shape}; cần (None,40,126).')
    mean=np.load(folder/'train_mean.npy',allow_pickle=False).astype(np.float32)
    std=np.load(folder/'train_std.npy',allow_pickle=False).astype(np.float32)
    if mean.shape!=(126,) or std.shape!=(126,) or not np.isfinite(mean).all() or not np.isfinite(std).all() or np.any(std<=0):
        raise ValueError('Normalizer không hợp lệ; không trộn file từ hai lần train.')
    prototypes=json.loads((folder/'prototypes_v2.json').read_text(encoding='utf-8'))
    labels=list(prototypes);centers=unit(np.asarray(list(prototypes.values()),np.float32))
    if len(labels)<1 or centers.shape!=(len(labels),model.output_shape[-1]) or not np.isfinite(centers).all():
        raise ValueError('Prototype không khớp model.')
    @tf.function(input_signature=[tf.TensorSpec((None,40,126),tf.float32)])
    def inference(batch):
        return model(batch,training=False)
    def embed(batch):
        return inference(tf.convert_to_tensor(batch,tf.float32)).numpy()
    embed(np.zeros((2,40,126),np.float32))
    if config.get('schema')!=SCHEMA or config.get('labels')!=labels:
        raise ValueError('Schema/danh sách nhãn không khớp bộ model.')
    with np.load(arrays_path,allow_pickle=False) as data:
        arrays={key:data[key] for key in ('static','static_y','temporal','temporal_y','metric_mean','metric_std',
                'sequence_version','template_hand_presence','template_motion_evidence')}
    sequence_version=int(np.asarray(arrays.get('sequence_version',1)).item())
    if 'sequence_version' in config and int(config['sequence_version'])!=sequence_version:
        raise ValueError('Phiên bản chuỗi trong config khác template. Thay đủ các file từ cùng ZIP cell 9.')
    if config.get('feature_pipeline') in ('stable_two_hand_v5',EXTRACTOR_VERSION):
        if sequence_version!=3 or not {'template_hand_presence','template_motion_evidence'}.issubset(arrays):
            raise ValueError('Model thiếu thông tin chuỗi/tay của pipeline hiện tại. Chạy lại cell 4–9.')
    if any(not np.isfinite(v).all() for v in arrays.values()):
        raise ValueError('Template chứa NaN/Inf.')
    if arrays['temporal'].ndim!=3 or len(arrays['temporal'])!=len(arrays['temporal_y']):
        raise ValueError('Template sequence sai kích thước.')
    dim=shape_descriptor(np.zeros((1,126),np.float32)).shape[1]
    if (arrays['static'].shape!=(len(arrays['static_y']),dim) or
        arrays['temporal'].shape[1:]!=(SEQUENCE_STEPS,dim+(8 if int(np.asarray(arrays.get('sequence_version',1)).item())>=2 else 4)) or
        arrays['metric_mean'].shape!=(dim,) or arrays['metric_std'].shape!=(dim,) or
        np.any(arrays['metric_std']<=0)):
        raise ValueError('Template/metric không khớp schema V5.')
    for key in ('static_y','temporal_y'):
        if arrays[key].ndim!=1 or np.any(arrays[key]<0) or np.any(arrays[key]>=len(labels)):
            raise ValueError('Template chứa class index không hợp lệ.')
    # Keep template rows, finger endpoints and class indices aligned when
    # extracting the glyph subset of the shared training export.
    glyphs=np.array([len(name)==1 for name in labels])
    index=np.cumsum(glyphs)-1
    for bank,keys in [('static',['static']),('temporal',['temporal','template_hand_presence','template_motion_evidence'])]:
        y=arrays[bank+'_y']
        keep=glyphs[y]
        arrays[bank+'_y']=index[y[keep]]
        for key in keys:arrays[key]=arrays[key][keep]
        if bank=='temporal':
            rule=config['finger_context_refiner']
            for key in ('start_features','start_valid','endpoint_features','endpoint_valid'):
                rule[key]=np.asarray(rule[key])[keep].tolist()
    for name in ('digit_anatomy_refiner','static_anatomy_refiner'):
        rule=config[name]
        y=np.asarray(rule['feature_y'])
        rule['features']=np.asarray(rule['features'])[glyphs[y]].tolist()
        rule['feature_y']=index[y[glyphs[y]]].tolist()
    labels=[name for name in labels if len(name)==1]
    centers=centers[glyphs]
    config={key:value for key,value in config.items() if not key.startswith('word_')}
    config['labels']=labels
    config['dynamic_labels']=[name for name in config['dynamic_labels'] if name in labels]
    config['sha256']=GLYPH_HASHES
    # Validation deliberately collects neural components for weight search.
    # Runtime must not execute a neural branch whose selected weight is zero.
    config=dict(config);config['evaluate_neural_components']=False
    return HybridRecognizer(labels,arrays,config,embed,centers,mean,std)


class SigningContextWorker:
    """Update the coarse anchor without blocking the webcam detector loop."""
    def __init__(self,model_path=None):
        import threading
        self.condition=threading.Condition();self.pending=None;self.stopped=False
        self.anchor=np.zeros(4,np.float32);self.stamp=-np.inf;self.next_submit=-np.inf;self.error=None
        self.model_path=model_path
        self.thread=threading.Thread(target=self._run,daemon=True);self.thread.start()
    def update(self,frame,now):
        with self.condition:
            if self.error is not None:raise RuntimeError('Định vị người ký hiệu bị lỗi: '+str(self.error))
            if now>=self.next_submit:
                self.next_submit=now+.4;self.pending=(frame.copy(),now);self.condition.notify_all()
            return self.anchor.copy() if now-self.stamp<=1.2 else np.zeros(4,np.float32)
    def snapshot(self,now):
        """Read the last real image anchor, retaining its capture time and TTL."""
        with self.condition:
            if self.error is not None:raise RuntimeError('Face context failed: '+str(self.error))
            if not 0<=now-self.stamp<=1.2:return np.zeros(4,np.float32),None
            return self.anchor.copy(),self.stamp
    def _run(self):
        try:
            tracker=SigningContextTracker(self.model_path)
            while True:
                with self.condition:
                    self.condition.wait_for(lambda:self.pending is not None or self.stopped)
                    if self.stopped:tracker.close();return
                    frame,now=self.pending;self.pending=None
                anchor=tracker.update(frame,now)
                with self.condition:self.anchor=anchor;self.stamp=now
        except Exception as exc:
            if 'tracker' in locals():tracker.close()
            with self.condition:self.error=exc
    def close(self):
        with self.condition:self.stopped=True;self.condition.notify_all()
        self.thread.join(timeout=3.)

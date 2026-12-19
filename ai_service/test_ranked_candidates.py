import unittest
import time
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from ai_service.engine import VideoSession, ranked_candidates


class RankedCandidateTests(unittest.TestCase):
    def test_full_results_replace_shortlist_on_each_confirmation(self):
        for path in ('observe','recognition_update'):
            with self.subTest(path=path):
                session=VideoSession.__new__(VideoSession)
                snapshot=[(0,0,0,True),np.array([.8,.2]),False,None,None]
                details=dict(prediction_timestamp_ms=1000,observation_timestamp_ms=1000)
                session.worker=SimpleNamespace(poll_with_details=lambda:(snapshot,details),submit=lambda *a:None)
                session.recognizer=SimpleNamespace(labels=['a','b'],mode='letters',config={'sha256':{'hand_landmarker.task':'hash'}})
                session.allowed={'a','b'}
                session.last_event_label=None;session.last_event_key=None;session.last_observed=0;session.event_index=0
                session.last_result=dict(type='result',sequence=7,timestamp_ms=1000)
                session.last_frame=(np.ones(3),[],1000,time.monotonic())
                session.publication=0;session.mode='letters';session.context_aspect=None;session.tracker=None
                session.last_observation_timestamp=-1
                session.trace=SimpleNamespace(add=lambda *a:None,update_result=lambda *a:None)
                session.engine=SimpleNamespace(runtime=SimpleNamespace(
                    foreground_hand_result=lambda found,*a:found,
                    features_from_result=lambda *a,**kw:(np.ones(3),np.ones(3),[]),TRACKED_PIPELINES=[]))
                def result():
                    if path=='recognition_update':return session.recognition_update()
                    stamp=session.last_observation_timestamp+1
                    details.update(prediction_timestamp_ms=stamp,observation_timestamp_ms=stamp)
                    return session.observe(dict(timestamp_ms=stamp,width=32,height=24))
                with patch('ai_service.engine.browser_hand_result',return_value=object()):
                    first=result()
                    self.assertEqual(first['confirmed'],'a')
                    self.assertEqual(first['candidates'],[dict(label='a',score=.8),dict(label='b',score=.2)])
                    snapshot[0]=(0,0,0,False)
                    tracking=result()
                    self.assertIsNone(tracking['confirmed'])
                    self.assertFalse(tracking.get('candidates'))
                    snapshot[0]=(1,0,0,True);snapshot[1]=None
                    no_scores=result()
                    self.assertEqual(no_scores['confirmed'],'b')
                    self.assertFalse(no_scores.get('candidates'))
                    snapshot[1]=np.array([.1,.9])
                    fresh=result()
                    self.assertEqual(fresh['candidates'],[dict(label='b',score=.9),dict(label='a',score=.1)])
                    self.assertEqual(fresh['sequence'],7)

    def test_tentative_words_are_fresh_measured_choices_only(self):
        session=VideoSession.__new__(VideoSession)
        session.recognizer=SimpleNamespace(labels=['a','b','c'],mode='words')
        session.allowed={'a','b','c'}
        word=dict(inference_ran=True,selected_word='b',measured_hand_frames=8,rejection_reasons=['score'])
        details=dict(prediction_timestamp_ms=1000,word=word)
        session.worker=SimpleNamespace(poll_with_details=lambda:(
            ((None,None,None,False),np.array([.1,.49,.4]),False,None,None),details))
        def read(stamp=1000):
            return session._decision_fields(np.ones(3),[1],stamp)
        result=read()
        self.assertEqual([c['label'] for c in result['candidates']],['b','c','a'])
        self.assertEqual((result['confirmed'],result['events'],result['status']),(None,[],'tracking'))
        self.assertFalse(read(1300)['candidates'])
        for reason in ('background','pair_or_motion','hand_coverage'):
            word['rejection_reasons']=[reason]
            self.assertFalse(read()['candidates'])
        word.update(rejection_reasons=[],selected_word='a')
        self.assertFalse(read()['candidates'])

    def test_only_three_finite_current_mode_scores(self):
        labels=['a','b','c','d','other','nan','high','low']
        scores=[.1,.7,.3,.5,.99,np.nan,1.1,-.1]
        result=ranked_candidates(labels,scores,set(labels)-{'other'})
        self.assertEqual(result,[dict(label='b',score=.7),dict(label='d',score=.5),dict(label='c',score=.3)])

    def test_shortlist_requires_fresh_confirmed_evidence(self):
        session=VideoSession.__new__(VideoSession)
        snapshot=[(0,0,0,True),np.array([.8,.2]),False,None,None]
        details=dict(prediction_timestamp_ms=1000,observation_timestamp_ms=1000)
        session.worker=SimpleNamespace(poll_with_details=lambda:(snapshot,details))
        session.recognizer=SimpleNamespace(labels=['a','b'],mode='letters')
        session.allowed={'a','b'}
        session.last_event_label=None
        session.last_event_key=None
        session.last_observed=0
        session.event_index=0
        result=session._decision_fields(np.ones(3),[1],1000)
        self.assertEqual(result['confirmed'],'a')
        self.assertEqual(result['score'],.8)
        self.assertEqual([item['label'] for item in result['candidates']],['a','b'])
        self.assertEqual(session._decision_fields(np.ones(3),[1],3000)['candidates'],[])
        snapshot[0]=(0,0,0,False)
        self.assertEqual(session._decision_fields(np.ones(3),[1],1000)['candidates'],[])


if __name__=='__main__':unittest.main()

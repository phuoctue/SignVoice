import unittest
from types import SimpleNamespace
import numpy as np
from ai_service.engine import VideoSession, ranked_candidates


class RankedCandidateTests(unittest.TestCase):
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
        self.assertNotIn('candidates',session._decision_fields(np.ones(3),[1],3000))
        snapshot[0]=(0,0,0,False)
        self.assertNotIn('candidates',session._decision_fields(np.ones(3),[1],1000))


if __name__=='__main__':unittest.main()

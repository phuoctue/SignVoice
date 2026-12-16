'use client';
import {Monitor, X} from 'lucide-react';
import {useCallback, useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {useT} from '../lib/i18n/client';
import type {LivePosition} from '../lib/presentation-live';
import type {PresentationWord} from '../lib/presentation-data';
import {useStudentPresentation} from './use-presentation-live';
import {PresentationMedia, QuizChoices} from './presentation';

// Session students never load the public collection or fall back to local answer controls.
export function LiveStudentPresentation({code, session, backHref}: {code: string; session: string; backHref: string}) {
  const t = useT('appDictionary'), query = useSearchParams();
  const [state, setState] = useState<LivePosition>();
  const update = useCallback((value: LivePosition) => setState(value), []);
  const status = useStudentPresentation(code, session, true, update);
  const question = state?.question, hidden = state?.hidden !== false;
  const item: PresentationWord | undefined = question ? {id: question.id, word: hidden ? '' : question.word ?? '', definition: '', imagePaths: [],
    videoPath: question.video} : undefined;
  const answers = item && question ? question.answers.map(answer => ({...item, ...answer, videoPath: undefined})) : [];
  return <main className="presentation" data-testid="presentation" data-follow="true" data-classroom="false">
    <header className="present-toolbar">
      <h1>{t('presentFollow')}</h1>
      <a className="present-exit" href={backHref}><X size={18} aria-hidden="true" />{t('presentExit')}</a>
    </header>
    <p className="present-live-banner" data-status={status} role="status">{t(status === 'live' ? 'presentLiveFollowing' : status === 'ended' ? 'teacherQuizSessionEnded' : 'teacherQuizDisconnected')}</p>
    <section className="present-stage" data-has-quiz={Boolean(state?.quiz && query.get('choices') === '4')}>
      {item && question && status !== 'ended' ? <>
        <div className="present-word" data-hidden={hidden}>
          <div className="present-word-head">
            <h2 data-testid="present-term" lang={hidden ? undefined : 'vi'}>{hidden ? t('presentHidden') : item.word}</h2>
          </div>
        </div>
        {question.teacherScreen ? <div className="present-screen-card"><Monitor size={24} aria-hidden="true" /><p role="status">{t('teacherQuizScreenPrompt')}</p></div> : <PresentationMedia key={question.id} item={item} hidden={hidden} follow />}
        {state?.quiz && query.get('choices') === '4' && (answers.length === 4 ? <QuizChoices key={question.id} answers={answers} correct={{...item, id: hidden ? '' : question.correct ?? ''}} hidden={hidden} /> : <p className="present-quiz-status" role="status">{t('teacherQuizUnavailable')}</p>)}
      </> : <p className="present-live-empty" role="status">{t(status === 'ended' ? 'teacherQuizSessionEnded' : 'publicSharedLoading')}</p>}
    </section>
  </main>;
}

'use client';
import {useState} from 'react';
import type {createAppSession} from '../lib/app-session';
import {decodeClasses, decodeClassMutation} from '../lib/classroom';
import {useT} from '../lib/i18n/client';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {LearningError} from '../app/(app)/app/tu-dien/learn-controls';
import {useClassAction, ClassFeedback, ClassPages} from './classroom-controls';
import {SelectField} from './ui-app/select-field';

export function PresentationClassShare({request, session, studentHref}: {request: ReturnType<typeof createAppSession>['request']; session?: string; studentHref: string}) {
  const t = useT('appDictionary');
  const [classId, setClassId] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const {data, busy, failed, reload} = useLearningPage(`/api/v1/classes${cursor ? `?cursor=${cursor}` : ''}`, decodeClasses);
  const action = useClassAction();
  const nextCursor = data?.nextCursor;
  const options = data ? data.items.filter(item => item.status === 'ACTIVE').map(item => ({value: item.id, label: item.name})) : [];
  return <section className="present-class-share"><h3>{t('teacherShareClass')}</h3>
    {busy && <p role="status">{t('loadingCollectionsStatus')}</p>}
    {failed && <LearningError message={t('collectionsLoadFailed')} retry={reload} />}
    {data && <><SelectField
      label={t('teacherShareClassSelect')}
      value={classId}
      options={options}
      disabled={busy || options.length === 0}
      placeholder={options.length ? t('teacherShareClassSelect') : t('presentNoActiveClasses')}
      searchPlaceholder={t('selectSearch')}
      emptyText={t('selectNoMatch')}
      testId="present-class-select"
      onChange={setClassId}
    />
    <ClassPages busy={busy} previous={cursors.length ? () => {setClassId(''); setCursors(rows => rows.slice(0, -1));} : undefined} next={nextCursor ? () => {setClassId(''); setCursors(rows => [...rows, nextCursor]);} : undefined} />
    <button type="button" className="present-primary-btn" disabled={!classId || !session || action.busy} onClick={() => {void action.run(async () => {
      await request(`/api/v1/classes/${classId}/presentation`, decodeClassMutation, {method: 'POST', body: {sessionId: session, studentPath: studentHref}});
      action.setNotice(t('teacherShareClassDone'));
    });}}>{t('teacherShareClassSubmit')}</button></>}
    <ClassFeedback action={action} />
  </section>;
}

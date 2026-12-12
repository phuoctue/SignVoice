"use client";

import {useId, useRef, useState, useEffect} from 'react';
import {useT} from '../lib/i18n/client';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {record} from '../lib/auth-session';
import {notify} from '../lib/notify';
import './collection-teaching.css';

export type CollectionPermissions = {allowSaveForLearning: boolean; allowTeaching: boolean};
const permissionFields = ['allowSaveForLearning', 'allowTeaching'] as const;
export function CollectionPermissionSwitches({value, change, disabled}: {value: CollectionPermissions; change: (next: CollectionPermissions) => void; disabled?: boolean}) {
  const t = useT('teacher'), id = useId();
  return <div className="collection-permission-switches">
    {(['allowSaveForLearning', 'allowTeaching'] as const).map((field, index) => <div className="collection-permission-setting" key={field}>
      <div><label htmlFor={`${id}-${field}`}>{t(index === 0 ? 'permissionLearn' : 'permissionTeach')}</label><p id={`${id}-${field}-help`}>{t(index === 0 ? 'permissionLearnHelp' : 'permissionTeachHelp')}</p></div>
      <input type="checkbox" role="switch" aria-checked={value[field]} id={`${id}-${field}`} aria-describedby={`${id}-${field}-help`} checked={value[field]} disabled={disabled} onChange={event => change({...value, [field]: event.currentTarget.checked})} />
    </div>)}
  </div>;
}
export function CollectionPermissionSettings({id, value, onSaved}: {id: string; value: CollectionPermissions; onSaved: () => void}) {
  const t = useT('teacher'), {request} = useAppAccount();
  const [draft, setDraft] = useState(value), [pending, setPending] = useState(false), [error, setError] = useState('');
  const baseline = useRef(value);
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    const previous = baseline.current;
    baseline.current = value;
    setDraft(current => {
      const next = {...current};
      for (const field of permissionFields) if (current[field] === previous[field]) next[field] = value[field];
      return next;
    });
  }, [value]);
  return <section className="collection-permission-settings" aria-label={t('permissionsTitle')} aria-busy={pending}>
    <h3>{t('permissionsTitle')}</h3><p>{t('permissionsHint')}</p>
    <CollectionPermissionSwitches value={draft} change={setDraft} disabled={pending} />
    <Button disabled={pending} onClick={() => {
      if (action.current) return;
      const changes: Partial<CollectionPermissions> = {};
      for (const field of permissionFields) if (draft[field] !== baseline.current[field]) changes[field] = draft[field];
      if (!Object.keys(changes).length) return;
      const controller = new AbortController(); action.current = controller; setPending(true); setError('');
      void request(`/api/v1/collection-teaching/${id}/permissions`, record, {method: 'PATCH', body: changes, signal: controller.signal})
        .then(() => {if (!controller.signal.aborted) {baseline.current = {...baseline.current, ...changes}; onSaved(); notify.success(t('permissionsSaved'));}})
        .catch(() => {if (!controller.signal.aborted) setError(t('grantSaveFailed'));})
        .finally(() => {if (!controller.signal.aborted) {action.current = null; setPending(false);}});
    }}>{t(pending ? 'saving' : 'savePermissions')}</Button>
    {error && <p className="hub-error" role="alert">{error}</p>}
  </section>;
}

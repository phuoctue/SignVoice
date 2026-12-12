"use client";

import {useId, useRef, useState, useEffect} from 'react';
import {useT} from '../lib/i18n/client';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {record} from '../lib/auth-session';
import {notify} from '../lib/notify';
import './collection-teaching.css';

export type CollectionPermissions = {allowSaveForLearning: boolean; allowTeaching: boolean};
export function CollectionPermissionSwitches({value, change, disabled}: {value: CollectionPermissions; change: (next: CollectionPermissions, field: keyof CollectionPermissions) => void; disabled?: boolean}) {
  const t = useT('teacher'), id = useId();
  return <div className="collection-permission-switches">
    {(['allowSaveForLearning', 'allowTeaching'] as const).map((field, index) => <div className="collection-permission-setting" key={field}>
      <div><label htmlFor={`${id}-${field}`}>{t(index === 0 ? 'permissionLearn' : 'permissionTeach')}</label><p id={`${id}-${field}-help`}>{t(index === 0 ? 'permissionLearnHelp' : 'permissionTeachHelp')}</p></div>
      <input type="checkbox" role="switch" aria-checked={value[field]} id={`${id}-${field}`} aria-describedby={`${id}-${field}-help`} checked={value[field]} disabled={disabled} onChange={event => change({...value, [field]: event.currentTarget.checked}, field)} />
    </div>)}
  </div>;
}
export function CollectionPermissionSettings({id, value, onSaved}: {id: string; value: CollectionPermissions; onSaved: () => void}) {
  const t = useT('teacher'), {request} = useAppAccount();
  const [edits, setEdits] = useState<Partial<CollectionPermissions>>({}), [pending, setPending] = useState(false), [error, setError] = useState('');
  const [acknowledged, setAcknowledged] = useState<{source: CollectionPermissions; value: Partial<CollectionPermissions>}>();
  const [unconfirmed, setUnconfirmed] = useState<{source: CollectionPermissions; failed: boolean}>();
  // Collection props keep their identity while reload is pending or failed.
  const baseline = {...value, ...(acknowledged?.source === value ? acknowledged.value : {})};
  const latest = useRef(value);
  latest.current = value;
  const confirming = unconfirmed?.source === value;
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (!unconfirmed) return;
    if (unconfirmed.source !== value) {setUnconfirmed(undefined); return;}
    if (unconfirmed.failed) return;
    const timer = setTimeout(() => setUnconfirmed({...unconfirmed, failed: true}), 10000);
    return () => clearTimeout(timer);
  }, [unconfirmed, value]);
  return <section className="collection-permission-settings" aria-label={t('permissionsTitle')} aria-busy={pending || (confirming && !unconfirmed.failed)}>
    <h3>{t('permissionsTitle')}</h3><p>{t('permissionsHint')}</p>
    <CollectionPermissionSwitches value={{...baseline, ...edits}} change={(next, field) => setEdits(current => {
      const updated = {...current};
      if (next[field] === baseline[field]) delete updated[field];
      else updated[field] = next[field];
      return updated;
    })} disabled={pending || confirming} />
    <Button disabled={pending || confirming} onClick={() => {
      if (action.current || confirming) return;
      const changes = edits;
      if (!Object.keys(changes).length) return;
      const source = latest.current;
      const controller = new AbortController(); action.current = controller; setPending(true); setError('');
      void request(`/api/v1/collection-teaching/${id}/permissions`, record, {method: 'PATCH', body: changes, signal: controller.signal})
        .then(() => {if (!controller.signal.aborted) {
          if (latest.current === source) {
            setAcknowledged(current => ({source, value: {...(current?.source === source ? current.value : {}), ...changes}}));
            notify.success(t('permissionsSaved'));
          } else {
            setAcknowledged(undefined);
            setUnconfirmed({source: latest.current, failed: false});
          }
          setEdits({}); onSaved();
        }})
        .catch(() => {if (!controller.signal.aborted) setError(t('grantSaveFailed'));})
        .finally(() => {if (!controller.signal.aborted) {action.current = null; setPending(false);}});
    }}>{t(pending ? 'saving' : 'savePermissions')}</Button>
    {confirming && (unconfirmed.failed ? <div><p className="hub-error" role="alert">{t('permissionsConfirmFailed')}</p><Button onClick={() => {
      setUnconfirmed({source: value, failed: false}); onSaved();
    }}>{t('permissionsConfirmRetry')}</Button></div> : <p role="status">{t('permissionsConfirming')}</p>)}
    {error && <p className="hub-error" role="alert">{error}</p>}
  </section>;
}

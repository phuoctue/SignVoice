"use client";
import { useT } from "../lib/i18n/client";


import {useEffect, useRef, useState} from 'react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {decodeDeletion, deletionChangedEvent} from '../lib/account-deletion';
import {record} from '../lib/auth-session';
import {ModalDialog} from '../app/(app)/app/tu-dien/library-controls';

export function PermanentAccountDeletion({needsPassword}: {needsPassword: boolean}) {
  const t = useT("app");
  const {request, logout} = useAppAccount();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState(''), [error, setError] = useState('');
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  function close() {if (!action.current) {setOpen(false); setPassword(''); setConfirmation(''); setError('');}}
  async function submit() {
    if (action.current || confirmation !== 'XÓA') return;
    const controller = new AbortController(); action.current = controller;
    setBusy(true); setError('');
    try {
      await request('/api/v1/users/me/deletion-request', decodeDeletion, {method: 'POST', signal: controller.signal,
        body: needsPassword ? {currentPassword: password} : {}});
      if (!controller.signal.aborted) {
        action.current = null; close(); window.dispatchEvent(new Event(deletionChangedEvent));
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(record(failure)?.code === 'REAUTH_REQUIRED'
        ? needsPassword ? t("yourCurrentPasswordIsIncorrectEnterIt") : t("pleaseSignOutAndSignInAgain")
        : record(failure)?.code === 'LAST_ADMIN_REQUIRED' ? t("theLastActiveAdministratorCannotBeDeleted") : t("unableToSendTheDeletionRequestPlease"));
    } finally {if (!controller.signal.aborted) {action.current = null; setBusy(false);}}
  }
  return <><Button type="button" variant="destructive" onClick={() => setOpen(true)}>{t("permanentlyDeleteAccount")}</Button>
    {open && <ModalDialog open ariaLabel={t("permanentlyDeleteAccount")} onClose={close} canClose={!busy} dismissOnBackdrop={false} panelClassName="learn-goal-form account-confirm">
      <h2>{t("permanentlyDeleteAccount")}</h2>
      <p>{t("after7DaysYourProfileSettingsSessions")}</p>
      <p>{t("duringThe7DayWaitingPeriodOther")}</p>
      <form onSubmit={event => {event.preventDefault(); void submit();}}>
        {needsPassword ? <label>{t("currentPassword")}<input type="password" autoComplete="current-password" required maxLength={128} disabled={busy} value={password} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? 'permanent-deletion-error' : undefined} onChange={event => setPassword(event.currentTarget.value)} /></label>
          : <p>{t("youMustHaveSignedInWithinThe")}</p>}
        <label>{t("typeXAToConfirm")}<input required autoComplete="off" disabled={busy} value={confirmation} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? 'permanent-deletion-error' : undefined} onChange={event => setConfirmation(event.currentTarget.value)} /></label>
        {error && <p id="permanent-deletion-error" role="alert">{error}</p>}
        <div className="learn-dialog-actions"><Button type="button" variant="ghost" disabled={busy} onClick={close}>{t("cancel")}</Button>
          {!needsPassword && error && <Button type="button" variant="outline" disabled={busy} onClick={() => void logout('/dang-nhap')}>{t("signInAgain")}</Button>}
          <Button type="submit" variant="destructive" disabled={busy || confirmation !== 'XÓA'}>{busy ? t("sending") : t("requestDeletionAfter7Days")}</Button></div>
      </form>
    </ModalDialog>}
  </>;
}

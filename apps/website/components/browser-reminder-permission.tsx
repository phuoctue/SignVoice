"use client";
import { useT } from "../lib/i18n/client";

import {useEffect, useState} from 'react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {browserReminderKey} from '../lib/browser-reminders';

export function BrowserReminderPermission() {
  const t = useT("app");
  const {id: accountId} = useAppAccount();
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    try {setEnabled(Boolean(accountId && localStorage.getItem(browserReminderKey(accountId)) === 'on'));} catch {setEnabled(false);}
  }, [accountId]);
  async function toggle() {
    if (!accountId) return;
    try {
      if (!enabled && (!('Notification' in window) || await Notification.requestPermission() !== 'granted')) {
        setMessage(t("remindersStillAppearInYourInboxYou")); return;
      }
      localStorage.setItem(browserReminderKey(accountId), enabled ? 'off' : 'on');
      setEnabled(!enabled); setMessage(t("preferenceSavedInThisBrowser"));
    } catch {setMessage(t("unableToEnableBrowserNotificationsRemindersStill"));}
  }
  return <div><p>{t("remindersAppearInYourInboxWhileYou")}</p>
    <Button type="button" variant="ghost" style={{whiteSpace: 'normal', maxWidth: '100%', overflowWrap: 'anywhere'}} aria-pressed={enabled} onClick={() => void toggle()}>{enabled ? t("turnOffBrowserNotifications") : t("allowBrowserNotifications")}</Button>
    <p role="status">{message}</p></div>;
}

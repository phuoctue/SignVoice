"use client";

import {useEffect, useRef, useState} from 'react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {decodeDeletion, deletionChangedEvent, deletionMessage} from '../lib/account-deletion';

export function AccountDeletionBanner() {
  const {request, id} = useAppAccount();
  const [status, setStatus] = useState<ReturnType<typeof decodeDeletion>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const readSequence = useRef(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const load = async () => {
      const sequence = ++readSequence.current;
      try {
        const next = await request('/api/v1/users/me/deletion-request', decodeDeletion, {signal: controller.signal});
        if (!controller.signal.aborted && sequence === readSequence.current) {setStatus(next); setError('');}
      } catch {
        if (!controller.signal.aborted && sequence === readSequence.current) setError('Chưa kiểm tra được yêu cầu xóa tài khoản. Hãy thử lại.');
      }
    };
    void load();
    window.addEventListener(deletionChangedEvent, load);
    window.addEventListener('focus', load);
    const timer = setInterval(() => {void load();}, 60000);
    return () => {controller.abort(); clearInterval(timer); window.removeEventListener(deletionChangedEvent, load); window.removeEventListener('focus', load);};
  }, [request, id]);
  async function cancel() {
    if (busy) return;
    readSequence.current++;
    setBusy(true);
    try {
      const next = await request('/api/v1/users/me/deletion-request', decodeDeletion, {method: 'DELETE'});
      setStatus(next); setError(''); window.dispatchEvent(new Event(deletionChangedEvent));
    } catch {setError('Chưa hủy được yêu cầu. Hãy thử lại.');}
    finally {setBusy(false);}
  }
  if (!status?.pending && !error) return null;
  return <section aria-label="Trạng thái xóa tài khoản" className="account-card app-deletion-banner" data-tone={error ? 'error' : 'warning'}>
    {status?.pending && <><p className="app-deletion-banner-text" role="status">{deletionMessage(status)}</p>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void cancel()}>{busy ? 'Đang hủy…' : 'Hủy yêu cầu'}</Button></>}
    {error && <><p className="app-deletion-banner-text" role="alert">{error}</p><Button type="button" variant="outline" onClick={() => window.dispatchEvent(new Event(deletionChangedEvent))}>Thử lại</Button></>}
  </section>;
}

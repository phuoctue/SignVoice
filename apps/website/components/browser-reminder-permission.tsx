"use client";
import {useEffect, useState} from 'react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {browserReminderKey} from '../lib/browser-reminders';

export function BrowserReminderPermission() {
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
        setMessage('Bạn vẫn nhận lời nhắc trong hộp thông báo. Có thể bật quyền trình duyệt sau.'); return;
      }
      localStorage.setItem(browserReminderKey(accountId), enabled ? 'off' : 'on');
      setEnabled(!enabled); setMessage('Đã lưu lựa chọn trên trình duyệt này.');
    } catch {setMessage('Chưa bật được. Bạn vẫn nhận lời nhắc trong hộp thông báo.');}
  }
  return <div><p>Lời nhắc luôn có trong hộp thông báo khi bạn mở ứng dụng. Bạn có thể cho phép thông báo trình duyệt; chỉ hoạt động khi trang đang mở.</p>
    <Button type="button" variant="ghost" style={{whiteSpace: 'normal', maxWidth: '100%', overflowWrap: 'anywhere'}} aria-pressed={enabled} onClick={() => void toggle()}>{enabled ? 'Tắt thông báo trình duyệt' : 'Cho phép thông báo trình duyệt'}</Button>
    <p role="status">{message}</p></div>;
}

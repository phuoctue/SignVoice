"use client";

import {useEffect, useRef, useState} from 'react';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {decodeDeletion, deletionChangedEvent} from '../lib/account-deletion';
import {record} from '../lib/auth-session';
import {ModalDialog} from '../app/(app)/app/tu-dien/library-controls';

export function PermanentAccountDeletion({needsPassword}: {needsPassword: boolean}) {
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
        ? needsPassword ? 'Mật khẩu hiện tại không đúng. Hãy nhập lại hoặc đăng nhập lại.' : 'Vui lòng đăng xuất và đăng nhập lại rồi yêu cầu xóa trong vòng 10 phút.'
        : record(failure)?.code === 'LAST_ADMIN_REQUIRED' ? 'Không thể xóa quản trị viên hoạt động cuối cùng.' : 'Chưa gửi được yêu cầu xóa. Hãy thử lại.');
    } finally {if (!controller.signal.aborted) {action.current = null; setBusy(false);}}
  }
  return <><Button type="button" variant="destructive" onClick={() => setOpen(true)}>Xóa vĩnh viễn tài khoản</Button>
    {open && <ModalDialog open ariaLabel="Xóa vĩnh viễn tài khoản" onClose={close} canClose={!busy} dismissOnBackdrop={false} panelClassName="learn-goal-form account-confirm">
      <h2>Xóa vĩnh viễn tài khoản</h2>
      <p>Sau 7 ngày, hồ sơ, cài đặt, phiên đăng nhập, tiến độ và lịch sử học, hội thoại, yêu thích, từ và bộ sưu tập cá nhân, ghi chú, thông báo và phần thưởng của bạn sẽ bị xóa vĩnh viễn. Nội dung từ điển công khai được giữ và gỡ tên tác giả. Không thể khôi phục sau khi đã xóa.</p>
      <p>Trong 7 ngày chờ, các phiên khác bị thu hồi và tài khoản chỉ có thể xem dữ liệu hoặc hủy yêu cầu. Đăng nhập lại và chọn Hủy yêu cầu trước khi hệ thống thực hiện xóa để tiếp tục sử dụng.</p>
      <form onSubmit={event => {event.preventDefault(); void submit();}}>
        {needsPassword ? <label>Mật khẩu hiện tại<input type="password" autoComplete="current-password" required maxLength={128} disabled={busy} value={password} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? 'permanent-deletion-error' : undefined} onChange={event => setPassword(event.currentTarget.value)} /></label>
          : <p>Bạn cần đăng nhập lại trong vòng 10 phút để xác thực quyền sở hữu tài khoản.</p>}
        <label>Nhập XÓA để xác nhận<input required autoComplete="off" disabled={busy} value={confirmation} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? 'permanent-deletion-error' : undefined} onChange={event => setConfirmation(event.currentTarget.value)} /></label>
        {error && <p id="permanent-deletion-error" role="alert">{error}</p>}
        <div className="learn-dialog-actions"><Button type="button" variant="ghost" disabled={busy} onClick={close}>Hủy</Button>
          {!needsPassword && error && <Button type="button" variant="outline" disabled={busy} onClick={() => void logout('/dang-nhap')}>Đăng nhập lại</Button>}
          <Button type="submit" variant="destructive" disabled={busy || confirmation !== 'XÓA'}>{busy ? 'Đang gửi…' : 'Yêu cầu xóa sau 7 ngày'}</Button></div>
      </form>
    </ModalDialog>}
  </>;
}

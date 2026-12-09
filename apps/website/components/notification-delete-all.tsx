"use client";
import {useEffect, useId, useRef, useState} from 'react';
import {Button} from './ui-app/button';

export function DeleteAllNotifications({count, disabled, onConfirm, onOpenChange}: {
  count: number; disabled?: boolean; onConfirm?: () => Promise<void>; onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal(); cancel.current?.focus();
    return () => {dialog.current?.close(); trigger.current?.focus();};
  }, [open]);
  const close = () => {setOpen(false); onOpenChange?.(false);};
  return <>
    <Button variant="ghost" asChild><button ref={trigger} type="button" className="notification-delete-all" disabled={disabled || count === 0} onClick={() => {setOpen(true); onOpenChange?.(true);}}>Xóa tất cả</button></Button>
    <dialog ref={dialog} className="notification-delete-dialog" aria-labelledby={titleId} onCancel={event => {event.preventDefault(); close();}}>
      <h2 id={titleId}>Xóa thông báo</h2>
      <p>Xóa toàn bộ {count} thông báo? Không thể hoàn tác.</p>
      <div><Button variant="outline" asChild><button ref={cancel} type="button" onClick={close}>Hủy</button></Button><Button variant="destructive" type="button" onClick={() => {close(); void onConfirm?.();}}>Xóa tất cả</Button></div>
    </dialog>
  </>;
}

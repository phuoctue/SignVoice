"use client";

import {useId, type FormEvent, type ReactNode} from 'react';
import {LoaderCircle, ShieldCheck, ShieldX, X} from 'lucide-react';
import {ModalDialog} from '../app/(app)/app/tu-dien/library-controls';
import {Button} from './ui-app/button';
import './teacher-application.css';

export function ConfirmDialog({title, subject, description, tone = 'default', confirmLabel, cancelLabel, closeLabel,
  busyLabel, busy = false, error, close, confirm, reason, icon, testId}: {
  title: string; subject?: string; description: string; tone?: 'default' | 'destructive'; confirmLabel: string;
  cancelLabel: string; closeLabel: string; busyLabel: string; busy?: boolean; error?: string;
  close: () => void; confirm: (event: FormEvent<HTMLFormElement>) => void; icon?: ReactNode; testId?: string;
  reason?: {id?: string; label: string; value: string; change: (value: string) => void; required?: boolean; min?: number; max: number; counter: string};
}) {
  const id = useId();
  const Icon = tone === 'destructive' ? ShieldX : ShieldCheck;
  return <ModalDialog open canClose={!busy} onClose={close} ariaLabel={`${title}${subject ? `: ${subject}` : ''}`} panelClassName="teacher-confirm-dialog" testId={testId}>
    <form className="teacher-dialog-form" onSubmit={confirm} aria-busy={busy} data-destructive={tone === 'destructive'}>
      <div className="teacher-dialog-head"><span className="teacher-dialog-icon">{icon ?? <Icon size={24} aria-hidden="true" />}</span><Button type="button" variant="ghost" size="icon" disabled={busy} aria-label={closeLabel} onClick={close}><X size={20} aria-hidden="true" /></Button></div>
      <h2>{title}</h2>{subject && <p className="teacher-dialog-name">{subject}</p>}
      <p id={`${id}-help`} className="teacher-dialog-help">{description}</p>
      {reason && <div className="teacher-dialog-field"><label htmlFor={reason.id ?? `${id}-reason`}>{reason.label}</label>
        <textarea id={reason.id ?? `${id}-reason`} maxLength={reason.max} minLength={reason.min} rows={3} required={reason.required} value={reason.value} disabled={busy}
          onChange={event => reason.change(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={`${id}-count ${id}-help${error ? ` ${id}-error` : ''}`} />
        <small id={`${id}-count`} className="teacher-counter">{reason.counter}</small></div>}
      {error && <p id={`${id}-error`} role="alert" className="teacher-error">{error}</p>}
      {busy && <p role="status" className="teacher-dialog-progress"><LoaderCircle size={18} aria-hidden="true" />{busyLabel}</p>}
      <div className="teacher-dialog-actions"><Button type="button" variant="secondary" disabled={busy} onClick={close}>{cancelLabel}</Button><Button type="submit" variant={tone === 'destructive' ? 'destructive' : 'default'} disabled={busy || Boolean(reason?.required && reason.value.trim().length < (reason.min ?? 1))}>{busy ? busyLabel : confirmLabel}</Button></div>
    </form>
  </ModalDialog>;
}

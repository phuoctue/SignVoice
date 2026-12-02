"use client";

import {useRef, useState} from 'react';
import type {CameraAttemptPayload, SessionRequest, SignTemplateRef} from '../lib/camera-practice-api';
import {scoringReportPayload} from '../lib/scoring-reports';
import {notify} from '../lib/notify';
import {ApiError} from '../lib/app-session';

export function ScoringReportButton({attempt, template, request}: {
  attempt: CameraAttemptPayload; template: SignTemplateRef | null | undefined; request: SessionRequest;
}) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState('');
  const inFlight = useRef(false);
  async function report() {
    if (inFlight.current || sent) return;
    const body = scoringReportPayload(attempt, template);
    if (!body) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await request('/api/v1/scoring-reports', raw => {
        if (typeof raw === 'object' && raw !== null && 'received' in raw && raw.received === true) return true;
        return undefined;
      }, {method:'POST', body});
      setSent(true);
      notify.success('Đã nhận báo cáo. Cảm ơn bạn!');
      setMessage('Đã nhận báo cáo. Cảm ơn bạn đã giúp cải thiện mẫu ký hiệu.');
    } catch (error) {
      setMessage(error instanceof ApiError && error.status === 429
        ? 'Bạn đã đạt giới hạn báo cáo. Vui lòng thử lại vào ngày mai.'
        : 'Chưa gửi được báo cáo. Bạn có thể thử lại.');
    } finally { inFlight.current = false; setBusy(false); }
  }
  return <div>
    <button type="button" className="study-button study-button-subtle" style={{minHeight:44}}
      disabled={busy || sent} onClick={() => void report()}>
      {sent ? 'Đã báo chấm sai' : busy ? 'Đang gửi…' : 'Báo chấm sai'}
    </button>
    <p role="status" aria-live="polite">{message}</p>
  </div>;
}

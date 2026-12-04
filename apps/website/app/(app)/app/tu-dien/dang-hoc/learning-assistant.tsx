"use client";

import {AppLink} from '../../../../../components/app-link';
import {Button} from '../../../../../components/ui-app/button';
import {assistantHref,decodeAssistant} from '../../../../../lib/learning-assistant';
import {useLearningPage} from '../use-learning-page';
import {LearningError} from '../learn-controls';
import './learning-assistant.css';

export function LearningAssistant() {
  const {data,busy,failed,reload} = useLearningPage('/api/v1/learning/assistant',decodeAssistant);
  return <section className="learn-panel learning-assistant" aria-labelledby="assistant-title" aria-busy={busy} data-testid="learning-assistant">
    <div className="assistant-heading"><h2 id="assistant-title">Trợ lý học tập</h2><Button variant="secondary" disabled={busy} onClick={reload}>Cập nhật</Button></div>
    {busy && <p role="status">Đang chuẩn bị kế hoạch học…</p>}
    {failed && <LearningError message="Chưa tải được trợ lý học tập. Hãy thử lại." retry={reload} />}
    {!busy && !failed && data && <>
      <h3>Hôm nay nên làm</h3>
      <ol className="assistant-actions">
        {data.actions.map((action) => <li key={action.kind}>
          <p>{action.detail}</p><Button variant="secondary" asChild><AppLink href={assistantHref(action)}>{action.label}</AppLink></Button>
        </li>)}
      </ol>
      <div className="assistant-week"><h3>Tuần này</h3><p>{data.weekly.text}</p><small>{data.weekly.source === 'ai' ? 'Nhận xét có AI hỗ trợ' : 'Tổng hợp từ dữ liệu học tập'}</small></div>
    </>}
  </section>;
}

"use client";

import {BookOpen, ChartNoAxesColumn, CircleCheck, Compass, RefreshCw, RotateCcw, Sparkles, Target, Video} from 'lucide-react';
import {AppLink} from '../../../../../components/app-link';
import {Button} from '../../../../../components/ui-app/button';
import {assistantHref,assistantSummary,decodeAssistant} from '../../../../../lib/learning-assistant';
import {useLearningPage} from '../use-learning-page';
import './learning-assistant.css';

const actionStyle:Record<string,{title:string;icon:typeof BookOpen}> = {
  review:{title:'Ôn đúng lúc',icon:RotateCcw}, practice:{title:'Luyện ký hiệu',icon:Video},
  lesson:{title:'Tiếp tục bài học',icon:BookOpen}, goal:{title:'Mục tiêu của bạn',icon:Target},
  explore:{title:'Khám phá chủ đề',icon:Compass}, progress:{title:'Nhìn lại tiến độ',icon:ChartNoAxesColumn},
};

export function LearningAssistant() {
  const {data,busy,failed,reload} = useLearningPage('/api/v1/learning/assistant',decodeAssistant);
  const complete = data?.actions.every(action => !['review','practice','lesson'].includes(action.kind)) && data.actions.some(action => action.kind === 'goal' && /còn 0|đã đạt mục tiêu/iu.test(action.detail));
  const weekly = assistantSummary(data?.weekly.text ?? '');
  const stats = [...weekly.stats];
  if (stats.length < 3 && data) stats.push(`${data.actions.length} gợi ý`);
  if (stats.length < 2 && data) {
    const review = data.actions.find(action => action.kind === 'review');
    const lesson = data.actions.find(action => action.kind === 'lesson');
    if (review?.count) stats.push(`${review.count} từ cần ôn`);
    else if (lesson?.lesson) stats.push(`Bài ${lesson.lesson}`);
    else {
      const goalStat = assistantSummary(data.actions.find(action => action.kind === 'goal')?.detail ?? '').stats[0];
      if (goalStat) stats.push(goalStat);
    }
  }
  return <section className="learn-panel learning-assistant" aria-labelledby="assistant-title" aria-busy={busy} data-testid="learning-assistant">
    <div className="assistant-heading">
      <span className="assistant-emblem" aria-hidden="true"><Sparkles size={19}/></span>
      <div className="assistant-heading-copy"><h2 id="assistant-title">Trợ lý học tập</h2>
        {!busy && !failed && data && <span className="assistant-source">{data.weekly.source === 'ai' ? 'Nhận xét có AI hỗ trợ' : 'Tổng hợp từ dữ liệu học tập'}</span>}
      </div>
      <Button variant="ghost" size="icon" className="assistant-refresh" aria-label="Cập nhật" title="Cập nhật" disabled={busy} onClick={reload}><RefreshCw size={16}/></Button>
    </div>
    {busy && <div className="assistant-loading" role="status" aria-label="Đang chuẩn bị kế hoạch học…"><span className="sr-only">Đang chuẩn bị kế hoạch học…</span>{[0,1,2].map(row => <div className="assistant-skeleton-row" aria-hidden="true" key={row}><span/><div><span/><span/></div><span/></div>)}</div>}
    {failed && <div className="assistant-error" role="alert"><p>Chưa tải được trợ lý học tập. Hãy thử lại.</p><Button variant="link" onClick={reload}>Thử lại</Button></div>}
    {!busy && !failed && data && <>
      <h3>Hôm nay nên làm</h3>
      {(complete || data.actions.length === 0) && <p className="assistant-empty"><CircleCheck size={20} aria-hidden="true"/>Hôm nay bạn đã hoàn thành mục tiêu!</p>}
      <ol className="assistant-actions">
        {data.actions.map((action) => {
          const {title,icon:Icon} = actionStyle[action.kind];
          return <li key={action.kind}>
            <span className="assistant-action-icon" aria-hidden="true"><Icon size={18}/></span>
            <div className="assistant-action-copy"><h4>{title}</h4><p>{action.detail}</p></div>
            <Button variant="ghost" className="assistant-pill" asChild><AppLink href={assistantHref(action)}>{action.label}</AppLink></Button>
          </li>;
        })}
      </ol>
      <div className="assistant-week"><h3>Tuần này</h3><p>{weekly.text}</p>
        <div className="assistant-stats">{stats.map(stat => <span key={stat}>{stat}</span>)}</div>
      </div>
    </>}
  </section>;
}

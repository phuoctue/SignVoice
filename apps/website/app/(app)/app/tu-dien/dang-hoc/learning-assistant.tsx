"use client";

import {useEffect, useId, useState} from 'react';
import {ChevronDown, BookOpen, ChartNoAxesColumn, CircleCheck, Compass, RefreshCw, RotateCcw, Sparkles, Target, Video} from 'lucide-react';
import {AppLink} from '../../../../../components/app-link';
import {Button} from '../../../../../components/ui-app/button';
import {assistantHref,assistantSummary,decodeAssistant} from '../../../../../lib/learning-assistant';
import {useT} from "../../../../../lib/i18n/client";
import {useLearningPage} from '../use-learning-page';
import './learning-assistant.css';

const actionStyle:Record<string,{title:"reviewOnTime"|"practiceSigns"|"continueLesson"|"yourGoal"|"exploreTopics"|"reviewProgress";icon:typeof BookOpen}> = {
  review:{title:"reviewOnTime",icon:RotateCcw}, practice:{title:"practiceSigns",icon:Video},
  lesson:{title:"continueLesson",icon:BookOpen}, goal:{title:"yourGoal",icon:Target},
  explore:{title:"exploreTopics",icon:Compass}, progress:{title:"reviewProgress",icon:ChartNoAxesColumn},
};

export function LearningAssistant() {
  const t = useT("learningStudy");
  const [expanded,setExpanded]=useState(false);
  const contentId=useId();
  useEffect(()=>{try{const saved=localStorage.getItem('signvoice.assistant.expanded');setExpanded(saved==='true');}catch{}},[]);
  const toggle=()=>{setExpanded(value=>{try{localStorage.setItem('signvoice.assistant.expanded',String(!value));}catch{}return !value;});};
  const {data,busy,failed,reload} = useLearningPage('/api/v1/learning/assistant',decodeAssistant);
  const complete = data?.actions.every(action => !['review','practice','lesson'].includes(action.kind)) && data.actions.some(action => action.kind === 'goal' && /còn 0|đã đạt mục tiêu/iu.test(action.detail));
  const weekly = assistantSummary(data?.weekly.text ?? '');
  const stats = [...weekly.stats];
  if (stats.length < 3 && data) stats.push(t("other", { count: data.actions.length }));
  if (stats.length < 2 && data) {
    const review = data.actions.find(action => action.kind === 'review');
    const lesson = data.actions.find(action => action.kind === 'lesson');
    if (review?.count) stats.push(t("other2", { count: review.count }));
    else if (lesson?.lesson) stats.push(t("lesson", { lesson: lesson.lesson }));
    else {
      const goalStat = assistantSummary(data.actions.find(action => action.kind === 'goal')?.detail ?? '').stats[0];
      if (goalStat) stats.push(goalStat);
    }
  }
  return <section className="learn-panel learning-assistant" aria-labelledby="assistant-title" aria-busy={busy} data-testid="learning-assistant">
    <button type="button" className="assistant-heading assistant-toggle" aria-expanded={expanded} aria-controls={contentId} onClick={toggle}>
      <span className="assistant-emblem" aria-hidden="true"><Sparkles size={19}/></span>
      <span className="assistant-heading-copy"><span id="assistant-title" className="assistant-title">{t("learningAssistant")}</span><span className="assistant-teaser">{busy?t("preparingYourStudyPlan"):failed?t("couldnTLoadSuggestionsOpen"):data?.actions.map(a=>a.kind==='review'?t("reviewOther", { count: a.count ?? '' }):a.detail.match(/còn \d+ từ[^.!]*/iu)?.[0]).filter(Boolean).join(' · ')||t("openYourStudyPlanAnd")}</span></span>
      <ChevronDown size={18} className={expanded?'assistant-chevron expanded':'assistant-chevron'} aria-hidden="true"/>
    </button>
    <div className="assistant-disclosure" data-open={expanded} id={contentId} inert={!expanded}><div className="assistant-disclosure-inner">
    <div className="assistant-toolbar"><span className="assistant-source">{data?.weekly.source==='ai'?t("aIAssistedSummary"):t("summaryOfYourLearningData")}</span><Button variant="ghost" size="icon" className="assistant-refresh" aria-label={t("refresh")} disabled={busy} onClick={reload}><RefreshCw size={16}/></Button></div>
    {busy && <div className="assistant-loading" role="status" aria-label={t("preparingYourStudyPlan")}><span className="sr-only">{t("preparingYourStudyPlan")}</span>{[0,1,2].map(row => <div className="assistant-skeleton-row" aria-hidden="true" key={row}><span/><div><span/><span/></div><span/></div>)}</div>}
    {failed && <div className="assistant-error" role="alert"><p>{t("couldnTLoadTheLearning")}</p><Button variant="link" onClick={reload}>{t("tryAgain")}</Button></div>}
    {!busy && !failed && data && <>
      <h3>{t("whatToDoToday")}</h3>
      {(complete || data.actions.length === 0) && <p className="assistant-empty"><CircleCheck size={20} aria-hidden="true"/>{t("youVeMetTodayS")}</p>}
      <ol className="assistant-actions">
        {data.actions.slice(0,3).map((action) => {
          const {title,icon:Icon} = actionStyle[action.kind];
          return <li key={action.kind}>
            <span className="assistant-action-icon" aria-hidden="true"><Icon size={18}/></span>
            <div className="assistant-action-copy"><h4>{t(title)}</h4><p>{action.detail}</p></div>
            <Button variant="ghost" className="assistant-pill" asChild><AppLink href={assistantHref(action)}>{action.label}</AppLink></Button>
          </li>;
        })}
      </ol>
      <div className="assistant-week"><h3>{t("thisWeek")}</h3><p>{weekly.text}</p>
        <div className="assistant-stats">{stats.map(stat => <span key={stat}>{stat}</span>)}</div>
      </div>
    </>}
    </div></div>
  </section>;
}

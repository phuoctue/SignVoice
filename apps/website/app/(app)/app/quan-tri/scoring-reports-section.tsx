"use client";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";

import {ClipboardCheck, RefreshCw} from 'lucide-react';
import './scoring-reports.css';
import {useEffect, useState} from 'react';
import {useAppAccount} from '../../../../components/app-session-guard';
import {notify} from '../../../../lib/notify';

type Report = {entryId:string; word:string; count:number; lastSeen:string; avgScore:number};
type Page = {items:Report[]; total:number};
function decode(raw: unknown): Page | undefined {
  if (!raw || typeof raw !== 'object' || !('items' in raw) || !Array.isArray(raw.items) || !('total' in raw) || typeof raw.total !== 'number') return;
  if (!raw.items.every(item => item && typeof item.entryId === 'string' && typeof item.word === 'string' &&
    typeof item.count === 'number' && typeof item.lastSeen === 'string' && typeof item.avgScore === 'number')) return;
  return {items:raw.items, total:raw.total};
}
export function ScoringReportsSection() {
	const { t: adminT, label: adminLabel } = useAdminCopy();
  const {request} = useAppAccount();
  const [query, setQuery] = useState({page:1, status:'OPEN'});
  const {page, status} = query;
  const [data, setData] = useState<Page>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true); setError(''); setData(undefined);
    request(`/api/v1/scoring-reports/admin?page=${query.page}&status=${query.status}`, decode, {signal:controller.signal})
      .then(value => {if (!controller.signal.aborted) setData(value);})
      .catch(() => {if (!controller.signal.aborted) setError(adminT("couldnTLoadScoringErrorReports"));})
      .finally(() => {if (!controller.signal.aborted) setBusy(false);});
    return () => controller.abort();
  }, [request, query, adminT]);
  async function resolve(item: Report) {
    setBusy(true);
    try {
      await request(`/api/v1/scoring-reports/admin/${item.entryId}/resolve`, raw =>
        raw && typeof raw === 'object' && 'resolved' in raw && typeof raw.resolved === 'number' ? true : undefined,
      {method:'PATCH',body:{through:item.lastSeen}});
      notify.success(adminT("reportMarkedAsResolved"));
      setQuery(value => ({...value}));
    } catch {setError(adminT("couldnTMarkTheReportTryAgain")); setBusy(false);}
  }
  return <section className="qt-panel-card scoring-reports" aria-labelledby="scoring-reports-title" aria-busy={busy}>
    <header className="qt-panel-head">
      <div><h2 id="scoring-reports-title">{adminT("scoringErrorReports")}</h2><p className="scoring-helper">{adminT("prioritiseRecapturingReferenceSamplesBasedOnLearnerFeedback")}</p></div>
      <button type="button" className="qt-btn qt-btn-outline" disabled={busy} onClick={() => setQuery(value => ({...value}))}><RefreshCw size={16} aria-hidden="true" />{adminT("refreshReports")}</button>
    </header>
    <fieldset aria-label={adminT("reportStatus")} className="scoring-status">
      {([['OPEN', adminT("pending924")], ['RESOLVED', adminT("resolved287")]] as const).map(([value, label]) => <button key={value} type="button" className="qt-chip" aria-pressed={status === value} disabled={busy} onClick={() => setQuery({status:value,page:1})}>{adminLabel(label)}</button>)}
    </fieldset>
    <details className="scoring-helper"><summary>{adminT("reportPriorities")}</summary><p>{adminT("wordsWithMoreReportsComeFirstTiesUse")}</p></details>
    {error && <p role="alert">{adminLabel(error)}</p>}
    {busy && <p role="status">{adminT("loading")}</p>}
    {data?.items.length === 0 && <div className="qt-empty-box" role="status"><ClipboardCheck size={32} aria-hidden="true" /><h3>{adminT("noReportsYet")}</h3><p>{status === 'OPEN' ? adminT("wordsNeedingNewReferenceSamplesWillAppearHere") : adminT("resolvedWordsWillAppearHere")}</p></div>}
    {!!data?.items.length && <div className="scoring-table-wrap"><table className="scoring-table"><caption className="sr-only">{adminT("wordsWithScoringErrorReports")}</caption><thead><tr><th scope="col">{adminT("word")}</th><th scope="col">{adminT("reports")}</th><th scope="col">{adminT("avgScore")}</th><th scope="col">{adminT("latest")}</th><th scope="col"><span className="sr-only">{adminT("actions")}</span></th></tr></thead><tbody>
      {data.items.map(item => <tr key={item.entryId}>
        <td data-label={adminT("word")}><strong><span lang="vi">{item.word}</span></strong></td><td data-label={adminT("reports")}>{item.count}</td><td data-label={adminT("avgScore")}>{(item.avgScore * 100).toFixed(0)}%</td><td data-label={adminT("latest")}><time dateTime={item.lastSeen}>{new Date(item.lastSeen).toLocaleString('vi-VN')}</time></td>
        <td>{status === 'OPEN' && <button type="button" className="qt-btn qt-btn-outline" disabled={busy}
          aria-label={adminT("markReferenceSampleRecapturedForValue", { v0: String(item.word) })} onClick={() => void resolve(item)}>{adminT("markAsRecaptured")}</button>}</td>
      </tr>)}
    </tbody></table></div>}
    <footer className="scoring-footer">
      <span>{adminT("pageLabel")}{" "}{page}/{Math.max(1, Math.ceil((data?.total ?? 0) / 20))} · {data?.total ?? 0} {" "}{adminT("words668")}</span>
      <div><button type="button" className="qt-btn qt-btn-outline" disabled={busy || page === 1} onClick={() => setQuery(value => ({...value, page:value.page - 1}))}>{adminT("previous")}</button>
      <button type="button" className="qt-btn qt-btn-outline" disabled={busy || !data || page * 20 >= data.total} onClick={() => setQuery(value => ({...value, page:value.page + 1}))}>{adminT("nextLabel")}</button></div>
    </footer>
  </section>;
}

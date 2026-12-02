"use client";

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
      .catch(() => {if (!controller.signal.aborted) setError('Chưa tải được báo cáo chấm sai.');})
      .finally(() => {if (!controller.signal.aborted) setBusy(false);});
    return () => controller.abort();
  }, [request, query]);
  async function resolve(item: Report) {
    setBusy(true);
    try {
      await request(`/api/v1/scoring-reports/admin/${item.entryId}/resolve`, raw =>
        raw && typeof raw === 'object' && 'resolved' in raw && typeof raw.resolved === 'number' ? true : undefined,
      {method:'PATCH',body:{through:item.lastSeen}});
      notify.success('Đã đánh dấu báo cáo đã xử lý.');
      setQuery(value => ({...value}));
    } catch {setError('Chưa đánh dấu được. Vui lòng thử lại.'); setBusy(false);}
  }
  return <section className="qt-panel" aria-labelledby="scoring-reports-title" aria-busy={busy}>
    <h2 id="scoring-reports-title">Báo chấm sai · Ưu tiên thu lại mẫu</h2>
    <p>Ưu tiên từ có nhiều báo cáo; cùng số lượng thì điểm trung bình thấp trước. Báo cáo là phản hồi của người học.</p>
    <label>Trạng thái <select value={status} disabled={busy} onChange={event => {setQuery({status:event.target.value,page:1});}} style={{minHeight:44}}>
      <option value="OPEN">Chưa xử lý</option><option value="RESOLVED">Đã xử lý</option>
    </select></label>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="qt-btn qt-btn-outline" disabled={busy} onClick={() => setQuery(value => ({...value}))}>Làm mới báo cáo</button>
    {busy && <p role="status">Đang tải…</p>}
    {data?.items.length === 0 && <p>Chưa có báo cáo.</p>}
    <ul className="qt-panel-list">
      {data?.items.map(item => <li key={item.entryId} className="qt-panel-row">
        <div><strong>{item.word}</strong><p>{item.count} báo cáo · Điểm TB {(item.avgScore * 100).toFixed(0)}% · Gần nhất {new Date(item.lastSeen).toLocaleString('vi-VN')}</p></div>
        {status === 'OPEN' && <button type="button" className="qt-btn qt-btn-outline" disabled={busy}
          aria-label={`Đánh dấu đã xử lý báo cáo cho ${item.word}`} onClick={() => void resolve(item)}>Đã xử lý</button>}
      </li>)}
    </ul>
    <div className="qt-page-actions">
      <button type="button" className="qt-btn qt-btn-outline" disabled={busy || page === 1} onClick={() => setQuery(value => ({...value, page:value.page - 1}))}>Trước</button>
      <span>Trang {page}</span>
      <button type="button" className="qt-btn qt-btn-outline" disabled={busy || !data || page * 20 >= data.total} onClick={() => setQuery(value => ({...value, page:value.page + 1}))}>Sau</button>
    </div>
  </section>;
}

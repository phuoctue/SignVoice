"use client";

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
  return <section className="qt-panel-card scoring-reports" aria-labelledby="scoring-reports-title" aria-busy={busy}>
    <header className="qt-panel-head">
      <div><h2 id="scoring-reports-title">Báo chấm sai</h2><p className="scoring-helper">Ưu tiên thu lại mẫu từ phản hồi của người học.</p></div>
      <button type="button" className="qt-btn qt-btn-outline" disabled={busy} onClick={() => setQuery(value => ({...value}))}><RefreshCw size={16} aria-hidden="true" />Làm mới báo cáo</button>
    </header>
    <fieldset aria-label="Trạng thái báo cáo" className="scoring-status">
      {([['OPEN', 'Chưa xử lý'], ['RESOLVED', 'Đã xử lý']] as const).map(([value, label]) => <button key={value} type="button" className="qt-chip" aria-pressed={status === value} disabled={busy} onClick={() => setQuery({status:value,page:1})}>{label}</button>)}
    </fieldset>
    <details className="scoring-helper"><summary>Cách ưu tiên báo cáo</summary><p>Ưu tiên từ có nhiều báo cáo; cùng số lượng thì điểm trung bình thấp trước. Báo cáo là phản hồi của người học.</p></details>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Đang tải…</p>}
    {data?.items.length === 0 && <div className="qt-empty-box" role="status"><ClipboardCheck size={32} aria-hidden="true" /><h3>Chưa có báo cáo.</h3><p>{status === 'OPEN' ? 'Các từ cần thu lại mẫu sẽ xuất hiện tại đây khi có phản hồi mới.' : 'Các từ đã xử lý sẽ xuất hiện tại đây.'}</p></div>}
    {!!data?.items.length && <div className="scoring-table-wrap"><table className="scoring-table"><caption className="sr-only">Các từ được báo chấm sai</caption><thead><tr><th scope="col">Từ</th><th scope="col">Báo cáo</th><th scope="col">Điểm TB</th><th scope="col">Gần nhất</th><th scope="col"><span className="sr-only">Thao tác</span></th></tr></thead><tbody>
      {data.items.map(item => <tr key={item.entryId}>
        <td data-label="Từ"><strong>{item.word}</strong></td><td data-label="Báo cáo">{item.count}</td><td data-label="Điểm TB">{(item.avgScore * 100).toFixed(0)}%</td><td data-label="Gần nhất"><time dateTime={item.lastSeen}>{new Date(item.lastSeen).toLocaleString('vi-VN')}</time></td>
        <td>{status === 'OPEN' && <button type="button" className="qt-btn qt-btn-outline" disabled={busy}
          aria-label={`Đánh dấu đã thu lại mẫu cho ${item.word}`} onClick={() => void resolve(item)}>Đánh dấu đã thu lại</button>}</td>
      </tr>)}
    </tbody></table></div>}
    <footer className="scoring-footer">
      <span>Trang {page}/{Math.max(1, Math.ceil((data?.total ?? 0) / 20))} · {data?.total ?? 0} từ</span>
      <div><button type="button" className="qt-btn qt-btn-outline" disabled={busy || page === 1} onClick={() => setQuery(value => ({...value, page:value.page - 1}))}>Trước</button>
      <button type="button" className="qt-btn qt-btn-outline" disabled={busy || !data || page * 20 >= data.total} onClick={() => setQuery(value => ({...value, page:value.page + 1}))}>Sau</button></div>
    </footer>
  </section>;
}

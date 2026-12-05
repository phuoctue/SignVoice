"use client";

import {useEffect, useRef, useState, useId, type FormEvent} from 'react';
import {Award} from 'lucide-react';
import {useAppAccount} from '../../../../components/app-session-guard';
import {Button} from '../../../../components/ui-app/button';
import {record} from '../../../../lib/auth-session';
import {useLearningPage} from '../tu-dien/use-learning-page';
import {AdminAccessDenied, AdminSection} from './admin-ui';
import {decodeAdminAuth} from './quan-tri-data';
import {FramePreview, frameOptions} from '../../../../components/reward-cosmetics';
import './rewards-admin.css';

type Definition = {message?:string; avatarKey?:string; frameStyle?: string; _id: string; name: string; description: string; icon: string; kind: string; criteria: {type: string; threshold: number};
  active: boolean; oncePerUser: boolean; maxGrants: number | null; grantedCount: number; validFrom: string | null; validTo: string | null };
type Grant = {_id: string; definitionId: string; userId: string; name: string; status: string; streakDays: number; grantedAt: string};
const kinds = [{value: 'BADGE', label: 'Huy hiệu'}, {value: 'TITLE', label: 'Danh hiệu'}, {value: 'AVATAR_FRAME', label: 'Khung avatar'}, {value: 'AVATAR_PICTURE', label: 'Ảnh đại diện'}, {value: 'VOUCHER_CODE', label: 'Mã ưu đãi'}, {value: 'GOAL', label: 'Mục tiêu'}];
const statusLabels: Record<string, string> = {GRANTED: 'Đã cấp', CLAIMED: 'Đã mở mã', REVOKED: 'Đã thu hồi'};
const newReward: Definition = {_id: '', name: '', description: '', icon: '🏅', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 7}, active: false,
  oncePerUser: true, maxGrants: null, grantedCount: 0, validFrom: null, validTo: null};
function decodeDefinitions(value: unknown) {
  const row = record(value); if (!row || !Array.isArray(row.items)) return;
  return {enabled: row.enabled === true, items: row.items as Definition[]};
}
function decodeGrants(value: unknown) {
  const row = record(value); if (!row || !Array.isArray(row.items) || typeof row.total !== 'number') return;
  return {items: row.items as Grant[], total: row.total};
}
function decodeStats(value: unknown) {
  const row = record(value); if (!row || !Array.isArray(row.byReward) || !Array.isArray(row.distribution)) return;
  return {grantedThisWeek: Number(row.grantedThisWeek || 0), byReward: row.byReward as {_id: {definitionId: string; status: string}; count: number}[],
    distribution: row.distribution as {_id: number | string; count: number}[], evaluated: Number(row.evaluated || 0)};
}
const localTime = (value: string | null) => value ? new Date(+new Date(value) - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
type Student={_id:string;displayName:string;email:string;avatarUrl?:string};
function StudentSearch({onSelect}:{onSelect:(student:Student|null)=>void}) {
 const {request}=useAppAccount();const [text,setText]=useState(''),[items,setItems]=useState<Student[]>([]),[selected,setSelected]=useState(false),[status,setStatus]=useState('');const [active,setActive]=useState(-1);const listId=useId();
 useEffect(()=>{if(selected||text.trim().length<2){setItems([]);return;}const abort=new AbortController();const timer=setTimeout(()=>{setStatus('Đang tìm…');void request(`/api/v1/admin/rewards/students?q=${encodeURIComponent(text.trim())}`,v=>{const r=record(v);return Array.isArray(r?.items)?r.items as Student[]:undefined;},{signal:abort.signal}).then(rows=>{if(!abort.signal.aborted){setItems(rows);setStatus(rows.length?'':'Không tìm thấy học viên.');}}).catch(()=>{if(!abort.signal.aborted)setStatus('Chưa tìm được. Hãy thử lại.');});},250);return()=>{clearTimeout(timer);abort.abort();};},[text,selected,request]);
 function choose(student:Student){setText(`${student.displayName} · ${student.email}`);setSelected(true);setItems([]);onSelect(student);}
 return <div className="reward-student-search"><label>Tìm học viên theo tên / email<input role="combobox" aria-expanded={items.length>0} aria-autocomplete="list" aria-controls={listId} aria-activedescendant={active>=0?`${listId}-${active}`:undefined} value={text} maxLength={254} autoComplete="off" onChange={e=>{setText(e.target.value);setSelected(false);onSelect(null);setActive(-1);}} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setActive(v=>Math.min(v+1,items.length-1));}if(e.key==='ArrowUp'){e.preventDefault();setActive(v=>Math.max(v-1,0));}if(e.key==='Enter'&&items[active]){e.preventDefault();choose(items[active]);}if(e.key==='Escape')setItems([]);}} /></label><div id={listId} className="reward-search-results" role="listbox" aria-label="Học viên">{items.map((student,i)=><button key={student._id} type="button" id={`${listId}-${i}`} role="option" tabIndex={-1} aria-selected={active===i} onClick={()=>choose(student)}><span className="reward-student-avatar" aria-hidden="true">{student.avatarUrl?.startsWith('/user-media/avatars/')?<img src={student.avatarUrl} alt="" width={32} height={32}/>:student.displayName[0]}</span><span><strong>{student.displayName}</strong><small>{student.email}</small></span></button>)}</div>{!selected&&text.length>=2&&<small role="status">{status}</small>}</div>;
}
function RewardsWorkspace({canWrite}: {canWrite: boolean}) {
  const {request} = useAppAccount();
  const definitions = useLearningPage('/api/v1/admin/rewards', decodeDefinitions), stats = useLearningPage('/api/v1/admin/rewards/stats', decodeStats);
  const [openId, setOpenId] = useState<string | null>(null), [kindFilter, setKindFilter] = useState('');
  const editorRef = useRef<HTMLElement>(null), triggerRef = useRef<HTMLButtonElement | null>(null);
  function closeEditor() {setOpenId(null); triggerRef.current?.focus();}
  function openEditor(item: Definition, trigger: HTMLButtonElement) {
    if (openId === (item._id || 'new')) {closeEditor(); return;}
    triggerRef.current = trigger; setDraft(item); setOpenId(item._id || 'new'); setPool(undefined); setPreview(undefined); setCodes('');
  }
  useEffect(() => {
    if (!openId) return;
    if (canWrite) editorRef.current?.querySelector<HTMLInputElement>('input')?.focus({preventScroll: true});
    else editorRef.current?.focus({preventScroll: true});
    editorRef.current?.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }, [openId, canWrite]);
  const [draft, setDraft] = useState<Definition>(newReward), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  useEffect(() => {if (!openId && !busy) triggerRef.current?.focus();}, [openId, busy]);
  const [codes, setCodes] = useState(''), [pool, setPool] = useState<number>();
  const [preview, setPreview] = useState<{count: number; sampled: number; exact: boolean}>();
  const [manualRewardId, setManualRewardId] = useState('');
  const [revokeOpen,setRevokeOpen]=useState(false);const [student,setStudent]=useState<Student|null>(null);
  const [user, setUser] = useState(''), [reason, setReason] = useState(''), [revokeId, setRevokeId] = useState('');
  const [filter, setFilter] = useState({reward: '', user: '', from: '', to: ''}), [query, setQuery] = useState(''), [page, setPage] = useState(1);
  const studentGrants=useLearningPage(`/api/v1/admin/rewards/grants?user=${user || '000000000000000000000000'}`,decodeGrants);
  const grants = useLearningPage(`/api/v1/admin/rewards/grants?page=${page}${query}`, decodeGrants);
  const update = <K extends keyof Definition>(key: K, value: Definition[K]) => setDraft(previous => ({...previous, [key]: value}));
  function reload() {definitions.reload(); grants.reload(); stats.reload();studentGrants.reload();}
  async function act(action: () => Promise<void>) {
    setBusy(true); setMessage('');
    try {await action(); reload();} catch {setMessage('Chưa thực hiện được. Kiểm tra dữ liệu, quyền hoặc kho phần thưởng.');}
    finally {setBusy(false);}
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft.validFrom && draft.validTo && draft.validFrom > draft.validTo) return;
    await act(async () => {
      const _id = draft._id;
      const values = {message:draft.message || "",avatarKey:draft.kind === "AVATAR_PICTURE" ? draft.avatarKey || "avatar-01" : undefined,frameStyle: draft.kind === 'AVATAR_FRAME' ? draft.frameStyle || 'bronze' : undefined, name: draft.name, description: draft.description, icon: draft.icon, kind: draft.kind,
        criteria: draft.criteria, active: draft.active, oncePerUser: draft.oncePerUser,
        maxGrants: draft.maxGrants, validFrom: draft.validFrom, validTo: draft.validTo};
      const saved = await request(`/api/v1/admin/rewards${_id ? `/${_id}` : ''}`, value => record(value), {method: _id ? 'PATCH' : 'POST', body: values});
      if (typeof saved._id !== 'string') throw new Error('Invalid reward');
      closeEditor();
      setMessage('Đã lưu phần thưởng.'); setPreview(undefined);
    });
  }
  function applyFilter(event: FormEvent) {
    event.preventDefault(); const params = new URLSearchParams();
    if (filter.reward) params.set('reward', filter.reward); if (filter.user) params.set('user', filter.user);
    if (filter.from) params.set('from', new Date(`${filter.from}T00:00:00`).toISOString());
    if (filter.to) params.set('to', new Date(`${filter.to}T23:59:59.999`).toISOString());
    setQuery(params.size ? `&${params}` : ''); setPage(1);
  }
  const names = new Map(definitions.data?.items.map(item => [item._id, item.name]));
  const editor = (<section ref={editorRef} id="reward-editor" tabIndex={-1} className="reward-inline-editor" aria-label={draft._id ? `Chỉnh sửa ${draft.name}` : 'Thêm phần thưởng'} onKeyDown={event => {if (event.key === 'Escape') {event.preventDefault(); closeEditor();}}}>
      <h3>{draft._id ? `Chỉnh sửa · ${draft.name}` : 'Thêm phần thưởng'}</h3>
      <form onSubmit={event => void save(event)}><fieldset disabled={!canWrite || busy} className="rewards-admin-fields">
        <label>Tên<input required maxLength={100} value={draft.name} onChange={e => update('name', e.target.value)} /></label>
        <label>Loại<select value={draft.kind} disabled={draft.grantedCount > 0} onChange={e => update('kind', e.target.value)}>{kinds.map(kind => <option key={kind.value} value={kind.value}>{kind.label}</option>)}</select></label>
        <label>Mô tả<textarea maxLength={500} value={draft.description} onChange={e => update('description', e.target.value)} /></label>
        <label>Lời nhắn<input maxLength={160} value={draft.message || ''} onChange={e=>update('message',e.target.value)}/><small>{(draft.message || '').length}/160 · Dùng {'{ten} {ngay} {phan_thuong}'}</small></label>
        {draft.kind==='AVATAR_PICTURE'&&<label>Ảnh đại diện<select value={draft.avatarKey || 'avatar-01'} onChange={e=>update('avatarKey',e.target.value)}>{Array.from({length:24},(_,i)=>`avatar-${String(i+1).padStart(2,'0')}`).map(key=><option key={key} value={key}>{key}</option>)}</select><FramePreview avatarKey={draft.avatarKey || 'avatar-01'}/></label>}
        {draft.kind === 'AVATAR_FRAME' && <fieldset className="reward-frame-picker"><legend>Kiểu khung avatar</legend><small>Xem trước khung khi trang bị.</small><div>{frameOptions.map(style => <button type="button" key={style.key} aria-label={style.label} aria-pressed={(draft.frameStyle || 'bronze') === style.key} onClick={() => update('frameStyle', style.key)}><FramePreview styleKey={style.key} icon={draft.icon} /><span>{style.label}</span></button>)}</div></fieldset>}
        <label>Điều kiện<select value={draft.criteria.type} onChange={e=>{update('criteria',{...draft.criteria,type:e.target.value});if(e.target.value!=='STREAK_DAYS')update('oncePerUser',true);}}>{[['STREAK_DAYS','Chuỗi ngày'],['DAILY_GOAL','Mục tiêu ngày'],['WEEKLY_GOAL','Mục tiêu tuần'],['FIRST_LESSON','Bài học đầu tiên'],['TOPIC_COMPLETED','Hoàn thành chủ đề'],['WORDS_REMEMBERED','Từ đã nhớ']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Ngưỡng đạt<input required type="number" min={1} step={1} value={draft.criteria.threshold} onChange={e => update('criteria', {...draft.criteria, threshold: Number(e.target.value)})} /></label>
        <label>Tổng lượt cấp tối đa<input type="number" min={0} step={1} placeholder="Không giới hạn" value={draft.maxGrants ?? ''} onChange={e => update('maxGrants', e.target.value === '' ? null : Number(e.target.value))} /></label>
        <label>Bắt đầu · Không giới hạn nếu trống<input type="datetime-local" value={localTime(draft.validFrom)} onChange={e => update('validFrom', e.target.value ? new Date(e.target.value).toISOString() : null)} /></label>
        <label>Kết thúc · Không giới hạn nếu trống<input type="datetime-local" value={localTime(draft.validTo)} onChange={e => update('validTo', e.target.value ? new Date(e.target.value).toISOString() : null)} /></label>
        <label className="reward-check"><input type="checkbox" checked={draft.oncePerUser} disabled={draft.grantedCount > 0 || draft.criteria.type !== 'STREAK_DAYS'} onChange={e => update('oncePerUser', e.target.checked)} />Một lần mỗi người (bỏ chọn: mỗi chuỗi)</label>
        <label className="reward-check"><input type="checkbox" checked={draft.active} onChange={e => update('active', e.target.checked)} />Bật phần thưởng</label>
        {draft.validFrom && draft.validTo && draft.validFrom > draft.validTo && <p role="alert">Ngày kết thúc phải sau ngày bắt đầu.</p>}
        {canWrite && <Button type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu phần thưởng'}</Button>}
      </fieldset><Button type="button" variant="outline" onClick={closeEditor}>Hủy</Button></form>
      {draft._id && <div className="reward-admin-actions">
        <Button variant="outline" disabled={busy} onClick={() => void act(async () => {
          const result = await request(`/api/v1/admin/rewards/${draft._id}/preview`, value => record(value), {method: 'POST', body: {}});
          setPreview({count: Number(result.wouldReceive), sampled: Number(result.sampled),
            exact: result.totalIsExact === true && result.partial !== true && !result.nextCursor});
        })}>Xem trước khi bật</Button>
        {preview !== undefined && <p role="status" aria-atomic="true">Nếu bật, {preview.exact ? '' : 'ít nhất '}{preview.count} người sẽ nhận ngay khi được kiểm tra.
          {!preview.exact && <> Đã kiểm tra {preview.sampled} tài khoản; kết quả một phần, chưa phải tổng toàn hệ thống.</>}</p>}
        <p>Lưu cấu hình trước khi xem trước. Không tạo lượt cấp khi xem trước.</p>
        {draft.kind === 'VOUCHER_CODE' && <>
          <Button variant="outline" disabled={busy} onClick={() => void act(async () => {
            const result = await request(`/api/v1/admin/rewards/${draft._id}/vouchers`, value => record(value)); setPool(Number(result.available));
          })}>Kiểm tra kho mã</Button>
          {pool !== undefined && <p role="status">•••••••• · Còn {pool} mã chưa cấp</p>}
          {canWrite && <><label>Mã ưu đãi (mỗi dòng một mã)<textarea value={codes} onChange={e => setCodes(e.target.value)} autoComplete="off" /></label>
            <Button disabled={busy || !codes.trim()} onClick={() => void act(async () => {
              const result = await request(`/api/v1/admin/rewards/${draft._id}/vouchers`, value => record(value), {method: 'POST', body: {codes: codes.split(/\r?\n/).map(code => code.trim()).filter(Boolean)}});
              setCodes(''); setMessage(`Đã thêm ${result.added} mã, bỏ qua ${result.duplicates} mã trùng.`);
            })}>Nhập mã</Button></>}
        </>}
      </div>}
    </section>);
  return <div className="rewards-admin">
    <header><h1>Phần thưởng học tập</h1><p>Tự động ghi nhận những ngày học đều đặn.</p></header>
    {definitions.data?.enabled === false && <p role="status">Cấp thưởng tự động đang tắt.</p>}
    <p role="status" aria-live="polite">{message}</p>
    {(definitions.failed || grants.failed || stats.failed) && <p role="alert">Chưa tải đủ dữ liệu. <Button onClick={reload}>Thử lại</Button></p>}
    <section className="reward-summary" aria-label="Tổng quan phần thưởng"><span><strong>{definitions.data?.items.length ?? '—'}</strong> phần thưởng</span><span><strong>{definitions.data?.items.filter(item => item.active).length ?? '—'}</strong> đang bật</span><span><strong>{stats.data?.grantedThisWeek ?? '—'}</strong> lượt cấp 7 ngày qua</span><span>Mốc thưởng đến 1 năm</span></section>
    <AdminSection title="Các phần thưởng" icon={<Award size={22} aria-hidden="true" />}>
      <div className="reward-catalog-toolbar"><fieldset className="reward-type-filter"><legend className="sr-only">Lọc theo loại phần thưởng</legend>{[{value:'',label:'Tất cả'},...kinds].map(kind => <Button key={kind.value} disabled={busy} variant={kindFilter === kind.value ? 'default' : 'outline'} aria-pressed={kindFilter === kind.value} onClick={() => {triggerRef.current = null; setOpenId(null); setKindFilter(kind.value);}}>{kind.label}</Button>)}</fieldset>
      {canWrite && <Button disabled={busy} aria-expanded={openId === 'new'} aria-controls="reward-editor" onClick={event => openEditor(newReward, event.currentTarget)}>Thêm phần thưởng</Button>}</div>
      {definitions.busy && !definitions.data ? <p role="status">Đang tải…</p> : definitions.failed ? <p>Chưa tải được danh sách phần thưởng.</p> : <ul className="rewards-admin-list reward-catalog-list">
        {openId === 'new' && <li>{editor}</li>}
        {definitions.data?.items.filter(item => !kindFilter || item.kind === kindFilter).slice().sort((a,b) => a.criteria.threshold - b.criteria.threshold).map(item => <li key={item._id}>
          <div className="reward-catalog-row"><FramePreview styleKey={item.kind === 'AVATAR_FRAME' ? item.frameStyle : undefined} icon={item.icon} avatarKey={item.avatarKey} />
          <div className="reward-row-name"><strong>{item.name}</strong><p>{kinds.find(kind => kind.value === item.kind)?.label} · {item.grantedCount}/{item.maxGrants ?? '∞'} lượt cấp</p></div>
          <span className="reward-day-chip">{item.criteria.type==='STREAK_DAYS'?`${item.criteria.threshold} ngày`:item.description}</span>
          <Button variant="outline" role="switch" aria-label={`Bật ${item.name}`} aria-checked={item.active} disabled={!canWrite || busy} onClick={() => void act(async () => {
            const {name,description,icon,kind,criteria,active,oncePerUser,maxGrants,validFrom,validTo,frameStyle,message,avatarKey} = item;
            await request(`/api/v1/admin/rewards/${item._id}`, value => record(value), {method:'PATCH',body:{name,description,icon,kind,criteria,active:!active,oncePerUser,maxGrants,validFrom,validTo,frameStyle,message,avatarKey}});
            if (openId === item._id) update('active', !active);
          })}>{item.active ? 'Đang bật' : 'Đã tắt'}</Button>
          <Button variant="outline" disabled={busy} aria-expanded={openId === item._id} aria-controls="reward-editor" onClick={event => openEditor(item,event.currentTarget)}>{canWrite ? 'Chỉnh sửa' : 'Xem'}</Button></div>
          {openId === item._id && editor}
        </li>)}
        {definitions.data?.items.length === 0 && <li>Chưa có phần thưởng. Thêm mốc đầu tiên để bắt đầu.</li>}
      </ul>}
    </AdminSection>
    {canWrite && <details className="reward-manual" open><summary>Cấp / thu hồi thủ công</summary><div className="reward-manual-grid"><label>1 · Chọn phần thưởng<select value={manualRewardId} onChange={event=>setManualRewardId(event.target.value)}><option value="">Chọn phần thưởng</option>{definitions.data?.items.filter(item=>item.active).map(item=><option key={item._id} value={item._id}>{item.name}</option>)}</select></label><div><span>2 · Chọn người nhận</span><StudentSearch onSelect={value=>{setStudent(value);setUser(value?._id || '');setRevokeId('');}}/></div><label>Lý do<input maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Lý do cấp / thu hồi"/></label><div className="reward-reason-chips">{['Thưởng thêm','Bù lỗi hệ thống','Sự kiện'].map(value=><button type="button" key={value} onClick={()=>setReason(value)} aria-pressed={reason===value}>{value}</button>)}</div><div className="reward-admin-actions"><Button disabled={busy||!manualRewardId||!user||reason.trim().length<3} onClick={()=>void act(async()=>{await request(`/api/v1/admin/rewards/${manualRewardId}/grant`,record,{method:'POST',body:{userId:user,reason}});setMessage(`Đã cấp phần thưởng cho ${student?.displayName}.`);})}>Cấp</Button><Button variant="ghost" disabled={!user||busy} aria-expanded={revokeOpen} onClick={()=>setRevokeOpen(v=>!v)}>Thu hồi...</Button></div></div>{revokeOpen&&<div className="reward-revoke-confirm"><label>Phần thưởng của {student?.displayName}<select value={revokeId} onChange={e=>setRevokeId(e.target.value)}><option value="">Chọn lượt cấp cần thu hồi</option>{studentGrants.data?.items.filter(item=>item.status!=='REVOKED').map(item=><option key={item._id} value={item._id}>{item.name} · {new Date(item.grantedAt).toLocaleDateString('vi-VN')}</option>)}</select></label><small>Thu hồi không hoàn lại kho hoặc lượt cấp. Lưu lý do ở trên.</small><Button variant="outline" disabled={busy||!revokeId||reason.trim().length<3} onClick={()=>void act(async()=>{await request(`/api/v1/admin/rewards/grants/${revokeId}/revoke`,record,{method:'POST',body:{reason}});setRevokeId('');setMessage('Đã thu hồi phần thưởng.');})}>Xác nhận thu hồi</Button><Button variant="ghost" onClick={()=>setRevokeOpen(false)}>Hủy</Button></div>}</details>}
    <AdminSection title="Lịch sử cấp thưởng">
      <form className="reward-history-filters" onSubmit={applyFilter}>
        <label>Phần thưởng<select value={filter.reward} onChange={e => setFilter({...filter, reward: e.target.value})}><option value="">Tất cả</option>{definitions.data?.items.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
        <StudentSearch onSelect={value=>setFilter({...filter,user:value?._id || ""})}/>
        <label>Từ ngày<input type="date" value={filter.from} onChange={e => setFilter({...filter, from: e.target.value})} /></label>
        <label>Đến ngày<input type="date" value={filter.to} onChange={e => setFilter({...filter, to: e.target.value})} /></label><Button type="submit">Lọc</Button>
      </form>
      {grants.busy ? <p role="status">Đang tải…</p> : grants.failed ? <p>Chưa tải được lịch sử cấp thưởng.</p> : <>
        <p>{grants.data?.total} lượt cấp</p>
        <ul className="rewards-admin-list">{grants.data?.items.map(item => <li key={item._id}><div><strong>{item.name}</strong><p>{new Date(item.grantedAt).toLocaleString('vi-VN')} · {item.streakDays} ngày · {statusLabels[item.status] ?? item.status}</p><small>Học viên: {item.userId}<br />Lượt cấp: {item._id}</small></div></li>)}</ul>
      </>}
      <div className="reward-admin-actions"><Button variant="outline" disabled={page <= 1 || grants.busy} onClick={() => setPage(page - 1)}>Trước</Button><span>Trang {page}</span><Button variant="outline" disabled={page * 50 >= (grants.data?.total ?? 0) || grants.busy} onClick={() => setPage(page + 1)}>Sau</Button>
        <Button variant="outline" disabled={busy} onClick={() => void act(async () => {
          const result = await request(`/api/v1/admin/rewards/grants?export=csv${query}`, value => record(value));
          if (typeof result.csv !== 'string') throw new Error('CSV');
          const url = URL.createObjectURL(new Blob(['\uFEFF', result.csv], {type: 'text/csv;charset=utf-8'}));
          const link = document.createElement('a'); link.href = url; link.download = 'phan-thuong.csv'; link.click(); URL.revokeObjectURL(url);
          setMessage(result.truncated ? 'Đã xuất 5.000 dòng đầu. Lọc ngày để xuất phần còn lại.' : 'Đã xuất CSV.');
        })}>Xuất CSV</Button></div>
    </AdminSection>
    <AdminSection title="Thống kê" description={!stats.busy && !stats.failed && stats.data ? `Chuỗi gần nhất của ${stats.data.evaluated} học viên đã được kiểm tra; cập nhật khi học và qua tác vụ mỗi ngày.` : undefined}>
      {stats.busy ? <p role="status">Đang tải…</p> : stats.failed ? <p>Chưa tải được thống kê phần thưởng.</p> : <div className="reward-stats"><div><h3>Lượt cấp theo phần thưởng</h3><ul>{stats.data?.byReward.map(item => <li key={`${item._id.definitionId}:${item._id.status}`}>{names.get(item._id.definitionId) || 'Phần thưởng'} · {statusLabels[item._id.status] ?? item._id.status}: <strong>{item.count}</strong></li>)}</ul></div>
        <div><h3>Phân bố chuỗi hiện tại</h3><ul>{stats.data?.distribution.map(item => <li key={String(item._id)}>{({0: '0', 1: '1–6', 7: '7–13', 14: '14–20', 21: '21–29', '30+': '30+'} as Record<string, string>)[String(item._id)]} ngày: <strong>{item.count}</strong></li>)}</ul></div></div>}
    </AdminSection>
  </div>;
}
export function RewardsAdmin() {
  const auth = useLearningPage('/api/v1/auth/me', decodeAdminAuth);
  if (auth.failed) return <p role="alert">Chưa xác minh được quyền. <Button onClick={auth.reload}>Thử lại</Button></p>;
  if (!auth.data) return <p role="status">Đang xác minh quyền…</p>;
  if (!(auth.data.isAdmin || auth.data.isStaff) || !auth.data.can('rewards:read')) return <AdminAccessDenied testId="rewards-access-denied" />;
  return <RewardsWorkspace canWrite={auth.data.can('rewards:write')} />;
}

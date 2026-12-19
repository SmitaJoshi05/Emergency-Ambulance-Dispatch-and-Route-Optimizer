import {useCallback,useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {api} from '../api';
const btn={padding:'8px 12px',border:'1px solid #cbd5e1',borderRadius:6,background:'#fff',cursor:'pointer'};
export default function Notifications(){
  const navigate=useNavigate();
  const [page,setPage]=useState(1),[unread,setUnread]=useState(false),[data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const load=useCallback(async signal=>{try{const r=await api.get('/api/notifications',{params:{page,limit:20,unread:String(unread)},signal,timeout:7000});if(!signal?.aborted){setData(r.data);setError('');}}catch(e){if(!signal?.aborted){setData(null);setError('Unable to refresh notifications');}}},[page,unread]);
  useEffect(()=>{const c=new AbortController();let t;async function poll(){await load(c.signal);if(!c.signal.aborted)t=setTimeout(poll,10000);}poll();return()=>{c.abort();clearTimeout(t);};},[load]);
  async function mark(id){setBusy(true);try{await api.patch('/api/notifications/'+(id?id+'/read':'read-all'),{});await load();}catch(e){setError(e.response?.data?.message||'Unable to mark notification read');}finally{setBusy(false);}}
  return <main style={{maxWidth:850,margin:'0 auto',padding:'2rem 1rem',color:'#0f172a'}}>
    <button style={btn} onClick={()=>navigate('/dashboard')}>Back to dashboard</button><h1>Notifications</h1>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><p>{data?.unread_count??'—'} unread · Updates every ten seconds</p><div><label><input type="checkbox" checked={unread} onChange={e=>{setUnread(e.target.checked);setPage(1);}}/> Unread only</label> <button style={btn} disabled={busy||!data?.unread_count} onClick={()=>mark(null)}>Mark all read</button></div></div>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    {data?.notifications.map(n=><article key={n.id} style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,margin:'8px 0',background:n.read_at?'#fff':'#eff6ff'}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:8}}><strong style={{color:n.priority==='urgent'?'#b91c1c':n.priority==='warning'?'#a16207':'#334155'}}>{n.type.replaceAll('_',' ')} · {n.priority}</strong><span style={{fontSize:13}}>{new Date(n.created_at).toLocaleString()}</span></div><p>{n.message}</p><div style={{display:'flex',gap:8}}>{!n.read_at&&<button style={btn} disabled={busy} onClick={()=>mark(n.id)}>Mark read</button>}{n.emergency_id&&<button style={btn} onClick={()=>navigate('/emergencies',{state:{caseId:n.emergency_id}})}>Open case</button>}</div>
    </article>)}
    {data&&!data.notifications.length&&<p>No matching notifications.</p>}
    <div style={{display:'flex',justifyContent:'space-between',marginTop:16}}><button style={btn} disabled={page<=1} onClick={()=>setPage(x=>x-1)}>Previous</button><span>Page {page} of {Math.max(1,data?.pages??1)}</span><button style={btn} disabled={!data||page>=data.pages} onClick={()=>setPage(x=>x+1)}>Next</button></div>
    <p style={{fontSize:13,color:'#475569'}}>Notifications are stored in the application. Read means acknowledged in the inbox, not confirmation of clinical action.</p>
  </main>;
}

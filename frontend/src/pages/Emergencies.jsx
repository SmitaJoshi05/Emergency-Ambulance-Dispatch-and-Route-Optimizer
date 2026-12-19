import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api } from '../api';
import HospitalSelection from '../components/HospitalSelection';
import RoutePanel from '../components/RoutePanel';
import DispatchPanel from '../components/DispatchPanel';
import { useAuth } from '../context/AuthContext';

const states=['pending','dispatched','en_route','on_scene','transporting','resolved','cancelled'];
const label=s=>s.replaceAll('_',' ');
const colors={critical:'#b91c1c',medium:'#a16207',low:'#047857'};
const btn={padding:'8px 12px',border:'1px solid #cbd5e1',borderRadius:6,background:'#fff',cursor:'pointer'};
const cell={padding:'12px 8px',borderBottom:'1px solid #e2e8f0',fontSize:13};
const fmt=value=>value?new Date(value).toLocaleString():'—';

export default function Emergencies(){
  const {user}=useAuth();
  const navigate=useNavigate();
  const location=useLocation();
  const canCreate=['admin','dispatcher'].includes(user?.role);
  const [filters,setFilters]=useState({status:'active',severity:'all',sort:'priority',page:1,limit:20,q:''});
  const [search,setSearch]=useState('');
  const [result,setResult]=useState({emergencies:[],total:0,pages:0,page:1});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState(null);
  const [history,setHistory]=useState([]);
  const [next,setNext]=useState('');
  const [reason,setReason]=useState('');
  const [detailError,setDetailError]=useState('');
  const [historyLoading,setHistoryLoading]=useState(false);
  const fetchRows=useCallback(async signal=>{
    try{
      const {data}=await api.get('/api/emergencies',{params:filters,signal});
      if(signal?.aborted)return;
      setResult(data);setError('');
    }catch(err){if(!signal?.aborted)setError(err.response?.data?.message||'Unable to load emergencies');}
    finally{if(!signal?.aborted)setLoading(false);}
  },[filters]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);fetchRows(controller.signal);
    const timer=setInterval(()=>fetchRows(controller.signal),15000);
    return()=>{clearInterval(timer);controller.abort();};
  },[fetchRows]);
  const filter=(key,value)=>setFilters(prev=>({...prev,[key]:value,page:1}));
  useEffect(()=>{
    if(!location.state?.caseId)return;
    const c=new AbortController();
    setHistoryLoading(true);
    api.get('/api/emergencies/'+location.state.caseId,{signal:c.signal}).then(async ({data})=>{if(c.signal.aborted)return;setSelected(data.emergency??data);const h=await api.get('/api/emergencies/'+location.state.caseId+'/history',{signal:c.signal});if(!c.signal.aborted)setHistory(h.data.history);}).catch(e=>{if(!c.signal.aborted)setError(e.response?.data?.message||'Case unavailable');}).finally(()=>{if(!c.signal.aborted)setHistoryLoading(false);});
    return()=>c.abort();
  },[location.state?.caseId]);
  async function detail(row){
    setSelected(row);setHistory([]);setNext('');setReason('');setDetailError('');setHistoryLoading(true);
    try{const {data}=await api.get('/api/emergencies/'+row.id+'/history');setHistory(data.history);}
    catch(err){setDetailError(err.response?.data?.message||'Unable to load history');}
    finally{setHistoryLoading(false);}
  }
  async function update(e){
    e.preventDefault();if(!next||!selected)return;
    setBusy(true);setDetailError('');
    try{
      const {data}=await api.patch('/api/emergencies/'+selected.id+'/status',{status:next,reason:reason.trim()||null});
      await fetchRows();await detail(data.emergency);
    }catch(err){setDetailError(err.response?.data?.message||'Unable to update status');}
    finally{setBusy(false);}
  }
  return <main style={{maxWidth:1100,margin:'0 auto',padding:'2rem 1rem',color:'#0f172a'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
      <div><button style={btn} onClick={()=>navigate('/dashboard')}>Back to dashboard</button><h1>Emergencies</h1></div>
      <div style={{display:'flex',gap:8}}><button style={btn} onClick={()=>fetchRows()}>Refresh</button>{canCreate&&<button style={{...btn,background:'#b91c1c',color:'#fff'}} onClick={()=>navigate('/emergencies/new')}>New emergency</button>}</div>
    </header>
    <form onSubmit={e=>{e.preventDefault();filter('q',search.trim());}} style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end',margin:'1rem 0'}}>
      <label>Search<br/><input value={search} maxLength={100} placeholder="Reference, patient or address" onChange={e=>setSearch(e.target.value)} style={{...btn,minWidth:230}}/></label>
      <button style={btn} type="submit">Search</button>
      <label>Status<br/><select style={btn} value={filters.status} onChange={e=>filter('status',e.target.value)}>{['active','all',...states].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      <label>Severity<br/><select style={btn} value={filters.severity} onChange={e=>filter('severity',e.target.value)}>{['all','critical','medium','low'].map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Order<br/><select style={btn} value={filters.sort} onChange={e=>filter('sort',e.target.value)}><option value="priority">Severity, then oldest</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
    </form>
    <p style={{color:'#475569'}}>{loading?'Loading…':result.total+' matching emergencies'} · Auto refresh every 15 seconds</p>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    <div style={{overflowX:'auto',border:'1px solid #e2e8f0',borderRadius:8}}>
      <table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}>
        <thead><tr style={{background:'#f1f5f9'}}>{['Reference','Patient / location','Severity','Status','Created','Details'].map(x=><th style={cell} key={x}>{x}</th>)}</tr></thead>
        <tbody>{result.emergencies.map(e=><tr key={e.id}>
          <td style={cell}><code title={e.reference_id}>{e.reference_id}</code></td>
          <td style={cell}><strong>{e.patient_name||'Unknown'}</strong><div>{e.location_address||e.latitude+', '+e.longitude}</div></td>
          <td style={{...cell,color:colors[e.severity],fontWeight:600}}>{e.severity}</td>
          <td style={cell}>{label(e.status)}{e.assignment_ready&&<div style={{color:'#64748b'}}>Ready for assignment</div>}</td>
          <td style={cell}>{fmt(e.created_at)}</td>
          <td style={cell}><button style={btn} disabled={busy||historyLoading} onClick={()=>detail(e)}>Open</button></td>
        </tr>)}</tbody>
      </table>
      {!loading&&!result.emergencies.length&&<p style={{padding:20}}>No matching emergencies.</p>}
    </div>
    <nav aria-label="Emergency pages" style={{display:'flex',justifyContent:'space-between',alignItems:'center',margin:'12px 0'}}>
      <button style={btn} disabled={filters.page<=1||loading} onClick={()=>setFilters(p=>({...p,page:p.page-1}))}>Previous</button>
      <span>Page {result.page} of {Math.max(1,result.pages)}</span>
      <button style={btn} disabled={filters.page>=result.pages||loading} onClick={()=>setFilters(p=>({...p,page:p.page+1}))}>Next</button>
    </nav>
    {selected&&<section style={{border:'1px solid #cbd5e1',borderRadius:8,padding:'1rem',marginTop:20}} aria-label="Emergency details">
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><h2>Emergency #{selected.id}</h2><button style={btn} disabled={busy||historyLoading} onClick={()=>setSelected(null)}>Close</button></div>
      <p><strong>Reference:</strong> {selected.reference_id}</p>
      <p><strong>Status:</strong> {label(selected.status)} · <strong>Ambulance:</strong> {selected.ambulance_number||'Not assigned'} · <strong>Hospital:</strong> {selected.hospital_name||'Not assigned'}</p>
      {selected.description&&<p>{selected.description}</p>}
      {detailError&&<p role="alert" style={{color:'#b91c1c'}}>{detailError}</p>}
      {canCreate&&selected.assignment_ready&&<DispatchPanel key={selected.id} id={selected.id} onBusy={setBusy} onAssigned={async row=>{await fetchRows();await detail(row);}}/>}
      {canCreate&&selected.active_assignment&&['dispatched','en_route','on_scene','transporting'].includes(selected.status)&&<HospitalSelection key={selected.id+':'+selected.assigned_hospital_id} emergency={selected} onBusy={setBusy} disabled={busy} onAssigned={async row=>{await fetchRows();await detail(row);}}/>}
      {['admin','dispatcher','driver'].includes(user?.role)&&selected.active_assignment&&['dispatched','en_route','on_scene','transporting'].includes(selected.status)&&<RoutePanel key={selected.id+':'+selected.status} id={selected.id} status={selected.status} disabled={busy}/>}
      {selected.allowed_transitions?.length>0&&<form onSubmit={update} style={{display:'grid',gap:8,maxWidth:500}}>
        <label>Next status <select style={btn} value={next} required onChange={e=>setNext(e.target.value)}><option value="">Select status</option>{selected.allowed_transitions.filter(s=>s!=='dispatched').map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
        <label>Operational note {next==='cancelled'?'(required)':'(optional)'}<textarea style={{width:'100%',boxSizing:'border-box'}} maxLength={500} rows={2} value={reason} required={next==='cancelled'} onChange={e=>setReason(e.target.value)}/></label>
        <button style={btn} disabled={busy||!next}>Update status</button>
      </form>}
      <h3>Status history</h3>
      {historyLoading?<p>Loading history…</p>:history.length?<ol>{history.map(h=><li key={h.id} style={{padding:'4px 0'}}>{h.previous_status?label(h.previous_status)+' → ':''}{label(h.new_status)} — {fmt(h.created_at)} ({h.actor_name}){h.reason&&<div>{h.reason}</div>}</li>)}</ol>:<p>No recorded status events.</p>}
    </section>}
  </main>;
}

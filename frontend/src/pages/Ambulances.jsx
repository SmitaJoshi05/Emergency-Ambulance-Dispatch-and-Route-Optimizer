import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';

const types=['unknown','basic','advanced','critical_care'];
const statuses=['available','dispatched','maintenance','breakdown','offline'];
const label=s=>String(s??'').replaceAll('_',' ');
const btn={padding:'8px 12px',border:'1px solid #cbd5e1',borderRadius:6,background:'#fff',cursor:'pointer'};
const emptyForm={vehicle_number:'',vehicle_type:'unknown',has_oxygen:false,has_defibrillator:false,has_ventilator:false,capabilities_confirmed:false};
const fmt=value=>value?new Date(value).toLocaleString():'—';
const fieldStyle={display:'grid',gap:6};
export default function Ambulances(){
  const {user}=useAuth();
  const navigate=useNavigate();
  const operator=['admin','dispatcher'].includes(user?.role);
  const editable=operator||user?.role==='driver';
  const [filter,setFilter]=useState({q:'',status:'all',type:'all',eligibility:'all',page:1,limit:20,include_simulated:'false'});
  const [search,setSearch]=useState('');
  const [result,setResult]=useState({ambulances:[],total:0,page:1,pages:0});
  const [selected,setSelected]=useState(null);
  const [form,setForm]=useState(emptyForm);
  const [editing,setEditing]=useState(false);
  const [drivers,setDrivers]=useState([]);
  const [driverId,setDriverId]=useState('');
  const [status,setStatus]=useState('');
  const [reason,setReason]=useState('');
  const [coords,setCoords]=useState({latitude:'',longitude:'',source:'manual'});
  const [history,setHistory]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const fetchRows=useCallback(async signal=>{
    try{const {data}=await api.get('/api/ambulances',{params:filter,signal});if(!signal?.aborted){setResult(data);setError('');}}
    catch(err){if(!signal?.aborted)setError(err.response?.data?.message||'Unable to load fleet');}
    finally{if(!signal?.aborted)setLoading(false);}
  },[filter]);
  useEffect(()=>{const controller=new AbortController();setLoading(true);fetchRows(controller.signal);const timer=setInterval(()=>fetchRows(controller.signal),15000);return()=>{clearInterval(timer);controller.abort();};},[fetchRows]);
  const changeFilter=(key,value)=>setFilter(p=>({...p,[key]:value,page:1}));
  async function detail(row){
    const {data}=await api.get('/api/ambulances/'+row.id);
    setSelected(data);setDriverId(data.driver_id?String(data.driver_id):'');setStatus('');setReason('');setCoords({latitude:'',longitude:'',source:'manual'});setHistory(null);setEditing(false);
    if(operator){const {data:d}=await api.get('/api/ambulances/drivers');setDrivers(d.drivers);}
  }
  async function perform(fn){
    setBusy(true);setError('');
    try{await fn();await fetchRows();}
    catch(err){setError(err.response?.data?.message||err.message||'Request failed');}
    finally{setBusy(false);}
  }
  function openEdit(row){
    setSelected(row||null);setForm(row?{vehicle_number:row.vehicle_number,vehicle_type:row.vehicle_type,has_oxygen:Boolean(row.has_oxygen),has_defibrillator:Boolean(row.has_defibrillator),has_ventilator:Boolean(row.has_ventilator),capabilities_confirmed:Boolean(row.capabilities_verified_at)}:emptyForm);setEditing(true);
  }
  function gps(){
    if(!navigator.geolocation){setError('Browser geolocation unavailable');return;}
    navigator.geolocation.getCurrentPosition(pos=>perform(async()=>{
      const {data}=await api.patch('/api/ambulances/'+selected.id+'/location',{latitude:pos.coords.latitude,longitude:pos.coords.longitude,source:'device',captured_at:new Date(pos.timestamp).toISOString()});
      await detail(data.ambulance);
    }),()=>setError('Location permission denied or unavailable'),{enableHighAccuracy:true,maximumAge:0,timeout:15000});
  }
  return <main style={{maxWidth:1100,margin:'0 auto',padding:'2rem 1rem',color:'#0f172a'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:12}}><div><button style={btn} onClick={()=>navigate('/dashboard')}>Back to dashboard</button><h1>Ambulance fleet</h1></div><div style={{display:'flex',gap:8}}><button style={btn} disabled={busy} onClick={()=>fetchRows()}>Refresh</button>{operator&&<button style={{...btn,background:'#b91c1c',color:'#fff'}} disabled={busy} onClick={()=>openEdit(null)}>Register ambulance</button>}</div></header>
    <form onSubmit={e=>{e.preventDefault();changeFilter('q',search.trim());}} style={{display:'flex',alignItems:'end',gap:10,flexWrap:'wrap',marginBottom:12}}>
      <label style={fieldStyle}>Search<input style={btn} value={search} maxLength={100} placeholder="Vehicle or driver" onChange={e=>setSearch(e.target.value)}/></label><button style={btn}>Search</button>
      <label style={fieldStyle}>Status<select style={btn} value={filter.status} onChange={e=>changeFilter('status',e.target.value)}>{['all',...statuses].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      <label style={fieldStyle}>Type<select style={btn} value={filter.type} onChange={e=>changeFilter('type',e.target.value)}>{['all',...types].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      {operator&&<><label style={fieldStyle}>Eligibility<select style={btn} value={filter.eligibility} onChange={e=>changeFilter('eligibility',e.target.value)}>{['all','eligible','ineligible'].map(s=><option key={s}>{s}</option>)}</select></label><label><input type="checkbox" checked={filter.include_simulated==='true'} onChange={e=>changeFilter('include_simulated',String(e.target.checked))}/> Include simulated locations</label></>}
    </form>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    <p style={{color:'#475569'}}>{loading?'Loading…':result.total+' matching ambulances'} · Auto refresh every 15 seconds</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(270px,1fr))',gap:12}}>
      {result.ambulances.map(a=><article key={a.id} style={{border:'1px solid #cbd5e1',borderRadius:8,padding:14}}>
        <h3 style={{margin:'0 0 8px'}}>{a.vehicle_number}</h3>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><strong>{label(a.status)}</strong><span style={{color:a.location_freshness==='fresh'?'#047857':'#a16207'}}>GPS: {a.location_freshness}</span></div>
        <p>{label(a.vehicle_type)} · {a.driver_name||'No driver'}</p>
        <p style={{fontSize:13}}>{a.latitude!==null&&a.longitude!==null?String(a.latitude)+', '+String(a.longitude):'No report'} · {label(a.location_source)}</p>
        {a.dispatch_eligible!==undefined&&<p style={{color:a.dispatch_eligible?'#047857':'#b45309'}}>{a.dispatch_eligible?'Dispatch eligible':'Not eligible: '+a.ineligibility_reasons.map(label).join(', ')}</p>}
        <button style={btn} disabled={busy} onClick={()=>perform(()=>detail(a))}>Open</button>
      </article>)}
    </div>
    <nav style={{display:'flex',justifyContent:'space-between',marginTop:14}}><button style={btn} disabled={filter.page<=1||loading} onClick={()=>setFilter(p=>({...p,page:p.page-1}))}>Previous</button><span>Page {result.page} of {Math.max(1,result.pages)}</span><button style={btn} disabled={filter.page>=result.pages||loading} onClick={()=>setFilter(p=>({...p,page:p.page+1}))}>Next</button></nav>
    {(selected||editing)&&<section style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,marginTop:24}}>
      <div style={{display:'flex',justifyContent:'space-between'}}><h2>{editing?(selected?'Edit ambulance':'Register ambulance'):selected.vehicle_number}</h2><button style={btn} disabled={busy} onClick={()=>{setSelected(null);setEditing(false);setHistory(null);}}>Close</button></div>
      {editing?<form style={{display:'grid',gap:10,maxWidth:500}} onSubmit={e=>{e.preventDefault();perform(async()=>{const {data}=selected?await api.patch('/api/ambulances/'+selected.id,form):await api.post('/api/ambulances',form);await detail(data.ambulance);});}}>
        <label style={fieldStyle}>Vehicle number<input style={btn} value={form.vehicle_number} maxLength={64} required onChange={e=>setForm(p=>({...p,vehicle_number:e.target.value}))}/></label>
        <label style={fieldStyle}>Vehicle type<select style={btn} value={form.vehicle_type} onChange={e=>setForm(p=>({...p,vehicle_type:e.target.value}))}>{types.map(t=><option key={t} value={t}>{label(t)}</option>)}</select></label>
        {['has_oxygen','has_defibrillator','has_ventilator','capabilities_confirmed'].map(k=><label key={k}><input type="checkbox" checked={form[k]} onChange={e=>setForm(p=>({...p,[k]:e.target.checked}))}/> {label(k)}</label>)}
        <button style={btn} disabled={busy}>Save vehicle</button>
      </form>:<>
        <p>Status: {label(selected.status)} · GPS {selected.location_freshness} · Last report {fmt(selected.gps_captured_at)}</p>
        {selected.status_reason&&<p>Operational reason: {selected.status_reason}</p>}
        {operator&&<div style={{display:'grid',gap:8,maxWidth:500}}>
          <button style={btn} disabled={busy||selected.active_assignment||selected.status==='dispatched'} onClick={()=>openEdit(selected)}>Edit vehicle and capabilities</button>
          <form onSubmit={e=>{e.preventDefault();perform(async()=>{const {data}=await api.patch('/api/ambulances/'+selected.id+'/driver',{driver_id:driverId?Number(driverId):null});await detail(data.ambulance);});}}>
            <label style={fieldStyle}>Assigned driver<select style={btn} value={driverId} onChange={e=>setDriverId(e.target.value)}><option value="">Unassigned</option>{drivers.map(d=><option key={d.id} value={d.id} disabled={d.ambulance_id&&d.ambulance_id!==selected.id}>{d.name}{d.vehicle_number?' — '+d.vehicle_number:''}</option>)}</select></label><button style={btn} disabled={busy||selected.active_assignment||selected.status==='dispatched'}>Save driver</button>
          </form>
        </div>}
        {editable&&<>
          <form style={{display:'grid',gap:8,maxWidth:500,marginTop:16}} onSubmit={e=>{e.preventDefault();perform(async()=>{const {data}=await api.patch('/api/ambulances/'+selected.id+'/status',{status,reason:reason||null});await detail(data.ambulance);});}}>
            <label style={fieldStyle}>Operational status<select style={btn} required value={status} onChange={e=>setStatus(e.target.value)}><option value="">Select status</option>{statuses.filter(s=>s!=='dispatched'&&s!==selected.status&&((!selected.active_assignment&&selected.status!=='dispatched')||s==='breakdown')&&(operator||s!=='maintenance')).map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
            <label style={fieldStyle}>Reason<textarea maxLength={500} required={['breakdown','maintenance','offline'].includes(status)} value={reason} onChange={e=>setReason(e.target.value)}/></label><button style={btn} disabled={busy||!status}>Update status</button>
          </form>
          <form style={{display:'grid',gap:8,maxWidth:500,marginTop:16}} onSubmit={e=>{e.preventDefault();perform(async()=>{const {data}=await api.patch('/api/ambulances/'+selected.id+'/location',{latitude:Number(coords.latitude),longitude:Number(coords.longitude),source:coords.source,captured_at:new Date().toISOString()});await detail(data.ambulance);});}}>
            <h3>Location update</h3><button type="button" style={btn} disabled={busy} onClick={gps}>Use device location</button>
            <label style={fieldStyle}>Latitude<input style={btn} type="number" step="any" min="-90" max="90" required value={coords.latitude} onChange={e=>setCoords(p=>({...p,latitude:e.target.value}))}/></label>
            <label style={fieldStyle}>Longitude<input style={btn} type="number" step="any" min="-180" max="180" required value={coords.longitude} onChange={e=>setCoords(p=>({...p,longitude:e.target.value}))}/></label>
            <label style={fieldStyle}>Source<select style={btn} value={coords.source} onChange={e=>setCoords(p=>({...p,source:e.target.value}))}><option value="manual">Manual — not dispatch eligible</option><option value="simulated">Simulated — demo only</option></select></label>
            <button style={btn} disabled={busy}>Submit location</button>
          </form>
          <button style={{...btn,marginTop:16}} disabled={busy} onClick={()=>perform(async()=>{const {data}=await api.get('/api/ambulances/'+selected.id+'/history');setHistory(data);})}>Load history</button>
          {history&&<><h3>Status history</h3><ul>{history.statuses.map((h,i)=><li key={i}>{fmt(h.created_at)} — {h.previous_status?label(h.previous_status)+' → ':''}{label(h.new_status)} {h.reason&&'· '+h.reason}</li>)}</ul><h3>Location history (latest 100)</h3><ul>{history.locations.map((h,i)=><li key={i}>{fmt(h.captured_at)} — {h.latitude}, {h.longitude} ({h.source})</li>)}</ul></>}
        </>}
      </>}
    </section>}
  </main>;
}

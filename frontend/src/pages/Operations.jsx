import {useCallback,useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {api} from '../api';
const btn={padding:'8px 12px',border:'1px solid #cbd5e1',borderRadius:6,background:'#fff',cursor:'pointer'};
const label=s=>s.replaceAll('_',' ');
function Replacement({id,onDone}){
  const [preview,setPreview]=useState(null),[choice,setChoice]=useState(''),[reason,setReason]=useState(''),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function request(confirm){setBusy(true);setError('');try{
    const {data}=await api.post('/api/operations/'+id+'/replacement'+(confirm?'':'/preview'),confirm?{ambulance_id:Number(choice),reason:reason.trim(),allow_approximate:ack}:{});
    if(confirm){setPreview(null);await onDone();}
    else{setPreview(data);setChoice(String(data.candidates[0]?.id??''));setAck(false);setReason('');}
  }catch(e){setError(e.response?.data?.message||'Replacement request failed');setPreview(null);}finally{setBusy(false);}}
  const degraded=preview&&['approximate','simulated'].includes(preview.mode);
  return <section style={{borderTop:'1px solid #cbd5e1',paddingTop:12,marginTop:12}}><button style={btn} disabled={busy} onClick={()=>request(false)}>Find replacement ambulance</button>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    {preview&&<fieldset disabled={busy} style={{border:0,display:'grid',gap:8,padding:0}}>
      <p>{preview.eligible_count} eligible · original vehicle type/equipment and simulation requirements retained</p>
      {!preview.candidates.length?<p role="alert">No eligible replacement. Existing assignment remains reserved. Escalate to on-duty operator.</p>:<>
        {degraded&&<p style={{color:'#a16207'}}>Estimate is approximate/simulated, not a road-network ETA.</p>}
        {preview.candidates.map(a=><label key={a.id}><input type="radio" checked={choice===String(a.id)} onChange={()=>setChoice(String(a.id))}/> {a.vehicle_number} · {label(a.vehicle_type)} · {Math.ceil(a.eta_seconds/60)} min · {(a.distance_meters/1000).toFixed(2)} km</label>)}
        <label>Operational reason <textarea required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        {degraded&&<label><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> I acknowledge the estimate is not a road travel time.</label>}
        <button type="button" style={btn} disabled={!choice||!reason.trim()||(degraded&&!ack)} onClick={()=>request(true)}>Confirm replacement dispatch</button>
      </>}
    </fieldset>}
  </section>;
}
export default function Operations(){
  const navigate=useNavigate(),[data,setData]=useState(null),[error,setError]=useState(''),[selected,setSelected]=useState(null),[message,setMessage]=useState('');
  const load=useCallback(async signal=>{try{const r=await api.get('/api/operations/exceptions',{signal,timeout:7000});if(!signal?.aborted){setData(r.data);setError('');}}catch(e){if(!signal?.aborted){setError('Unable to refresh exception queue');setData(null);}}},[]);
  useEffect(()=>{const c=new AbortController();let t;async function poll(){await load(c.signal);if(!c.signal.aborted)t=setTimeout(poll,10000);}poll();return()=>{c.abort();clearTimeout(t);};},[load]);
  return <main style={{maxWidth:1000,margin:'0 auto',padding:'2rem 1rem',color:'#0f172a'}}>
    <button style={btn} onClick={()=>navigate('/dashboard')}>Back to dashboard</button><h1>Operational exceptions</h1>
    <p>Cases needing review, including pending dispatch, GPS loss, degraded routing, unavailable destinations and vehicle breakdown. Refreshes every ten seconds; no automatic dispatch.</p>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}{message&&<p role="status" style={{color:'#047857'}}>{message}</p>}
    {data&&<p>{data.cases.length} flagged cases · {data.scanned} open cases scanned{data.truncated?' (limited to first 500 by priority)':''}</p>}
    {data?.cases.map(e=><article key={e.id} style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,margin:'10px 0'}}><div style={{display:'flex',justifyContent:'space-between',gap:12}}><h3 style={{margin:0}}>Case #{e.id} · {label(e.status)}</h3><strong>{e.severity}</strong></div><p>{e.vehicle_number||'No vehicle'} · {e.hospital_name||'No hospital'}</p><ul style={{color:'#a16207'}}>{e.issues.map(x=><li key={x}>{label(x)}</li>)}</ul>
      <button style={btn} onClick={()=>navigate('/emergencies',{state:{caseId:e.id}})}>Open case</button> {e.recoverable&&<button style={btn} onClick={()=>setSelected(selected===e.id?null:e.id)}>{selected===e.id?'Close recovery':'Recover breakdown'}</button>}
      {e.issues.includes('ambulance_breakdown')&&!e.recoverable&&<p role="alert">Escalate to an operator for coordinated handover. Automatic replacement is not supported at this stage or with incomplete requirements.</p>}
      {selected===e.id&&e.recoverable&&<Replacement id={e.id} onDone={async()=>{setSelected(null);setMessage('Replacement dispatch confirmed. Previous assignment history preserved.');await load();}}/>}
    </article>)}
    {data&&!data.cases.length&&<p>No operational exceptions detected in the scanned cases.</p>}
  </main>;
}

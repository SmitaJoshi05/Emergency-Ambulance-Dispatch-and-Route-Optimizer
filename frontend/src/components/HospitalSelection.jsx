import {useState} from 'react';
import {api} from '../api';
const names={er:'Emergency department',icu:'ICU',bed:'General bed'};
export default function HospitalSelection({emergency,onAssigned,onBusy,disabled}){
  const [kind,setKind]=useState('er'),[preview,setPreview]=useState(null),[choice,setChoice]=useState(''),[manual,setManual]=useState(false),[reason,setReason]=useState(''),[ack,setAck]=useState(false),[working,setWorking]=useState(false),[error,setError]=useState('');
  const chosen=preview?.candidates.find(h=>String(h.id)===choice);
  const reassignment=Boolean(emergency.assigned_hospital_id&&chosen&&chosen.id!==emergency.assigned_hospital_id);
  const degraded=preview&&['approximate','simulated'].includes(preview.mode);
  async function request(commit){
    setWorking(true);onBusy(true);setError('');
    try{
      const body=commit?{resource_kind:kind,hospital_id:Number(choice),mode:manual?'manual':'automatic',allow_approximate:ack,...(manual||reassignment?{override_reason:reason.trim()}:{})}:{resource_kind:kind};
      const {data}=await api.post('/api/emergencies/'+emergency.id+'/hospital'+(commit?'':'/preview'),body);
      if(commit){setPreview(null);await onAssigned(data.emergency);}
      else{setPreview(data);setChoice(String(data.candidates[0]?.id??''));setManual(false);setReason('');setAck(false);}
    }catch(e){setError(e.response?.data?.message||'Hospital request failed');setPreview(null);}
    finally{setWorking(false);onBusy(false);}
  }
  return <section style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,margin:'16px 0'}}>
    <h3>Hospital destination</h3><p>Choose the operational resource required by the care team. Recommendations are not clinical triage or confirmed admission.</p>
    <fieldset disabled={working||disabled} style={{border:0,padding:0,display:'grid',gap:10}}>
      <label>Requested resource <select value={kind} onChange={e=>{setKind(e.target.value);setPreview(null);}}>{Object.entries(names).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <button type="button" onClick={()=>request(false)}>{working?'Working…':'Preview eligible hospitals'}</button>
      {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
      {preview&&<>
        <p>{preview.eligible_count} eligible · {preview.shortlisted_count} shortlisted · {preview.candidates.length} ranked from {preview.origin==='scene'?'emergency scene':'ambulance position'}</p>
        {degraded?<p style={{color:'#a16207'}}>Approximate or synthetic estimate only; not a road travel time.</p>:preview.mode==='road_network'&&<p>Road-network estimate without live traffic.</p>}
        {!preview.candidates.length?<p role="alert">No eligible hospital with verified capacity. Review requirements and capacity reports.</p>:<>
          <label><input type="checkbox" checked={manual} onChange={e=>{setManual(e.target.checked);setChoice(String(preview.candidates[0].id));}}/> Manually choose hospital</label>
          <div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left'}}><thead><tr><th>Choose</th><th>Hospital</th><th>Unreserved capacity</th><th>Est. time</th><th>Est. distance</th></tr></thead><tbody>{preview.candidates.map((h,i)=><tr key={h.id}><td><input type="radio" aria-label={'Select '+h.name} checked={choice===String(h.id)} disabled={!manual} onChange={()=>setChoice(String(h.id))}/></td><td>{h.name}{i===0?' (recommended)':''}<div style={{fontSize:12}}>{h.address||'Address not entered'}</div></td><td>{h.available}</td><td>{Math.ceil(h.eta_seconds/60)} min</td><td>{(h.distance_meters/1000).toFixed(2)} km</td></tr>)}</tbody></table></div>
          {(manual||reassignment)&&<label>Operational reason <textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
          {degraded&&<label><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> I acknowledge that the estimate is not a road-network ETA.</label>}
          <button type="button" disabled={!choice||((manual||reassignment)&&!reason.trim())||(degraded&&!ack)} onClick={()=>request(true)}>Confirm hospital and reserve resource</button>
        </>}
      </>}
    </fieldset>
  </section>;
}

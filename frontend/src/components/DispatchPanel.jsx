import {useState} from 'react';
import {api} from '../api';
const defaults={vehicle_type:'any',has_oxygen:false,has_defibrillator:false,has_ventilator:false,simulation:false};
const equipment={has_oxygen:'Oxygen',has_defibrillator:'Defibrillator',has_ventilator:'Ventilator'};
export default function DispatchPanel({id,onAssigned,onBusy}){
  const [requirements,setRequirements]=useState(defaults);
  const [preview,setPreview]=useState(null);
  const [choice,setChoice]=useState('');
  const [manual,setManual]=useState(false);
  const [reason,setReason]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const input=(key,value)=>{setRequirements(p=>({...p,[key]:value}));setPreview(null);setConfirmed(false);setChoice('');};
  async function request(assign){
    setBusy(true);onBusy(true);setError('');
    try{
      const body=assign?{...requirements,mode:manual?'manual':'automatic',ambulance_id:Number(choice),allow_approximate:confirmed,...(manual?{override_reason:reason.trim()}:{})}:requirements;
      const {data}=await api.post('/api/emergencies/'+id+'/dispatch'+(assign?'':'/preview'),body);
      if(assign){setPreview(null);await onAssigned(data.emergency);}
      else{setPreview(data);setChoice(String(data.candidates[0]?.id??''));setManual(false);setReason('');setConfirmed(false);}
    }catch(e){setError(e.response?.data?.message||'Dispatch request failed');setPreview(null);}
    finally{setBusy(false);onBusy(false);}
  }
  const degraded=preview&&['approximate','simulated'].includes(preview.mode);
  return <section style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,margin:'16px 0'}}>
    <h3>Assign ambulance</h3>
    <p>Select operator-verified resource requirements. Ranking is limited to the ten geographically nearest eligible vehicles, not a clinical suitability assessment.</p>
    <fieldset disabled={busy} style={{border:0,padding:0,display:'grid',gap:10}}>
      <label>Vehicle type <select value={requirements.vehicle_type} onChange={e=>input('vehicle_type',e.target.value)}>{['any','basic','advanced','critical_care'].map(x=><option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label>
      <div style={{display:'flex',flexWrap:'wrap',gap:12}}>{Object.entries(equipment).map(([k,label])=><label key={k}><input type="checkbox" checked={requirements[k]} onChange={e=>input(k,e.target.checked)}/> {label}</label>)}</div>
      <label><input type="checkbox" checked={requirements.simulation} onChange={e=>input('simulation',e.target.checked)}/> Simulation only (simulated vehicles; no live routing)</label>
      <button type="button" onClick={()=>request(false)}>{busy?'Working…':'Preview candidates'}</button>
      {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
      {preview&&<div>
        <p>{preview.eligible_count} eligible · {preview.shortlisted_count} shortlisted · {preview.candidates.length} ranked</p>
        {preview.mode==='road_network'&&<p>Road-network estimates; no live traffic. Unreachable candidates are excluded.</p>}
        {degraded&&<p role="status" style={{color:'#a16207'}}>{preview.mode==='simulated'?'Simulation':'Routing unavailable'}: rough distance and time estimates (not road routes or live ETAs).</p>}
        {!preview.candidates.length?<p role="alert">No dispatchable candidates. Emergency remains pending. Review fleet readiness and requirements.</p>:<>
          <label><input type="checkbox" checked={manual} onChange={e=>{setManual(e.target.checked);setChoice(String(preview.candidates[0].id));}}/> Manually select from shortlist</label>
          <div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left',fontSize:14}}><thead><tr><th>Select</th><th>Vehicle</th><th>Type</th><th>Est. time</th><th>Est. distance</th></tr></thead><tbody>{preview.candidates.map((a,i)=><tr key={a.id}><td><input aria-label={'Select '+a.vehicle_number} type="radio" checked={choice===String(a.id)} disabled={!manual} onChange={()=>setChoice(String(a.id))}/></td><td>{a.vehicle_number}{i===0?' (recommended)':''}</td><td>{a.vehicle_type.replaceAll('_',' ')}</td><td>{Math.ceil(a.eta_seconds/60)} min</td><td>{(a.distance_meters/1000).toFixed(2)} km</td></tr>)}</tbody></table></div>
          {manual&&<label>Operational reason <textarea value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>}
          {degraded&&<label style={{display:'block',margin:'12px 0'}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I understand this estimate is not a road-network ETA and confirm this assignment.</label>}
          <button type="button" disabled={!choice||(manual&&!reason.trim())||(degraded&&!confirmed)} onClick={()=>request(true)}>Confirm {manual?'manual':'recommended'} dispatch</button>
        </>}
      </div>}
    </fieldset>
  </section>;
}

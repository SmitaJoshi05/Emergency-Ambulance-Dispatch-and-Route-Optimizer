import {useCallback,useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {api} from '../api';
import FleetPlot from '../components/FleetPlot';
import TrackingReporter from '../components/TrackingReporter';
const btn={padding:'8px 12px',border:'1px solid #cbd5e1',borderRadius:6,background:'#fff',cursor:'pointer'};
const fmt=v=>v?new Date(v).toLocaleTimeString():'—';
export default function Tracking(){
  const {user}=useAuth(),navigate=useNavigate();
  const [page,setPage]=useState(1),[snapshot,setSnapshot]=useState(null),[selected,setSelected]=useState(null),[trail,setTrail]=useState([]),[error,setError]=useState(''),[connected,setConnected]=useState(false);
  const load=useCallback(async signal=>{
    const {data}=await api.get('/api/tracking',{params:{page,limit:100},signal,timeout:7000});
    if(!signal.aborted){setSnapshot(data);setConnected(true);setError('');if(selected&&!data.vehicles.some(a=>a.id===selected)){setSelected(null);setTrail([]);}
      if(selected&&user.role!=='hospital_staff'&&data.vehicles.some(a=>a.id===selected)){
        const t=await api.get('/api/tracking/'+selected+'/trail',{signal,timeout:7000});if(!signal.aborted)setTrail(t.data.points);
      }}
  },[page,selected,user.role]);
  useEffect(()=>{
    const c=new AbortController();let timer;
    async function poll(){
      try{await load(c.signal);}catch(e){if(!c.signal.aborted){setConnected(false);setSnapshot(null);setTrail([]);setError(e.response?.data?.message||'Tracking connection unavailable');}}
      finally{if(!c.signal.aborted)timer=setTimeout(poll,5000);}
    }
    poll();return()=>{c.abort();clearTimeout(timer);};
  },[load]);
  const vehicles=snapshot?.vehicles||[],own=user.role==='driver'?vehicles[0]:null;
  const choose=id=>{setSelected(id);setTrail([]);};
  return <main style={{maxWidth:1150,margin:'0 auto',padding:'1.5rem 1rem',color:'#0f172a'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><div><button style={btn} onClick={()=>navigate('/dashboard')}>Back to dashboard</button><h1>Fleet tracking</h1></div><span role="status" style={{color:connected?'#047857':'#b91c1c',fontWeight:600}}>{connected?'Connected · refreshed '+fmt(snapshot?.server_time):'Not connected'}</span></header>
    <p style={{color:'#475569'}}>{user.role==='hospital_staff'?'Incoming vehicles transporting to your assigned hospital only.':'Authorized vehicle positions and location history.'} Updates approximately every five seconds while connected.</p>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    {own&&<TrackingReporter key={own.id} vehicle={own}/>}
    {user.role==='driver'&&connected&&!own&&<p>No vehicle assigned to your account.</p>}
    <FleetPlot vehicles={vehicles} trail={trail} selected={selected} onSelect={choose}/>
    <div style={{display:'flex',justifyContent:'space-between',gap:12,margin:'14px 0'}}><span>{snapshot?.total??0} vehicles · page {page} of {Math.max(1,snapshot?.pages??1)}</span><div><button style={btn} disabled={page<=1} onClick={()=>{setPage(p=>p-1);setSelected(null);setTrail([]);}}>Previous</button> <button style={btn} disabled={!snapshot||page>=snapshot.pages} onClick={()=>{setPage(p=>p+1);setSelected(null);setTrail([]);}}>Next</button></div></div>
    <div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left',borderCollapse:'collapse'}}><thead><tr>{['Vehicle','Status','Source / freshness','Capture / receipt','Position','Accuracy / speed'].map(h=><th key={h} style={{padding:10,borderBottom:'1px solid #cbd5e1'}}>{h}</th>)}</tr></thead><tbody>{vehicles.map(a=><tr key={a.id} style={{background:a.id===selected?'#e0efff':'transparent'}}><td style={{padding:10}}><button style={btn} onClick={()=>choose(a.id)}>{a.vehicle_number}</button></td><td>{a.status}</td><td>{a.location_source} · <strong style={{color:a.location_freshness==='fresh'?'#047857':'#b45309'}}>{a.location_freshness}</strong></td><td>{fmt(a.gps_captured_at)} / {fmt(a.gps_updated_at)}</td><td>{a.latitude===null||a.longitude===null?'—':a.latitude.toFixed(5)+', '+a.longitude.toFixed(5)}</td><td>{a.accuracy_meters==null?'—':Math.round(a.accuracy_meters)+' m'} / {a.speed_mps==null?'—':(a.speed_mps*3.6).toFixed(1)+' km/h'}</td></tr>)}</tbody></table></div>
    {selected&&user.role!=='hospital_staff'&&<section><h2>Recent observations</h2><p>{trail.length} same-source reports in the last 15 minutes (maximum 100). No inferred road path.</p><details><summary>View recorded positions</summary><ul>{trail.map((p,i)=><li key={i}>{fmt(p.captured_at)} · {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)} · {p.source}</li>)}</ul></details></section>}
  </main>;
}

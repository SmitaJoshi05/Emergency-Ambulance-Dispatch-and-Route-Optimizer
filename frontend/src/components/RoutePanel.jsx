import {useCallback,useEffect,useRef,useState} from 'react';
import {api} from '../api';

const km=n=>(n/1000).toFixed(2)+' km';
const minutes=n=>Math.ceil(n/60)+' min';
const legName=leg=>leg==='to_scene'?'To emergency scene':leg==='to_hospital'?'To assigned hospital':'No active travel leg';
const types={road_network:'Road network · no live traffic',approximate:'Approximate · not a road ETA',simulated:'Simulation · not a road ETA',traffic_aware:'Traffic-aware'};
const button={border:'1px solid #cbd5e1',borderRadius:6,padding:'8px 12px',background:'#fff',cursor:'pointer'};
function RouteShape({geometry}){
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current,ctx=canvas?.getContext('2d');
    if(!ctx||!geometry?.coordinates?.length)return;
    const width=canvas.width,height=canvas.height,pad=26;
    const coordinates=geometry.coordinates;
    const origin=coordinates[0][0];
    const latFactor=Math.max(.01,Math.cos(coordinates.reduce((sum,p)=>sum+p[1],0)/coordinates.length*Math.PI/180));
    const points=coordinates.map(([lon,lat])=>[(((lon-origin+540)%360)-180)*latFactor,lat]);
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    const scale=Math.min((width-2*pad)/Math.max(x1-x0,1e-8),(height-2*pad)/Math.max(y1-y0,1e-8));
    const xy=([x,y])=>[width/2+(x-(x0+x1)/2)*scale,height/2-(y-(y0+y1)/2)*scale];
    ctx.fillStyle='#f1f5f9';ctx.fillRect(0,0,width,height);
    ctx.strokeStyle='#dbe4ed';ctx.lineWidth=1;
    for(let x=0;x<width;x+=36){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();}
    for(let y=0;y<height;y+=36){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y);ctx.stroke();}
    ctx.strokeStyle='#1758b7';ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=5;ctx.beginPath();
    points.forEach((p,i)=>{const [x,y]=xy(p);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();
    [points[0],points[points.length-1]].forEach((p,i)=>{const [x,y]=xy(p);ctx.beginPath();ctx.arc(x,y,9,0,Math.PI*2);ctx.fillStyle=i?'#b91c1c':'#047857';ctx.fill();ctx.fillStyle='#fff';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(i?'B':'A',x,y);});
  },[geometry]);
  return <figure style={{margin:'12px 0'}}><canvas ref={ref} width={740} height={280} style={{width:'100%',height:'auto',borderRadius:8}} role="img" aria-label="Provider route shape between start A and destination B"/><figcaption style={{fontSize:13,color:'#475569'}}>Route geometry only · no base map · A: routed start, B: routed destination</figcaption></figure>;
}
function instruction(s){
  if(s.type==='depart')return 'Depart'+(s.name?' on '+s.name:'');
  if(s.type==='arrive')return 'Arrive at destination';
  const action=[s.type,s.modifier].filter(Boolean).join(' ').replaceAll('_',' ');
  return action.charAt(0).toUpperCase()+action.slice(1)+(s.exit?' · exit '+s.exit:'')+(s.name?' onto '+s.name:'');
}
export default function RoutePanel({id,status,disabled}){
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const fetching=useRef(false),version=useRef(0);
  const get=useCallback(async signal=>{
    if(fetching.current)return;
    const requestVersion=++version.current;
    try{const r=await api.get('/api/emergencies/'+id+'/route',{signal});if(!signal?.aborted&&requestVersion===version.current){setData(r.data);setError('');}}
    catch(e){if(!signal?.aborted&&requestVersion===version.current){setData(null);setError(e.response?.data?.message||'Unable to load route');}}
  },[id]);
  useEffect(()=>{
    const c=new AbortController();get(c.signal);
    const timer=setInterval(()=>get(c.signal),12000);
    return()=>{c.abort();clearInterval(timer);};
  },[get,status]);
  async function refresh(){
    fetching.current=true;version.current++;setBusy(true);setError('');setData(null);
    try{const {data}=await api.post('/api/emergencies/'+id+'/route/refresh',{});setData(data);}
    catch(e){setError(e.response?.data?.message||'Unable to calculate route');}
    finally{fetching.current=false;setBusy(false);}
  }
  const r=data?.route;
  return <section aria-label="Route guidance" style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,margin:'16px 0'}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 4px'}}>Route guidance</h3><span style={{color:'#475569'}}>{legName(data?.leg)}</span></div><button style={button} disabled={busy||disabled} onClick={refresh}>{busy?'Calculating…':'Calculate / refresh route'}</button></div>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    {data?.reason&&<p role="status">{data.reason}</p>}
    {r&&<>
      <p style={{color:r.estimate_type==='road_network'?'#047857':'#a16207',fontWeight:600}}>{types[r.estimate_type]}</p>
      <p><strong>{minutes(r.eta_seconds)}</strong> estimated travel time · <strong>{km(r.distance_meters)}</strong> estimated distance</p>
      <p style={{fontSize:13,color:'#475569'}}>Calculated {new Date(r.calculated_at).toLocaleTimeString()} · GPS captured {new Date(r.context.gps_captured_at).toLocaleTimeString()}</p>
      {r.geometry?<RouteShape geometry={r.geometry}/>:<p>No road geometry or turn instructions available. Do not use this estimate to navigate.</p>}
      {!!r.alternatives.length&&<details><summary>Alternative road estimates ({r.alternatives.length})</summary><ul>{r.alternatives.map((a,i)=><li key={i}>{minutes(a.eta_seconds)} · {km(a.distance_meters)}</li>)}</ul></details>}
      {!!r.steps.length&&<details open><summary>Provider maneuver list ({r.steps.length})</summary><ol style={{maxHeight:280,overflowY:'auto',paddingLeft:24}}>{r.steps.map((s,i)=><li key={i} style={{padding:'6px 0'}}>{instruction(s)} · {s.distance_meters} m · {minutes(s.eta_seconds)}</li>)}</ol></details>}
      <p style={{fontSize:13,color:'#475569'}}>Prototype guidance only. No live traffic, lane guidance or automatic navigation. Do not operate this interface while driving.</p>
    </>}
    {!!data?.history?.length&&<details><summary>Latest route history ({data.history.length})</summary><ul>{data.history.map(h=><li key={h.id}>{h.leg?legName(h.leg):'Initial dispatch estimate'} · {types[h.estimate_type]} · {minutes(h.eta_seconds)} · {km(h.distance_meters)} · {new Date(h.calculated_at).toLocaleTimeString()}</li>)}</ul></details>}
  </section>;
}

import {useEffect,useRef,useState} from 'react';
import {api} from '../api';
const btn={padding:'9px 14px',border:'1px solid #cbd5e1',borderRadius:6,background:'#fff',cursor:'pointer'};
const synthetic=i=>({latitude:0.001*Math.sin(i/5),longitude:0.002+i*.0001,source:'simulated',captured_at:new Date().toISOString(),accuracy_meters:null,speed_mps:null,heading_degrees:null});
export default function TrackingReporter({vehicle}){
  const [mode,setMode]=useState(null),[message,setMessage]=useState('Location sharing is off.'),[last,setLast]=useState(null);
  const session=useRef(null);
  const eligible=['available','dispatched'].includes(vehicle.status);
  function stop(text='Location sharing stopped. Last report remains historical.'){
    const s=session.current;if(s){s.active=false;clearTimeout(s.timer);s.controller?.abort();session.current=null;}
    setMode(null);setMessage(text);
  }
  useEffect(()=>{
    function hidden(){if(document.hidden&&session.current){const s=session.current;s.active=false;clearTimeout(s.timer);s.controller?.abort();session.current=null;setMode(null);setMessage('Sharing stopped because this tab became hidden.');}}
    document.addEventListener('visibilitychange',hidden);
    return()=>{document.removeEventListener('visibilitychange',hidden);const s=session.current;if(s){s.active=false;clearTimeout(s.timer);s.controller?.abort();session.current=null;}};
  },[]);
  useEffect(()=>{if(!eligible&&session.current){const s=session.current;s.active=false;clearTimeout(s.timer);s.controller?.abort();session.current=null;setMode(null);setMessage('Sharing stopped because vehicle status changed.');}},[eligible]);
  function start(source){
    if(session.current||!eligible)return;
    if(source==='device'&&!navigator.geolocation){setMessage('Browser geolocation is unavailable.');return;}
    const s={active:true,index:0,timer:null,controller:null};session.current=s;setMode(source);setLast(null);setMessage('Waiting for first report…');
    async function tick(){
      if(!s.active||document.hidden)return;
      try{
        const body=source==='simulated'?synthetic(s.index++):await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude,source:'device',captured_at:new Date(p.timestamp).toISOString(),accuracy_meters:p.coords.accuracy,speed_mps:p.coords.speed,heading_degrees:p.coords.heading}),reject,{enableHighAccuracy:true,timeout:8000,maximumAge:0}));
        if(!s.active)return;
        s.controller=new AbortController();
        const {data}=await api.post('/api/tracking/'+vehicle.id+'/report',body,{signal:s.controller.signal,timeout:8000});
        if(!s.active)return;
        setMessage(source==='simulated'?'Synthetic report accepted.':'Device report accepted.');setLast(data.captured_at);
      }catch(err){
        if(!s.active)return;
        const status=err.response?.status;
        if([401,403,404].includes(status)||err.code===1){stop('Sharing stopped: permission, assignment or session unavailable.');return;}
        if(status===409&&!String(err.response?.data?.message).includes('older than')){stop(err.response?.data?.message||'Vehicle no longer eligible for tracking.');return;}
        setMessage(err.response?.data?.message||'Report unavailable. Will retry while sharing remains on.');
      }finally{
        if(s.active)s.timer=setTimeout(tick,10000);
      }
    }
    tick();
  }
  return <section style={{padding:16,border:'1px solid #cbd5e1',borderRadius:10,margin:'16px 0'}}>
    <h2 style={{marginTop:0}}>Driver location sharing</h2>
    <p>Share fresh browser GPS samples about every 10 seconds while this page is visible. Start only when authorised and stationary; never operate this interface while driving. Stop or leave the page to end sharing.</p>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button style={btn} disabled={!eligible||!!mode} onClick={()=>start('device')}>Start device GPS</button><button style={btn} disabled={!eligible||!!mode} onClick={()=>start('simulated')}>Start synthetic demo</button><button style={{...btn,color:'#b91c1c'}} disabled={!mode} onClick={()=>stop()}>Stop sharing</button></div>
    <p role="status"><strong>{mode?mode==='device'?'Device sharing active':'Simulation active':'Off'}</strong> · {message}</p>
    {last&&<p>Last accepted capture: {new Date(last).toLocaleTimeString()}</p>}
    {!eligible&&<p>Available or dispatched status is required.</p>}
  </section>;
}

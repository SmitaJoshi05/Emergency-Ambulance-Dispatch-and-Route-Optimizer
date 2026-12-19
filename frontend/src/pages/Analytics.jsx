import {useEffect,useState} from 'react';
import {api} from '../api';
import {Breakdown,DailyChart,Metric,duration} from '../components/OverviewCharts';
export default function Analytics(){
  const [days,setDays]=useState('30'),[version,setVersion]=useState(0),[data,setData]=useState(null),[error,setError]=useState('');
  useEffect(()=>{const c=new AbortController();setData(null);setError('');api.get('/api/analytics',{params:{days},signal:c.signal,timeout:15000}).then(({data})=>{if(!c.signal.aborted)setData(data);}).catch(()=>{if(!c.signal.aborted)setError('Could not load analytics.');});return()=>c.abort();},[days,version]);
  return <main className="workspace-page"><header className="page-heading"><div><h1>Operational analytics</h1><p>Historical activity from recorded emergencies and assignments.</p></div><div className="heading-actions"><label>Period <select value={days} onChange={e=>{setData(null);setDays(e.target.value);}}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label><button className="secondary-button" onClick={()=>setVersion(v=>v+1)}>Refresh</button></div></header>
    {error?<p role="alert" className="error-box">{error} Select Refresh to retry.</p>:!data?<p role="status">Loading analytics…</p>:<>
    <p className="muted">From {data.start} to {data.daily[data.daily.length-1].date} inclusive (UTC; today is partial). Status, severity and durations describe cases created in this period.</p>
    <div className="metric-grid"><Metric label="Emergencies created" value={data.daily.reduce((n,d)=>n+d.created,0)}/><Metric label="Resolution events" value={data.daily.reduce((n,d)=>n+d.resolved,0)} detail="All cases resolved during period"/><Metric label="Mean time to first assignment" value={duration(data.first_dispatch)} detail={data.first_dispatch.samples+' qualifying cases'}/><Metric label="Mean time to resolution" value={duration(data.resolution)} detail={data.resolution.samples+' qualifying cases'}/></div>
    <DailyChart daily={data.daily}/><div className="analysis-grid"><Breakdown title="Current status of created cases" values={data.statuses}/><Breakdown title="Recorded severity" values={data.severities}/></div>
    <section className="surface method-note"><h2>How to interpret these metrics</h2><p>Time to first assignment is the recorded interval from case creation to the first assignment, not travel or arrival time. Resolution measures creation to recorded resolution. Cases without a qualifying timestamp are excluded; reassignments are not double-counted. These operational metrics are not clinical outcomes or service-level guarantees.</p></section>
    </>}
  </main>;
}

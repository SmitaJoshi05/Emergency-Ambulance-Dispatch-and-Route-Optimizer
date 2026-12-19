import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../api';
import {useAuth} from '../context/AuthContext';
import {Metric,humanize} from '../components/OverviewCharts';
export default function Dashboard(){
  const {user}=useAuth(), operator=['admin','dispatcher'].includes(user.role);
  const [data,setData]=useState(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
  useEffect(()=>{const c=new AbortController();setData(null);setError('');api.get('/api/dashboard',{signal:c.signal,timeout:10000}).then(({data})=>{if(!c.signal.aborted)setData(data);}).catch(()=>{if(!c.signal.aborted)setError('Could not load the dashboard.');});return()=>c.abort();},[version,user.id]);
  return <main className="workspace-page"><header className="page-heading"><div><h1>Operations overview</h1><p>{operator?'Monitor emergency activity, fleet availability and hospital readiness.':user.role==='driver'?'Your current assignments and vehicle status.':'Active emergencies assigned to your hospital.'}</p></div><div className="heading-actions"><button className="secondary-button" onClick={()=>setVersion(v=>v+1)}>Refresh</button>{operator&&<Link className="primary-button" to="/emergencies/new">+ New emergency</Link>}</div></header>
    {error?<p role="alert" className="error-box">{error} Select Refresh to retry.</p>:!data?<p role="status">Loading dashboard…</p>:<>
      <div className="metric-grid"><Metric label="Active emergencies" value={data.active}/><Metric label="Critical active cases" value={data.critical} tone="critical-metric"/><Metric label={operator?'Pending dispatch':'Transporting'} value={operator?data.pending:data.transporting}/><Metric label="Unread notifications" value={data.unread}/></div>
      {data.fleet&&<section className="surface"><h2>{operator?'Fleet status':'Your vehicle'}</h2><div className="fleet-summary">{['available','dispatched','maintenance','breakdown','offline'].map(s=><div key={s}><strong>{data.fleet[s]||0}</strong><span>{humanize(s)}</span></div>)}</div><Link to="/ambulances">View fleet</Link></section>}
      {operator&&<section className="surface compact-surface"><div><h2>Operational hospitals</h2><p className="muted">Facility status only; verify current capacity before dispatch.</p></div><strong className="large-number">{data.operational_hospitals}</strong><Link to="/hospitals">View hospitals</Link></section>}
      <section className="surface"><div className="section-heading"><h2>Priority active cases</h2><Link to="/emergencies">View emergencies</Link></div>{data.recent.length?<div className="table-scroll"><table><thead><tr><th scope="col">Reference</th><th scope="col">Severity</th><th scope="col">Status</th><th scope="col">Created</th></tr></thead><tbody>{data.recent.map(row=><tr key={row.reference_id}><td className="case-reference">{row.reference_id}</td><td><span className={'status-pill '+row.severity}>{humanize(row.severity)}</span></td><td>{humanize(row.status)}</td><td>{new Date(row.created_at).toLocaleString()}</td></tr>)}</tbody></table></div>:<p className="muted">No active emergencies in your scope.</p>}</section>
      <div className="quick-links"><Link to="/tracking">Fleet tracking →</Link><Link to="/notifications">Notifications →</Link>{operator&&<><Link to="/operations">Operational exceptions →</Link><Link to="/analytics">Historical analytics →</Link></>}</div>
      <p className="muted snapshot">Snapshot: {new Date(data.as_of).toLocaleString()}. Refresh for current records.</p>
    </>}
  </main>;
}

export const humanize=s=>String(s).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
export function duration(metric){
  if(!metric||metric.samples===0||metric.mean_seconds===null)return '—';
  const s=Math.round(metric.mean_seconds);
  return s<60?s+' s':s<3600?(s/60).toFixed(1)+' min':(s/3600).toFixed(1)+' h';
}
export function Metric({label,value,detail,tone=''}){return <article className={'metric-card '+tone}><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</article>;}
export function Breakdown({title,values}){
  const total=Object.values(values).reduce((a,b)=>a+b,0);
  return <section className="surface"><h2>{title}</h2>{!total?<p className="muted">No records in this period.</p>:Object.entries(values).map(([label,n])=><div className="bar-row" key={label}><span>{humanize(label)}</span><div className="bar-track" aria-hidden="true"><div style={{width:(n/total*100)+'%'}}/></div><strong>{n}</strong></div>)}</section>;
}
export function DailyChart({daily}){
  const max=Math.max(1,...daily.flatMap(d=>[d.created,d.resolved]));
  return <section className="surface"><h2>Daily emergency activity</h2><p className="muted">UTC dates · created and resolved events (including cases created before this period)</p><div className="chart-legend"><span>Created</span><span>Resolved</span></div>
    <div className="chart-scroll"><div className="daily-chart" style={{minWidth:Math.max(310,daily.length*38)}} aria-hidden="true">{daily.map(d=><div key={d.date} className="day-column"><div className="day-bars"><div className="created-bar" style={{height:(d.created/max*100)+'%'}} title={d.date+': '+d.created+' created'}/><div className="resolved-bar" style={{height:(d.resolved/max*100)+'%'}} title={d.date+': '+d.resolved+' resolved'}/></div><small>{d.date.slice(5)}</small></div>)}</div></div>
    <details><summary>View exact daily counts</summary><div className="table-scroll"><table><thead><tr><th scope="col">Date (UTC)</th><th scope="col">Created</th><th scope="col">Resolved</th></tr></thead><tbody>{daily.map(d=><tr key={d.date}><td>{d.date}</td><td>{d.created}</td><td>{d.resolved}</td></tr>)}</tbody></table></div></details>
    {!daily.some(d=>d.created||d.resolved)&&<p className="muted">No emergency events recorded in this period.</p>}
  </section>;
}

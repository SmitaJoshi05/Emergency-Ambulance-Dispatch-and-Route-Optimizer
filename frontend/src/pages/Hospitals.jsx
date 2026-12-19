import {useCallback,useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {api} from '../api';
const btn={padding:'8px 12px',border:'1px solid #cbd5e1',borderRadius:6,background:'#fff',cursor:'pointer'};
const empty={name:'',address:'',latitude:'',longitude:'',operational:false};
const kinds={er_available:'Emergency department',icu_available:'ICU',beds_available:'General beds'};
export default function Hospitals(){
  const {user}=useAuth(),navigate=useNavigate(),operator=['admin','dispatcher'].includes(user.role);
  const [rows,setRows]=useState([]),[selected,setSelected]=useState(null),[editing,setEditing]=useState(false),[form,setForm]=useState(empty),[capacity,setCapacity]=useState({er_available:0,icu_available:0,beds_available:0,confirmed:false}),[staff,setStaff]=useState([]),[staffId,setStaffId]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const load=useCallback(async signal=>{
    try{const {data}=await api.get('/api/hospitals',{signal});if(!signal?.aborted){setRows(data.hospitals);setError('');}}
    catch(e){if(!signal?.aborted)setError(e.response?.data?.message||'Unable to load hospitals');}
  },[]);
  useEffect(()=>{const c=new AbortController();load(c.signal);const t=setInterval(()=>load(c.signal),15000);return()=>{c.abort();clearInterval(t);};},[load]);
  async function perform(fn){setBusy(true);setError('');try{await fn();await load();}catch(e){setError(e.response?.data?.message||'Hospital operation failed');}finally{setBusy(false);}}
  function open(h,edit=false){setSelected(h);setEditing(edit);setForm(h?{name:h.name,address:h.address||'',latitude:h.latitude??'',longitude:h.longitude??'',operational:h.operational}:empty);setCapacity({er_available:h?.er_available??0,icu_available:h?.icu_available??0,beds_available:h?.beds_available??0,confirmed:false});setStaffId('');}
  const active=rows.find(h=>h.id===selected?.id);
  return <main style={{maxWidth:1100,margin:'0 auto',padding:'2rem 1rem',color:'#0f172a'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><div><button style={btn} onClick={()=>navigate('/dashboard')}>Back to dashboard</button><h1>Hospitals</h1></div><div><button style={btn} onClick={()=>load()}>Refresh</button> {operator&&<button style={btn} onClick={()=>open(null,true)}>Register hospital</button>}</div></header>
    <p>Capacity is operator/staff-reported and expires after 15 minutes. Unreserved capacity accounts for active case reservations.</p>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:12}}>
      {rows.map(h=><article key={h.id} style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16}}><h3>{h.name}</h3><p>{h.address||'No address'} · {h.operational?'Operational':'Not operational'}</p><p style={{color:h.capacity_fresh?'#047857':'#b45309'}}>{h.capacity_fresh?'Capacity verified':'Capacity stale/unverified'}</p><dl>{Object.entries({er:'Emergency department',icu:'ICU',bed:'General beds'}).map(([k,v])=><div key={k} style={{display:'flex',justifyContent:'space-between'}}><dt>{v}</dt><dd>{h.remaining[k]} unreserved</dd></div>)}</dl><button style={btn} disabled={busy} onClick={()=>open(h)}>Manage</button></article>)}
    </div>
    {!rows.length&&<p>No authorized hospitals.</p>}
    {(selected||editing)&&<section style={{border:'1px solid #cbd5e1',borderRadius:8,padding:16,marginTop:20}}><div style={{display:'flex',justifyContent:'space-between'}}><h2>{editing?(selected?'Edit hospital':'Register hospital'):selected.name}</h2><button style={btn} disabled={busy} onClick={()=>{setSelected(null);setEditing(false);}}>Close</button></div>
      {editing?<form style={{display:'grid',gap:10,maxWidth:500}} onSubmit={e=>{e.preventDefault();perform(async()=>{const data={...form,latitude:Number(form.latitude),longitude:Number(form.longitude)};if(selected)await api.patch('/api/hospitals/'+selected.id,data);else await api.post('/api/hospitals',data);setSelected(null);setEditing(false);});}}>
        {['name','address','latitude','longitude'].map(k=><label key={k} style={{display:'grid',gap:4}}>{k}<input style={btn} required={k!=='address'} type={['latitude','longitude'].includes(k)?'number':'text'} step="any" value={form[k]} onChange={e=>setForm(p=>({...p,[k]:e.target.value}))}/></label>)}
        <label><input type="checkbox" checked={form.operational} onChange={e=>setForm(p=>({...p,operational:e.target.checked}))}/> Operational</label><button style={btn} disabled={busy}>Save hospital</button>
      </form>:<>
        {operator&&<button style={btn} onClick={()=>open(active||selected,true)}>Edit hospital details</button>}
        <form style={{display:'grid',gap:8,maxWidth:500,marginTop:14}} onSubmit={e=>{e.preventDefault();perform(async()=>{await api.put('/api/hospitals/'+selected.id+'/capacity',capacity);setCapacity(p=>({...p,confirmed:false}));});}}>
          <h3>Verify current capacity</h3><p>Report physically available slots before subtracting open reservations. General beds are distinct from ER/ICU slots.</p>
          {Object.entries(kinds).map(([k,v])=><label key={k} style={{display:'grid',gap:4}}>{v}<input style={btn} type="number" required min="0" max="100000" value={capacity[k]} onChange={e=>setCapacity(p=>({...p,[k]:Number(e.target.value),confirmed:false}))}/></label>)}
          <label><input type="checkbox" checked={capacity.confirmed} onChange={e=>setCapacity(p=>({...p,confirmed:e.target.checked}))}/> I have verified the reported counts.</label>
          <button style={btn} disabled={busy||!capacity.confirmed}>Save verified capacity</button>
        </form>
        {user.role==='admin'&&<form style={{display:'grid',gap:8,maxWidth:500,marginTop:14}} onSubmit={e=>{e.preventDefault();perform(async()=>{await api.put('/api/hospitals/'+selected.id+'/staff',{user_id:Number(staffId)});setStaffId('');setStaff((await api.get('/api/hospitals/staff')).data.staff);});}}>
          <h3>Hospital staff assignment</h3><button type="button" style={btn} onClick={()=>perform(async()=>setStaff((await api.get('/api/hospitals/staff')).data.staff))}>Load staff accounts</button>
          <select required value={staffId} onChange={e=>setStaffId(e.target.value)}><option value="">Select account</option>{staff.map(s=><option key={s.id} value={s.id}>{s.name}{s.hospital_id?' (hospital #'+s.hospital_id+')':''}</option>)}</select><button style={btn} disabled={busy||!staffId}>Assign / transfer staff account</button>
        </form>}
      </>}
    </section>}
  </main>;
}

import {useState} from 'react';
import {NavLink,Outlet,useNavigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import '../operations.css';
export const roleLabels={admin:'Administrator',dispatcher:'Dispatcher',driver:'Driver',hospital_staff:'Hospital staff'};
const ops=['admin','dispatcher'];
const links=[
  ['Overview','/dashboard'],['Emergencies','/emergencies'],['New emergency','/emergencies/new',ops],
  ['Ambulance fleet','/ambulances'],['Fleet tracking','/tracking'],['Hospitals','/hospitals',[...ops,'hospital_staff']],
  ['Operational exceptions','/operations',ops],['Notifications','/notifications'],['Analytics','/analytics',ops]
];
export default function AppShell(){
  const {user,logout}=useAuth(),navigate=useNavigate();
  const [expanded,setExpanded]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function signOut(){setBusy(true);try{await logout();navigate('/login',{replace:true});}catch{setError('Unable to sign out. Try again.');}finally{setBusy(false);}}
  return <div className="operations-shell">
    <a className="skip-link" href="#workspace-content">Skip to content</a>
    <aside className="operations-sidebar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">+</span><div><strong>Ambulance Dispatch</strong><small>Operations console</small></div></div>
      <button className="mobile-menu" aria-expanded={expanded} aria-controls="operations-nav" onClick={()=>setExpanded(v=>!v)}>Menu {expanded?'−':'+'}</button>
      <nav id="operations-nav" aria-label="Main navigation" className={expanded?'expanded':''}>{links.filter(([, ,roles])=>!roles||roles.includes(user.role)).map(([label,path])=><NavLink end key={path} to={path} onClick={()=>setExpanded(false)}>{label}</NavLink>)}</nav>
      <div className="account"><strong>{user.name}</strong><small>{roleLabels[user.role]||user.role}</small><button onClick={signOut} disabled={busy}>{busy?'Signing out…':'Sign out'}</button>{error&&<small role="alert">{error}</small>}</div>
    </aside>
    <div className="operations-content" id="workspace-content" tabIndex={-1}><Outlet/></div>
  </div>;
}

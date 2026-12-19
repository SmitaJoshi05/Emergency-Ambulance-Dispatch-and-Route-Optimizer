import {useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {api} from '../api';
export default function NotificationLink(){
  const navigate=useNavigate(),[count,setCount]=useState(null);
  useEffect(()=>{const c=new AbortController();let t;async function poll(){try{const {data}=await api.get('/api/notifications',{params:{limit:1},signal:c.signal,timeout:7000});if(!c.signal.aborted)setCount(data.unread_count);}catch{if(!c.signal.aborted)setCount(null);}finally{if(!c.signal.aborted)t=setTimeout(poll,10000);}}poll();return()=>{c.abort();clearTimeout(t);};},[]);
  return <button onClick={()=>navigate('/notifications')}>Notifications{count===null?'':count>99?' (99+)':' ('+count+')'}</button>;
}

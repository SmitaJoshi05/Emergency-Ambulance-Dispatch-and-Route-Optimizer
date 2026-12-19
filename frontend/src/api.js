import axios from 'axios';

const baseURL=process.env.REACT_APP_API_URL || 'http://localhost:5000';
const auth=axios.create({baseURL,withCredentials:true});
export const api=axios.create({baseURL,withCredentials:true});
let current=null, pending=null;
const listeners=new Set();
function update(value){
  current=value;
  listeners.forEach(fn=>fn(value));
}
export function subscribe(fn){listeners.add(fn);fn(current);return ()=>listeners.delete(fn);}
export function refresh(){
  if(!pending){
    pending=auth.post('/api/auth/refresh').then(({data})=>{update(data);return data;})
      .catch(err=>{update(null);throw err;}).finally(()=>{pending=null;});
  }
  return pending;
}
export async function login(email,password){
  if(pending)await pending.catch(()=>{});
  const {data}=await auth.post('/api/auth/login',{email,password});update(data);return data;
}
export async function logout(){
  if(pending)await pending.catch(()=>{});
  await auth.post('/api/auth/logout');update(null);
}
export async function changePassword(currentPassword,newPassword){
  await refresh();
  await auth.post('/api/auth/password/change',{currentPassword,newPassword},{headers:{Authorization:'Bearer '+current?.token}});
  update(null);
}
api.interceptors.request.use(config=>{
  if(current?.token)config.headers.Authorization='Bearer '+current.token;
  return config;
});
api.interceptors.response.use(response=>response,async error=>{
  const config=error.config;
  if(error.response?.status!==401||!config||config._retried||!current)throw error;
  config._retried=true;
  // Another request may have already refreshed the access token.
  if(config.headers.Authorization==='Bearer '+current.token)await refresh();
  return api(config);
});

import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ChangePassword(){
  const {user,loading,changePassword,logout}=useAuth();
  const navigate=useNavigate();
  const [currentPassword,setCurrent]=useState('');
  const [newPassword,setNew]=useState('');
  const [confirm,setConfirm]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  if(loading)return <p>Loading...</p>;
  if(!user)return <Navigate to="/login" replace/>;
  async function submit(e){
    e.preventDefault();setError('');
    if(newPassword!==confirm){setError('Passwords do not match');return;}
    setBusy(true);
    try{await changePassword(currentPassword,newPassword);navigate('/login',{replace:true});}
    catch(err){setError(err.response?.data?.message||'Password change failed');}
    finally{setBusy(false);}
  }
  return <main style={{maxWidth:420,margin:'3rem auto',padding:'1rem'}}>
    <h1>Change password</h1>
    <p>{user.must_change_password?'Set a new password before accessing the dashboard.':'Changing your password signs you out of all sessions.'}</p>
    {error&&<p role="alert" style={{color:'#b91c1c'}}>{error}</p>}
    <form onSubmit={submit} style={{display:'grid',gap:'1rem'}}>
      <label>Current password <input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrent(e.target.value)} required/></label>
      <label>New password (12+ characters) <input type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={e=>setNew(e.target.value)} required/></label>
      <label>Confirm new password <input type="password" autoComplete="new-password" minLength={12} value={confirm} onChange={e=>setConfirm(e.target.value)} required/></label>
      <button type="submit" disabled={busy}>Change password</button>
      <button type="button" disabled={busy} onClick={async()=>{try{await logout();navigate('/login');}catch{setError('Could not sign out. Try again.');}}}>Sign out</button>
    </form>
  </main>;
}

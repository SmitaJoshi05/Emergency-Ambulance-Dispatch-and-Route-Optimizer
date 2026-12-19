import { createContext, useContext, useState, useEffect } from 'react';
import { subscribe, refresh, login, logout, changePassword } from '../api';

const AuthContext=createContext(null);
export function AuthProvider({children}){
  const [session,setSession]=useState(null);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    // Remove legacy stored tokens; never use them to authenticate.
    try{localStorage.removeItem('token');localStorage.removeItem('user');}catch{}
    const unsubscribe=subscribe(setSession);
    refresh().catch(()=>{}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;unsubscribe();};
  },[]);
  return <AuthContext.Provider value={{user:session?.user||null,token:session?.token||null,login,logout,changePassword,loading}}>{children}</AuthContext.Provider>;
}
export function useAuth(){return useContext(AuthContext);}

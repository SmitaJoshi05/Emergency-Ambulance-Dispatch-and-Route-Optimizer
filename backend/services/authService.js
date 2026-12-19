const bcrypt=require('bcryptjs');
const crypto=require('node:crypto');
const repo=require('../repositories/authRepository');
const tokens=require('./tokenService');
const {fail}=require('./errors');
const roles=['admin','dispatcher','driver','hospital_staff'];
const dummyHash=bcrypt.hashSync(crypto.randomBytes(32).toString('hex'),12);
const LOCK_AFTER=5, LOCK_MS=15*60*1000;
const cleanEmail=value=>typeof value==='string'?value.trim().toLowerCase():'';
const validEmail=value=>value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const boundedPassword=value=>typeof value==='string'&&value.length>0&&Buffer.byteLength(value,'utf8')<=72;
const strongPassword=value=>boundedPassword(value)&&value.length>=12;
function publicUser(u){return {id:u.id,name:u.name,email:u.email,role:u.role,must_change_password:Boolean(u.must_change_password)};}
function response(u,sid,refresh,expires){return {token:tokens.sign(u.id,sid),user:publicUser(u),refresh,expires};}
async function login({email,password}){
  email=cleanEmail(email);
  if(!validEmail(email)||!boundedPassword(password))fail(400,'Valid email and password are required');
  const result=await repo.tx(async c=>{
    const u=await repo.userByEmail(c,email);
    const match=await bcrypt.compare(password,u?.password||dummyHash);
    const locked=u?.locked_until&&new Date(u.locked_until)>new Date();
    if(!u||u.account_status!=='active'||locked||!match){
      if(u&&u.account_status==='active'&&!locked&&!match){
        const count=(u.locked_until?0:u.failed_login_attempts)+1;
        const until=count>=LOCK_AFTER?new Date(Date.now()+LOCK_MS):null;
        await c.execute('UPDATE users SET failed_login_attempts=?,locked_until=? WHERE id=?',[count,until,u.id]);
      }
      await repo.audit(c,u?.id??null,'login','failure');
      return null;
    }
    await c.execute('UPDATE users SET failed_login_attempts=0,locked_until=NULL WHERE id=?',[u.id]);
    const sid=crypto.randomUUID(), refresh=tokens.refreshToken(sid), expires=new Date(Date.now()+tokens.SESSION_MS);
    await c.execute('INSERT INTO auth_sessions(id,user_id,refresh_hash,expires_at) VALUES (?,?,?,?)',[sid,u.id,tokens.digest(refresh),expires]);
    await repo.audit(c,u.id,'login','success');
    return response(u,sid,refresh,expires);
  });
  if(!result)fail(401,'Invalid credentials');
  return result;
}
async function refresh(token){
  const sid=tokens.tokenId(token);if(!sid)fail(401,'Session expired');
  const result=await repo.tx(async c=>{
    // Lock user before session consistently with password-reset transactions.
    const hint=await repo.one(c,'SELECT user_id FROM auth_sessions WHERE id=?',[sid]);
    if(!hint)return null;
    const u=await repo.userById(c,hint.user_id);
    const s=await repo.session(c,sid);
    if(!u||!s||u.account_status!=='active'||s.revoked_at||new Date(s.expires_at)<=new Date()||!tokens.matches(s.refresh_hash,token))return null;
    const next=tokens.refreshToken(sid);
    await c.execute('UPDATE auth_sessions SET refresh_hash=? WHERE id=?',[tokens.digest(next),sid]);
    await repo.audit(c,u.id,'refresh','success');
    return response(u,sid,next,new Date(s.expires_at));
  });
  if(!result)fail(401,'Session expired');return result;
}
async function logout(token){
  const sid=tokens.tokenId(token);if(!sid)return;
  await repo.tx(async c=>{
    const hint=await repo.one(c,'SELECT user_id FROM auth_sessions WHERE id=?',[sid]);
    if(!hint)return;
    await repo.userById(c,hint.user_id);
    const s=await repo.session(c,sid);
    if(s&&!s.revoked_at&&tokens.matches(s.refresh_hash,token)){
      await c.execute('UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP() WHERE id=?',[sid]);
      await repo.audit(c,s.user_id,'logout','success');
    }
  });
}
async function register({name,email,password,role,hospital_id},actor){
  email=cleanEmail(email);
  if(typeof name!=='string'||!name.trim()||name.length>255||!validEmail(email)||!strongPassword(password)||!roles.includes(role))fail(400,'Name, valid email, role and password (12+ characters, max 72 bytes) required');
  if(role==='hospital_staff'&&(!Number.isSafeInteger(hospital_id)||hospital_id<=0))fail(400,'Hospital staff requires a hospital_id');
  if(role!=='hospital_staff'&&hospital_id!==undefined)fail(400,'hospital_id only applies to hospital staff');
  const hash=await bcrypt.hash(password,12);
  try{await repo.tx(async c=>{
    if(role==='hospital_staff'&&!await repo.one(c,'SELECT id FROM hospitals WHERE id=?',[hospital_id]))fail(400,'Hospital not found');
    const [r]=await c.execute('INSERT INTO users(name,email,password,role,must_change_password) VALUES (?,?,?,?,TRUE)',[name.trim(),email,hash,role]);
    if(role==='hospital_staff')await c.execute('INSERT INTO hospital_staff_assignments(user_id,hospital_id) VALUES (?,?)',[r.insertId,hospital_id]);
    await repo.audit(c,actor.id,'register','success',r.insertId);
  });}catch(e){if(e.code==='ER_DUP_ENTRY')fail(409,'Email already registered');throw e;}
  return {message:'User registered successfully'};
}
async function changePassword({currentPassword,newPassword},actor){
  if(!boundedPassword(currentPassword)||!strongPassword(newPassword)||currentPassword===newPassword)fail(400,'Choose a different password of at least 12 characters (max 72 bytes)');
  const hash=await bcrypt.hash(newPassword,12);
  const ok=await repo.tx(async c=>{
    const u=await repo.userById(c,actor.id);
    if(!u||u.account_status!=='active'||!await bcrypt.compare(currentPassword,u.password)){await repo.audit(c,actor.id,'password_change','failure');return false;}
    await c.execute('UPDATE users SET password=?,must_change_password=FALSE,failed_login_attempts=0,locked_until=NULL WHERE id=?',[hash,u.id]);
    await repo.revokeAll(c,u.id);await repo.audit(c,u.id,'password_change','success');return true;
  });
  if(!ok)fail(401,'Invalid credentials');
}
async function resetPassword(id,{adminPassword,temporaryPassword},actor){
  const target=Number(id);
  if(!Number.isSafeInteger(target)||target<=0||target===actor.id||!boundedPassword(adminPassword)||!strongPassword(temporaryPassword))fail(400,'Valid target and temporary password (12+ characters, max 72 bytes) required');
  const hash=await bcrypt.hash(temporaryPassword,12);
  const result=await repo.tx(async c=>{
    const ids=[actor.id,target].sort((a,b)=>a-b);
    const rows=await Promise.all(ids.map(i=>repo.userById(c,i)));
    const admin=rows.find(u=>u?.id===actor.id),u=rows.find(u=>u?.id===target);
    if(!admin||admin.role!=='admin'||admin.account_status!=='active'||!await bcrypt.compare(adminPassword,admin.password)){await repo.audit(c,actor.id,'password_reset','failure',target);return 401;}
    if(!u)return 404;
    await c.execute('UPDATE users SET password=?,must_change_password=TRUE,failed_login_attempts=0,locked_until=NULL WHERE id=?',[hash,target]);
    await repo.revokeAll(c,target);await repo.audit(c,actor.id,'password_reset','success',target);return 200;
  });
  if(result!==200)fail(result,result===404?'User not found':'Invalid credentials');
}
module.exports={login,refresh,logout,register,changePassword,resetPassword,publicUser,strongPassword};

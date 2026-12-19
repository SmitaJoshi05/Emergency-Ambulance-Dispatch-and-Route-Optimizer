const db=require('../config/db');
const p=require('../services/hospitalPolicy');
const {fail}=require('../services/errors');
const {freshness}=require('../services/ambulancePolicy');
const {validCoordinate}=require('../services/coordinates');
const emergency=require('./emergencyRepository');
const decode=v=>typeof v==='string'?JSON.parse(v):v;
const fields="h.*,c.er_available,c.icu_available,c.beds_available,c.verified_at,c.verified_by";
const joined=' FROM hospitals h LEFT JOIN hospital_capacity c ON c.hospital_id=h.id';
const counts=(exclude=false)=>Object.keys(p.kinds).map(k=>"(SELECT COUNT(*) FROM hospital_reservations r WHERE r.hospital_id=h.id AND r.resource_kind='"+k+"'"+(exclude?' AND r.emergency_id<>?':'')+") AS "+k+"_reserved").join(',');
async function tx(fn){const c=await db.getConnection();try{await c.beginTransaction();const value=await fn(c);await c.commit();return value;}catch(e){await c.rollback();if(['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT','ER_DUP_ENTRY'].includes(e.code))fail(409,'Concurrent hospital update; refresh and retry');throw e;}finally{c.release();}}
async function audit(c,user,action,type,id){await c.execute("INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (?,?,?,?,'success')",[user.id,action,type,String(id)]);}
const visible=(user)=>user.role==='hospital_staff'?[' AND EXISTS (SELECT 1 FROM hospital_staff_assignments s WHERE s.hospital_id=h.id AND s.user_id=?)',[user.id]]:['',[]];
function present(h){return {...h,operational:Boolean(h.operational),capacity_fresh:p.fresh(h),remaining:Object.fromEntries(Object.keys(p.kinds).map(k=>[k,p.remaining(h,k)]))};}
async function list(user){
  const [scope,args]=visible(user);
  const [rows]=await db.execute('SELECT '+fields+','+counts()+joined+' WHERE 1=1'+scope+' ORDER BY h.id LIMIT 500',args);
  return {hospitals:rows.map(present),limit:500};
}
async function lockHospital(c,id){const [[h]]=await c.execute('SELECT * FROM hospitals WHERE id=? FOR UPDATE',[id]);if(!h)fail(404,'Hospital not found');return h;}
async function create(data,user){return tx(async c=>{
  const [r]=await c.execute('INSERT INTO hospitals(name,address,latitude,longitude,operational) VALUES (?,?,?,?,?)',[data.name,data.address,data.latitude,data.longitude,data.operational]);
  await c.execute('INSERT INTO hospital_capacity(hospital_id) VALUES (?)',[r.insertId]);await audit(c,user,'hospital_registered','hospital',r.insertId);return {id:r.insertId};
});}
async function edit(id,data,user){return tx(async c=>{
  const h=await lockHospital(c,id);
  await c.execute('UPDATE hospitals SET name=?,address=?,latitude=?,longitude=?,operational=? WHERE id=?',[data.name,data.address,data.latitude,data.longitude,data.operational,id]);
  if(Boolean(h.operational)!==data.operational||Number(h.latitude)!==data.latitude||Number(h.longitude)!==data.longitude)await c.execute('UPDATE hospital_capacity SET verified_at=NULL,verified_by=NULL WHERE hospital_id=?',[id]);
  if(h.operational&&!data.operational){
    const notifications=require('./notificationRepository');
    const [affected]=await c.execute("SELECT e.id,a.driver_id FROM emergencies e LEFT JOIN ambulances a ON a.id=e.assigned_ambulance_id WHERE e.assigned_hospital_id=? AND e.status IN ('dispatched','en_route','on_scene','transporting')",[id]);
    const ops=await notifications.operators(c);
    for(const e of affected)await notifications.send(c,[...ops,e.driver_id],{type:'hospital_unavailable',message:'Assigned hospital unavailable for case #'+e.id+'; operator review required',priority:'urgent',emergency_id:e.id});
  }
  await audit(c,user,'hospital_updated','hospital',id);return {id};
});}
async function verify(id,data,user){return tx(async c=>{
  await lockHospital(c,id);
  if(user.role==='hospital_staff'){
    const [[s]]=await c.execute('SELECT user_id FROM hospital_staff_assignments WHERE user_id=? AND hospital_id=? FOR UPDATE',[user.id,id]);
    if(!s)fail(404,'Hospital not found');
  }
  await c.execute('INSERT INTO hospital_capacity(hospital_id,er_available,icu_available,beds_available,verified_at,verified_by) VALUES (?,?,?,?,UTC_TIMESTAMP(),?) ON DUPLICATE KEY UPDATE er_available=?,icu_available=?,beds_available=?,verified_at=UTC_TIMESTAMP(),verified_by=?',[id,data.er_available,data.icu_available,data.beds_available,user.id,data.er_available,data.icu_available,data.beds_available,user.id]);
  await audit(c,user,'hospital_capacity_verified','hospital',id);return {id};
});}
async function staff(){const [rows]=await db.execute("SELECT u.id,u.name,s.hospital_id FROM users u LEFT JOIN hospital_staff_assignments s ON s.user_id=u.id WHERE u.role='hospital_staff' AND u.account_status='active' ORDER BY u.name LIMIT 500");return {staff:rows};}
async function assignStaff(id,staffId,user){return tx(async c=>{
  await lockHospital(c,id);
  const [[u]]=await c.execute("SELECT id FROM users WHERE id=? AND role='hospital_staff' AND account_status='active' FOR UPDATE",[staffId]);if(!u)fail(400,'Active hospital staff account required');
  await c.execute('INSERT INTO hospital_staff_assignments(user_id,hospital_id) VALUES (?,?) ON DUPLICATE KEY UPDATE hospital_id=?',[staffId,id,id]);await audit(c,user,'hospital_staff_assigned','hospital',id);return {id};
});}
async function snapshot(c,id,lock=false){
  const suffix=lock?' FOR UPDATE':'';
  const [[e]]=await c.execute('SELECT * FROM emergencies WHERE id=?'+suffix,[id]);
  if(!e)fail(404,'Emergency not found');
  if(!['dispatched','en_route','on_scene','transporting'].includes(e.status))fail(409,'Hospital selection requires an active dispatch');
  const [[d]]=await c.execute('SELECT d.assignment_id,d.ambulance_id,s.requirements,s.released_at FROM active_dispatches d JOIN dispatch_assignments s ON s.id=d.assignment_id WHERE d.emergency_id=?'+suffix,[id]);
  if(!d||d.released_at||d.ambulance_id!==e.assigned_ambulance_id)fail(409,'No valid active dispatch');
  const [[a]]=await c.execute('SELECT * FROM ambulances WHERE id=?'+suffix,[d.ambulance_id]);
  if(!a||a.status!=='dispatched')fail(409,'Dispatched vehicle is not operational');
  const simulation=decode(d.requirements)?.simulation===true;
  const origin=e.status==='transporting'?a:e;
  if(!validCoordinate(origin.latitude,90)||!validCoordinate(origin.longitude,180)||(e.status==='transporting'&&(freshness(a)!=='fresh'||a.location_source!==(simulation?'simulated':'device'))))fail(409,'Fresh matching GPS is required for hospital rerouting');
  return {e,d,origin,simulation};
}
async function build(id,r){
  const s=await snapshot(db,id);
  const [rows]=await db.execute('SELECT '+fields+','+counts(true)+joined+' WHERE h.operational=TRUE',[id,id,id]);
  const plan=await p.rank(rows,s.origin,r.resource_kind,s.simulation);
  return {s,plan};
}
function summarize(plan,kind){return {...plan,candidates:plan.candidates.map(h=>({id:h.id,name:h.name,address:h.address,available:p.remaining(h,kind),verified_at:h.verified_at,eta_seconds:h.eta_seconds,distance_meters:h.distance_meters,estimate_type:h.estimate_type}))};}
async function preview(id,r){const {s,plan}=await build(id,r);return {...summarize(plan,r.resource_kind),origin:s.e.status==='transporting'?'ambulance':'scene'};}
async function historyEvent(c,res,user,event,reason,estimate=null){
  await c.execute('INSERT INTO hospital_selection_history(emergency_id,hospital_id,resource_kind,actor_id,`event`,reason,estimate_type,eta_seconds,distance_meters) VALUES (?,?,?,?,?,?,?,?,?)',[res.emergency_id,res.hospital_id,res.resource_kind,user.id,event,reason,estimate?.estimate_type??null,estimate?.eta_seconds??null,estimate?.distance_meters??null]);
}
async function release(c,id,user,reason){
  const [[r]]=await c.execute('SELECT * FROM hospital_reservations WHERE emergency_id=? FOR UPDATE',[id]);
  if(!r)return;
  await lockHospital(c,r.hospital_id);
  await c.execute('DELETE FROM hospital_reservations WHERE emergency_id=?',[id]);
  if(reason==='resolved')await c.execute('UPDATE hospital_capacity SET verified_at=NULL,verified_by=NULL WHERE hospital_id=?',[r.hospital_id]);
  await historyEvent(c,r,user,'released',reason);
}
async function select(id,r,user){
  const {s,plan}=await build(id,r);
  const h=r.mode==='automatic'?plan.candidates[0]:plan.candidates.find(h=>h.id===r.hospital_id);
  if(!h||h.id!==r.hospital_id)fail(409,'Confirmed hospital is no longer ranked; refresh preview');
  if(h.estimate_type!=='road_network'&&!r.allow_approximate)fail(409,'Explicit acknowledgement required for approximate/simulated estimates');
  return tx(async c=>{
    const now=await snapshot(c,id,true);
    if(now.d.assignment_id!==s.d.assignment_id||now.e.status!==s.e.status||now.e.assigned_hospital_id!==s.e.assigned_hospital_id||Number(now.origin.latitude)!==Number(s.origin.latitude)||Number(now.origin.longitude)!==Number(s.origin.longitude)||now.simulation!==s.simulation)fail(409,'Case or origin changed; refresh preview');
    const [[previous]]=await c.execute('SELECT * FROM hospital_reservations WHERE emergency_id=? FOR UPDATE',[id]);
    if(now.e.assigned_hospital_id!==null&&now.e.assigned_hospital_id!==h.id&&!r.override_reason)fail(400,'Hospital reassignment requires an operational reason');
    const lockIds=[...new Set([h.id,previous?.hospital_id].filter(Boolean))].sort((a,b)=>a-b);
    for(const hospitalId of lockIds)await lockHospital(c,hospitalId);
    const [[latest]]=await c.execute('SELECT '+fields+','+counts(true)+joined+' WHERE h.id=?',[id,id,id,h.id]);
    if(!p.eligible(latest,r.resource_kind)||Number(latest.latitude)!==Number(h.latitude)||Number(latest.longitude)!==Number(h.longitude))fail(409,'Hospital capacity or destination changed; refresh preview');
    if(previous){await c.execute('DELETE FROM hospital_reservations WHERE emergency_id=?',[id]);await historyEvent(c,previous,user,'released','Replaced by operator selection');}
    await c.execute('INSERT INTO hospital_reservations(emergency_id,hospital_id,resource_kind,reserved_by) VALUES (?,?,?,?)',[id,h.id,r.resource_kind,user.id]);
    await c.execute('UPDATE emergencies SET assigned_hospital_id=?,updated_at=UTC_TIMESTAMP() WHERE id=?',[h.id,id]);
    await historyEvent(c,{emergency_id:id,hospital_id:h.id,resource_kind:r.resource_kind},user,'selected',r.override_reason??null,h);
    await audit(c,user,'hospital_selected','emergency',id);
    await c.execute("INSERT INTO notifications(recipient_id,type,message,emergency_id) SELECT s.user_id,'hospital_incoming',?,? FROM hospital_staff_assignments s JOIN users u ON u.id=s.user_id WHERE s.hospital_id=? AND u.account_status='active'",['Incoming case #'+id+'; operator-selected '+r.resource_kind+' reservation'+(now.simulation?' (simulation)':''),id,h.id]);
    const notifications=require('./notificationRepository');
    if(now.e.assigned_hospital_id&&now.e.assigned_hospital_id!==h.id)await notifications.send(c,await notifications.staff(c,now.e.assigned_hospital_id),{type:'hospital_reassigned',message:'Case #'+id+' is no longer assigned to your hospital',priority:'warning',emergency_id:id});
    const [[driver]]=await c.execute('SELECT driver_id FROM ambulances WHERE id=?',[now.d.ambulance_id]);
    await notifications.send(c,[driver?.driver_id],{type:'hospital_destination',message:'Hospital destination updated for case #'+id,emergency_id:id});
    return {emergency:await emergency.byId(id,user,c),hospital:summarize({candidates:[h]},r.resource_kind).candidates[0]};
  });
}
module.exports={list,create,edit,verify,staff,assignStaff,preview,select,release};

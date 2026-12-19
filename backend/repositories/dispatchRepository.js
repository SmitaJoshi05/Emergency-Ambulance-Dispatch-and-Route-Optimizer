const db=require('../config/db');
const {fail}=require('../services/errors');
const planner=require('../services/dispatchPlanner');
const emergencyRepo=require('./emergencyRepository');
const ready=e=>e&&e.status==='pending'&&e.assigned_ambulance_id===null;
async function build(id,r){
  const [[e]]=await db.execute('SELECT * FROM emergencies WHERE id=?',[id]);
  if(!e)fail(404,'Emergency not found');
  if(!ready(e))fail(409,'Emergency is no longer awaiting dispatch');
  const [rows]=await db.execute("SELECT a.*,u.role AS driver_role,u.account_status AS driver_account_status,u.must_change_password AS driver_must_change_password,EXISTS(SELECT 1 FROM active_dispatches d WHERE d.ambulance_id=a.id) AS active_assignment FROM ambulances a JOIN users u ON u.id=a.driver_id WHERE a.status='available'");
  return {e,plan:await planner.plan(rows,e,r)};
}
async function preview(id,r){return planner.present((await build(id,r)).plan);}
async function assign(id,r,user){
  const {e,plan}=await build(id,r);
  const a=r.mode==='automatic'?plan.candidates[0]:plan.candidates.find(x=>x.id===r.ambulance_id);
  if(!a||a.id!==r.ambulance_id)fail(409,'No matching confirmed candidate; refresh dispatch preview');
  if(a.estimate_type!=='road_network'&&!r.allow_approximate)fail(409,'Explicit confirmation of non-road-network estimates is required');
  const c=await db.getConnection();
  try{
    await c.beginTransaction();
    const [[current]]=await c.execute('SELECT * FROM emergencies WHERE id=? FOR UPDATE',[id]);
    if(!ready(current)||Number(current.latitude)!==Number(e.latitude)||Number(current.longitude)!==Number(e.longitude))fail(409,'Emergency changed; refresh dispatch preview');
    const [active]=await c.execute('SELECT assignment_id FROM active_dispatches WHERE emergency_id=? FOR UPDATE',[id]);
    if(active.length)fail(409,'Emergency already has an active assignment');
    const [[vehicle]]=await c.execute('SELECT * FROM ambulances WHERE id=? FOR UPDATE',[a.id]);
    if(!vehicle||vehicle.driver_id!==a.driver_id||Number(vehicle.latitude)!==Number(a.latitude)||Number(vehicle.longitude)!==Number(a.longitude)||+new Date(vehicle.gps_captured_at)!==+new Date(a.gps_captured_at))fail(409,'Vehicle location or driver changed; refresh preview');
    const [[driver]]=await c.execute('SELECT role,account_status,must_change_password FROM users WHERE id=? FOR UPDATE',[vehicle.driver_id]);
    const [busy]=await c.execute('SELECT assignment_id FROM active_dispatches WHERE ambulance_id=? FOR UPDATE',[a.id]);
    if(!driver||!planner.matches({...vehicle,driver_role:driver.role,driver_account_status:driver.account_status,driver_must_change_password:driver.must_change_password,active_assignment:busy.length},r))fail(409,'Vehicle is no longer eligible; refresh dispatch preview');
    const {vehicle_type,has_oxygen,has_defibrillator,has_ventilator,simulation}=r;
    const [created]=await c.execute('INSERT INTO dispatch_assignments(emergency_id,ambulance_id,assigned_by,eta_seconds,distance_meters,assignment_type,requirements,override_reason) VALUES (?,?,?,?,?,?,?,?)',[id,a.id,user.id,a.eta_seconds,a.distance_meters,r.mode,JSON.stringify({vehicle_type,has_oxygen,has_defibrillator,has_ventilator,simulation}),r.override_reason??null]);
    const assignmentId=created.insertId;
    await c.execute('INSERT INTO active_dispatches(assignment_id,emergency_id,ambulance_id) VALUES (?,?,?)',[assignmentId,id,a.id]);
    await c.execute("UPDATE emergencies SET status='dispatched',assigned_ambulance_id=?,updated_at=UTC_TIMESTAMP() WHERE id=?",[a.id,id]);
    await c.execute("UPDATE ambulances SET status='dispatched',status_reason=NULL,last_updated=UTC_TIMESTAMP() WHERE id=?",[a.id]);
    await c.execute("INSERT INTO emergency_status_history(emergency_id,previous_status,new_status,actor_id,reason) VALUES (?,'pending','dispatched',?,?)",[id,user.id,r.override_reason??'Dispatcher confirmed ranked candidate']);
    await c.execute("INSERT INTO ambulance_status_history(ambulance_id,previous_status,new_status,actor_id,reason) VALUES (?,'available','dispatched',?,'Confirmed dispatch')",[a.id,user.id]);
    await c.execute('INSERT INTO route_history(assignment_id,provider,estimate_type,eta_seconds,distance_meters) VALUES (?,?,?,?,?)',[assignmentId,a.provider,a.estimate_type,a.eta_seconds,a.distance_meters]);
    await c.execute("INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (?,'dispatch_confirmed','dispatch_assignment',?,'success')",[user.id,String(assignmentId)]);
    await c.execute("INSERT INTO notifications(recipient_id,type,message,emergency_id) VALUES (?,'dispatch_assigned',?,?)",[driver&&vehicle.driver_id,'New dispatch assignment #'+assignmentId+' for emergency #'+id+(simulation?' (simulation)':''),id]);
    const emergency=await emergencyRepo.byId(id,user,c);
    await c.commit();
    return {emergency,assignment_id:assignmentId,candidate:planner.present({candidates:[a]}).candidates[0]};
  }catch(err){
    await c.rollback();
    if(['ER_DUP_ENTRY','ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(err.code))fail(409,'Concurrent dispatch conflict; refresh preview');
    throw err;
  }finally{c.release();}
}
module.exports={preview,assign};

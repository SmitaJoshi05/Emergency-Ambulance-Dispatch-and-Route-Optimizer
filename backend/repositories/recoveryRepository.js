const db=require('../config/db');
const {fail}=require('../services/errors');
const policy=require('../services/recoveryPolicy');
const planner=require('../services/dispatchPlanner');
const notifications=require('./notificationRepository');
const emergencies=require('./emergencyRepository');
async function snapshot(c,id,lock=false){
  const suffix=lock?' FOR UPDATE':'';
  const [[e]]=await c.execute('SELECT * FROM emergencies WHERE id=?'+suffix,[id]);
  if(!e)fail(404,'Case not found');
  const [[d]]=await c.execute('SELECT d.assignment_id,d.ambulance_id,s.released_at,s.requirements FROM active_dispatches d JOIN dispatch_assignments s ON s.id=d.assignment_id WHERE d.emergency_id=?'+suffix,[id]);
  const [[a]]=await c.execute('SELECT * FROM ambulances WHERE id=?'+suffix,[e.assigned_ambulance_id]);
  if(!policy.canRecover(e,a,d))fail(409,'Replacement only supported before scene arrival for an active broken-down ambulance; escalate other cases to an operator');
  return {e,d,a,requirements:policy.requirements(d.requirements)};
}
async function build(id){
  const s=await snapshot(db,id);
  const [rows]=await db.execute("SELECT a.*,u.role AS driver_role,u.account_status AS driver_account_status,u.must_change_password AS driver_must_change_password,EXISTS(SELECT 1 FROM active_dispatches d WHERE d.ambulance_id=a.id) AS active_assignment FROM ambulances a JOIN users u ON u.id=a.driver_id WHERE a.status='available'");
  return {s,plan:await planner.plan(rows,s.e,s.requirements)};
}
async function preview(id){const {s,plan}=await build(id);return {...planner.present(plan),requirements:s.requirements,old_ambulance_id:s.a.id,assignment_id:s.d.assignment_id};}
async function replace(id,r,user){
  const {s,plan}=await build(id),candidate=plan.candidates.find(a=>a.id===r.ambulance_id);
  if(!candidate)fail(409,'Replacement candidate is no longer eligible; refresh preview');
  if(candidate.estimate_type!=='road_network'&&!r.allow_approximate)fail(409,'Explicit acknowledgement of non-road-network estimates required');
  const c=await db.getConnection();
  try{
    await c.beginTransaction();
    const now=await snapshot(c,id,true);
    if(now.d.assignment_id!==s.d.assignment_id||now.e.status!==s.e.status||Number(now.e.latitude)!==Number(s.e.latitude)||Number(now.e.longitude)!==Number(s.e.longitude)||JSON.stringify(now.requirements)!==JSON.stringify(s.requirements))fail(409,'Assignment changed; refresh preview');
    const [[a]]=await c.execute('SELECT * FROM ambulances WHERE id=? FOR UPDATE',[candidate.id]);
    if(!a||a.driver_id!==candidate.driver_id||Number(a.latitude)!==Number(candidate.latitude)||Number(a.longitude)!==Number(candidate.longitude)||+new Date(a.gps_captured_at)!==+new Date(candidate.gps_captured_at))fail(409,'Replacement location or driver changed');
    const [[driver]]=await c.execute('SELECT role,account_status,must_change_password FROM users WHERE id=? FOR UPDATE',[a.driver_id]);
    const [busy]=await c.execute('SELECT assignment_id FROM active_dispatches WHERE ambulance_id=? FOR UPDATE',[a.id]);
    if(!driver||!planner.matches({...a,driver_role:driver.role,driver_account_status:driver.account_status,driver_must_change_password:driver.must_change_password,active_assignment:busy.length},now.requirements))fail(409,'Replacement is no longer eligible');
    // Never clear the broken vehicle status or release the hospital reservation.
    await c.execute("UPDATE dispatch_assignments SET released_at=UTC_TIMESTAMP(),release_reason='breakdown replacement' WHERE id=?",[now.d.assignment_id]);
    await c.execute('DELETE FROM active_dispatches WHERE assignment_id=?',[now.d.assignment_id]);
    const [d]=await c.execute("INSERT INTO dispatch_assignments(emergency_id,ambulance_id,assigned_by,eta_seconds,distance_meters,assignment_type,requirements,override_reason) VALUES (?,?,?,?,?,'manual',?,?)",[id,a.id,user.id,candidate.eta_seconds,candidate.distance_meters,JSON.stringify(now.requirements),r.reason]);
    await c.execute('INSERT INTO active_dispatches(assignment_id,emergency_id,ambulance_id) VALUES (?,?,?)',[d.insertId,id,a.id]);
    await c.execute("UPDATE emergencies SET status='dispatched',assigned_ambulance_id=?,updated_at=UTC_TIMESTAMP() WHERE id=?",[a.id,id]);
    await c.execute("UPDATE ambulances SET status='dispatched',status_reason=NULL,last_updated=UTC_TIMESTAMP() WHERE id=?",[a.id]);
    await c.execute("INSERT INTO emergency_status_history(emergency_id,previous_status,new_status,actor_id,reason) VALUES (?,?,'dispatched',?,?)",[id,now.e.status,user.id,r.reason]);
    await c.execute("INSERT INTO ambulance_status_history(ambulance_id,previous_status,new_status,actor_id,reason) VALUES (?,'available','dispatched',?,'Breakdown replacement')",[a.id,user.id]);
    await c.execute('INSERT INTO route_history(assignment_id,provider,estimate_type,eta_seconds,distance_meters) VALUES (?,?,?,?,?)',[d.insertId,candidate.provider,candidate.estimate_type,candidate.eta_seconds,candidate.distance_meters]);
    await c.execute("INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (?,'dispatch_replaced','dispatch_assignment',?,'success')",[user.id,String(d.insertId)]);
    await notifications.send(c,[now.a.driver_id],{type:'dispatch_released',message:'Assignment for case #'+id+' was released due to vehicle breakdown',priority:'warning',emergency_id:id});
    await notifications.send(c,[a.driver_id],{type:'dispatch_replacement',message:'Replacement dispatch assigned for case #'+id+(now.requirements.simulation?' (simulation)':''),priority:'urgent',emergency_id:id});
    await notifications.send(c,[...await notifications.operators(c),...await notifications.staff(c,now.e.assigned_hospital_id)],{type:'replacement_confirmed',message:'Replacement vehicle assigned for case #'+id,priority:'warning',emergency_id:id},user.id);
    const emergency=await emergencies.byId(id,user,c);
    await c.commit();return {emergency,assignment_id:d.insertId,replaced_assignment_id:now.d.assignment_id};
  }catch(e){await c.rollback();if(['ER_DUP_ENTRY','ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(e.code))fail(409,'Concurrent recovery conflict; refresh preview');throw e;}finally{c.release();}
}
async function queue(){
  const [rows]=await db.execute("SELECT e.id,e.reference_id,e.status,e.severity,e.created_at,e.assigned_ambulance_id,e.assigned_hospital_id,a.vehicle_number,a.status AS ambulance_status,a.latitude,a.longitude,a.gps_captured_at,a.gps_updated_at,d.assignment_id AS active_assignment_id,d.ambulance_id AS active_ambulance_id,s.released_at,s.requirements,h.name AS hospital_name,h.operational AS hospital_operational,hc.verified_at,hc.verified_by,r.resource_kind AS reserved_resource,rh.estimate_type FROM emergencies e LEFT JOIN ambulances a ON a.id=e.assigned_ambulance_id LEFT JOIN active_dispatches d ON d.emergency_id=e.id LEFT JOIN dispatch_assignments s ON s.id=d.assignment_id LEFT JOIN hospitals h ON h.id=e.assigned_hospital_id LEFT JOIN hospital_capacity hc ON hc.hospital_id=h.id LEFT JOIN hospital_reservations r ON r.emergency_id=e.id LEFT JOIN route_history rh ON rh.id=(SELECT MAX(id) FROM route_history WHERE assignment_id=d.assignment_id) WHERE e.status NOT IN ('resolved','cancelled') ORDER BY FIELD(e.severity,'critical','medium','low'),e.created_at,e.id LIMIT 501");
  return {scanned:Math.min(rows.length,500),truncated:rows.length>500,cases:rows.slice(0,500).flatMap(e=>{
    const issues=policy.issues(e);if(!issues.length)return [];
    let recoverable=policy.canRecover(e,{status:e.ambulance_status},{ambulance_id:e.active_ambulance_id,released_at:e.released_at});
    if(recoverable){try{policy.requirements(e.requirements);}catch{recoverable=false;}}
    return [{id:e.id,reference_id:e.reference_id,status:e.status,severity:e.severity,vehicle_number:e.vehicle_number,hospital_name:e.hospital_name,issues,recoverable}];
  })};
}
module.exports={preview,replace,queue};

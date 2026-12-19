const db=require('../config/db');
const {fail}=require('../services/errors');
const policy=require('../services/ambulancePolicy');
const from=' FROM ambulances a LEFT JOIN users u ON a.driver_id=u.id';
const activeExpr='EXISTS (SELECT 1 FROM active_dispatches d WHERE d.ambulance_id=a.id)';
const projection="SELECT a.*,u.name AS driver_name,u.role AS driver_role,u.account_status AS driver_account_status,u.must_change_password AS driver_must_change_password,"+activeExpr+" AS active_assignment";
const eligibleSql=includeSimulation=>"(a.status='available' AND u.role='driver' AND u.account_status='active' AND u.must_change_password=FALSE AND NOT "+activeExpr+" AND a.vehicle_type<>'unknown' AND a.capabilities_verified_at IS NOT NULL AND a.latitude IS NOT NULL AND a.longitude IS NOT NULL AND a.gps_captured_at BETWEEN UTC_TIMESTAMP(3)-INTERVAL "+policy.GPS_TTL_SECONDS+" SECOND AND UTC_TIMESTAMP(3)+INTERVAL 5 SECOND AND a.gps_updated_at BETWEEN UTC_TIMESTAMP(3)-INTERVAL "+policy.GPS_TTL_SECONDS+" SECOND AND UTC_TIMESTAMP(3)+INTERVAL 5 SECOND AND "+(includeSimulation?"a.location_source IN ('device','simulated')":"a.location_source='device'")+")";
function scope(user){
  if(user.role==='hospital_staff')return [" AND EXISTS (SELECT 1 FROM emergencies e JOIN hospital_staff_assignments hs ON hs.hospital_id=e.assigned_hospital_id WHERE hs.user_id=? AND e.assigned_ambulance_id=a.id AND e.status IN ('dispatched','en_route','on_scene','transporting'))",[user.id]];
  if(user.role==='driver')return [' AND a.driver_id=?',[user.id]];
  return [' AND 1=1',[]];
}
function present(row,user,simulate=false){
  const {driver_role,driver_account_status,driver_must_change_password,...safe}=row;
  const eligibility=policy.eligibility(row,simulate);
  if(user.role==='hospital_staff'){
    // Hospital staff can see current incoming vehicle only, not other driver/account data.
    return {id:row.id,vehicle_number:row.vehicle_number,status:row.status,vehicle_type:row.vehicle_type,latitude:row.latitude,longitude:row.longitude,last_updated:row.last_updated,gps_updated_at:row.gps_updated_at,gps_captured_at:row.gps_captured_at,location_source:row.location_source,location_freshness:policy.freshness(row),driver_name:row.driver_name};
  }
  return {...safe,active_assignment:Boolean(row.active_assignment),location_freshness:policy.freshness(row),dispatch_eligible:eligibility.eligible,ineligibility_reasons:eligibility.reasons};
}
async function tx(fn){
  const c=await db.getConnection();
  try{await c.beginTransaction();const result=await fn(c);await c.commit();return result;}
  catch(e){await c.rollback();throw e;}finally{c.release();}
}
async function audit(c,id,user,action){
  await c.execute("INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (?,?,'ambulance',?,'success')",[user.id,action,String(id)]);
}
async function event(c,id,user,oldStatus,status,reason){
  await c.execute('INSERT INTO ambulance_status_history(ambulance_id,previous_status,new_status,reason,actor_id) VALUES (?,?,?,?,?)',[id,oldStatus,status,reason,user.id]);
  await audit(c,id,user,oldStatus===null?'ambulance_registered':'ambulance_status_changed');
}
async function lock(c,id,user){
  const [[a]]=await c.execute('SELECT * FROM ambulances WHERE id=? FOR UPDATE',[id]);
  if(!a)fail(404,'Ambulance not found');
  if(user.role==='driver'&&a.driver_id!==user.id)fail(403,'Drivers can only access their own ambulance');
  return a;
}
async function active(c,id){const [rows]=await c.execute('SELECT assignment_id FROM active_dispatches WHERE ambulance_id=?',[id]);return rows.length>0;}
async function get(c,id,user,simulate=false){
  const [where,args]=scope(user);
  const [[a]]=await c.execute(projection+from+' WHERE a.id=?'+where,[id,...args]);
  return a?present(a,user,simulate):null;
}
async function list(user,q){
  const [scoped,params]=scope(user);let where=' WHERE 1=1'+scoped;
  if(q.status!=='all'){where+=' AND a.status=?';params.push(q.status);}
  if(q.type!=='all'){where+=' AND a.vehicle_type=?';params.push(q.type);}
  if(q.search){const term='%'+q.search.replace(/[!%_]/g,m=>'!'+m)+'%';where+=" AND (a.vehicle_number LIKE ? ESCAPE '!' OR u.name LIKE ? ESCAPE '!')";params.push(term,term);}
  if(q.eligibility==='eligible')where+=' AND '+eligibleSql(q.include_simulated);
  if(q.eligibility==='ineligible')where+=' AND NOT COALESCE('+eligibleSql(q.include_simulated)+',FALSE)';
  return tx(async c=>{
    const [[totalRow]]=await c.execute('SELECT COUNT(*) AS total'+from+where,params);
    const [rows]=await c.execute(projection+from+where+' ORDER BY a.vehicle_number,a.id LIMIT ? OFFSET ?',[...params,q.limit,(q.page-1)*q.limit]);
    const total=Number(totalRow.total);return {count:rows.length,total,page:q.page,limit:q.limit,pages:Math.ceil(total/q.limit),ambulances:rows.map(a=>present(a,user,q.include_simulated))};
  });
}
async function byId(id,user){
  const item=await get(db,id,user);
  if(!item&&user.role==='driver'){const [[exists]]=await db.execute('SELECT id FROM ambulances WHERE id=?',[id]);if(exists)fail(403,'Drivers can only access their own ambulance');}
  return item;
}
async function drivers(){
  const [rows]=await db.execute("SELECT u.id,u.name,a.id AS ambulance_id,a.vehicle_number FROM users u LEFT JOIN ambulances a ON a.driver_id=u.id WHERE u.role='driver' AND u.account_status='active' AND u.must_change_password=FALSE ORDER BY u.name,u.id LIMIT 500");
  return rows;
}
async function register(data,user){
  return tx(async c=>{
    const [r]=await c.execute("INSERT INTO ambulances(vehicle_number,vehicle_type,has_oxygen,has_defibrillator,has_ventilator,capabilities_verified_at,status,status_reason) VALUES (?,?,?,?,?,?,'offline','Registered; awaiting readiness')",[data.vehicle_number,data.vehicle_type,data.has_oxygen,data.has_defibrillator,data.has_ventilator,data.capabilities_confirmed?new Date():null]);
    await event(c,r.insertId,user,null,'offline','Registered; awaiting readiness');return get(c,r.insertId,user);
  });
}
async function edit(id,data,user){
  return tx(async c=>{
    const a=await lock(c,id,user);
    if(a.status==='dispatched'||await active(c,id))fail(409,'Cannot modify an actively assigned vehicle');
    await c.execute('UPDATE ambulances SET vehicle_number=?,vehicle_type=?,has_oxygen=?,has_defibrillator=?,has_ventilator=?,capabilities_verified_at=?,last_updated=UTC_TIMESTAMP() WHERE id=?',[data.vehicle_number,data.vehicle_type,data.has_oxygen,data.has_defibrillator,data.has_ventilator,data.capabilities_confirmed?new Date():null,id]);
    await audit(c,id,user,'ambulance_details_updated');return get(c,id,user);
  });
}
async function assignDriver(id,driverId,user){
  return tx(async c=>{
    const a=await lock(c,id,user);
    if(a.driver_id===driverId)return get(c,id,user);
    if(a.status==='dispatched'||await active(c,id))fail(409,'Cannot reassign driver during active dispatch');
    if(driverId!==null){
      const [[d]]=await c.execute("SELECT id FROM users WHERE id=? AND role='driver' AND account_status='active' AND must_change_password=FALSE FOR UPDATE",[driverId]);
      if(!d)fail(400,'Driver must be an active, ready driver account');
    }
    const next=a.status==='available'?'offline':a.status;
    await c.execute("UPDATE ambulances SET driver_id=?,status=?,status_reason=CASE WHEN status='offline' THEN 'Driver assignment changed' ELSE status_reason END,gps_captured_at=NULL,gps_updated_at=NULL,location_source='unknown',latitude=NULL,longitude=NULL,accuracy_meters=NULL,speed_mps=NULL,heading_degrees=NULL,last_updated=UTC_TIMESTAMP() WHERE id=?",[driverId,next,id]);
    if(next!==a.status)await event(c,id,user,a.status,next,'Driver assignment changed');
    await audit(c,id,user,'ambulance_driver_changed');return get(c,id,user);
  });
}
async function status(id,body,user){
  return tx(async c=>{
    const a=await lock(c,id,user);
    if(a.status===body.status)return get(c,id,user);
    const assigned=await active(c,id);
    if(assigned&&body.status!=='breakdown')fail(409,'Active dispatch must be released by dispatch workflow');
    if(a.status==='dispatched'&&body.status!=='breakdown')fail(409,'Dispatched ambulance must be released by dispatch workflow');
    if(user.role==='driver'&&(body.status==='maintenance'||(['breakdown','maintenance'].includes(a.status)&&body.status!=='breakdown')))fail(403,'Only fleet operators can clear maintenance or breakdown status');
    if(a.status==='breakdown'&&body.status!=='maintenance')fail(409,'Breakdown requires maintenance review before returning to service');
    if(body.status==='available'){
      const [[d]]=await c.execute("SELECT id FROM users WHERE id=? AND role='driver' AND account_status='active' AND must_change_password=FALSE",[a.driver_id]);
      if(!d)fail(409,'Assign a ready driver before marking available');
    }
    await c.execute('UPDATE ambulances SET status=?,status_reason=?,last_updated=UTC_TIMESTAMP() WHERE id=?',[body.status,body.reason,id]);
    await event(c,id,user,a.status,body.status,body.reason);
    if(assigned&&body.status==='breakdown'){const [[d]]=await c.execute('SELECT emergency_id FROM active_dispatches WHERE ambulance_id=?',[id]);const notifications=require('./notificationRepository');if(d)await notifications.send(c,await notifications.operators(c),{type:'ambulance_breakdown',message:'Breakdown reported for active case #'+d.emergency_id+'; operator review required',priority:'urgent',emergency_id:d.emergency_id});}
    return get(c,id,user);
  });
}
async function location(id,data,user){
  return tx(async c=>{
    const a=await lock(c,id,user);
    if(a.gps_captured_at&&new Date(a.gps_captured_at)>=data.captured_at)fail(409,'Location is older than or equal to the current report');
    await c.execute('UPDATE ambulances SET latitude=?,longitude=?,gps_captured_at=?,gps_updated_at=UTC_TIMESTAMP(3),location_source=?,accuracy_meters=NULL,speed_mps=NULL,heading_degrees=NULL,last_updated=UTC_TIMESTAMP() WHERE id=?',[data.latitude,data.longitude,data.captured_at,data.source,id]);
    await c.execute('INSERT INTO ambulance_location_history(ambulance_id,latitude,longitude,source,captured_at,received_at,actor_id) VALUES (?,?,?,?,?,UTC_TIMESTAMP(3),?)',[id,data.latitude,data.longitude,data.source,data.captured_at,user.id]);
    return get(c,id,user);
  });
}
async function history(id,user){
  return tx(async c=>{
    const a=await get(c,id,user);if(!a)fail(404,'Ambulance not found');
    const driver=user.role==='driver';
    const [locations]=await c.execute('SELECT latitude,longitude,source,captured_at,received_at FROM ambulance_location_history WHERE ambulance_id=?'+(driver?' AND actor_id=?':'')+' ORDER BY captured_at DESC,id DESC LIMIT 100',driver?[id,user.id]:[id]);
    const [statuses]=await c.execute('SELECT h.previous_status,h.new_status,h.reason,h.created_at,u.name AS actor_name FROM ambulance_status_history h JOIN users u ON u.id=h.actor_id WHERE h.ambulance_id=? ORDER BY h.created_at DESC,h.id DESC LIMIT 100',[id]);
    return {locations,statuses};
  });
}
async function trackingReport(id,data,user){
  const tracking=require('../services/trackingPolicy');
  return tx(async c=>{
    const a=await lock(c,id,user);
    const [[assignment]]=await c.execute("SELECT s.requirements FROM active_dispatches d JOIN dispatch_assignments s ON s.id=d.assignment_id JOIN emergencies e ON e.id=d.emergency_id WHERE d.ambulance_id=? AND s.released_at IS NULL AND e.assigned_ambulance_id=d.ambulance_id AND e.status IN ('dispatched','en_route','on_scene','transporting')",[id]);
    tracking.validateVehicle(a,data,assignment);
    const metrics=[data.accuracy_meters,data.speed_mps,data.heading_degrees];
    await c.execute('UPDATE ambulances SET latitude=?,longitude=?,gps_captured_at=?,gps_updated_at=UTC_TIMESTAMP(3),location_source=?,accuracy_meters=?,speed_mps=?,heading_degrees=?,last_updated=UTC_TIMESTAMP() WHERE id=?',[data.latitude,data.longitude,data.captured_at,data.source,...metrics,id]);
    await c.execute('INSERT INTO ambulance_location_history(ambulance_id,latitude,longitude,source,captured_at,received_at,actor_id,accuracy_meters,speed_mps,heading_degrees) VALUES (?,?,?,?,?,UTC_TIMESTAMP(3),?,?,?,?)',[id,data.latitude,data.longitude,data.source,data.captured_at,user.id,...metrics]);
    return {accepted:true,vehicle_id:id,captured_at:data.captured_at,received_at:new Date()};
  });
}
module.exports={list,byId,drivers,register,edit,assignDriver,status,location,history,trackingReport};

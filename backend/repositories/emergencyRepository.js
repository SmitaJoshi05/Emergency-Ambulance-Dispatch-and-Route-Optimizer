const db=require('../config/db');
const crypto=require('node:crypto');
const {fail}=require('../services/errors');
const {canTransition,transitions}=require('../services/emergencyPolicy');
const joined=' FROM emergencies e LEFT JOIN users u ON e.created_by=u.id LEFT JOIN ambulances a ON e.assigned_ambulance_id=a.id LEFT JOIN hospitals h ON e.assigned_hospital_id=h.id';
const projection="SELECT e.*,u.name AS created_by_name,a.vehicle_number AS ambulance_number,a.status AS ambulance_operational_status,h.name AS hospital_name,CASE WHEN e.status='pending' AND e.assigned_ambulance_id IS NULL AND NOT EXISTS (SELECT 1 FROM active_dispatches d WHERE d.emergency_id=e.id) THEN 1 ELSE 0 END AS assignment_ready, EXISTS (SELECT 1 FROM active_dispatches d JOIN dispatch_assignments s ON s.id=d.assignment_id WHERE d.emergency_id=e.id AND d.ambulance_id=e.assigned_ambulance_id AND s.released_at IS NULL) AS active_assignment";
async function transaction(fn){
  const c=await db.getConnection();
  try{await c.beginTransaction();const result=await fn(c);await c.commit();return result;}
  catch(e){await c.rollback();throw e;}finally{c.release();}
}
async function historyEvent(c,id,previous,status,user,reason){
  await c.execute('INSERT INTO emergency_status_history(emergency_id,previous_status,new_status,actor_id,reason) VALUES (?,?,?,?,?)',[id,previous,status,user.id,reason]);
  await c.execute("INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (? ,?,'emergency',?,'success')",[user.id,previous===null?'emergency_created':'emergency_status_changed',String(id)]);
}
function scope(user){
  if(user.role==='hospital_staff')return [' AND EXISTS (SELECT 1 FROM hospital_staff_assignments hs WHERE hs.user_id=? AND hs.hospital_id=e.assigned_hospital_id)',[user.id]];
  if(user.role==='driver')return [' AND a.driver_id=?',[user.id]];
  if(['admin','dispatcher'].includes(user.role))return ['',[]];
  return [' AND 1=0',[]];
}
function aStatusValid(e){return e.ambulance_operational_status==='dispatched';}
function present(e,user){return {...e,assignment_ready:Boolean(e.assignment_ready),allowed_transitions:(transitions[e.status]||[]).filter(to=>canTransition(e.status,to,user.role)&&(to==='cancelled'||(Boolean(e.active_assignment)&&aStatusValid(e)&&(to!=='transporting'||Boolean(e.assigned_hospital_id)))))};}
async function create(data,user){
  return transaction(async c=>{
    const [result]=await c.execute("INSERT INTO emergencies (reference_id,created_by,patient_name,location_address,latitude,longitude,severity,description,status) VALUES (?,?,?,?,?,?,?,?,'pending')",[crypto.randomUUID(),user.id,data.patient_name,data.location_address,data.latitude,data.longitude,data.severity,data.description]);
    await historyEvent(c,result.insertId,null,'pending',user,null);
    const [rows]=await c.execute(projection+joined+' WHERE e.id=?',[result.insertId]);return present(rows[0],user);
  });
}
async function list(user,filter){
  const [scoped,params]=scope(user);
  let where=' WHERE 1=1'+scoped;
  if(filter.status==='active')where+=" AND e.status NOT IN ('resolved','cancelled')";
  else if(filter.status!=='all'){where+=' AND e.status=?';params.push(filter.status);}
  if(filter.severity!=='all'){where+=' AND e.severity=?';params.push(filter.severity);}
  if(filter.search){
    const term='%'+filter.search.replace(/[!%_]/g,m=>'!'+m)+'%';
    where+=" AND (e.reference_id LIKE ? ESCAPE '!' OR e.patient_name LIKE ? ESCAPE '!' OR e.location_address LIKE ? ESCAPE '!')";
    params.push(term,term,term);
  }
  const orders={priority:"FIELD(e.severity,'critical','medium','low'),e.created_at ASC,e.id ASC",newest:'e.created_at DESC,e.id DESC',oldest:'e.created_at ASC,e.id ASC'};
  return transaction(async c=>{
    const [[count]]=await c.execute('SELECT COUNT(*) AS total'+joined+where,params);
    const [rows]=await c.execute(projection+joined+where+' ORDER BY '+orders[filter.sort]+' LIMIT ? OFFSET ?',[...params,filter.limit,(filter.page-1)*filter.limit]);
    const total=Number(count.total);return {count:rows.length,total,page:filter.page,limit:filter.limit,pages:Math.ceil(total/filter.limit),emergencies:rows.map(e=>present(e,user))};
  });
}
async function byId(id,user,c=db){
  const [where,args]=scope(user);const [rows]=await c.execute(projection+joined+' WHERE e.id=?'+where,[id,...args]);return rows[0]?present(rows[0],user):null;
}
async function history(id,user){
  return transaction(async c=>{
    if(!await byId(id,user,c))fail(404,'Emergency not found');
    const [rows]=await c.execute('SELECT h.id,h.previous_status,h.new_status,h.reason,h.created_at,u.name AS actor_name FROM emergency_status_history h JOIN users u ON u.id=h.actor_id WHERE h.emergency_id=? ORDER BY h.created_at,h.id',[id]);
    return rows;
  });
}
async function updateStatus(id,{status,reason},user){
  return transaction(async c=>{
    const [rows]=await c.execute('SELECT * FROM emergencies WHERE id=? FOR UPDATE',[id]);const e=rows[0];
    if(!e)fail(404,'Emergency not found');
    if(user.role==='driver'){
      const [owned]=await c.execute('SELECT id FROM ambulances WHERE id=? AND driver_id=? FOR UPDATE',[e.assigned_ambulance_id,user.id]);
      if(!owned.length)fail(404,'Emergency not found');
    }
    if(user.role==='driver'&&!['en_route','on_scene','transporting','resolved'].includes(status))fail(403,'Driver cannot perform this transition');
    if(!canTransition(e.status,status,user.role))fail(409,'Invalid emergency status transition');
    // Lock the emergency before dispatch rows. Phase 6 must use the same order.
    const [assignments]=await c.execute('SELECT d.assignment_id,d.ambulance_id,s.released_at FROM active_dispatches d JOIN dispatch_assignments s ON s.id=d.assignment_id WHERE d.emergency_id=? FOR UPDATE',[id]);
    const active=assignments[0];
    if(active&&(active.released_at||active.ambulance_id!==e.assigned_ambulance_id))fail(409,'Inconsistent active assignment; dispatcher review required');
    if(status==='dispatched'||!['pending','cancelled'].includes(e.status)&&status!=='cancelled'){
      if(!active)fail(409,'An active ambulance assignment is required');
      const [vehicle]=await c.execute('SELECT status FROM ambulances WHERE id=? FOR UPDATE',[active.ambulance_id]);
      if(!vehicle.length||vehicle[0].status!=='dispatched')fail(409,'Assigned ambulance is not dispatched');
    }
    if(status==='transporting'){
      if(!e.assigned_hospital_id)fail(409,'Assign a hospital before transporting');
      const [[h]]=await c.execute('SELECT operational FROM hospitals WHERE id=? FOR UPDATE',[e.assigned_hospital_id]);
      if(!h?.operational)fail(409,'Assigned hospital is not operational');
    }
    if(['resolved','cancelled'].includes(status))await require('./hospitalRepository').release(c,id,user,status);
    await c.execute("UPDATE emergencies SET status=?,updated_at=UTC_TIMESTAMP(),resolved_at=CASE WHEN ?='resolved' THEN UTC_TIMESTAMP() ELSE resolved_at END,cancelled_at=CASE WHEN ?='cancelled' THEN UTC_TIMESTAMP() ELSE cancelled_at END WHERE id=?",[status,status,status,id]);
    if(['resolved','cancelled'].includes(status)&&active){
      await c.execute('UPDATE dispatch_assignments SET released_at=UTC_TIMESTAMP(),release_reason=? WHERE id=?',[status,active.assignment_id]);
      await c.execute('DELETE FROM active_dispatches WHERE assignment_id=?',[active.assignment_id]);
      const [released]=await c.execute("UPDATE ambulances SET status='available',status_reason=NULL,last_updated=UTC_TIMESTAMP() WHERE id=? AND status='dispatched'",[active.ambulance_id]);
      if(released.affectedRows){
        await c.execute("INSERT INTO ambulance_status_history(ambulance_id,previous_status,new_status,actor_id,reason) VALUES (?,'dispatched','available',?,?)",[active.ambulance_id,user.id,'Emergency '+status]);
        await c.execute("INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (?,'ambulance_released','ambulance',?,'success')",[user.id,String(active.ambulance_id)]);
      }
    }
    await historyEvent(c,id,e.status,status,user,reason);
    await require('./notificationRepository').caseStatus(c,e,status,user);
    return byId(id,user,c);
  });
}
module.exports={create,list,byId,history,updateStatus};

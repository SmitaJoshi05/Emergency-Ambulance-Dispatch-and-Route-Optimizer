const db=require('../config/db');
const {fail}=require('../services/errors');
const {freshness}=require('../services/ambulancePolicy');
const {validCoordinate}=require('../services/coordinates');
const {calculate,point}=require('../services/routePlanner');
const COOLDOWN=15, MAX_ROUTE_AGE=120;
const pending=new Set();
const decode=v=>typeof v==='string'?JSON.parse(v):v;
const isPoint=p=>p&&validCoordinate(p.latitude,90)&&validCoordinate(p.longitude,180);
const legFor=status=>['dispatched','en_route'].includes(status)?'to_scene':status==='transporting'?'to_hospital':null;
async function snapshot(c,id,user,lock=false){
  const suffix=lock?' FOR UPDATE':'';
  const [[e]]=await c.execute('SELECT id,status,latitude,longitude,assigned_ambulance_id,assigned_hospital_id FROM emergencies WHERE id=?'+suffix,[id]);
  if(!e)fail(404,'Emergency not found');
  const [[d]]=await c.execute('SELECT d.assignment_id,d.ambulance_id,s.requirements,s.released_at FROM active_dispatches d JOIN dispatch_assignments s ON s.id=d.assignment_id WHERE d.emergency_id=?'+suffix,[id]);
  if(!d||d.released_at||d.ambulance_id!==e.assigned_ambulance_id)fail(user.role==='driver'?404:409,'No valid active assignment');
  const [[a]]=await c.execute('SELECT id,driver_id,status,latitude,longitude,gps_captured_at,gps_updated_at,location_source FROM ambulances WHERE id=?'+suffix,[d.ambulance_id]);
  if(!a||(user.role==='driver'&&a.driver_id!==user.id))fail(404,'Emergency not found');
  const leg=legFor(e.status), simulation=decode(d.requirements)?.simulation===true;
  let destination=e;
  if(leg==='to_hospital'){
    const [[h]]=await c.execute('SELECT id,latitude,longitude,operational FROM hospitals WHERE id=?'+suffix,[e.assigned_hospital_id]);
    destination=h?.operational?h:null;
  }
  let reason=null;
  if(!leg)reason='No travel leg for current emergency status';
  else if(a.status!=='dispatched')reason='Assigned ambulance is not operational for dispatch';
  else if(freshness(a)!=='fresh'||!isPoint(a))reason='Fresh ambulance GPS is required';
  else if(a.location_source!==(simulation?'simulated':'device'))reason='Location source does not match assignment mode';
  else if(!isPoint(destination))reason='No operational destination with coordinates is assigned';
  const context=reason?null:{origin:point(a),destination:point(destination),gps_captured_at:new Date(a.gps_captured_at).toISOString(),destination_id:destination.id,simulation};
  return {e,a,d,leg,simulation,destination,context,reason};
}
const same=(a,b)=>Boolean(a&&b&&a.gps_captured_at===b.gps_captured_at&&a.destination_id===b.destination_id&&a.simulation===b.simulation&&JSON.stringify(a.origin)===JSON.stringify(b.origin)&&JSON.stringify(a.destination)===JSON.stringify(b.destination));
async function latest(c,assignmentId,leg,lock=false){
  const [[r]]=await c.execute('SELECT id,leg,provider,estimate_type,geometry,eta_seconds,distance_meters,calculated_at,`context`,steps,alternatives FROM route_history WHERE assignment_id=? AND leg=? ORDER BY id DESC LIMIT 1'+(lock?' FOR UPDATE':''),[assignmentId,leg]);
  return r;
}
function present(r){return {...r,context:decode(r.context),geometry:decode(r.geometry),steps:decode(r.steps)||[],alternatives:decode(r.alternatives)||[]};}
function current(s,r){return !s.reason&&r&&same(s.context,decode(r.context))&&Date.now()-new Date(r.calculated_at).valueOf()<MAX_ROUTE_AGE*1000;}
async function get(id,user){
  const c=await db.getConnection();
  try{await c.beginTransaction();
    const s=await snapshot(c,id,user),r=s.leg?await latest(c,s.d.assignment_id,s.leg):null;
    const [history]=await c.execute('SELECT id,leg,provider,estimate_type,eta_seconds,distance_meters,calculated_at FROM route_history WHERE assignment_id=? ORDER BY id DESC LIMIT 20',[s.d.assignment_id]);
    const result={leg:s.leg,route:current(s,r)?present(r):null,reason:s.reason||(r&&!current(s,r)?'Route is stale; refresh with current location':!r?'No detailed route calculated yet':null),history};
    await c.commit();return result;
  }catch(err){await c.rollback();throw err;}finally{c.release();}
}
async function refresh(id,user){
  const s=await snapshot(db,id,user);
  if(s.reason)fail(409,s.reason);
  if(pending.has(id))fail(429,'Route calculation already in progress');
  pending.add(id);
  try{
    const before=await latest(db,s.d.assignment_id,s.leg);
    if(before&&Date.now()-new Date(before.calculated_at).valueOf()<COOLDOWN*1000)fail(429,'Wait 15 seconds before refreshing this route');
    const route=await calculate(s.a,s.destination,s.simulation);
    const c=await db.getConnection();
    try{await c.beginTransaction();
      const now=await snapshot(c,id,user,true);
      if(now.reason||now.d.assignment_id!==s.d.assignment_id||now.leg!==s.leg||!same(now.context,s.context))fail(409,'Assignment, location or destination changed; refresh again');
      const recent=await latest(c,s.d.assignment_id,s.leg,true);
      if(recent&&Date.now()-new Date(recent.calculated_at).valueOf()<COOLDOWN*1000)fail(429,'Wait 15 seconds before refreshing this route');
      await c.execute('INSERT INTO route_history(assignment_id,provider,estimate_type,geometry,eta_seconds,distance_meters,leg,`context`,steps,alternatives) VALUES (?,?,?,?,?,?,?,?,?,?)',[s.d.assignment_id,route.provider,route.estimate_type,route.geometry?JSON.stringify(route.geometry):null,route.eta_seconds,route.distance_meters,s.leg,JSON.stringify(s.context),JSON.stringify(route.steps),JSON.stringify(route.alternatives)]);
      await c.execute("INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (?,'route_refreshed','dispatch_assignment',?,'success')",[user.id,String(s.d.assignment_id)]);
      const saved=await latest(c,s.d.assignment_id,s.leg,true);
      await c.commit();return {leg:s.leg,route:present(saved),reason:null};
    }catch(err){await c.rollback();if(['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(err.code))fail(409,'Concurrent route update; retry');throw err;}finally{c.release();}
  }finally{pending.delete(id);}
}
module.exports={get,refresh};

const db=require('../config/db');
const {freshness}=require('../services/ambulancePolicy');
const {fail}=require('../services/errors');
const scope=user=>{
  if(user.role==='driver')return [' AND a.driver_id=?',[user.id]];
  if(user.role==='hospital_staff')return [" AND EXISTS (SELECT 1 FROM active_dispatches d JOIN dispatch_assignments s ON s.id=d.assignment_id AND s.released_at IS NULL JOIN emergencies e ON e.id=d.emergency_id AND e.assigned_ambulance_id=d.ambulance_id JOIN hospital_staff_assignments hs ON hs.hospital_id=e.assigned_hospital_id WHERE d.ambulance_id=a.id AND e.status='transporting' AND hs.user_id=?)",[user.id]];
  return ['',[]];
};
const fields='a.id,a.vehicle_number,a.status,a.latitude,a.longitude,a.location_source,a.gps_captured_at,a.gps_updated_at,a.accuracy_meters,a.speed_mps,a.heading_degrees';
function present(a,now){return {...a,latitude:a.latitude===null?null:Number(a.latitude),longitude:a.longitude===null?null:Number(a.longitude),location_freshness:freshness(a,now)};}
async function tx(fn){const c=await db.getConnection();try{await c.beginTransaction();const result=await fn(c);await c.commit();return result;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function list(user,q){
  const [where,args]=scope(user);
  return tx(async c=>{
    const [[count]]=await c.execute('SELECT COUNT(*) AS total FROM ambulances a WHERE 1=1'+where,args);
    const [rows]=await c.execute('SELECT '+fields+' FROM ambulances a WHERE 1=1'+where+' ORDER BY a.id LIMIT ? OFFSET ?',[...args,q.limit,(q.page-1)*q.limit]);
    const now=Date.now(),total=Number(count.total);
    return {vehicles:rows.map(a=>present(a,now)),total,page:q.page,pages:Math.ceil(total/q.limit),server_time:new Date(now)};
  });
}
async function trail(user,id){
  const [where,args]=scope(user);
  return tx(async c=>{
    const [[vehicle]]=await c.execute('SELECT '+fields+' FROM ambulances a WHERE a.id=?'+where,[id,...args]);
    if(!vehicle)fail(404,'Ambulance not found');
    // Only same-source, recent positions; a driver sees only their own submissions.
    const driver=user.role==='driver';
    const [rows]=await c.execute("SELECT latitude,longitude,source,captured_at,accuracy_meters FROM ambulance_location_history WHERE ambulance_id=? AND source=? AND captured_at>=UTC_TIMESTAMP(3)-INTERVAL 15 MINUTE"+(driver?' AND actor_id=?':'')+' ORDER BY captured_at DESC,id DESC LIMIT 100',[id,vehicle.location_source,...(driver?[user.id]:[])]);
    return {vehicle:present(vehicle,Date.now()),points:rows.reverse().map(r=>({...r,latitude:Number(r.latitude),longitude:Number(r.longitude)}))};
  });
}
module.exports={list,trail};

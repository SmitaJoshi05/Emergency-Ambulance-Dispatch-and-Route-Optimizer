const db=require('../config/db');
const {fail}=require('../services/errors');
const operator=user=>['admin','dispatcher'].includes(user.role);
const open="e.status NOT IN ('resolved','cancelled')";
function windowFor(query,now=new Date()){
  if(Object.keys(query).some(k=>k!=='days')||!['7','30','90'].includes(query.days??'30'))fail(400,'days must be 7, 30 or 90');
  const days=Number(query.days??30), end=new Date(now);
  end.setUTCHours(0,0,0,0);end.setUTCDate(end.getUTCDate()+1);
  const start=new Date(end);start.setUTCDate(start.getUTCDate()-days);
  return {days,start,end};
}
function scoped(user){
  if(operator(user))return ['',[]];
  if(user.role==='driver')return [" AND EXISTS (SELECT 1 FROM active_dispatches ad JOIN dispatch_assignments d ON d.id=ad.assignment_id JOIN ambulances a ON a.id=ad.ambulance_id WHERE ad.emergency_id=e.id AND ad.ambulance_id=e.assigned_ambulance_id AND d.released_at IS NULL AND a.driver_id=?)",[user.id]];
  if(user.role==='hospital_staff')return [" AND EXISTS (SELECT 1 FROM hospital_staff_assignments hs WHERE hs.hospital_id=e.assigned_hospital_id AND hs.user_id=?)",[user.id]];
  fail(403,'Access denied');
}
async function snapshot(fn){
  const c=await db.getConnection();
  try{await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await c.beginTransaction();const data=await fn(c);await c.commit();return data;}
  catch(e){await c.rollback();throw e;}finally{c.release();}
}
const counts=rows=>Object.fromEntries(rows.map(r=>[r.label,Number(r.total)]));
async function dashboard(user){
  const [scope,args]=scoped(user);
  return snapshot(async c=>{
    const [[totals]]=await c.execute("SELECT COUNT(*) active,COALESCE(SUM(e.severity='critical'),0) critical,COALESCE(SUM(e.status='pending'),0) pending,COALESCE(SUM(e.status='transporting'),0) transporting FROM emergencies e WHERE "+open+scope,args);
    const [recent]=await c.execute("SELECT e.reference_id,e.status,e.severity,e.created_at FROM emergencies e WHERE "+open+scope+" ORDER BY FIELD(e.severity,'critical','medium','low'),e.created_at,e.id LIMIT 8",args);
    const [[notifications]]=await c.execute('SELECT COUNT(*) unread FROM notifications WHERE recipient_id=? AND read_at IS NULL',[user.id]);
    const result={role:user.role,active:Number(totals.active),critical:Number(totals.critical),pending:Number(totals.pending),transporting:Number(totals.transporting),recent,unread:Number(notifications.unread),as_of:new Date()};
    if(operator(user)||user.role==='driver'){
      const [fleet]=await c.execute('SELECT status label,COUNT(*) total FROM ambulances'+(operator(user)?'':' WHERE driver_id=?')+' GROUP BY status',operator(user)?[]:[user.id]);
      result.fleet=counts(fleet);
    }
    if(operator(user)){
      const [[h]]=await c.execute('SELECT COUNT(*) total FROM hospitals WHERE operational=1');
      result.operational_hospitals=Number(h.total);
    }
    return result;
  });
}
async function analytics(query){
  const {days,start,end}=windowFor(query),args=[start,end];
  return snapshot(async c=>{
    const [statuses]=await c.execute('SELECT status label,COUNT(*) total FROM emergencies WHERE created_at>=? AND created_at<? GROUP BY status',args);
    const [severities]=await c.execute('SELECT severity label,COUNT(*) total FROM emergencies WHERE created_at>=? AND created_at<? GROUP BY severity',args);
    const [created]=await c.execute("SELECT DATE_FORMAT(created_at,'%Y-%m-%d') label,COUNT(*) total FROM emergencies WHERE created_at>=? AND created_at<? GROUP BY label",args);
    const [resolved]=await c.execute("SELECT DATE_FORMAT(resolved_at,'%Y-%m-%d') label,COUNT(*) total FROM emergencies WHERE status='resolved' AND resolved_at>=? AND resolved_at<? GROUP BY label",args);
    // One first assignment per case, including released assignments. Invalid chronology is excluded.
    const [[dispatch]]=await c.execute("SELECT COUNT(*) samples,AVG(TIMESTAMPDIFF(SECOND,e.created_at,d.first_at)) mean_seconds FROM emergencies e JOIN (SELECT emergency_id,MIN(assigned_at) first_at FROM dispatch_assignments GROUP BY emergency_id) d ON d.emergency_id=e.id WHERE e.created_at>=? AND e.created_at<? AND d.first_at>=e.created_at AND d.first_at<?",[...args,end]);
    const [[resolution]]=await c.execute("SELECT COUNT(*) samples,AVG(TIMESTAMPDIFF(SECOND,created_at,resolved_at)) mean_seconds FROM emergencies WHERE created_at>=? AND created_at<? AND status='resolved' AND resolved_at>=created_at AND resolved_at<?",[...args,end]);
    const createdByDay=counts(created),resolvedByDay=counts(resolved);
    const daily=Array.from({length:days},(_,i)=>{const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);const date=d.toISOString().slice(0,10);return {date,created:createdByDay[date]||0,resolved:resolvedByDay[date]||0};});
    const metric=r=>({samples:Number(r.samples),mean_seconds:r.mean_seconds===null?null:Number(r.mean_seconds)});
    return {days,start:start.toISOString().slice(0,10),end_exclusive:end.toISOString().slice(0,10),daily,statuses:counts(statuses),severities:counts(severities),first_dispatch:metric(dispatch),resolution:metric(resolution)};
  });
}
module.exports={dashboard,analytics,windowFor,scoped};

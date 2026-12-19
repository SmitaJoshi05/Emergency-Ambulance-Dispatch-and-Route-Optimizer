const db=require('../config/db');
const {fail}=require('../services/errors');
const {positiveId}=require('../services/emergencyPolicy');
function query(q){
  if(Object.keys(q).some(k=>!['page','limit','unread'].includes(k)))fail(400,'Invalid notification filters');
  const n=(value,def,max)=>{if(value===undefined)return def;if(typeof value!=='string'||!/^\d+$/.test(value)||Number(value)<1||Number(value)>max)fail(400,'Invalid pagination');return Number(value);};
  if(q.unread!==undefined&&!['true','false'].includes(q.unread))fail(400,'Invalid unread filter');
  return {page:n(q.page,1,100000),limit:n(q.limit,20,100),unread:q.unread==='true'};
}
async function list(user,q){
  const c=await db.getConnection();
  try{await c.beginTransaction();
    const where='recipient_id=?'+(q.unread?' AND read_at IS NULL':'');
    const [[count]]=await c.execute('SELECT COUNT(*) AS total FROM notifications WHERE '+where,[user.id]);
    const [[unread]]=await c.execute('SELECT COUNT(*) AS total FROM notifications WHERE recipient_id=? AND read_at IS NULL',[user.id]);
    const [rows]=await c.execute('SELECT id,type,message,priority,emergency_id,created_at,read_at FROM notifications WHERE '+where+' ORDER BY id DESC LIMIT ? OFFSET ?',[user.id,q.limit,(q.page-1)*q.limit]);
    await c.commit();return {notifications:rows,total:Number(count.total),unread_count:Number(unread.total),page:q.page,pages:Math.ceil(Number(count.total)/q.limit)};
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}
async function read(user,id){
  id=positiveId(id);
  const [r]=await db.execute('UPDATE notifications SET read_at=COALESCE(read_at,UTC_TIMESTAMP()) WHERE id=? AND recipient_id=?',[id,user.id]);
  if(!r.affectedRows){const [[owned]]=await db.execute('SELECT id FROM notifications WHERE id=? AND recipient_id=?',[id,user.id]);if(!owned)fail(404,'Notification not found');}
  return {id,read:true};
}
async function readAll(user){const [r]=await db.execute('UPDATE notifications SET read_at=UTC_TIMESTAMP() WHERE recipient_id=? AND read_at IS NULL',[user.id]);return {updated:r.affectedRows};}
async function send(c,ids,{type,message,priority='info',emergency_id=null},exclude=null){
  const recipients=[...new Set(ids.filter(id=>id&&id!==exclude))];
  if(!recipients.length)return;
  const placeholders=recipients.map(()=>'?').join(',');
  await c.execute("INSERT INTO notifications(recipient_id,type,message,priority,emergency_id) SELECT id,?,?,?,? FROM users WHERE account_status='active' AND id IN ("+placeholders+")",[type,message,priority,emergency_id,...recipients]);
}
async function operators(c){const [rows]=await c.execute("SELECT id FROM users WHERE role IN ('admin','dispatcher') AND account_status='active'");return rows.map(r=>r.id);}
async function staff(c,hospitalId){if(!hospitalId)return [];const [rows]=await c.execute('SELECT user_id FROM hospital_staff_assignments WHERE hospital_id=?',[hospitalId]);return rows.map(r=>r.user_id);}
async function caseStatus(c,e,status,user){
  const [[a]]=await c.execute('SELECT driver_id FROM ambulances WHERE id=?',[e.assigned_ambulance_id]);
  const ids=[e.created_by,a?.driver_id,...await staff(c,e.assigned_hospital_id)];
  await send(c,ids,{type:'case_status',message:'Case #'+e.id+' status: '+status.replaceAll('_',' '),priority:status==='cancelled'?'warning':'info',emergency_id:e.id},user.id);
}
module.exports={query,list,read,readAll,send,operators,staff,caseStatus};

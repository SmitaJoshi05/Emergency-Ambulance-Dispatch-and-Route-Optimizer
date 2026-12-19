const db=require('../config/db');
async function tx(fn){
  const c=await db.getConnection();
  try{await c.beginTransaction();const result=await fn(c);await c.commit();return result;}
  catch(err){await c.rollback();throw err;}finally{c.release();}
}
async function one(c,sql,params){const [rows]=await c.execute(sql,params);return rows[0];}
async function userByEmail(c,email){return one(c,'SELECT * FROM users WHERE email=? FOR UPDATE',[email]);}
async function userById(c,id){return one(c,'SELECT * FROM users WHERE id=? FOR UPDATE',[id]);}
async function session(c,id){return one(c,'SELECT * FROM auth_sessions WHERE id=? FOR UPDATE',[id]);}
async function authenticate(id,sid){return one(db,'SELECT u.id,u.name,u.email,u.role,u.must_change_password FROM users u JOIN auth_sessions s ON s.user_id=u.id WHERE u.id=? AND s.id=? AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP() AND u.account_status=\'active\'',[id,sid]);}
async function audit(c,actor,action,outcome,target=null){
  await c.execute('INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,outcome) VALUES (?,?,?,?,?)',[actor,action,'authentication',target===null?null:String(target),outcome]);
}
async function revokeAll(c,id){await c.execute('UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND revoked_at IS NULL',[id]);}
module.exports={tx,one,userByEmail,userById,session,authenticate,audit,revokeAll};

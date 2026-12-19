const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
const bcrypt=require('bcryptjs');
after(async()=>{await pool.end();await sequelize.close();});
test('migration, seed, legacy HTTP flows, and active dispatch uniqueness',async()=>{
  await sequelize.authenticate();
  const admin=await m.users.findOne({where:{email:'admin@demo.invalid'}});
  assert.ok(admin);
  assert.ok(await bcrypt.compare(process.env.DEMO_ADMIN_PASSWORD,admin.password));
  const a=await m.ambulances.findOne({where:{vehicle_number:'DEMO-001'}});
  assert.ok(a);
  const server=createApp().listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try{
    const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:admin.email,password:process.env.DEMO_ADMIN_PASSWORD})});
    assert.equal(login.status,200);
    const {token}=await login.json();
    const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
    const first=await fetch(base+'/api/emergencies',{method:'POST',headers,body:JSON.stringify({latitude:0,longitude:0,severity:'critical'})});
    assert.equal(first.status,201);
    const e1=(await first.json()).emergency;
    const e2=await m.emergencies.create({created_by:admin.id,latitude:0,longitude:0,severity:'low'});
    const listing=await fetch(base+'/api/emergencies',{headers});assert.equal(listing.status,200);
    const ambulances=await fetch(base+'/api/ambulances',{headers});assert.equal(ambulances.status,200);
    const d1=await m.dispatch_assignments.create({emergency_id:e1.id,ambulance_id:a.id,assigned_by:admin.id});
    const d2=await m.dispatch_assignments.create({emergency_id:e2.id,ambulance_id:a.id,assigned_by:admin.id});
    await m.active_dispatches.create({assignment_id:d1.id,emergency_id:e1.id,ambulance_id:a.id});
    await assert.rejects(m.active_dispatches.create({assignment_id:d2.id,emergency_id:e2.id,ambulance_id:a.id}), {name:'SequelizeUniqueConstraintError'});
    await m.active_dispatches.destroy({where:{assignment_id:d1.id}});
    await assert.rejects(m.active_dispatches.create({assignment_id:d1.id,emergency_id:e2.id,ambulance_id:a.id}), {name:'SequelizeForeignKeyConstraintError'});
    await m.active_dispatches.create({assignment_id:d2.id,emergency_id:e2.id,ambulance_id:a.id});
  }finally{await new Promise(resolve=>server.close(resolve));}
});

const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {sequelize,models:m}=require('../models');
const {createApp}=require('../app');
const pool=require('../config/db');
const bcrypt=require('bcryptjs');
after(async()=>{await pool.end();await sequelize.close();});
test('analytics counts first assignments once and scopes dashboards to active assignments and hospitals',async()=>{
 const server=createApp().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port+'/api';
 async function login(role){const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:role+'@demo.invalid',password:process.env.DEMO_ADMIN_PASSWORD})});assert.equal(r.status,200);return (await r.json()).token;}
 async function get(path,token){const r=await fetch(base+path,{headers:token?{Authorization:'Bearer '+token}:{}});return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')};}
 try{
  const [admin,dispatcher]=await Promise.all(['admin','dispatcher'].map(login));
  const uid=await m.users.findOne({where:{email:'admin@demo.invalid'}});
  const password=await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD,12);
  const driverUser=await m.users.create({email:'phase11driver@demo.invalid',name:'Synthetic analytics driver',password,role:'driver'});
  const staffUser=await m.users.create({email:'phase11staff@demo.invalid',name:'Synthetic analytics staff',password,role:'hospital_staff'});
  const hospital=await m.hospitals.create({name:'Phase 11 synthetic hospital',operational:true});
  await m.hospital_staff_assignments.create({user_id:staffUser.id,hospital_id:hospital.id});
  const vehicle=await m.ambulances.create({vehicle_number:'PHASE11-TEST',driver_id:driverUser.id,status:'dispatched'});
  const [driver,staff]=await Promise.all(['phase11driver','phase11staff'].map(login));
  assert.equal((await get('/dashboard')).status,401);
  assert.equal((await get('/analytics',driver)).status,403);
  assert.equal((await get('/analytics',staff)).status,403);
  assert.equal((await get('/analytics?days=8',admin)).status,400);
  const before=(await get('/analytics?days=7',admin)).data;
  const created=new Date();created.setUTCHours(12,0,0,0);created.setUTCDate(created.getUTCDate()-2);
  const offset=s=>new Date(+created+s*1000);
  const closed=await m.emergencies.create({created_by:uid.id,patient_name:'Synthetic confidential record',latitude:0,longitude:0,severity:'critical',status:'resolved',created_at:created,resolved_at:offset(600)});
  await m.dispatch_assignments.create({emergency_id:closed.id,ambulance_id:vehicle.id,assigned_by:uid.id,assigned_at:offset(120),released_at:offset(200)});
  await m.dispatch_assignments.create({emergency_id:closed.id,ambulance_id:vehicle.id,assigned_by:uid.id,assigned_at:offset(240),released_at:offset(600)});
  const afterResponse=await get('/analytics?days=7',dispatcher);assert.equal(afterResponse.status,200,JSON.stringify(afterResponse));assert.equal(afterResponse.cache,'no-store');
  const a=afterResponse.data;assert.equal(a.daily.length,7);
  const date=created.toISOString().slice(0,10);
  for(const field of ['created','resolved'])assert.equal(a.daily.find(d=>d.date===date)[field],before.daily.find(d=>d.date===date)[field]+1);
  for(const [field,seconds] of [['first_dispatch',120],['resolution',600]]){
   assert.equal(a[field].samples,before[field].samples+1);
   assert.ok(Math.abs(a[field].mean_seconds*a[field].samples-(before[field].mean_seconds||0)*before[field].samples-seconds)<0.1);
  }
  const own=await m.emergencies.create({created_by:uid.id,latitude:0,longitude:0,severity:'critical',status:'dispatched',assigned_ambulance_id:vehicle.id,assigned_hospital_id:hospital.id});
  const assignment=await m.dispatch_assignments.create({emergency_id:own.id,ambulance_id:vehicle.id,assigned_by:uid.id});
  await m.active_dispatches.create({assignment_id:assignment.id,emergency_id:own.id,ambulance_id:vehicle.id});
  const unrelated=await m.emergencies.create({created_by:uid.id,latitude:0,longitude:0,severity:'critical',status:'pending',patient_name:'Another confidential record'});
  for(const token of [driver,staff]){
   const r=await get('/dashboard',token);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.cache,'no-store');
   assert.ok(r.data.recent.some(e=>e.reference_id===own.reference_id));
   assert.ok(!r.data.recent.some(e=>e.reference_id===unrelated.reference_id||e.reference_id===closed.reference_id));
   assert.equal(r.data.operational_hospitals,undefined);
   assert.ok(r.data.recent.every(e=>!('patient_name' in e)&&!('latitude' in e)));
  }
  const r=await get('/dashboard',admin);assert.equal(r.status,200,JSON.stringify(r));assert.ok(r.data.active>=2);
  await m.active_dispatches.destroy({where:{assignment_id:assignment.id}});

 }finally{await new Promise(resolve=>server.close(resolve));}
});
